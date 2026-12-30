import { SIMULATED_CATALOG } from "../board/simulated/catalog.ts";
import { DeviceScreen } from "../components/device_screen.tsx";
import { Title } from "../components/title.tsx";
import { Unsupported } from "../components/unsupported.tsx";
import { english as text } from "../locales/english.ts";
import { addressOf, CONNECTION_ADDRESS, FIRMWARE_ADDRESS } from "../route.ts";
import { hasWebSerial } from "../web_serial.ts";

export function StartView() {
  return (
    <div class="two">
      <div class="stack">
        <Title>{text.start.title}</Title>
        <p class="lead">{text.start.introduction}</p>
        {hasWebSerial() ? (
          <div class="row">
            <a class="button" href={FIRMWARE_ADDRESS}>
              {text.start.install}
            </a>
            <a class="button secondary" href={CONNECTION_ADDRESS}>
              {text.start.connect}
            </a>
            <a class="button secondary" href={addressOf("board")}>
              {text.start.explore}
            </a>
          </div>
        ) : (
          <Unsupported />
        )}
        <p class="small dim">{text.start.limits}</p>
      </div>
      <figure>
        <DeviceScreen applications={SIMULATED_CATALOG} />
        <figcaption class="small dim">{text.start.screen}</figcaption>
      </figure>
    </div>
  );
}
