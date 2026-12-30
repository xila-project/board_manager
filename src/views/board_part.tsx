import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Button } from "xila-web-interface/ui/button";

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
 * part is read again after each operation, also after one that failed.
 * `renderError` shows a failure of the read.
 */
export function BoardPart<State>({
  title,
  read,
  isHidden = false,
  renderError,
  children,
}: {
  title: string;
  /** The windows are not in the view, so it does not hide them. */
  isHidden?: boolean;
  read: () => Promise<State>;
  renderError?: (error: unknown) => ReactNode;
  children: (state: State, open: Open, readAgain: () => void) => ReactNode;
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
        <div className="stack">
          <Title>{title}</Title>
          {state ? (
            <>
              {renderError?.(state.error)}
              <Button
                onClick={() => {
                  setState(undefined);
                  void readAgain();
                }}
              >
                {text.again}
              </Button>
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
          isHidden={isHidden}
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
      <div className="notice" role="status">
        {notice && <p>{notice}</p>}
      </div>
    </>
  );
}
