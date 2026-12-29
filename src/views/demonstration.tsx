import { useCallback, useMemo } from "preact/hooks";

import { SimulatedBoard } from "../board/simulated/simulated_board.ts";
import { readApplications } from "../board/state.ts";
import { english as text } from "../locales/english.ts";
import type { View } from "../route.ts";
import { BoardView } from "./board.tsx";
import { BoardPart } from "./board_part.tsx";
import { ManagedBoard } from "./managed_board.tsx";

/** The views of the simulated board. A new visit starts a new board. */
export function Demonstration({ view }: { view: View }) {
  const board = useMemo(() => new SimulatedBoard(), []);
  const read = useCallback(() => readApplications(board), [board]);
  if (view !== "board") return <ManagedBoard board={board} view={view} />;
  return (
    <BoardPart title={text.views.board} read={read}>
      {(state, open) => <BoardView state={state} board={board} open={open} />}
    </BoardPart>
  );
}
