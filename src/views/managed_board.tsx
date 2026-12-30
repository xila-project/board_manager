import type { ReactNode } from "react";
import { useCallback } from "react";

import type { Board } from "../board/board.ts";
import { readApplications } from "../board/state.ts";
import { english as text } from "../locales/english.ts";
import type { View } from "../route.ts";
import { ApplicationsView } from "./applications.tsx";
import { BoardPart } from "./board_part.tsx";
import { SettingsView } from "./settings.tsx";

/** The applications or the settings of a board. */
export function ManagedBoard({
  board,
  view,
  isHidden = false,
  renderError,
}: {
  board: Board;
  view: Exclude<View, "board">;
  isHidden?: boolean;
  renderError?: (error: unknown) => ReactNode;
}) {
  const readList = useCallback(() => readApplications(board), [board]);
  const readSettings = useCallback(() => board.settings(), [board]);
  const properties = {
    title: text.views[view],
    isHidden,
    ...(renderError && { renderError }),
  };
  return view === "settings" ? (
    <BoardPart key={view} read={readSettings} {...properties}>
      {(state, open) => (
        <SettingsView state={state} board={board} open={open} />
      )}
    </BoardPart>
  ) : (
    <BoardPart key={view} read={readList} {...properties}>
      {(state, open, readAgain) => (
        <ApplicationsView
          state={state}
          board={board}
          open={open}
          onRead={readAgain}
        />
      )}
    </BoardPart>
  );
}
