import { start } from "./application.tsx";
import { embed } from "./embedding.ts";
import type { Mode } from "./environment.ts";
import { ConnectionView } from "./views/connection.tsx";
import { FirmwareView } from "./views/firmware.tsx";

export function open(mode: Mode): void {
  if (mode === "embedded") embed();
  start(mode, { Firmware: FirmwareView, Connection: ConnectionView });
}
