import type {
  ConsoleModule,
  ConsoleSession,
  ErrorCode,
  Identity,
  Operation,
  Report,
  Result,
  Status,
  Step,
} from "./console_module.ts";

/** A board needs some seconds to start after the port opens. */
const START_MILLISECONDS = 30_000;
/** The time for the last output, and for the board to answer the end. */
const END_MILLISECONDS = 1_000;
/** A signed-in session ends on the board after this time without a request. */
const SESSION_MILLISECONDS = 10_000;
/** A timer that is later than this did not run at its time. */
const LATE_MILLISECONDS = 1_000;

/** A request or a connection stopped. */
export class ConnectionError extends Error {
  readonly code:
    | ErrorCode
    | "port-not-open"
    | "disconnected"
    /** Another board answers on the port. */
    | "board-changed"
    /** The page does not know if the board wrote the setting. */
    | "setting-unknown"
    /** The connection ended because the board restarts. */
    | "restarted"
    /** The board did not come back after a restart. */
    | "not-returned"
    /** The page cannot know which port is the board after a restart. */
    | "several-boards"
    | "unknown";
  /** What the board wrote during an operation. */
  readonly report: Report | undefined;

  constructor(
    code: ConnectionError["code"],
    message: string = code,
    report?: Report,
  ) {
    super(message);
    this.name = "ConnectionError";
    this.code = code;
    this.report = report;
  }
}

/** Accepts each value that the module or the browser throws. */
export function connectionErrorOf(error: unknown): ConnectionError {
  if (error instanceof ConnectionError) return error;
  if (typeof error !== "object" || error === null)
    return new ConnectionError("unknown", String(error));
  const { code, message, report } = error as {
    code?: unknown;
    message?: unknown;
    report?: Report;
  };
  return new ConnectionError(
    typeof code === "string" ? (code as ErrorCode) : "unknown",
    typeof message === "string" ? message : "",
    report,
  );
}

export interface ConnectionListener {
  /** The state changed without a request, for example after a restart. */
  onStatus(status: Status): void;
  /**
   * The page did not run for a longer time than a session stays open: the
   * computer slept, or the browser slowed a hidden page. The known state is
   * possibly old until `onWake`.
   */
  onSleep(): void;
  /** The board answered after the sleep. `onStatus` comes first. */
  onWake(): void;
  /** The connection is over. Without an error, `disconnect` closed it. */
  onEnd(error: ConnectionError | undefined): void;
}

/** The connection stopped during an operation. */
const LOST: ReadonlySet<string> = new Set(["no-answer", "no-result"]);

/** The operations that write a setting. They can be sent again. */
const WRITINGS: ReadonlySet<string> = new Set(["change-settings", "set-wifi"]);

interface Request {
  /** The operation of `manage`. */
  readonly operation?: Operation["request"] | undefined;
  resolve(result: Result): void;
  reject(error: ConnectionError): void;
  onStep?: ((step: Step) => void) | undefined;
}

/**
 * Connects a serial port and a session of the browser module. The class moves
 * bytes, the time and events. It does not know the protocol (decision record
 * 0006), and it keeps no password (decision record 0010).
 */
export class Connection {
  readonly #port: SerialPort;
  readonly #session: ConsoleSession;
  readonly #listener: ConnectionListener;
  #writer: WritableStreamDefaultWriter<Uint8Array<ArrayBuffer>> | undefined;
  #reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
  #reading: Promise<void> | undefined;
  #request: Request | undefined;
  #timer: ReturnType<typeof setTimeout> | undefined;
  #lastMove = 0;
  /** The time of the timer. A program of the board can run for minutes before it. */
  #deadline = 0;
  /** The end of a sleep, until the board answers after it. */
  #sleepEnd: number | undefined;
  #isOpeningAgain = false;
  /** `open` gave this connection to its caller. */
  #isConnected = false;
  #hasSession = false;
  /** The port is not there any more. */
  #isLost = false;
  /** The board got the order to restart. */
  #isRestarting = false;
  #end: Promise<void> | undefined;

  private constructor(
    port: SerialPort,
    session: ConsoleSession,
    listener: ConnectionListener,
  ) {
    this.#port = port;
    this.#session = session;
    this.#listener = listener;
  }

  /**
   * Opens the port and starts a session. An abort of the signal stops the wait
   * for a board that does not answer.
   */
  static async open(
    port: SerialPort,
    { ConsoleSession, serialSettings }: ConsoleModule,
    listener: ConnectionListener,
    signal: AbortSignal,
  ): Promise<{ connection: Connection; status: Status }> {
    // Before the port opens: an error of the module must not lock the port.
    const { baudRate, dataTerminalReady, requestToSend } = serialSettings();
    const session = new ConsoleSession();
    try {
      await port.open({ baudRate });
    } catch (error) {
      session.free();
      throw new ConnectionError(
        "port-not-open",
        connectionErrorOf(error).message,
      );
    }
    const connection = new Connection(port, session, listener);
    const stop = () => void connection.#finish();
    signal.addEventListener("abort", stop);
    try {
      signal.throwIfAborted();
      await port.setSignals({ dataTerminalReady, requestToSend });
      connection.#writer = port.writable?.getWriter();
      connection.#reading = connection.#read();
      const status = await connection.#openSession();
      connection.#isConnected = true;
      return { connection, status };
    } catch (error) {
      await connection.#finish();
      throw connectionErrorOf(error);
    } finally {
      signal.removeEventListener("abort", stop);
    }
  }

  /** Tries again while the board does not answer, because it possibly starts. */
  async #openSession(): Promise<Status> {
    const start = performance.now();
    for (;;) {
      try {
        return statusOf(await this.#ask(() => this.#session.open()));
      } catch (error) {
        const isSilent =
          error instanceof ConnectionError && error.code === "no-answer";
        if (!isSilent || performance.now() - start >= START_MILLISECONDS)
          throw error;
      }
    }
  }

  /**
   * A sign of the session had no answer before the sleep, so the module closed
   * the session. The board is possibly there.
   */
  async #openAgain(): Promise<void> {
    this.#isOpeningAgain = true;
    try {
      const status = await this.#openSession();
      this.#isOpeningAgain = false;
      this.#listener.onStatus(status);
      this.#wakeListener();
    } catch (error) {
      const cause = connectionErrorOf(error);
      // `disconnect` took the place of the request, and closes the port itself.
      if (cause.code !== "disconnected") void this.#finish(cause);
    }
  }

  async describe(): Promise<Identity> {
    const result = await this.#ask(() => this.#session.describe());
    if (result.request !== "describe") throw new ConnectionError("protocol");
    return result.identity;
  }

  /** Gives the password to the module before it returns, and keeps no copy. */
  authenticate(userName: string, password: string): Promise<Status> {
    return this.#ask(() => this.#session.authenticate(userName, password)).then(
      statusOf,
    );
  }

  /** The same rule for the password as `authenticate`. */
  createFirstAccount(userName: string, password: string): Promise<Status> {
    return this.#ask(() =>
      this.#session.createFirstAccount(userName, password),
    ).then(statusOf);
  }

  /** Permits the management of the board. The board keeps this setting. */
  enable(): Promise<Status> {
    return this.#ask(() => this.#session.enable()).then(statusOf);
  }

  /** Does one operation of the module. `onStep` gets the steps of an installation. */
  manage(operation: Operation, onStep?: (step: Step) => void): Promise<Result> {
    return this.#ask(() => this.#session.manage(operation), {
      operation: operation.request,
      onStep,
    });
  }

  /** Reads the time at once. Call it when the page becomes visible. */
  wake(): void {
    this.#move();
  }

  /** Ends the session on the board and closes the port. */
  async disconnect(): Promise<void> {
    if (this.#end) return this.#end;
    // `interrupt` also ends a session in the middle of a request.
    const ending = this.#ask(() =>
      this.#request ? this.#session.interrupt() : this.#session.end(),
    ).catch(() => undefined);
    await withinLimit(ending);
    await this.#finish();
  }

  /**
   * Starts one request before it returns. The module gets the time first: after
   * a pause, it then asks for the state before it sends the request. If not, the
   * request can go to the login prompt of the board.
   */
  #ask(
    start: () => void,
    details: Pick<Request, "operation" | "onStep"> = {},
  ): Promise<Result> {
    return new Promise((resolve, reject) => {
      this.#move();
      if (this.#end) throw new ConnectionError("disconnected");
      start();
      this.#request?.reject(new ConnectionError("disconnected"));
      this.#request = { resolve, reject, ...details };
      this.#move();
    });
  }

  /**
   * Gives the module the received bytes and the time. An error of the module
   * ends the connection.
   */
  #move(bytes?: Uint8Array): void {
    if (this.#end) return;
    const now = performance.now();
    try {
      if (bytes) this.#session.receive(bytes, now);
      this.#session.advance(now);
      this.#handle(now);
    } catch (error) {
      void this.#finish(connectionErrorOf(error));
    }
  }

  /** The only loop: sends the output, handles the events, sets the timer. */
  #handle(now: number): void {
    const hasSlept =
      this.#isConnected &&
      now - this.#lastMove > SESSION_MILLISECONDS &&
      now - this.#deadline > LATE_MILLISECONDS;
    this.#lastMove = now;
    if (hasSlept) {
      this.#sleepEnd = now;
      this.#listener.onSleep();
    }
    for (
      let bytes = this.#session.takeOutput();
      bytes;
      bytes = this.#session.takeOutput()
    )
      this.#send(bytes);
    let failure: ConnectionError | undefined;
    for (
      let event = this.#session.nextEvent();
      event;
      event = this.#session.nextEvent()
    ) {
      const request = this.#request;
      if (event.type === "completed") {
        this.#request = undefined;
        if (event.result.request === "open") this.#hasSession = true;
        this.#isRestarting = event.result.request === "restart";
        request?.resolve(event.result);
      } else if (event.type === "failed") {
        this.#request = undefined;
        failure = connectionErrorOf(event.error);
        if (LOST.has(failure.code) && WRITINGS.has(request?.operation ?? ""))
          failure = new ConnectionError("setting-unknown");
        request?.reject(failure);
      } else if (event.type === "step") {
        request?.onStep?.(event);
      } else if (event.type === "status") {
        this.#listener.onStatus(event.status);
      } else if (event.type === "closed") {
        // An operation ends before the session, and knows more about the reason.
        const error = this.#isRestarting
          ? new ConnectionError("restarted")
          : failure?.code === "no-result" || failure?.code === "setting-unknown"
            ? failure
            : this.#isLost
              ? new ConnectionError("disconnected")
              : event.error && connectionErrorOf(event.error);
        const hadSession = this.#hasSession;
        this.#hasSession = false;
        this.#request = undefined;
        request?.reject(error ?? new ConnectionError("disconnected"));
        // `#openSession` handles the end of its own request.
        if (hadSession && hasSlept && error?.code === "no-answer")
          void this.#openAgain();
        else if (hadSession) void this.#finish(error);
        return this.#wait();
      }
    }
    // `#openAgain` gives the new state first.
    if (!this.#isOpeningAgain) this.#wakeListener();
    this.#wait();
  }

  /** An answer that waited during the sleep is not later than its end. */
  #wakeListener(): void {
    const answer = this.#session.lastAnswer() ?? 0;
    if (this.#sleepEnd === undefined || answer <= this.#sleepEnd) return;
    this.#sleepEnd = undefined;
    this.#listener.onWake();
  }

  #wait(): void {
    clearTimeout(this.#timer);
    const deadline = this.#end ? undefined : this.#session.nextDeadline();
    this.#deadline = deadline ?? performance.now();
    if (deadline === undefined) return;
    // A browser slows a timer that starts in another timer to one call each
    // minute when the page is hidden. This timer starts after each received
    // block, so an answer of the board keeps it at its rate.
    this.#timer = setTimeout(
      () => this.wake(),
      Math.max(0, deadline - performance.now()),
    );
  }

  #send(bytes: Uint8Array<ArrayBuffer>): void {
    this.#writer
      ?.write(bytes)
      // The bytes possibly have a password.
      .finally(() => bytes.fill(0))
      .catch(() => this.#lose());
  }

  async #read(): Promise<void> {
    while (this.#port.readable && !this.#end) {
      this.#reader = this.#port.readable.getReader();
      try {
        for (;;) {
          const { value, done } = await this.#reader.read();
          if (done || this.#end) break;
          this.#move(value);
        }
      } catch {
        // A damaged byte: the port has a new stream. A lost port has none.
      } finally {
        this.#reader.releaseLock();
      }
    }
    // `#finish` waits for the end of this function.
    if (!this.#end) this.#lose();
  }

  /** The module knows if the lost request possibly changed the board. */
  #lose(): void {
    if (this.#end) return;
    this.#isLost = true;
    try {
      this.#session.interrupt();
      this.#handle(performance.now());
    } catch {
      // The module had an error before. The port must close.
    }
    void this.#finish(new ConnectionError("disconnected"));
  }

  #finish(error?: ConnectionError): Promise<void> {
    this.#end ??= this.#close(error);
    return this.#end;
  }

  async #close(error?: ConnectionError): Promise<void> {
    clearTimeout(this.#timer);
    this.#request?.reject(error ?? new ConnectionError("disconnected"));
    this.#request = undefined;
    try {
      this.#session.free();
    } catch {
      // The module had an error before. The port must close.
    }
    // `#read` calls this function, so `#end` must have its value first.
    await this.#reader?.cancel().catch(() => undefined);
    await this.#reading;
    if (this.#writer) {
      // `close` sends what waits, for example the Control+C of `interrupt`.
      // `abort` discards it.
      await withinLimit(this.#writer.close().catch(() => undefined));
      await this.#writer.abort().catch(() => undefined);
      this.#writer.releaseLock();
    }
    await this.#port.close().catch(() => undefined);
    if (this.#isConnected) this.#listener.onEnd(error);
  }
}

/** Waits for a promise that does not fail, but not longer than the limit. */
async function withinLimit(promise: Promise<unknown>): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([
    promise,
    new Promise((resolve) => {
      timer = setTimeout(resolve, END_MILLISECONDS);
    }),
  ]);
  clearTimeout(timer);
}

function statusOf(result: Result): Status {
  if (!("status" in result)) throw new ConnectionError("protocol");
  return result.status;
}
