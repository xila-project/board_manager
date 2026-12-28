import type {
  ConsoleError,
  ConsoleEvent,
  ConsoleModule,
  ConsoleSession as Session,
  ErrorCode,
  Identity,
  Options,
  SessionState,
  Status,
} from "../../src/serial/console_module.ts";

const PROTOCOL = 5;
const REPEAT_MILLISECONDS = 3_000;
const ANSWER_MILLISECONDS = 10_000;
const CONTROL_C = 3;
/** The longest user name and password that fit through a serial bridge. */
const CREDENTIAL_BYTES = 175;
const PASSWORD_BYTES = 256;

type RequestName =
  | "open"
  | "describe"
  | "authenticate"
  | "create-first-account"
  | "enable"
  | "end";

interface Answer {
  readonly number: number;
  readonly kind: "welcome" | "identity" | "done" | "failure";
  readonly protocol?: number;
  readonly state?: SessionState;
  readonly identity?: Identity;
  readonly code?: ErrorCode;
  readonly message?: string;
}

function errorOf(code: ErrorCode, message = `test double: ${code}`) {
  return { code, message } satisfies ConsoleError;
}

const lengthOf = (text: string) => new TextEncoder().encode(text).length;

function isNewPassword(password: string): boolean {
  return (
    password !== "" &&
    lengthOf(password) <= PASSWORD_BYTES &&
    !/\p{Cc}/u.test(password) &&
    !password.startsWith("~XC")
  );
}

let isStarted = false;

/** WebAssembly that is not loaded has no functions. */
function useModule(): void {
  if (!isStarted) throw new Error("the module is not started");
}

/**
 * The test double of the browser module of xila-project/tools. It keeps to the
 * approved interface: the states, the errors, the repeats, the time limits and
 * the order of the events. A request does not read a clock: it has the time of
 * the last `advance` or `receive`. Its messages are lines of JSON for
 * `false_board.ts`. A real board does not understand them.
 */
class ConsoleSession implements Session {
  readonly #events: ConsoleEvent[] = [];
  readonly #output: Uint8Array<ArrayBuffer>[] = [];
  readonly #decoder = new TextDecoder();
  #isFree = false;
  #state: SessionState | undefined;
  #line = "";
  #number = 0;
  #now = 0;
  readonly #answerTimeout: number;
  /** The message without an answer: a request, or the sign of an open session. */
  #waiting:
    | { request: RequestName | undefined; text: string; start: number }
    | undefined;
  #nextSend = 0;
  /** A request that waits for the answer to the sign of an open session. */
  #held: (() => void) | undefined;
  #lastAnswer: number | undefined;

  constructor({ answerTimeout = ANSWER_MILLISECONDS }: Options = {}) {
    useModule();
    this.#answerTimeout = answerTimeout;
  }

  free(): void {
    this.#isFree = true;
    this.#waiting = undefined;
  }

  receive(bytes: Uint8Array, now: number): void {
    this.#use(now);
    const lines = (
      this.#line + this.#decoder.decode(bytes, { stream: true })
    ).split("\n");
    this.#line = lines.pop() ?? "";
    for (const line of lines) this.#answer(JSON.parse(line) as Answer);
  }

  advance(now: number): void {
    this.#use(now);
    const waiting = this.#waiting;
    if (waiting && now - waiting.start >= this.#answerTimeout) {
      this.#close(waiting.request === "end" ? undefined : errorOf("no-answer"));
    } else if (now >= this.#nextSend) {
      if (waiting) this.#write(waiting.text);
      else if (this.#state) this.#send(undefined, "hello");
    }
  }

  nextDeadline(): number | undefined {
    this.#use(this.#now);
    if (!this.#waiting) return this.#state && this.#nextSend;
    return Math.min(this.#nextSend, this.#waiting.start + this.#answerTimeout);
  }

  lastAnswer(): number | undefined {
    this.#use(this.#now);
    return this.#lastAnswer;
  }

  takeOutput(): Uint8Array<ArrayBuffer> | undefined {
    this.#use(this.#now);
    return this.#output.shift();
  }

  nextEvent(): ConsoleEvent | undefined {
    this.#use(this.#now);
    return this.#events.shift();
  }

  open(): void {
    this.#start("open", "hello");
  }

  describe(): void {
    this.#start("describe", "describe");
  }

  authenticate(userName: string, password: string): void {
    this.#signIn("authenticate", "sign-in-required", userName, password);
  }

  createFirstAccount(userName: string, password: string): void {
    this.#check("account-required");
    if (!isNewPassword(password)) throw errorOf("invalid-argument");
    this.#signIn(
      "create-first-account",
      "account-required",
      userName,
      password,
    );
  }

  enable(): void {
    this.#start("enable", "enable", {}, "disabled");
  }

  end(): void {
    this.#start("end", "end");
  }

  interrupt(): void {
    this.#use(this.#now);
    this.#output.push(Uint8Array.of(CONTROL_C));
    this.#close();
  }

  #signIn(
    request: "authenticate" | "create-first-account",
    state: SessionState,
    userName: string,
    password: string,
  ): void {
    this.#check(state);
    if (lengthOf(userName + password) > CREDENTIAL_BYTES)
      throw errorOf("credentials-too-long");
    // The password leaves the module only after the board shows its state.
    if (!this.#waiting) this.#send(undefined, "hello");
    this.#start(request, request, { userName, password }, state);
  }

  /** Without `state`, each state of an open session permits the request. */
  #start(
    request: RequestName,
    kind: string,
    fields: object = {},
    state?: SessionState,
  ): void {
    if (request === "open") this.#use(this.#now);
    else this.#check(state);
    const send = () => {
      if (state && this.#state !== state)
        this.#events.push({ type: "failed", error: errorOf("not-permitted") });
      else this.#send(request, kind, fields);
    };
    if (this.#waiting) this.#held = send;
    else send();
  }

  #check(state = this.#state): void {
    this.#use(this.#now);
    if (this.#waiting?.request || this.#held) throw errorOf("busy");
    if (!this.#state || this.#state !== state) throw errorOf("not-permitted");
  }

  #send(request: RequestName | undefined, kind: string, fields: object = {}) {
    this.#number = (this.#number % 255) + 1;
    const text = JSON.stringify({ number: this.#number, kind, ...fields });
    this.#waiting = { request, text, start: this.#now };
    this.#write(text);
  }

  #write(text: string): void {
    this.#nextSend = this.#now + REPEAT_MILLISECONDS;
    this.#output.push(new TextEncoder().encode(`${text}\n`));
  }

  #answer({ number, kind, ...answer }: Answer): void {
    const waiting = this.#waiting;
    if (!waiting || number !== this.#number) return;
    const { request } = waiting;
    this.#waiting = undefined;
    this.#lastAnswer = this.#now;
    this.#nextSend = this.#now + REPEAT_MILLISECONDS;
    if (kind === "failure") {
      const { code = "failed", message } = answer;
      this.#events.push({ type: "failed", error: errorOf(code, message) });
    } else if (kind === "done") {
      this.#close();
    } else if (kind === "identity") {
      const { identity = {} } = answer;
      this.#events.push({
        type: "completed",
        result: { request: "describe", identity },
      });
    } else {
      const { protocol = PROTOCOL, state = "sign-in-required" } = answer;
      if (protocol !== PROTOCOL)
        return this.#close(
          errorOf(protocol < PROTOCOL ? "board-older" : "module-older"),
        );
      const hasChanged = state !== this.#state;
      this.#state = state;
      const status: Status = {
        state,
        fileTransfer: state === "privileged" || state === "unprivileged",
        debugging: false,
      };
      if (request && request !== "describe" && request !== "end")
        this.#events.push({ type: "completed", result: { request, status } });
      else if (hasChanged) this.#events.push({ type: "status", status });
    }
    const held = this.#held;
    this.#held = undefined;
    held?.();
  }

  #close(error?: ConsoleError): void {
    this.#state = undefined;
    this.#waiting = undefined;
    this.#held = undefined;
    this.#events.push(error ? { type: "closed", error } : { type: "closed" });
  }

  /** A use after `free` is an error in WebAssembly too. */
  #use(now: number): void {
    if (this.#isFree) throw new Error("the session is free");
    this.#now = now;
  }
}

const consoleModule: ConsoleModule = {
  default: () => Promise.resolve().then(() => void (isStarted = true)),
  serialSettings() {
    useModule();
    return { baudRate: 115_200, dataTerminalReady: true, requestToSend: true };
  },
  ConsoleSession,
};

export async function loadConsole(): Promise<ConsoleModule> {
  await consoleModule.default();
  return consoleModule;
}
