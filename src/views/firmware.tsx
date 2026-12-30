import { loadConsole } from "#console_module";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Button } from "xila-web-interface/ui/button";
import { RadioGroup, RadioGroupItem } from "xila-web-interface/ui/radio-group";

import { Facts } from "../components/facts.tsx";
import { Log } from "../components/log.tsx";
import {
  OperationDialog,
  OperationError,
  type Operation,
} from "../components/operation_dialog.tsx";
import { focusTitle, Title } from "../components/title.tsx";
import { Unsupported } from "../components/unsupported.tsx";
import { reportResult } from "../embedding.ts";
import { WEBSITE } from "../environment.ts";
import {
  BOARDS,
  USUAL_BRIDGES,
  type SupportedBoard,
} from "../firmware/boards.ts";
import {
  downloadSize,
  expectedTable,
  manifestAddress,
  readTag,
  RELEASE,
  type Variant,
} from "../firmware/release.ts";
import { formatDay, formatSize } from "../format.ts";
import { english, GUIDE, type Note } from "../locales/english.ts";
import {
  addressOfBoard,
  CONNECTION_ADDRESS,
  type FirmwareRoute,
} from "../route.ts";
import {
  INSTALLATION_STEPS,
  InstallationError,
  Installer,
  type InstallationStep,
} from "../serial/installer.ts";
import { createStorageCheck } from "../serial/storage_format.ts";
import { hasWebSerial, isComputer } from "../web_serial.ts";

const text = english.firmware;
const BUILD = readTag(RELEASE.tag);
const REPOSITORY = `https://github.com/${RELEASE.repository}`;

/**
 * Compares the storage of a board with the release. Missing for a release that
 * does not name its storage format, and for a board that cannot answer.
 */
function storageCheckOf({ identifier, withoutConsole }: SupportedBoard) {
  if (RELEASE.storageFormat === undefined || withoutConsole) return undefined;
  return createStorageCheck(
    loadConsole,
    RELEASE.storageFormat,
    RELEASE.updates[identifier]?.flashLayout,
  );
}

/** The texts of an installation or an update that depend on the board. */
function wordsOf(
  { screen, storageSince, storageMoved }: SupportedBoard,
  variant: Variant,
): { purpose: string; written: string; next: string } {
  const { install, update } = text;
  if (variant === "install")
    return {
      ...install,
      next: screen ? install.next : install.nextWithoutScreen,
    };
  if (!storageMoved || storageSince === undefined) return update;
  const day = formatDay(storageSince);
  const { purpose, written, next } = update.moved;
  return { purpose: purpose(day), written: written(day), next };
}

function errorOf(
  error: unknown,
  board: SupportedBoard,
  variant: Variant,
  allPorts: boolean,
  onInstall: () => void,
) {
  if (!(error instanceof InstallationError)) return error;
  const refusal = text.update.refusals[error.kind];
  if (refusal)
    return new OperationError(`${refusal.cause} ${text.unwritten}`, {
      alternative: {
        message: [
          refusal.wayOut,
          text.update.erase,
          text.update.copy[board.identifier],
        ].join(" "),
        action: text.install.action,
        dangerous: true,
        open: onInstall,
      },
    });
  const cause = text.errors[error.kind] ?? text.errors.unknown;
  const words = wordsOf(board, variant);
  const effect = error.written ? words.written : text.unwritten;
  if (error.kind !== "no-port-chosen")
    return new OperationError(`${cause} ${effect}`, { detail: error.message });
  return allPorts
    ? new OperationError(`${cause} ${effect}`)
    : new OperationError(`${cause} ${text.allPorts.reason} ${effect}`, {
        otherWay: text.allPorts,
      });
}

/** When an update is wrong for the board. The page cannot see this. */
function StorageQuestion({
  since,
  board: { screen, storageMoved },
}: {
  since: string;
  board: SupportedBoard;
}) {
  const { refusal, reason, moved, date, dateWithoutScreen, otherWays } =
    text.update;
  const day = formatDay(since);
  return (
    <>
      <p>{refusal(day)}</p>
      <p>{storageMoved ? moved.reason : reason}</p>
      <p>{screen ? date : dateWithoutScreen(RELEASE.tag)}</p>
      <p>{otherWays}</p>
    </>
  );
}

/** The installation or the update of the firmware of a board. */
function writing(
  board: SupportedBoard,
  variant: Variant,
  onChange: (written: Written | undefined) => void,
  onInstall: () => void,
): Operation & { leave(): void } {
  const words = text[variant];
  const isUpdate = variant === "update";
  const storage = isUpdate ? storageCheckOf(board) : undefined;
  const { storageSince } = board;
  /** The question about the build date, if the board needs it. */
  const storageQuestion = storageSince && {
    message: <StorageQuestion since={storageSince} board={board} />,
    condition: text.update.condition(formatDay(storageSince)),
  };
  const table = isUpdate ? expectedTable(board) : undefined;
  const hasNoTable = isUpdate && !table;
  const asksFirst = isUpdate && !storage && storageQuestion;
  const installer = new Installer(
    manifestAddress(board, variant),
    downloadSize(board, variant),
    {
      bridges: board.bridges ?? USUAL_BRIDGES,
      expectedTable: table,
      storage,
    },
  );
  const names = {
    ...text.steps,
    ...words,
    ...(hasNoTable && { connection: text.install.connection }),
  };
  const steps = Object.fromEntries(
    INSTALLATION_STEPS.filter((step) => step !== "storage" || storage).map(
      (step) => [step, names[step]],
    ),
  );
  const lines: string[] = [];
  /** The operation started, and waits for a step of the user. */
  let waiting = false;
  // An error shows when the user starts the operation.
  installer.prepare().catch(() => undefined);
  return {
    question: words.question(board.name),
    title: words.working(board.name),
    content: (
      <div
        className={isUpdate ? "stack" : "xila-callout stack"}
        data-kind="danger"
      >
        <Facts
          rows={[
            ...effects(board, variant),
            [text.duration, text.durationValue],
          ]}
        />
        {asksFirst && asksFirst.message}
        {isUpdate && <p>{text.update.older(formatDay(BUILD.date))}</p>}
        {!hasNoTable && <p>{words.warning}</p>}
        <p>
          {text.port} {text.portName[board.identifier]}
        </p>
      </div>
    ),
    action: words.action,
    ...(isUpdate
      ? asksFirst && { condition: asksFirst.condition }
      : { dangerous: true, confirmation: board.name }),
    steps,
    note: text.note,
    done: words.done(board.name),
    leave: () => {
      if (waiting) reportResult(variant, board, "cancelled");
    },
    run: async (progress, allPorts, show) => {
      const start = performance.now();
      const log = (text: string) => {
        const seconds = (performance.now() - start) / 1000;
        const line = `${seconds.toFixed(1)} s: ${text}`;
        lines.push(line);
        show(line);
      };
      let current: InstallationStep | undefined;
      const report = (step: InstallationStep, completed?: number) => {
        if (step !== current) log(names[step]);
        current = step;
        progress(step, completed);
      };
      log(`${words.name}, ${board.name}, ${RELEASE.tag}`);
      // The result of an earlier operation is not true any more.
      onChange(undefined);
      waiting = true;
      try {
        let result = await installer.install(report, { allPorts, log });
        if (result.name === "unknown-storage") {
          if (storageQuestion)
            return {
              ...storageQuestion,
              message: (
                <>
                  <p>{text.update.unknownStorage}</p>
                  {storageQuestion.message}
                </>
              ),
              action: words.action,
            };
          result = await installer.install(report, { log });
        }
        if (result.name !== "done") return text.bootloader;
        onChange({ ...result, board, variant, log: lines });
        waiting = false;
        reportResult(variant, board, "success");
        return undefined;
      } catch (error) {
        waiting = false;
        const isCancelled =
          error instanceof InstallationError && error.kind === "no-port-chosen";
        reportResult(variant, board, isCancelled ? "cancelled" : "failure");
        log(error instanceof Error ? error.message : String(error));
        throw errorOf(error, board, variant, allPorts, onInstall);
      }
    },
  };
}

function effects(
  { memoryCard }: SupportedBoard,
  variant: Variant,
): [string, ReactNode][] {
  return variant === "update"
    ? [
        [text.replaced, text.replacedValue],
        [text.stays, text.update.staysValue],
      ]
    : [
        [text.erased, text.erasedValue],
        [text.stays, memoryCard ? text.staysWithCard : text.staysValue],
      ];
}

function BoardList({
  selected,
  onSelect,
}: {
  selected: SupportedBoard | undefined;
  onSelect: (board: SupportedBoard) => void;
}) {
  return (
    <div className="stack">
      <h2 id="boards">{text.boards}</h2>
      <RadioGroup
        className="choices"
        aria-labelledby="boards"
        value={selected ?? null}
        onValueChange={(board: SupportedBoard) => onSelect(board)}
      >
        {BOARDS.map((board) => (
          <label key={board.identifier}>
            <RadioGroupItem value={board} />
            <span className="name">{board.name}</span>
            <span className="mono dim">{board.chipName}</span>
          </label>
        ))}
      </RadioGroup>
    </div>
  );
}

/** The texts about a board. With `kind`, they are in a callout. */
function Notes({
  notes,
  kind,
}: {
  notes: readonly Note[];
  kind?: "note" | "caution";
}) {
  const texts = notes.map(({ text, link }) => (
    <p key={text}>
      {text}
      {link && (
        <>
          {" "}
          <a href={new URL(link.path, WEBSITE).href}>{link.name}</a>
        </>
      )}
    </p>
  ));
  if (kind === undefined || notes.length === 0) return texts;
  return (
    <div className="xila-callout stack" data-kind={kind}>
      {texts}
    </div>
  );
}

/** One of the two ways to write the firmware, with its effects. */
function Way({
  board,
  variant,
  notes = [],
  onStart,
}: {
  board: SupportedBoard;
  variant: Variant;
  notes?: readonly Note[];
  onStart: () => void;
}) {
  const words = text[variant];
  const others = notes.filter(({ hasXila }) => hasXila);
  // An update that has a condition is not the main action.
  const updateVariant = notes.length > 0 ? "outline" : "default";
  return (
    <div className="part stack">
      <h3>{words.name}</h3>
      {!hasWebSerial() && (
        <p>{isComputer() ? text.otherBrowser : text.onComputer}</p>
      )}
      <p className="dim">{wordsOf(board, variant).purpose}</p>
      <Notes
        notes={notes.filter(({ hasXila }) => !hasXila)}
        kind={variant === "update" ? "caution" : "note"}
      />
      <Facts
        rows={[
          ...effects(board, variant),
          [text.download, formatSize(downloadSize(board, variant))],
        ]}
      />
      {others.length > 0 && (
        <details className="xila-details">
          <summary>{text.hasXila}</summary>
          <div className="stack">
            <Notes notes={others} />
          </div>
        </details>
      )}
      {hasWebSerial() && (
        <Button
          size="lg"
          variant={variant === "install" ? "destructive" : updateVariant}
          onClick={onStart}
        >
          {words.action}
        </Button>
      )}
    </div>
  );
}

function BoardDetails({
  board,
  onStart,
}: {
  board: SupportedBoard;
  onStart: (variant: Variant) => void;
}) {
  const notes: Note[] = [
    ...(board.untested ? [text.untested] : []),
    ...(board.generic ? text.generic : []),
    ...(text.notes[board.identifier] ?? []),
    ...(board.memoryCard ? [text.memoryCard(formatDay(board.memoryCard))] : []),
  ];
  return (
    <div className="stack">
      <h2>{board.name}</h2>
      <Notes
        notes={notes.filter(({ installation }) => !installation)}
        kind="caution"
      />
      <Facts
        rows={[
          [text.chip, board.chipName],
          [
            text.release,
            <a href={`${REPOSITORY}/releases/tag/${RELEASE.tag}`}>
              {RELEASE.tag}
            </a>,
          ],
          [
            text.commit,
            <a href={`${REPOSITORY}/commit/${BUILD.commit}`}>{BUILD.commit}</a>,
          ],
        ]}
      />
      <Way
        board={board}
        variant="install"
        notes={notes.filter(({ installation }) => installation)}
        onStart={() => onStart("install")}
      />
      <Way
        board={board}
        variant="update"
        notes={text.update.notes[board.identifier] ?? []}
        onStart={() => onStart("update")}
      />
      <a className="xila-go" href={`${WEBSITE}${GUIDE}`}>
        {text.guide}
      </a>
    </div>
  );
}

interface Written {
  readonly board: SupportedBoard;
  readonly variant: Variant;
  readonly restarted: boolean;
  readonly compared: boolean;
  readonly log: readonly string[];
}

/** What the user does after the operation. The title takes the focus. */
function Result({
  written: { board, variant, restarted, compared, log },
}: {
  written: Written;
}) {
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    // The window first gives the focus back to its button.
    const timer = setTimeout(() => focusTitle(title.current));
    return () => clearTimeout(timer);
  }, []);
  return (
    <section className="xila-callout stack result" aria-labelledby="result">
      <h2 id="result" ref={title} tabIndex={-1}>
        {text[variant].done(board.name)}
      </h2>
      {!restarted && <p>{text.reset}</p>}
      {!compared && <p>{text.notCompared}</p>}
      <p>{wordsOf(board, variant).next}</p>
      {variant === "install" && <Notes notes={[text.install.start]} />}
      {variant === "update" && board.storageSince && !board.storageMoved && (
        <Notes notes={[text.update.notStarted]} />
      )}
      {!board.withoutConsole && (
        <p>
          {text.limits} <a href={CONNECTION_ADDRESS}>{english.start.connect}</a>
        </p>
      )}
      <Log lines={log} />
    </section>
  );
}

function boardOf({ board }: FirmwareRoute): SupportedBoard | undefined {
  return BOARDS.find(({ identifier }) => identifier === board);
}

/** Selects the board of the address. An address never starts an operation. */
export function FirmwareView({ route }: { route: FirmwareRoute }) {
  const [board, setBoard] = useState(() => boardOf(route));
  const [open, setOpen] = useState<Variant>();
  const [written, setWritten] = useState<Written>();
  useEffect(() => {
    // A selection already changed the board, then its address comes here.
    if (boardOf(route) === board) return;
    // An open question is for the board before it.
    setOpen(undefined);
    setBoard(boardOf(route));
  }, [route]);
  const select = (board: SupportedBoard) => {
    setBoard(board);
    // The user can copy the address or load the page again.
    location.replace(addressOfBoard(board.identifier));
  };
  const operation = useMemo(
    () =>
      open && board
        ? writing(board, open, setWritten, () => setOpen("install"))
        : undefined,
    [board, open],
  );
  return (
    <>
      <div className="head">
        <Title>{text.title}</Title>
        <p className="lead">{text.introduction(formatDay(BUILD.date))}</p>
        {!hasWebSerial() && <Unsupported />}
      </div>
      {/* An open window keeps the focus, so the result shows after it. */}
      {written && !open && <Result written={written} />}
      <div className="two">
        <BoardList selected={board} onSelect={select} />
        {board ? (
          <BoardDetails board={board} onStart={setOpen} />
        ) : (
          <p className="dim">{text.select}</p>
        )}
      </div>
      {operation && (
        <OperationDialog
          key={open}
          operation={operation}
          onDone={() => undefined}
          onClose={() => {
            operation.leave();
            setOpen(undefined);
          }}
        />
      )}
    </>
  );
}
