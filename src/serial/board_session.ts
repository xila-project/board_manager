import {
  Connection,
  connectionErrorOf,
  type ConnectionError,
} from "./connection.ts";
import type { ConsoleModule, Identity, Status } from "./console_module.ts";

/** What the page knows about a connected board. */
export interface BoardSnapshot {
  readonly identity: Identity;
  readonly status: Status;
  /** Empty when nobody signed in on this page. */
  readonly userName: string;
  /** The board ended the session, and the user must sign in again. */
  readonly hasEnded: boolean;
  /** The page slept, so the other values are possibly old. */
  readonly isAsleep: boolean;
}

export interface BoardSessionListener {
  onChange(snapshot: BoardSnapshot): void;
  /** The connection is over. Without an error, `disconnect` closed it. */
  onEnd(error: ConnectionError | undefined): void;
}

/** Whether a user is signed in. */
export function isSignedIn({ state }: Status): boolean {
  return state !== "sign-in-required" && state !== "account-required";
}

/** One connected board: its identity, and the account that uses it. */
export class BoardSession {
  readonly #connection: Connection;
  readonly #listener: BoardSessionListener;
  #snapshot: BoardSnapshot;

  private constructor(
    connection: Connection,
    listener: BoardSessionListener,
    snapshot: BoardSnapshot,
  ) {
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
          // The storage and the version are the ones of the earlier session.
          const { storageSize, storageFree, ...identity } =
            session.#snapshot.identity;
          session.#change({
            identity,
            status,
            hasEnded: !isSignedIn(status),
            isAsleep: false,
          });
          void session.#describe();
        },
        onSleep: () => {
          if (session === undefined) return;
          session.#change({ isAsleep: true });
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
      session = new BoardSession(connection, listener, {
        identity,
        status,
        userName: "",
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

  /** Gives the password to the connection before it returns. */
  signIn(userName: string, password: string): Promise<void> {
    return this.#enter(
      userName,
      this.#connection.authenticate(userName, password),
    );
  }

  /** The same rule for the password as `signIn`. */
  createFirstAccount(userName: string, password: string): Promise<void> {
    return this.#enter(
      userName,
      this.#connection.createFirstAccount(userName, password),
    );
  }

  /** Permits the management of the board. The board keeps this setting. */
  async enable(): Promise<void> {
    this.#change({ status: await this.#connection.enable() });
    await this.#describe();
  }

  /** Reads the time at once. Call it when the page becomes visible. */
  wake(): void {
    this.#connection.wake();
  }

  disconnect(): Promise<void> {
    return this.#connection.disconnect();
  }

  async #enter(userName: string, request: Promise<Status>): Promise<void> {
    this.#change({ status: await request, userName, hasEnded: false });
    // The board gives the storage only to a signed-in user.
    await this.#describe();
  }

  /**
   * A failure is an answer of the board too: it refuses this request while its
   * management is off. The end of the connection has its own event.
   */
  async #describe(): Promise<void> {
    const identity = await this.#connection.describe().catch(() => undefined);
    this.#change({ isAsleep: false, ...(identity && { identity }) });
  }

  #change(change: Partial<BoardSnapshot>): void {
    this.#snapshot = { ...this.#snapshot, ...change };
    this.#listener.onChange(this.#snapshot);
  }
}
