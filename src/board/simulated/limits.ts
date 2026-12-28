import type {
  Application,
  Estimate,
  Settings,
  SettingsFault,
} from "../board.ts";

// The simulated board is behind a USB bridge at 115,200 baud. One exchange of
// the console protocol holds 176 bytes and takes about 30 milliseconds. The
// value is calculated.
const EXCHANGE_BYTES = 176;
const EXCHANGE_SECONDS = 0.03;

/**
 * What an installation needs. The archive and the installed application are on
 * the board at the same time.
 */
export function estimate({ size }: Application): Estimate {
  const seconds = Math.round((size / EXCHANGE_BYTES) * EXCHANGE_SECONDS);
  return { storage: size * 2, seconds: Math.max(1, seconds) };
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
