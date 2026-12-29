import { freeStorage, type BoardDescription } from "../board/board.ts";
import type { SimulatedBoard } from "../board/simulated/simulated_board.ts";
import { availableUpdates, type ApplicationsState } from "../board/state.ts";
import { ApplicationIcon } from "../components/application_icon.tsx";
import { DeviceScreen } from "../components/device_screen.tsx";
import { Facts } from "../components/facts.tsx";
import { Title } from "../components/title.tsx";
import { formatDay, formatSize } from "../format.ts";
import { english as text } from "../locales/english.ts";
import { addressOf } from "../route.ts";
import { installation, restart, type Open } from "./operations.tsx";

function Storage({ description }: { description: BoardDescription }) {
  const { storage } = description;
  const parts = [
    { name: text.board.applications, size: storage.applications, class: "" },
    { name: text.board.otherFiles, size: storage.other, class: "other" },
    {
      name: text.board.free,
      size: freeStorage(description),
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

export function BoardView({
  state,
  board,
  open,
}: {
  board: SimulatedBoard;
  state: ApplicationsState;
  open: Open;
}) {
  const { description } = board;
  const { applications } = state;
  const { firmware } = description;
  const updates = availableUpdates(state);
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
          <button
            type="button"
            class="button secondary"
            onClick={() => open(restart(board, description))}
          >
            {text.restart.action}
          </button>
        </div>
        <DeviceScreen applications={applications} />
      </div>
      <section class="stack">
        <h2>{text.board.storage(formatSize(freeStorage(description)))}</h2>
        <Storage description={description} />
      </section>
      <section class="stack">
        <h2>{text.board.updates(updates.length)}</h2>
        {updates.length > 0 && (
          <ul class="list">
            {updates.map(({ installed, entry }) => (
              <li key={entry.name}>
                <ApplicationIcon icon={entry.icon} />
                <div>
                  <h3>{entry.displayName}</h3>
                  <p class="mono dim">
                    {text.applications.change(
                      installed.version ?? "",
                      entry.version,
                    )}
                  </p>
                </div>
                <button
                  type="button"
                  class="button secondary short"
                  aria-label={text.update.name(entry.displayName)}
                  onClick={() =>
                    open(installation(board, open, entry, installed))
                  }
                >
                  {text.update.action}
                </button>
              </li>
            ))}
          </ul>
        )}
        <a class="button secondary" href={addressOf("applications")}>
          {text.board.manage}
        </a>
      </section>
    </>
  );
}
