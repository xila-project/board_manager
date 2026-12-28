import type {
  ConsoleModule,
  ConsoleSession,
  ErrorCode,
  Identity,
  Result,
  Status,
} from "./console_module.ts";

const BAUD_RATE = 115_200;
/** A board needs some seconds to start after the port opens. */
const START_MILLISECONDS = 30_000;
/** The time for the last output, and for the board to answer the end. */
const END_MILLISECONDS = 1_000;
/** A signed-in session ends on the board after this time without a request. */
const SESSION_MILLISECONDS = 10_000;

/** A request or a connection stopped. */
export class ConnectionError extends Error {
  readonly code:
    | ErrorCode
    | "port-not-open"
    | "disconnected"
    /** Another board answers on the port. */
    | "board-changed"
    | "unknown";

  constructor(code: ConnectionError["code"], message: string = code) {
    super(message);
    this.name = "ConnectionError";
    this.code = code;
  }
}

/** Accepts each value that the module or the browser throws. */
export function connectionErrorOf(error: unknown): ConnectionError {
  if (error instanceof ConnectionError) return error;
  if (typeof error !== "object" || error === null)
    return new ConnectionError("unknown", String(error));
  const { code, message } = error as { code?: unknown; message?: unknown };
  return new ConnectionError(
    typeof code === "string" ? (code as ErrorCode) : "unknown",
    typeof message === "string" ? message : "",
  );
}

export interface ConnectionListener {
  /** The state changed without a request, for example after a restart. */
  onStatus(status: Status): void;
  /**
   * The page did not run for a longer time than a session stays open: the
   * computer slept, or the browser slowed a hidden page. The known state is
   * possibly old, until the next request ends.
   */
  onSleep(): void;
  /** The connection is over. Without an error, `disconnect` closed it. */
  onEnd(error: ConnectionError | undefined): void;
}

interface Request {
  resolve(result: Result): void;
  reject(error: ConnectionError): void;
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
  #isOpen = false;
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
    { ConsoleSession }: ConsoleModule,
    listener: ConnectionListener,
    signal: AbortSignal,
  ): Promise<{ connection: Connection; status: Status }> {
    // Before the port opens: an error of the module must not lock the port.
    const session = new ConsoleSession();
    try {
      await port.open({ baudRate: BAUD_RATE });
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
      const status = await connection.#start(signal);
      connection.#isOpen = true;
      return { connection, status };
    } catch (error) {
      await connection.#finish();
      throw connectionErrorOf(error);
    } finally {
      signal.removeEventListener("abort", stop);
    }
  }

  async #start(signal: AbortSignal): Promise<Status> {
    signal.throwIfAborted();
    // An ESP32 resets when RTS is asserted and DTR is not, and the USB consoles
    // send only while DTR is asserted.
    await this.#port.setSignals({
      dataTerminalReady: true,
      requestToSend: true,
    });
    this.#writer = this.#port.writable?.getWriter();
    this.#reading = this.#read();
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

  /** Reads the time at once. Call it when the page becomes visible. */
  wake(): void {
    this.#move((now) => this.#session.advance(now));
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

  /** Starts one request before it returns. */
  #ask(start: () => void): Promise<Result> {
    return new Promise((resolve, reject) => {
      if (this.#end) throw new ConnectionError("disconnected");
      start();
      this.#request?.reject(new ConnectionError("disconnected"));
      this.#request = { resolve, reject };
      this.#move();
    });
  }

  /** Gives the module its input. An error of the module ends the connection. */
  #move(input?: (now: number) => void): void {
    if (this.#end) return;
    const now = performance.now();
    try {
      input?.(now);
      this.#handle(now);
    } catch (error) {
      void this.#finish(connectionErrorOf(error));
    }
  }

  /** The only loop: sends the output, handles the events, sets the timer. */
  #handle(now: number): void {
    const hasSlept =
      this.#isOpen && now - this.#lastMove > SESSION_MILLISECONDS;
    this.#lastMove = now;
    if (hasSlept) {
      this.#session.advance(now);
      this.#listener.onSleep();
    }
    for (
      let bytes = this.#session.takeOutput();
      bytes;
      bytes = this.#session.takeOutput()
    )
      this.#send(bytes);
    for (
      let event = this.#session.nextEvent();
      event;
      event = this.#session.nextEvent()
    ) {
      const request = this.#request;
      if (event.type === "completed") {
        this.#request = undefined;
        request?.resolve(event.result);
      } else if (event.type === "failed") {
        this.#request = undefined;
        request?.reject(connectionErrorOf(event.error));
      } else if (event.type === "status") {
        this.#listener.onStatus(event.status);
      } else if (event.type === "closed") {
        const error = event.error && connectionErrorOf(event.error);
        this.#request = undefined;
        request?.reject(error ?? new ConnectionError("disconnected"));
        // `open` can start again after a session that closed.
        if (this.#isOpen) void this.#finish(error);
        return this.#wait();
      }
    }
    this.#wait();
  }

  #wait(): void {
    clearTimeout(this.#timer);
    const deadline = this.#end ? undefined : this.#session.nextDeadline();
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
          this.#move((now) => this.#session.receive(value, now));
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

  #lose(): void {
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
    if (this.#isOpen) this.#listener.onEnd(error);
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
