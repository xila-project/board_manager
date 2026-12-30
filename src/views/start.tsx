import { SIMULATED_CATALOG } from "../board/simulated/catalog.ts";
import { DeviceScreen } from "../components/device_screen.tsx";
import { Title } from "../components/title.tsx";
import { Unsupported } from "../components/unsupported.tsx";
import { english as text } from "../locales/english.ts";
import { addressOf, CONNECTION_ADDRESS, FIRMWARE_ADDRESS } from "../route.ts";
import { hasWebSerial } from "../web_serial.ts";

export function StartView() {
  return (
    <div className="two">
      <div className="stack">
        <Title>{text.start.title}</Title>
        <p className="lead">{text.start.introduction}</p>
        {hasWebSerial() ? (
          <>
            <div className="row">
              <a className="xila-action" href={FIRMWARE_ADDRESS}>
                {text.start.install}
              </a>
              <a
                className="xila-action"
                data-variant="second"
                href={CONNECTION_ADDRESS}
              >
                {text.start.connect}
              </a>
            </div>
            <a className="xila-go" href={addressOf("board")}>
              {text.start.explore}
            </a>
          </>
        ) : (
          <Unsupported />
        )}
        <p className="small">{text.start.limits}</p>
      </div>
      <figure>
        <DeviceScreen applications={SIMULATED_CATALOG} />
        <figcaption className="small">{text.start.screen}</figcaption>
      </figure>
    </div>
  );
}
