import {
  Connection,
  ConnectionError,
  connectionErrorOf,
} from "./connection.ts";
import type {
  ConsoleModule,
  Identity,
  Operation,
  Result,
  Status,
  Step,
} from "./console_module.ts";
import { Restart } from "./restart.ts";

/** What the page knows about a connected board. */
export interface BoardSnapshot {
  readonly identity: Identity;
  readonly status: Status;
  /**
   * The name that the user typed, or the one that the board gives. Empty when
   * nobody is signed in, or when the firmware does not give the name.
   */
  readonly userName: string;
  /** The board ended a session, and nobody signed in after that. */
  readonly hasEnded: boolean;
  /** The page slept, so the other values are possibly old. */
  readonly isAsleep: boolean;
}

export interface BoardSessionListener {
  onChange(snapshot: BoardSnapshot): void;
  /** The connection is over. Without an error, `disconnect` closed it. */
  onEnd(error: ConnectionError | undefined): void;
}

export interface Credentials {
  readonly userName: string;
  readonly password: string;
}

/** Whether a user is signed in. */
export function isSignedIn({ state }: Status): boolean {
  return state !== "sign-in-required" && state !== "account-required";
}

/**
 * What does not change while a board runs. Two boards of the same model with the
 * same firmware are equal here, because the interface has no serial number.
 */
function isSameBoard(one: Identity, other: Identity): boolean {
  return (
    [
      "board",
      "version",
      "commit",
      "buildDate",
      "target",
      "flashLayout",
    ] as const
  ).every((name) => one[name] === other[name]);
}

/** One connected board: its identity, and the account that uses it. */
export class BoardSession {
  /** The rule of a time zone. The module has the table. */
  readonly timeZone: ConsoleModule["timeZone"];
  /** The last restart. */
  restarting: Restart | undefined;
  /** The board has values that it uses only after its next restart. */
  needsRestart = false;
  readonly #port: SerialPort;
  readonly #connection: Connection;
  readonly #listener: BoardSessionListener;
  #snapshot: BoardSnapshot;
  /** The end of the last request of `#afterOthers`. */
  #last: Promise<unknown> = Promise.resolve();

  private constructor(
    port: SerialPort,
    timeZone: ConsoleModule["timeZone"],
    connection: Connection,
    listener: BoardSessionListener,
    snapshot: BoardSnapshot,
  ) {
    this.#port = port;
    this.timeZone = timeZone;
    this.#connection = connection;
    this.#listener = listener;
    this.#snapshot = snapshot;
  }

  /** Opens the port and reads which board it is. An abort stops the wait. */
  static async open(
    port: SerialPort,
    module: ConsoleModule,
    listener: BoardSessionListener,
    signal: AbortSignal,
  ): Promise<BoardSession> {
    let session: BoardSession | undefined;
    const { connection, status } = await Connection.open(
      port,
      module,
      {
        onStatus: (status) => {
          if (session === undefined) return;
          // The storage and the user are the ones of the earlier session.
          const { identity: before, ...last } = session.#snapshot;
          const { storageSize, storageFree, userName, ...identity } = before;
          const isOpen = isSignedIn(status);
          session.#change({
            identity,
            status,
            // The session is possibly the one of another person now.
            userName: "",
            hasEnded: !isOpen && (last.hasEnded || isSignedIn(last.status)),
          });
          // `onWake` comes after this and reads the board.
          if (!last.isAsleep) void session.#describe();
        },
        onSleep: () => {
          if (session !== undefined) session.#change({ isAsleep: true });
        },
        onWake: () => {
          if (session === undefined) return;
          session.#change({ isAsleep: false });
          // Another board can be on the port now.
          void session.#describe();
        },
        onEnd: (error) => {
          if (session !== undefined) listener.onEnd(error);
        },
      },
      signal,
    );
    try {
      // The board refuses this request while its management is off.
      const identity =
        status.state === "disabled" ? {} : await connection.describe();
      signal.throwIfAborted();
      session = new BoardSession(port, module.timeZone, connection, listener, {
        identity,
        status,
        userName: identity.userName ?? "",
        hasEnded: false,
        isAsleep: false,
      });
      return session;
    } catch (error) {
      await connection.disconnect();
      throw connectionErrorOf(error);
    }
  }

  get snapshot(): BoardSnapshot {
    return this.#snapshot;
  }

  /**
   * Compares the board first: another one can be on the same USB bridge, and it
   * must not get the password. `read` gives the password after that, and the
   * connection has it at once.
   */
  signIn(read: () => Credentials): Promise<void> {
    return this.#enter(read, "authenticate");
  }

  /** The same rules as `signIn`. */
  createFirstAccount(read: () => Credentials): Promise<void> {
    return this.#enter(read, "createFirstAccount");
  }

  /** Permits the management of the board. The board keeps this setting. */
  async enable(): Promise<void> {
    await this.#afterOthers(async () =>
      this.#change({ status: await this.#connection.enable() }),
    );
    await this.#describe();
  }

  /** Does one operation after the earlier ones. */
  manage(operation: Operation, onStep?: (step: Step) => void): Promise<Result> {
    return this.#afterOthers(() => this.#connection.manage(operation, onStep));
  }

  /** The session ends with the error `restarted`, and `restarting` finds the board. */
  async restart(): Promise<void> {
    this.restarting = new Restart(
      this.#port,
      await navigator.serial.getPorts(),
    );
    await this.manage({ request: "restart" });
  }

  /** Reads the board again, for example its free storage after a change. */
  describe(): Promise<Identity> {
    return this.#afterOthers(async () => {
      const identity = await this.#connection.describe();
      const userName = this.#snapshot.userName || (identity.userName ?? "");
      this.#change({ identity, userName });
      return identity;
    });
  }

  /** Reads the time at once. Call it when the page becomes visible. */
  wake(): void {
    this.#connection.wake();
  }

  disconnect(): Promise<void> {
    return this.#connection.disconnect();
  }

  async #enter(
    read: () => Credentials,
    method: "authenticate" | "createFirstAccount",
  ): Promise<void> {
    await this.#afterOthers(async () => {
      const shown = this.#snapshot.identity;
      const identity = await this.#connection.describe();
      this.#change({ identity });
      if (!isSameBoard(shown, identity))
        throw new ConnectionError("board-changed");
      const { userName, request } = this.#send(read, method);
      this.#change({ status: await request, userName, hasEnded: false });
    });
    // The board gives the storage only to a signed-in user.
    await this.#describe();
  }

  /** A function that waits would keep the password until the answer. */
  #send(
    read: () => Credentials,
    method: "authenticate" | "createFirstAccount",
  ): { userName: string; request: Promise<Status> } {
    const { userName, password } = read();
    return { userName, request: this.#connection[method](userName, password) };
  }

  /** The module refuses a second request, but the page can have two at one time. */
  #afterOthers<Value>(request: () => Promise<Value>): Promise<Value> {
    const answer = this.#last.then(request);
    this.#last = answer.catch(() => undefined);
    return answer;
  }

  /**
   * A failure is an answer of the board too: it refuses this request while its
   * management is off. The end of the connection has its own event.
   */
  async #describe(): Promise<void> {
    await this.describe().catch(() => undefined);
  }

  #change(change: Partial<BoardSnapshot>): void {
    this.#snapshot = { ...this.#snapshot, ...change };
    this.#listener.onChange(this.#snapshot);
  }
}
