import { SIMULATED_CATALOG } from "../board/simulated/catalog.ts";
import { DeviceScreen } from "../components/device_screen.tsx";
import { Title } from "../components/title.tsx";
import { english as text } from "../locales/english.ts";
import { addressOf, CONNECTION_ADDRESS, FIRMWARE_ADDRESS } from "../route.ts";

export function StartView({ canConnect }: { canConnect: boolean }) {
  return (
    <div class="two">
      <div class="stack">
        <Title>{text.start.title}</Title>
        <p class="lead">{text.start.introduction}</p>
        <div class="row">
          <a class="button" href={FIRMWARE_ADDRESS}>
            {text.start.install}
          </a>
          {canConnect && (
            <a class="button secondary" href={CONNECTION_ADDRESS}>
              {text.start.connect}
            </a>
          )}
          <a class="button secondary" href={addressOf("board")}>
            {text.start.explore}
          </a>
        </div>
        <p class="small dim">
          {canConnect ? text.start.limitsWithSession : text.start.limits}
        </p>
      </div>
      <figure>
        <DeviceScreen applications={SIMULATED_CATALOG} />
        <figcaption class="small dim">{text.start.screen}</figcaption>
      </figure>
    </div>
  );
}
