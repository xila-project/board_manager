import { BoardError, type CatalogEntry, type Settings } from "../board.ts";

/**
 * The free storage that an installation needs. The archive and the installed
 * application are on the board at the same time.
 */
export function necessaryStorage({ size }: CatalogEntry): number {
  return size * 2;
}

const HOST_PART = "[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?";
const HOST_NAME = new RegExp(`^${HOST_PART}$`, "i");
const SERVER = new RegExp(`^(?=.{1,253}$)${HOST_PART}(\\.${HOST_PART})*$`, "i");

/** Refuses the values that a real board refuses. */
export function checkSettings({ timeServers, hostName }: Settings): void {
  if (
    timeServers &&
    (timeServers.length > 3 || !timeServers.every((name) => SERVER.test(name)))
  )
    throw new BoardError("invalid-time-servers", "1 to 3 names or addresses");
  if (hostName !== undefined && !HOST_NAME.test(hostName))
    throw new BoardError("invalid-host-name", "letters, digits and -");
}

export function checkNetwork(name: string, password: string | null): void {
  const bytes = new TextEncoder().encode(name).length;
  if (bytes < 1 || bytes > 32)
    throw new BoardError("invalid-wifi-name", "1 to 32 bytes");
  if (password !== null && (password.length < 8 || password.length > 63))
    throw new BoardError("invalid-wifi-password", "8 to 63 characters");
}
