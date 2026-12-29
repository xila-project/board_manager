import type { Identity, Settings } from "../../src/serial/console_module.ts";

/** How an operation fails on a false board. */
export interface FalseFault {
  /** The operation, for example `install`. */
  readonly request: string;
  readonly code: string;
  readonly message?: string;
  readonly report?: { readonly text: string; readonly isComplete: boolean };
}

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
  readonly applications?: readonly {
    readonly name: string;
    readonly origin?: {
      readonly version: string;
      readonly repository?: string;
      readonly archiveDigest: string;
    };
  }[];
  readonly settings?: Settings;
  /** The milliseconds of a restart. Without a value, the board does not restart. */
  readonly restartTime?: number;
  /** The port stays during a restart, as a USB bridge. If not, it disappears. */
  readonly keepsPort?: boolean;
  readonly fault?: FalseFault;
  /** The message of the board about services that need a consent. */
  readonly services?: string;
  /** The milliseconds of each step of an installation. */
  readonly stepTime?: number;
  /** The board gives no answer after this step or in this operation. */
  readonly stop?: string;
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
  /** Changes the next operations. */
  setFault(fault?: FalseFault): void;
  /** Each operation that arrived. */
  operations(): Record<string, unknown>[];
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
  const operations: Record<string, unknown>[] = [];
  let applications = [...(options.applications ?? [])];
  let fault = options.fault;
  let settings: Settings = options.settings ?? {};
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

  type Installed = NonNullable<FalseBoardOptions["applications"]>[number];
  interface FalseOperation {
    readonly request: string;
    readonly name?: string;
    readonly size?: number;
    readonly allowServices?: boolean;
    readonly entry?: {
      readonly name: string;
      readonly version: string;
      readonly archive: { readonly sha256: string };
    };
  }
  const report = { text: "", isComplete: true };
  const result = (value: object) => ({ kind: "result", result: value });

  const manage = async (operation: FalseOperation): Promise<object> => {
    const { request, name, size = 0, entry } = operation;
    operations.push({ ...operation });
    // An installation has steps, and one of them has its name.
    if (options.stop === request && request !== "install")
      return new Promise(() => undefined);
    const byName = (left: Installed, right: Installed) =>
      left.name < right.name ? -1 : 1;
    const needsConsent =
      options.services !== undefined && !operation.allowServices;
    if (request === "install") {
      const steps = [
        { step: "prepare" },
        ...[0, 0.5, 1].map((part) => ({
          step: "send",
          sent: Math.round(size * part),
          total: size,
        })),
        { step: "install" },
        { step: "finish" },
      ];
      for (const step of steps) {
        if (
          step.step === "finish" &&
          (needsConsent || fault?.request === request)
        )
          break;
        write({ kind: "step", step });
        if (options.stop === step.step) return new Promise(() => undefined);
        await new Promise((resolve) =>
          setTimeout(resolve, options.stepTime ?? 0),
        );
      }
    }
    if (fault?.request === request) return { kind: "failure", ...fault };
    if (request === "install" && entry) {
      if (needsConsent)
        return {
          kind: "failure",
          code: "consent-needed",
          report: { text: options.services ?? "", isComplete: true },
        };
      const { version, archive } = entry;
      const origin = {
        version,
        repository: "xila",
        archiveDigest: archive.sha256,
      };
      const application = { name: entry.name, origin };
      applications = [
        ...applications.filter((other) => other.name !== entry.name),
        application,
      ].sort(byName);
      return result({ request, installed: { application, report } });
    }
    if (request === "remove-application")
      applications = applications.filter((other) => other.name !== name);
    if (request === "settings") return result({ request, settings });
    if (request === "set-wifi") return result({ request });
    if (request === "change-settings") {
      const { request: _, ...changes } = operation;
      settings = { ...settings, ...(changes as Settings) };
      return result({ request, isChanged: true });
    }
    if (request === "restart") {
      user = undefined;
      const { restartTime } = options;
      // The board answers, then stops its programs.
      if (restartTime !== undefined)
        setTimeout(() => {
          startEnd = performance.now() + restartTime;
          if (options.keepsPort) return;
          unplug();
          setTimeout(() => (isPresent = true), restartTime);
        }, 300);
      return result({ request });
    }
    return request === "applications"
      ? result({ request, applications })
      : result({ request, report });
  };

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
    if (request.kind === "manage") {
      lastAnswer = "";
      void manage(request.operation).then((answer) => {
        lastRequest = performance.now();
        write(answer);
      });
      return;
    }
    lastAnswer = JSON.stringify({ number, ...handle(request) });
    send();
  };
  const send = () =>
    input?.enqueue(new TextEncoder().encode(`${lastAnswer}\n`));
  const write = (answer: object) => {
    lastAnswer = JSON.stringify({ number: lastNumber, ...answer });
    send();
  };

  const createInput = () =>
    new ReadableStream<Uint8Array>({
      start: (controller) => void (input = controller),
      cancel: () => void (input = undefined),
    });

  const port = Object.assign(new EventTarget(), {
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
      startEnd = Math.max(
        startEnd,
        performance.now() + (options.startTime ?? 0),
      );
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
  });

  const serial = Object.assign(new EventTarget(), {
    requestPort: () =>
      ++asked && isPresent
        ? Promise.resolve(port)
        : Promise.reject(
            new DOMException("No port selected by the user.", "NotFoundError"),
          ),
    getPorts: () => Promise.resolve(isPresent && opened > 0 ? [port] : []),
  });

  const unplug = () => {
    isPresent = false;
    port.dispatchEvent(new Event("disconnect"));
    const [reader, writer] = [input, output];
    port.readable = port.writable = null;
    reader?.error(lost());
    writer?.error(lost());
  };

  return {
    serial,
    controls: {
      unplug,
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
      setFault: (next) => void (fault = next),
      operations: () => operations,
      interrupts: () => interrupts,
      requests: () => requests,
      state: () => ({ open: isOpen, opened, asked, signals, rate }),
    },
  };
}
