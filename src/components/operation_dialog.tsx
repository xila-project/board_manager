import { useEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "xila-web-interface/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "xila-web-interface/ui/dialog";
import { Input } from "xila-web-interface/ui/input";
import { Progress } from "xila-web-interface/ui/progress";

import { showInView } from "../embedding.ts";
import { english as text } from "../locales/english.ts";
import { holdView } from "../route.ts";
import { Failure } from "./failure.tsx";
import { CheckField, Labelled } from "./field.tsx";
import { Log } from "./log.tsx";

/** An action on a board, with the texts that a person reads before it starts. */
export interface Operation {
  /** The question, as the title of the window. */
  readonly question: string;
  /** The title while the operation runs. */
  readonly title: string;
  /** What the action changes, what stays and the duration. */
  readonly content: ReactNode;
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
  readonly message: ReactNode;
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
  | ({ readonly name: "failure" } & FailureTexts);

type FailureTexts = Pick<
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
      {names.length > 0 && completed !== undefined && (
        <Progress
          value={((step + completed) / names.length) * 100}
          aria-label={title}
        />
      )}
      <ol className="steps">
        {names.map((name, index) => (
          <li key={name} aria-current={index === step ? "step" : undefined}>
            <span aria-hidden="true">
              {index < step && "✓"}
              {index === step && <span className="xila-square" />}
            </span>
            {name}
          </li>
        ))}
      </ol>
      <p className="small">{note}</p>
    </>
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
  isHidden = false,
  onDone,
  onClose,
}: {
  operation: Operation;
  /**
   * The view of the window is hidden. A question then closes. An operation that
   * runs stays, and shows its state again with the view.
   */
  isHidden?: boolean;
  onDone: () => void;
  onClose: (hasFailed: boolean) => void;
}) {
  const dialog = useRef<HTMLDivElement>(null);
  const [isVisible, setVisible] = useState(false);
  const [state, setState] = useState<State>({ name: "question" });
  const [lines, setLines] = useState<readonly string[]>([]);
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

  useEffect(() => showInView(() => setVisible(true)), []);
  useEffect(() => {
    if (isHidden && state.name !== "work") onClose(state.name === "failure");
  }, [isHidden]);

  /** The button that had the focus is not in the window any more. */
  const showStart = () => {
    dialog.current?.focus();
    dialog.current?.scrollTo(0, 0);
  };

  const start = async (way = chosenWay) => {
    const steps = Object.keys(operation.steps);
    setState({ name: "work", step: 0, completed: 0 });
    showStart();
    const release = holdView();
    addEventListener("beforeunload", keepOpen);
    try {
      const next = await operation.run(
        (step, completed) =>
          setState({ name: "work", step: steps.indexOf(step), completed }),
        way !== undefined,
        (line) => setLines((lines) => [...lines, line]),
      );
      if (next === undefined) {
        onDone();
        onClose(false);
        return;
      }
      setAccepted(false);
      setState({ name: "user", ...next });
      showStart();
    } catch (error) {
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
    <Dialog
      open={isVisible && !isHidden}
      disablePointerDismissal
      onOpenChange={() => {
        // Escape does not hide an operation that runs.
        if (state.name !== "work") onClose(state.name === "failure");
      }}
    >
      {/* The check box would have the focus, and a small screen shows it first. */}
      <DialogContent
        ref={dialog}
        className="operation"
        showCloseButton={false}
        initialFocus={dialog}
      >
        {/* Only the name of the step: a percentage would interrupt all the time. */}
        <p className="xila-hidden" role="status">
          {state.name === "work" && Object.values(operation.steps)[state.step]}
        </p>
        <DialogHeader>
          <DialogTitle>
            {state.name === "question" ? operation.question : operation.title}
          </DialogTitle>
        </DialogHeader>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (alternative) {
              onClose(true);
              alternative.open();
            } else if (state.name === "failure") startAgain();
            else if (confirmed) void start();
          }}
        >
          <div className="stack content">
            {state.name === "work" && (
              <Steps
                operation={operation}
                step={state.step}
                completed={state.completed}
              />
            )}
            {state.name === "failure" && (
              <Failure message={state.message} detail={state.detail}>
                {alternative && <p>{alternative.message}</p>}
              </Failure>
            )}
            {state.name === "user" && (
              <div className="stack" role="alert">
                {state.message}
              </div>
            )}
            {state.name === "question" && (
              <DialogDescription render={<div />} className="stack">
                {operation.content}
                {chosenWay && <p>{chosenWay.note}</p>}
              </DialogDescription>
            )}
            {condition && (
              <CheckField label={condition} onChange={setAccepted} />
            )}
            {confirmation && (
              <Labelled
                id="confirmation"
                label={text.confirmation(confirmation)}
              >
                <Input
                  id="confirmation"
                  autoComplete="off"
                  spellCheck={false}
                  onChange={({ currentTarget: { value } }) =>
                    setNamed(
                      value.trim().toLowerCase() === confirmation.toLowerCase(),
                    )
                  }
                />
              </Labelled>
            )}
            <Log lines={lines} />
          </div>
          {state.name !== "work" && (
            <DialogFooter>
              <DialogClose render={<Button size="lg" variant="outline" />}>
                {state.name === "failure" ? text.close : text.cancel}
              </DialogClose>
              {otherWay && (
                <Button
                  size="lg"
                  variant="outline"
                  onClick={() => startAgain(otherWay)}
                >
                  {otherWay.action}
                </Button>
              )}
              {!(state.name === "failure" && state.isFinal && !alternative) && (
                <Button
                  type="submit"
                  size="lg"
                  variant={dangerous ? "destructive" : "default"}
                  disabled={!confirmed}
                >
                  {action}
                </Button>
              )}
            </DialogFooter>
          )}
        </form>
      </DialogContent>
    </Dialog>
  );
}
