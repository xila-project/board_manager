import { ConnectionError, connectionErrorOf } from "./connection.ts";

const LIMITS = {
  /** A board has 5 seconds to stop its programs. */
  stop: 15_000,
  /** A board that runs answers in a shorter time. */
  silence: 2_000,
  start: 30_000,
  pause: 500,
};

/** The errors of a board that is not there, or that does not run yet. */
const AWAY: ReadonlySet<string> = new Set([
  "port-not-open",
  "disconnected",
  "no-answer",
]);

/** A connection that only shows if the board runs. */
interface Probe {
  describe(): Promise<unknown>;
  disconnect(): Promise<void>;
}

const wait = (milliseconds: number) =>
  new Promise((resolve) => setTimeout(resolve, milliseconds));

/** Follows a board through its restart, to its port after it. */
export class Restart {
  readonly #port: SerialPort;
  readonly #known: readonly SerialPort[];

  /** `known` has the ports from before the order: another one is not the board. */
  constructor(port: SerialPort, known: readonly SerialPort[]) {
    this.#port = port;
    this.#known = known;
  }

  /**
   * The board answers the order before it stops. After that, a probe gets no
   * answer: the port is not there, or the new start does not know its session.
   */
  async hasStopped(
    open: (port: SerialPort) => Promise<Probe>,
    signal: AbortSignal,
    { stop, silence, pause } = LIMITS,
  ): Promise<boolean> {
    const start = performance.now();
    let probe: Probe | undefined;
    try {
      probe = await open(this.#port);
      // The connection sends its first request again until the board answers.
      if (performance.now() - start > silence) return true;
      while (performance.now() - start < stop) {
        signal.throwIfAborted();
        await Promise.race([
          probe.describe(),
          wait(silence).then(() => {
            throw new ConnectionError("no-answer");
          }),
        ]);
        await wait(pause);
      }
      return false;
    } catch (error) {
      if (signal.aborted) throw error;
      return true;
    } finally {
      await probe?.disconnect();
    }
  }

  /** Opens the board when it runs again. */
  async open<Session>(
    open: (port: SerialPort) => Promise<Session>,
    signal: AbortSignal,
    { start, pause } = LIMITS,
  ): Promise<Session> {
    const end = performance.now() + start;
    while (performance.now() < end) {
      signal.throwIfAborted();
      const port = await this.#findPort();
      try {
        if (port) return await open(port);
      } catch (error) {
        if (signal.aborted || !AWAY.has(connectionErrorOf(error).code))
          throw error;
      }
      await wait(pause);
    }
    throw new ConnectionError("not-returned");
  }

  /**
   * The browser can give a port another object when it comes back. Two boards of
   * the same model are not different here, so only the user knows which one it is.
   */
  async #findPort(): Promise<SerialPort | undefined> {
    const ports = await navigator.serial.getPorts();
    if (ports.includes(this.#port)) return this.#port;
    const { usbVendorId, usbProductId } = this.#port.getInfo();
    const [port, other] = ports.filter((candidate) => {
      const information = candidate.getInfo();
      return (
        !this.#known.includes(candidate) &&
        usbVendorId !== undefined &&
        information.usbVendorId === usbVendorId &&
        information.usbProductId === usbProductId
      );
    });
    if (other) throw new ConnectionError("several-boards");
    return port;
  }
}
