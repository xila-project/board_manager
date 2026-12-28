import { start } from "./application.tsx";
import { FirmwareView } from "./views/firmware.tsx";

start("complete", { Firmware: FirmwareView });
