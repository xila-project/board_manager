import type { ComponentChildren } from "preact";
import { useCallback, useEffect, useState } from "preact/hooks";

import {
  OperationDialog,
  type Operation,
} from "../components/operation_dialog.tsx";
import { Title } from "../components/title.tsx";
import { english as text } from "../locales/english.ts";
import type { Open } from "./operations.tsx";

const NOTICE_MILLISECONDS = 5000;

/**
 * Reads one part of a board, shows it, and does the operations of its view. The
 * part is read again after each operation, also after one that failed. `renderError` shows a failure of the
 * read.
 */
export function BoardPart<State>({
  title,
  read,
  renderError,
  children,
}: {
  title: string;
  read: () => Promise<State>;
  renderError?: (error: unknown) => ComponentChildren;
  children: (
    state: State,
    open: Open,
    readAgain: () => void,
  ) => ComponentChildren;
}) {
  const [state, setState] = useState<{ value: State } | { error: unknown }>();
  const [operation, setOperation] = useState<Operation>();
  const [notice, setNotice] = useState("");

  const readAgain = useCallback(
    () =>
      read().then(
        (value) => setState({ value }),
        (error: unknown) => setState({ error }),
      ),
    [read],
  );
  useEffect(() => void readAgain(), [readAgain]);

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
      document
        .querySelector<HTMLElement>(".title")
        ?.focus({ preventScroll: true });
  }, [operation, notice, state]);

  return (
    <>
      {state && "value" in state ? (
        children(state.value, setOperation, () => void readAgain())
      ) : (
        <div class="stack">
          <Title>{title}</Title>
          {state ? (
            <>
              {renderError?.(state.error)}
              <button
                type="button"
                class="button"
                onClick={() => {
                  setState(undefined);
                  void readAgain();
                }}
              >
                {text.again}
              </button>
            </>
          ) : (
            <p role="status">{text.reading}</p>
          )}
        </div>
      )}
      {operation && (
        <OperationDialog
          key={operation.question}
          operation={operation}
          onDone={() => {
            setNotice(operation.done);
            void readAgain();
          }}
          onClose={(hasFailed) => {
            setOperation(undefined);
            // An operation that failed possibly changed the board.
            if (hasFailed) void readAgain();
          }}
        />
      )}
      <div class="notice" role="status">
        {notice && <p>{notice}</p>}
      </div>
    </>
  );
}
