import {
  ProportionalBar,
  ProportionalBarLegend,
} from "xila-web-interface/parts/proportional_bar";
import { Button } from "xila-web-interface/ui/button";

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
    {
      name: text.board.applications,
      share: storage.applications,
      tone: "signal",
    },
    { name: text.board.otherFiles, share: storage.other, tone: "strong" },
    { name: text.board.free, share: freeStorage(description), tone: "free" },
  ] as const;
  return (
    <>
      <ProportionalBar parts={parts} />
      <ProportionalBarLegend
        entries={parts.map((part) => ({
          ...part,
          value: formatSize(part.share),
        }))}
      />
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
      <div className="two">
        <div className="stack">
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
          <Button variant="outline" onClick={() => open(restart(board))}>
            {text.restart.action}
          </Button>
        </div>
        <DeviceScreen applications={applications} />
      </div>
      <section className="part stack">
        <h2>{text.board.storage(formatSize(freeStorage(description)))}</h2>
        <Storage description={description} />
      </section>
      <section className="part stack">
        <h2>{text.board.updates(updates.length)}</h2>
        {updates.length > 0 && (
          <ul className="list">
            {updates.map(({ installed, entry }) => (
              <li key={entry.name}>
                <ApplicationIcon icon={entry.icon} />
                <div>
                  <h3>{entry.displayName}</h3>
                  <p className="mono dim">
                    {text.applications.change(
                      installed.version ?? "",
                      entry.version,
                    )}
                  </p>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  aria-label={text.update.name(entry.displayName)}
                  onClick={() =>
                    open(installation(board, open, entry, installed))
                  }
                >
                  {text.update.action}
                </Button>
              </li>
            ))}
          </ul>
        )}
        <a className="xila-go" href={addressOf("applications")}>
          {text.board.manage}
        </a>
      </section>
    </>
  );
}
