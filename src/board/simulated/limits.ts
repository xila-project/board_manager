import type { Connection } from "./board.ts";

// On a USB bridge at 115,200 baud, one exchange of the console protocol holds
// 176 bytes and takes about 30 milliseconds. The value is calculated. Native
// USB is not measured.
const BRIDGE_DATA = 176;
const BRIDGE_SECONDS = 0.03;

/** The seconds to send a file to a board, or undefined without a known value. */
export function transferSeconds(
  size: number,
  connection: Connection,
): number | undefined {
  if (connection !== "bridge") return undefined;
  return Math.max(1, Math.round((size / BRIDGE_DATA) * BRIDGE_SECONDS));
}
