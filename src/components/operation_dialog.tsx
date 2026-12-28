import type { ComponentChildren } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";

import { BoardError } from "../board/board.ts";
import { english as text } from "../locales/english.ts";
import { holdView } from "../route.ts";

/** An action on a board, with the texts that a person reads before it starts. */
export interface Operation {
  /** The question, as the title of the window. */
  readonly question: string;
  /** The title while the operation runs. */
  readonly title: string;
  /** What the action changes, what stays and the duration. */
  readonly content: ComponentChildren;
  /** The name of the action, on the button that starts it. */
  readonly action: string;
  readonly dangerous?: boolean;
  /** The name of each step, in the order of the steps. */
  readonly steps: Readonly<Record<string, string>>;
  /** The text below the steps. */
  readonly note: string;
  /** The text after the operation. */
  readonly done: string;
  run(progress: (step: string, completed: number) => void): Promise<void>;
}

type State =
  | { readonly name: "question" }
  | { readonly name: "work"; readonly step: number; readonly completed: number }
  | { readonly name: "failure"; readonly message: string };

function messageOf(error: unknown): string {
  return error instanceof BoardError
    ? text.errors[error.kind]
    : text.errors.unknown;
}

function Steps({
  operation: { title, steps, note },
  step,
  completed,
}: {
  operation: Operation;
  step: number;
  completed: number;
}) {
  const names = Object.values(steps);
  return (
    <>
      <progress
        max={1}
        value={(step + completed) / names.length}
        aria-label={title}
      />
      <ol class="steps">
        {names.map((name, index) => (
          <li
            key={name}
            class={index < step ? "done" : ""}
            aria-current={index === step ? "step" : undefined}
          >
            <span aria-hidden="true">{index < step ? "✓" : ""}</span>
            {name}
          </li>
        ))}
      </ol>
      <p class="small dim">{note}</p>
    </>
  );
}

/**
 * Asks before an operation, shows its steps and shows its failure. Escape does
 * not close the dialog while the operation runs.
 */
export function OperationDialog({
  operation,
  onDone,
  onClose,
}: {
  operation: Operation;
  onDone: () => void;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const running = useRef(false);
  const [state, setState] = useState<State>({ name: "question" });

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  const start = async () => {
    const steps = Object.keys(operation.steps);
    setState({ name: "work", step: 0, completed: 0 });
    // The button that had the focus does not exist during the operation.
    dialog.current?.focus();
    running.current = true;
    const release = holdView();
    try {
      await operation.run((step, completed) =>
        setState({ name: "work", step: steps.indexOf(step), completed }),
      );
      running.current = false;
      onDone();
      dialog.current?.close();
    } catch (error) {
      running.current = false;
      setState({ name: "failure", message: messageOf(error) });
    } finally {
      release();
    }
  };

  return (
    <dialog
      ref={dialog}
      tabIndex={-1}
      aria-labelledby="operation-title"
      aria-describedby="operation-content"
      closedby={state.name === "work" ? "none" : "closerequest"}
      onClose={() => {
        // A browser without closedby closes the dialog on a second Escape.
        if (running.current) dialog.current?.showModal();
        else onClose();
      }}
    >
      {/* Only the name of the step: a percentage would interrupt all the time. */}
      <p class="visually-hidden" role="status">
        {state.name === "work" && Object.values(operation.steps)[state.step]}
      </p>
      <div class="stack">
        <h2 id="operation-title">
          {state.name === "question" ? operation.question : operation.title}
        </h2>
        {state.name === "work" ? (
          <Steps
            operation={operation}
            step={state.step}
            completed={state.completed}
          />
        ) : (
          <>
            {state.name === "failure" ? (
              <p class="error" role="alert">
                {state.message}
              </p>
            ) : (
              <div id="operation-content" class="stack">
                {operation.content}
              </div>
            )}
            <div class="row">
              <button
                type="button"
                class="button secondary"
                onClick={() => dialog.current?.close()}
              >
                {state.name === "failure" ? text.close : text.cancel}
              </button>
              {state.name === "question" && (
                <button
                  type="button"
                  class={operation.dangerous ? "button danger" : "button"}
                  onClick={() => void start()}
                >
                  {operation.action}
                </button>
              )}
            </div>
          </>
        )}
      </div>
    </dialog>
  );
}
