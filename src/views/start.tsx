import { SIMULATED_CATALOG } from "../board/simulated/catalog.ts";
import { DeviceScreen } from "../components/device_screen.tsx";
import { Title } from "../components/title.tsx";
import { WEBSITE } from "../environment.ts";
import { english as text } from "../locales/english.ts";
import { addressOf } from "../route.ts";

export function StartView() {
  return (
    <div class="two">
      <div class="stack">
        <Title>{text.start.title}</Title>
        <p class="lead">{text.start.demonstration}</p>
        <a class="button" href={addressOf("board")}>
          {text.start.explore}
        </a>
        <p class="small dim">{text.start.development}</p>
        <a class="button secondary" href={`${WEBSITE}/board-flasher/`}>
          {text.start.flasher}
        </a>
      </div>
      <figure>
        <DeviceScreen applications={SIMULATED_CATALOG} />
        <figcaption class="small dim">{text.start.screen}</figcaption>
      </figure>
    </div>
  );
}
