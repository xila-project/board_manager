import { Connection, connectionErrorOf } from "./connection.ts";
import type { ConsoleModule } from "./console_module.ts";
import type { StorageCheck } from "./installer.ts";

const ignore = () => undefined;
const LISTENER = {
  onStatus: ignore,
  onSleep: ignore,
  onWake: ignore,
  onEnd: ignore,
};

/**
 * Asks the firmware on a port for the number of its storage format, then closes
 * the port. The value is missing if the firmware does not give it, for example
 * because it does not start. A board needs no sign-in for this.
 */
async function readStorageFormat(
  port: SerialPort,
  load: () => Promise<ConsoleModule>,
): Promise<number | undefined> {
  try {
    const { connection } = await Connection.open(
      port,
      await load(),
      LISTENER,
      new AbortController().signal,
    );
    try {
      return (await connection.describe()).storageFormat;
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

export function createStorageCheck(
  load: () => Promise<ConsoleModule>,
  expected: number,
): StorageCheck {
  return {
    expected,
    // nanoflash gives the port of the browser, with a type of its own.
    read: (port) => readStorageFormat(port as SerialPort, load),
  };
}
