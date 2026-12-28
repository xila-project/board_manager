import { loadConsole } from "#console_module";

import { start } from "./application.tsx";
import { connectionView } from "./views/connection.tsx";
import { FirmwareView } from "./views/firmware.tsx";

start("complete", {
  Firmware: FirmwareView,
  ...(loadConsole && { Connection: connectionView(loadConsole) }),
});
