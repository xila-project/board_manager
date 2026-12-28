import { freeStorage } from "../board/board.ts";
import type { BoardState } from "../board/session.ts";
import { DeviceScreen } from "../components/device_screen.tsx";
import { Facts } from "../components/facts.tsx";
import { Title } from "../components/title.tsx";
import { formatDay, formatSize } from "../format.ts";
import { english as text } from "../locales/english.ts";

function Storage({ state }: { state: BoardState }) {
  const { storage } = state.description;
  const parts = [
    { name: text.board.applications, size: storage.applications, class: "" },
    { name: text.board.otherFiles, size: storage.other, class: "other" },
    {
      name: text.board.free,
      size: freeStorage(state.description),
      class: "free",
    },
  ];
  return (
    <>
      <div class="meter" aria-hidden="true">
        {parts.map((part) => (
          <span
            key={part.name}
            class={part.class}
            style={{ width: `${(part.size / storage.size) * 100}%` }}
          />
        ))}
      </div>
      <ul class="key">
        {parts.map((part) => (
          <li key={part.name}>
            <span class={part.class} aria-hidden="true" />
            {part.name} {formatSize(part.size)}
          </li>
        ))}
      </ul>
    </>
  );
}

export function BoardView({ state }: { state: BoardState }) {
  const { description, applications } = state;
  const { firmware } = description;
  return (
    <>
      <div class="two">
        <div class="stack">
          <Title>{description.name}</Title>
          <Facts
            rows={[
              [text.board.firmware, `Xila ${firmware.version}`],
              [text.board.built, formatDay(firmware.date)],
              [text.board.commit, firmware.commit],
              [text.board.chip, description.chip],
              [text.board.connection, text.connections[description.connection]],
            ]}
          />
        </div>
        <DeviceScreen applications={applications} />
      </div>
      <section class="stack">
        <h2>{text.board.storage(formatSize(freeStorage(description)))}</h2>
        <Storage state={state} />
      </section>
    </>
  );
}
