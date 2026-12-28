import type { Identity } from "../../src/serial/console_module.ts";

/** What a false board holds, and how it behaves. */
export interface FalseBoardOptions {
  readonly identity?: Identity;
  /** The accounts. An administrator can change the board. */
  readonly accounts?: readonly {
    readonly name: string;
    readonly password: string;
    readonly administrator?: boolean;
  }[];
  /** The board permits its management. */
  readonly enabled?: boolean;
  /** A person is logged in on the console. */
  readonly console?: "privileged" | "unprivileged";
  /** The name of this person. A firmware before `userName` does not give it. */
  readonly consoleName?: string;
  readonly protocol?: number;
  /** The milliseconds until the board answers after the port opens. */
  readonly startTime?: number;
  /** Does not answer this request. */
  readonly ignored?: string;
  /** The milliseconds that the port needs for each block of output. */
  readonly writeTime?: number;
  /** Another program uses the port. */
  readonly busy?: boolean;
  /** The board refuses each request that changes something with this error. */
  readonly refusal?: { readonly code: string; readonly message: string };
}

/** What a test does with the board and reads from it. */
export interface FalseBoardControls {
  /** Pulls out the cable. */
  unplug(): void;
  /** Does not answer any more, or answers again. The cable stays. */
  silence(isSilent?: boolean): void;
  restart(): void;
  /** Another board is on the same USB bridge now. The port stays open. */
  replace(identity: Identity): void;
  /** A damaged byte: the stream of the port ends, and a new one starts. */
  damage(): void;
  /** A person changes the accounts on the screen of the board. */
  setAccounts(accounts: NonNullable<FalseBoardOptions["accounts"]>): void;
  /** An administrator signs in on the console of the board. */
  signInOnConsole(name: string): void;
  /** How many times Control+C arrived. */
  interrupts(): number;
  /** Each request that arrived, without the time signs of the session. */
  requests(): string[];
  state(): {
    open: boolean;
    opened: number;
    /** How many times the page asked for a port. */
    asked: number;
    signals: unknown[];
    rate: number;
  };
}

/**
 * A board that answers the test double of the browser module through a false
 * `navigator.serial`. Its messages are lines of JSON: they are not the protocol
 * of a board. The rules of the session are the ones of Core record 0469.
 *
 * A browser receives the text of this function, so it uses no other name of
 * this file.
 */
export function createFalseBoard(options: FalseBoardOptions): {
  serial: EventTarget;
  controls: FalseBoardControls;
} {
  const SESSION_MILLISECONDS = 10_000;
  const LOCKED_MILLISECONDS = 60_000;
  const accounts = [...(options.accounts ?? [])];
  let enabled = options.enabled ?? true;
  let user: { name: string | undefined; administrator: boolean } | undefined;
  let lastRequest = 0;
  let lastNumber: number | undefined;
  let lastAnswer = "";
  let startEnd = 0;
  let isSilent = false;
  let isPresent = true;
  let isOpen = false;
  let opened = 0;
  let asked = 0;
  let line = "";
  let identity = options.identity ?? {};
  let interrupts = 0;
  const signals: unknown[] = [];
  const requests: string[] = [];
  let rate = 0;
  let input: ReadableStreamDefaultController<Uint8Array> | undefined;
  let output: WritableStreamDefaultController | undefined;
  const lost = () => new DOMException("The device is lost.", "NetworkError");

  const stateOf = () => {
    if (user === undefined)
      return accounts.length === 0 ? "account-required" : "sign-in-required";
    if (!enabled) return "disabled";
    return user.administrator ? "privileged" : "unprivileged";
  };
  const answer = (message: { kind: string; [name: string]: string }) => message;
  const failure = (code: string, message = "") =>
    answer({ kind: "failure", code, message });
  const welcome = () => ({
    kind: "welcome",
    protocol: options.protocol ?? 5,
    state: stateOf(),
  });

  const handle = (request: {
    kind: string;
    userName?: string;
    password?: string;
  }): object => {
    if (request.kind === "hello") return welcome();
    if (request.kind === "describe") {
      if (user && !enabled) return failure("permission-denied");
      const { storageSize, storageFree, ...open } = identity;
      return {
        kind: "identity",
        identity: user ? { ...identity, userName: user.name } : open,
      };
    }
    if (request.kind === "end") {
      user = undefined;
      return { kind: "done" };
    }
    if (options.refusal)
      return failure(options.refusal.code, options.refusal.message);
    if (request.kind === "enable") {
      if (!user?.administrator) return failure("permission-denied");
      enabled = true;
      return welcome();
    }
    if (request.kind === "authenticate") {
      const account = accounts.find(
        ({ name, password }) =>
          name === request.userName && password === request.password,
      );
      if (!account) return failure("authentication-failed");
      const { name, administrator = false } = account;
      user = { name: administrator ? "root" : name, administrator };
      return welcome();
    }
    if (request.kind === "create-first-account") {
      if (accounts.length > 0) return failure("permission-denied");
      user = { name: "root", administrator: true };
      accounts.push({
        name: request.userName ?? "",
        password: request.password ?? "",
        administrator: true,
      });
      return welcome();
    }
    return failure("unsupported");
  };

  const receive = (text: string) => {
    if (isSilent || performance.now() < startEnd) return;
    const { number, ...request } = JSON.parse(text);
    const now = performance.now();
    const limit = user ? SESSION_MILLISECONDS : LOCKED_MILLISECONDS;
    if (request.kind !== "hello" && number === lastNumber) return send();
    if (request.kind !== "hello") requests.push(text);
    if (now - lastRequest > limit) {
      user = undefined;
      // The login prompt discards each other request.
      if (request.kind !== "hello") return;
    }
    lastRequest = now;
    if (request.kind === options.ignored) return;
    lastNumber = number;
    lastAnswer = JSON.stringify({ number, ...handle(request) });
    send();
  };
  const send = () =>
    input?.enqueue(new TextEncoder().encode(`${lastAnswer}\n`));

  const createInput = () =>
    new ReadableStream<Uint8Array>({
      start: (controller) => void (input = controller),
      cancel: () => void (input = undefined),
    });

  const port = {
    readable: null as ReadableStream<Uint8Array> | null,
    writable: null as WritableStream<Uint8Array> | null,
    getInfo: () => ({ usbVendorId: 0x303a, usbProductId: 0x1001 }),
    open({ baudRate }: { baudRate: number }) {
      if (!isPresent) return Promise.reject(lost());
      if (isOpen || options.busy)
        return Promise.reject(
          new DOMException("Failed to open serial port.", "NetworkError"),
        );
      isOpen = true;
      opened += 1;
      rate = baudRate;
      startEnd = performance.now() + (options.startTime ?? 0);
      if (options.console)
        user = {
          name: options.consoleName,
          administrator: options.console === "privileged",
        };
      lastRequest = performance.now();
      const decoder = new TextDecoder();
      port.readable = createInput();
      port.writable = new WritableStream({
        start: (controller) => void (output = controller),
        async write(bytes: Uint8Array, { signal }) {
          if (options.writeTime)
            await new Promise((resolve, reject) => {
              setTimeout(resolve, options.writeTime);
              // An abort of the stream discards what the port did not send.
              signal.addEventListener("abort", () => reject(signal.reason));
            });
          if (bytes[0] === 3) {
            interrupts += 1;
            user = undefined;
            line = "";
            return;
          }
          const lines = (line + decoder.decode(bytes)).split("\n");
          line = lines.pop() ?? "";
          lines.forEach(receive);
        },
      });
      return Promise.resolve();
    },
    close() {
      if (port.readable?.locked || port.writable?.locked)
        return Promise.reject(new TypeError("A stream is locked."));
      port.readable = port.writable = null;
      input = output = undefined;
      isOpen = false;
      return Promise.resolve();
    },
    setSignals(value: unknown) {
      if (!isPresent) return Promise.reject(lost());
      signals.push(value);
      return Promise.resolve();
    },
  };

  const serial = Object.assign(new EventTarget(), {
    requestPort: () =>
      ++asked && isPresent
        ? Promise.resolve(port)
        : Promise.reject(
            new DOMException("No port selected by the user.", "NotFoundError"),
          ),
    getPorts: () => Promise.resolve([]),
  });

  return {
    serial,
    controls: {
      unplug() {
        isPresent = false;
        const [reader, writer] = [input, output];
        port.readable = port.writable = null;
        reader?.error(lost());
        writer?.error(lost());
      },
      silence: (value = true) => void (isSilent = value),
      restart: () => void (user = undefined),
      replace(other) {
        identity = other;
        user = undefined;
      },
      damage() {
        const reader = input;
        port.readable = createInput();
        reader?.error(new DOMException("A damaged byte.", "FramingError"));
      },
      setAccounts(others) {
        accounts.splice(0, accounts.length, ...others);
        user = undefined;
      },
      signInOnConsole(name) {
        user = { name, administrator: true };
        lastRequest = performance.now();
      },
      interrupts: () => interrupts,
      requests: () => requests,
      state: () => ({ open: isOpen, opened, asked, signals, rate }),
    },
  };
}
