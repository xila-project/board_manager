import type { ComponentChildren } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";

import { showInView } from "../embedding.ts";
import { english as text } from "../locales/english.ts";
import { holdView } from "../route.ts";
import { Log } from "./log.tsx";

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
  /** The text that the user types before the action starts. */
  readonly confirmation?: string;
  /** A fact that the page cannot check. The user confirms it before the action starts. */
  readonly condition?: string;
  /** The name of each step, in the order of the steps. */
  readonly steps: Readonly<Record<string, string>>;
  /** The text below the steps. */
  readonly note: string;
  /** The text after the operation. */
  readonly done: string;
  /**
   * Does the action, in the other way if a failure offered it and the user
   * selected it. A result is a step that only the user can do. `log` adds a line
   * for a report of a problem.
   */
  run(
    progress: (step: string, completed?: number) => void,
    isOtherWay: boolean,
    log: (line: string) => void,
  ): Promise<UserStep | undefined>;
}

/** An action of the user in the middle of an operation, which then runs again. */
export interface UserStep {
  readonly message: ComponentChildren;
  readonly action: string;
  /** As the condition of an operation, when only the operation shows its need. */
  readonly condition?: string;
}

/** A failure with its texts for the user. */
export class OperationError extends Error {
  /** The text of a library, for a report of the problem. */
  readonly detail: string | undefined;
  /** What the user can do, if the same operation cannot succeed. */
  readonly alternative: Alternative | undefined;
  /** Another way to do the same operation. */
  readonly otherWay: OtherWay | undefined;
  /** The page does not offer to try the same operation again. */
  readonly isFinal: boolean;
  /** What the board wrote, for the log. */
  readonly report: string;

  constructor(
    message: string,
    {
      detail,
      alternative,
      otherWay,
      isFinal = false,
      report = "",
    }: {
      detail?: string | undefined;
      alternative?: Alternative | undefined;
      otherWay?: OtherWay | undefined;
      isFinal?: boolean;
      report?: string;
    } = {},
  ) {
    super(message);
    this.name = "OperationError";
    this.detail = detail;
    this.alternative = alternative;
    this.otherWay = otherWay;
    this.isFinal = isFinal;
    this.report = report;
  }
}

export interface OtherWay {
  readonly action: string;
  /** What is different, if the page asks its question again before this way. */
  readonly note: string;
}

/** Another operation. It asks its own question before it starts. */
export interface Alternative {
  /** Why, and what it changes. */
  readonly message: string;
  readonly action: string;
  readonly dangerous: boolean;
  open(): void;
}

type State =
  | { readonly name: "question" }
  | {
      readonly name: "work";
      readonly step: number;
      readonly completed: number | undefined;
    }
  | ({ readonly name: "user" } & UserStep)
  | ({ readonly name: "failure" } & Failure);

type Failure = Pick<
  OperationError,
  "message" | "detail" | "alternative" | "otherWay" | "isFinal"
>;

function Steps({
  operation: { title, steps, note },
  step,
  completed,
}: {
  operation: Operation;
  step: number;
  /** Without it, a bar would stand still. */
  completed: number | undefined;
}) {
  const names = Object.values(steps);
  return (
    <>
      {completed !== undefined && (
        <progress
          max={1}
          value={(step + completed) / names.length}
          aria-label={title}
        />
      )}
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

function Confirmation({
  value,
  onChange,
}: {
  value: string;
  onChange: (correct: boolean) => void;
}) {
  return (
    <div class="field">
      <label for="confirmation">{text.confirmation(value)}</label>
      <input
        id="confirmation"
        autocomplete="off"
        spellcheck={false}
        onInput={({ currentTarget }) =>
          onChange(
            currentTarget.value.trim().toLowerCase() === value.toLowerCase(),
          )
        }
      />
    </div>
  );
}

function Condition({
  value,
  onChange,
}: {
  value: string;
  onChange: (correct: boolean) => void;
}) {
  return (
    <label class="condition">
      <input
        type="checkbox"
        onChange={({ currentTarget }) => onChange(currentTarget.checked)}
      />
      <span>{value}</span>
    </label>
  );
}

/** Asks before the page closes: an interrupted write can leave a board that does not start. */
const keepOpen = (event: BeforeUnloadEvent) => event.preventDefault();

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
  onClose: (hasFailed: boolean) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const running = useRef(false);
  const [state, setState] = useState<State>({ name: "question" });
  const [lines, setLines] = useState<readonly string[]>([]);
  const afterwards = useRef<() => void>(undefined);
  const [named, setNamed] = useState(false);
  const [accepted, setAccepted] = useState(false);
  /** The other way of an earlier failure. It stays until the window closes. */
  const [chosenWay, setChosenWay] = useState<OtherWay>();
  const { confirmation, condition } =
    state.name === "question"
      ? operation
      : { confirmation: undefined, ...(state.name === "user" ? state : {}) };
  const confirmed =
    (named || confirmation === undefined) &&
    (accepted || condition === undefined);

  /** The check box would have the focus, and a small screen shows it first. */
  const showStart = () => {
    dialog.current?.focus();
    dialog.current?.scrollTo(0, 0);
  };

  useEffect(() => {
    showInView(() => {
      dialog.current?.showModal();
      showStart();
    });
  }, []);

  const start = async (way = chosenWay) => {
    const steps = Object.keys(operation.steps);
    setState({ name: "work", step: 0, completed: 0 });
    // The button that had the focus does not exist during the operation.
    dialog.current?.focus();
    running.current = true;
    const release = holdView();
    addEventListener("beforeunload", keepOpen);
    try {
      const next = await operation.run(
        (step, completed) =>
          setState({ name: "work", step: steps.indexOf(step), completed }),
        way !== undefined,
        (line) => setLines((lines) => [...lines, line]),
      );
      running.current = false;
      if (next !== undefined) {
        setAccepted(false);
        setState({ name: "user", ...next });
        showStart();
        return;
      }
      onDone();
      dialog.current?.close();
    } catch (error) {
      running.current = false;
      const { message, detail, alternative, otherWay, isFinal, report } =
        error instanceof OperationError
          ? error
          : new OperationError(text.errors.unknown);
      if (report) setLines((lines) => [...lines, report]);
      setState({
        name: "failure",
        ...{ message, detail, alternative, otherWay, isFinal },
      });
    } finally {
      release();
      removeEventListener("beforeunload", keepOpen);
    }
  };

  const startAgain = (way = chosenWay) => {
    setChosenWay(way);
    if (operation.condition === undefined) return void start(way);
    // The user can connect another board now.
    setAccepted(false);
    setState({ name: "question" });
    showStart();
  };

  const { alternative, otherWay } =
    state.name === "failure"
      ? state
      : { alternative: undefined, otherWay: undefined };
  const { action, dangerous } = alternative ?? {
    action: {
      question: operation.action,
      work: undefined,
      user: state.name === "user" ? state.action : undefined,
      failure: text.again,
    }[state.name],
    dangerous: operation.dangerous,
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
        else {
          onClose(state.name === "failure");
          afterwards.current?.();
        }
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
          <form
            class="stack"
            onSubmit={(event) => {
              event.preventDefault();
              if (alternative) {
                afterwards.current = () => alternative.open();
                dialog.current?.close();
              } else if (state.name === "failure") startAgain();
              else if (confirmed) void start();
            }}
          >
            {state.name === "failure" && (
              <div class="stack" role="alert">
                <p class="error">{state.message}</p>
                {state.detail && <p class="mono dim detail">{state.detail}</p>}
                {alternative && <p>{alternative.message}</p>}
              </div>
            )}
            {state.name === "user" && (
              <div class="stack" role="alert">
                {state.message}
              </div>
            )}
            {state.name === "question" && (
              <div id="operation-content" class="stack">
                {operation.content}
                {chosenWay && <p>{chosenWay.note}</p>}
              </div>
            )}
            {condition && (
              <Condition value={condition} onChange={setAccepted} />
            )}
            {confirmation && (
              <Confirmation value={confirmation} onChange={setNamed} />
            )}
            <div class="row">
              <button
                type="button"
                class="button secondary"
                onClick={() => dialog.current?.close()}
              >
                {state.name === "failure" ? text.close : text.cancel}
              </button>
              {otherWay && (
                <button
                  type="button"
                  class="button secondary"
                  onClick={() => startAgain(otherWay)}
                >
                  {otherWay.action}
                </button>
              )}
              {!(state.name === "failure" && state.isFinal && !alternative) && (
                <button
                  type="submit"
                  class={dangerous ? "button danger" : "button"}
                  disabled={!confirmed}
                >
                  {action}
                </button>
              )}
            </div>
          </form>
        )}
        <Log lines={lines} />
      </div>
    </dialog>
  );
}
