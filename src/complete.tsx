import { start } from "./application.tsx";
import { ConnectionView } from "./views/connection.tsx";
import { FirmwareView } from "./views/firmware.tsx";

start("complete", { Firmware: FirmwareView, Connection: ConnectionView });
