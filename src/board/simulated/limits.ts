import type { CatalogEntry, Settings, SettingsFault } from "../board.ts";

/**
 * The free storage that an installation needs. The archive and the installed
 * application are on the board at the same time.
 */
export function necessaryStorage({ size }: CatalogEntry): number {
  return size * 2;
}

const HOST_PART = "[a-z0-9]([a-z0-9-]*[a-z0-9])?";
const HOST = new RegExp(`^${HOST_PART}(\\.${HOST_PART})*$`, "i");
const HOST_LENGTH = 253;
const NETWORK_BYTES = 32;

export function findFault({
  timeServer,
  network,
}: Settings): SettingsFault | undefined {
  if (timeServer.length > HOST_LENGTH || !HOST.test(timeServer))
    return "time-server";
  const bytes = new TextEncoder().encode(network).length;
  return bytes > NETWORK_BYTES ? "network" : undefined;
}
