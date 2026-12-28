import { useEffect, useMemo, useState } from "preact/hooks";

import { readBoard, type BoardState } from "../board/session.ts";
import { SimulatedBoard } from "../board/simulated/simulated_board.ts";
import { BoardView } from "./board.tsx";

/** The views of the simulated board. A new visit starts a new board. */
export function Demonstration() {
  const board = useMemo(() => new SimulatedBoard(), []);
  const [state, setState] = useState<BoardState>();

  useEffect(() => {
    void readBoard(board).then(setState);
  }, [board]);

  return state === undefined ? null : <BoardView state={state} />;
}
