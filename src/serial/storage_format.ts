import { Connection, connectionErrorOf } from "./connection.ts";
import type { ConsoleModule, Identity } from "./console_module.ts";
import type { StorageCheck } from "./installer.ts";

const ignore = () => undefined;
const LISTENER = {
  onStatus: ignore,
  onSleep: ignore,
  onWake: ignore,
  onEnd: ignore,
};

/**
 * Asks the firmware on a port for its identity, then closes the port. The value
 * is missing if the firmware does not give it, for example because it does not
 * start. A board needs no sign-in for this.
 */
async function readIdentity(
  port: SerialPort,
  load: () => Promise<ConsoleModule>,
): Promise<Identity | undefined> {
  try {
    const { connection } = await Connection.open(
      port,
      await load(),
      LISTENER,
      new AbortController().signal,
    );
    try {
      return await connection.describe();
    } finally {
      await connection.disconnect();
    }
  } catch (error) {
    const { code, message } = connectionErrorOf(error);
    // The write would fail too, after a question that has no use.
    if (code === "port-not-open")
      throw Object.assign(new Error(message), { kind: code });
    return undefined;
  }
}

/**
 * `flashLayout` is for a board without a partition table: the format does not
 * show that the storage moved.
 */
export function createStorageCheck(
  load: () => Promise<ConsoleModule>,
  storageFormat: number,
  flashLayout?: string,
): StorageCheck {
  return async (port) => {
    // nanoflash gives the port of the browser, with a type of its own.
    const identity = await readIdentity(port as SerialPort, load);
    if (identity?.storageFormat === undefined) return "unknown";
    if (identity.storageFormat !== storageFormat) return "other-storage-format";
    if (flashLayout === undefined || identity.flashLayout === flashLayout)
      return "readable";
    return identity.flashLayout === undefined
      ? "unknown"
      : "other-flash-layout";
  };
}
