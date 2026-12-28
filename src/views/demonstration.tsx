import { useCallback, useEffect, useMemo, useState } from "preact/hooks";

import { readBoard, type BoardState } from "../board/session.ts";
import { SimulatedBoard } from "../board/simulated/simulated_board.ts";
import {
  OperationDialog,
  type Operation,
} from "../components/operation_dialog.tsx";
import type { View } from "../route.ts";
import { ApplicationsView } from "./applications.tsx";
import { BoardView } from "./board.tsx";
import type { ViewProperties } from "./operations.tsx";
import { SettingsView } from "./settings.tsx";

const NOTICE_MILLISECONDS = 5000;
const CONTENT: Record<
  View,
  (properties: ViewProperties) => preact.JSX.Element
> = {
  board: BoardView,
  applications: ApplicationsView,
  settings: SettingsView,
};

/** The views of the simulated board. A new visit starts a new board. */
export function Demonstration({ view }: { view: View }) {
  const board = useMemo(() => new SimulatedBoard(), []);
  const [state, setState] = useState<BoardState>();
  const [operation, setOperation] = useState<Operation>();
  const [notice, setNotice] = useState("");

  const read = useCallback(
    async () => setState(await readBoard(board)),
    [board],
  );
  useEffect(() => void read(), [read]);

  useEffect(() => {
    if (notice === "") return undefined;
    const timer = setTimeout(() => setNotice(""), NOTICE_MILLISECONDS);
    return () => clearTimeout(timer);
  }, [notice]);

  // The new state of the board possibly removes the button that opened the dialog.
  useEffect(() => {
    if (
      operation === undefined &&
      notice !== "" &&
      document.activeElement === document.body
    )
      document.querySelector("h1")?.focus({ preventScroll: true });
  }, [operation, notice, state]);

  if (state === undefined) return null;
  const Content = CONTENT[view];
  return (
    <>
      <Content board={board} state={state} open={setOperation} />
      {operation && (
        <OperationDialog
          operation={operation}
          onDone={() => {
            setNotice(operation.done);
            void read();
          }}
          onClose={() => setOperation(undefined)}
        />
      )}
      <div class="notice" role="status">
        {notice && <p>{notice}</p>}
      </div>
    </>
  );
}
