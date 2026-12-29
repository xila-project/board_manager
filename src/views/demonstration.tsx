import { useCallback, useMemo } from "preact/hooks";

import { SimulatedBoard } from "../board/simulated/simulated_board.ts";
import { readApplications } from "../board/state.ts";
import { english as text } from "../locales/english.ts";
import type { View } from "../route.ts";
import { ApplicationsView } from "./applications.tsx";
import { BoardView } from "./board.tsx";
import { BoardPart } from "./board_part.tsx";
import { SettingsView } from "./settings.tsx";

/** The views of the simulated board. A new visit starts a new board. */
export function Demonstration({ view }: { view: View }) {
  const board = useMemo(() => new SimulatedBoard(), []);
  const read = useCallback(() => readApplications(board), [board]);
  const readSettings = useCallback(() => board.settings(), [board]);
  const title = text.views[view];
  if (view === "settings")
    return (
      <BoardPart key={view} title={title} read={readSettings}>
        {(state, open) => (
          <SettingsView state={state} board={board} open={open} />
        )}
      </BoardPart>
    );
  return (
    <BoardPart key={view} title={title} read={read}>
      {(state, open, readAgain) =>
        view === "board" ? (
          <BoardView state={state} board={board} open={open} />
        ) : (
          <ApplicationsView
            state={state}
            board={board}
            open={open}
            onRead={readAgain}
          />
        )
      }
    </BoardPart>
  );
}
