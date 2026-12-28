import { loadConsole } from "#console_module";
import type { ComponentChildren } from "preact";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";

import { Facts } from "../components/facts.tsx";
import {
  OperationDialog,
  OperationError,
  type Operation,
} from "../components/operation_dialog.tsx";
import { Title } from "../components/title.tsx";
import { Unsupported } from "../components/unsupported.tsx";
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
import { addressOfBoard, type FirmwareRoute } from "../route.ts";
import {
  INSTALLATION_STEPS,
  InstallationError,
  Installer,
} from "../serial/installer.ts";
import { createStorageCheck } from "../serial/storage_format.ts";
import { hasWebSerial } from "../serial/support.ts";

const text = english.firmware;
const BUILD = readTag(RELEASE.tag);
const RELEASE_PAGE = `https://github.com/${RELEASE.repository}/releases/tag/${RELEASE.tag}`;

/**
 * Compares the storage of a board with the release. Missing without the browser
 * module, and for a release that does not name its storage format.
 */
function storageCheckOf({ identifier }: SupportedBoard) {
  if (!loadConsole || RELEASE.storageFormat === undefined) return undefined;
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

/** Asks before the page closes: an interrupted write leaves a board that does not start. */
const keepOpen = (event: Event) => event.preventDefault();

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
): Operation {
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
  // An error shows when the user starts the operation.
  installer.prepare().catch(() => undefined);
  return {
    question: words.question(board.name),
    title: words.working(board.name),
    content: (
      <div class={isUpdate ? "stack" : "warning stack"}>
        {asksFirst && asksFirst.message}
        {isUpdate && <p>{text.update.older(formatDay(BUILD.date))}</p>}
        <Facts
          rows={[
            ...effects(board, variant),
            [text.duration, text.durationValue],
          ]}
        />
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
    steps: Object.fromEntries(
      INSTALLATION_STEPS.filter((step) => step !== "storage" || storage).map(
        (step) => [
          step,
          {
            ...text.steps,
            ...words,
            ...(hasNoTable && { connection: text.install.connection }),
          }[step],
        ],
      ),
    ),
    note: text.note,
    done: words.done(board.name),
    run: async (progress, allPorts) => {
      // The result of an earlier operation is not true any more.
      onChange(undefined);
      addEventListener("beforeunload", keepOpen);
      try {
        let result = await installer.install(progress, { allPorts });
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
          result = await installer.install(progress);
        }
        if (result.name !== "done") return text.bootloader;
        onChange({ ...result, board, variant });
        return undefined;
      } catch (error) {
        throw errorOf(error, board, variant, allPorts, onInstall);
      } finally {
        removeEventListener("beforeunload", keepOpen);
      }
    },
  };
}

function effects(
  { memoryCard }: SupportedBoard,
  variant: Variant,
): [string, ComponentChildren][] {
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
    <fieldset class="choices">
      <legend>{text.boards}</legend>
      {BOARDS.map((board) => (
        <label key={board.identifier}>
          <input
            type="radio"
            name="board"
            checked={board === selected}
            onChange={() => onSelect(board)}
          />
          <span>{board.name}</span>
          <span class="mono dim">{board.chipName}</span>
        </label>
      ))}
    </fieldset>
  );
}

function Notes({ notes }: { notes: readonly Note[] }) {
  return (
    <>
      {notes.map(({ text, link }) => (
        <p key={text}>
          {text}
          {link && (
            <>
              {" "}
              <a href={new URL(link.path, WEBSITE).href}>{link.name}</a>
            </>
          )}
        </p>
      ))}
    </>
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
  return (
    <div class="way stack">
      <h3>{words.name}</h3>
      <p class="dim">{wordsOf(board, variant).purpose}</p>
      <Notes notes={notes} />
      <Facts
        rows={[
          ...effects(board, variant),
          [text.download, formatSize(downloadSize(board, variant))],
        ]}
      />
      {hasWebSerial() && (
        <button
          type="button"
          class={variant === "install" ? "button danger" : "button"}
          onClick={onStart}
        >
          {words.action}
        </button>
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
    ...(board.memoryCard && board.storageSince
      ? [text.memoryCard(formatDay(board.storageSince))]
      : []),
  ];
  return (
    <div class="stack">
      <h2>{board.name}</h2>
      <Notes notes={notes.filter(({ installation }) => !installation)} />
      <Facts
        rows={[
          [text.chip, board.chipName],
          [text.firmware, <a href={RELEASE_PAGE}>{BUILD.commit}</a>],
        ]}
      />
      {!hasWebSerial() && (
        <Unsupported>
          <Notes notes={[text.commandLine]} />
        </Unsupported>
      )}
      <Way board={board} variant="update" onStart={() => onStart("update")} />
      <Way
        board={board}
        variant="install"
        notes={notes.filter(({ installation }) => installation)}
        onStart={() => onStart("install")}
      />
      <p class="small">
        <a href={`${WEBSITE}${GUIDE}`}>{text.guide}</a>
      </p>
    </div>
  );
}

interface Written {
  readonly board: SupportedBoard;
  readonly variant: Variant;
  readonly restarted: boolean;
  readonly compared: boolean;
}

/** What the user does after the operation. The title takes the focus. */
function Result({
  written: { board, variant, restarted, compared },
}: {
  written: Written;
}) {
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    scrollTo(0, 0);
    title.current?.focus({ preventScroll: true });
  }, []);
  return (
    <div class="result" role="region" aria-labelledby="result">
      <h2 id="result" ref={title} tabIndex={-1}>
        {text[variant].done(board.name)}
      </h2>
      {!restarted && <p>{text.reset}</p>}
      {!compared && <p>{text.notCompared}</p>}
      <p>{wordsOf(board, variant).next}</p>
      {variant === "update" && board.storageSince && !board.storageMoved && (
        <Notes notes={[text.update.notStarted]} />
      )}
      <p>{text.limits}</p>
    </div>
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
    // An open question is for the board before it.
    setOpen(undefined);
    setBoard(boardOf(route));
  }, [route]);
  const select = (board: SupportedBoard) => {
    setBoard(board);
    // The user can copy the address or load the page again.
    history.replaceState(null, "", addressOfBoard(board.identifier));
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
      <div class="head">
        <Title>{text.title}</Title>
        <p class="lead">{text.introduction(formatDay(BUILD.date))}</p>
      </div>
      {/* An open window keeps the focus, so the result shows after it. */}
      {written && !open && <Result written={written} />}
      <div class="two">
        <BoardList selected={board} onSelect={select} />
        {board ? (
          <BoardDetails board={board} onStart={setOpen} />
        ) : (
          <p class="dim">{text.select}</p>
        )}
      </div>
      {operation && (
        <OperationDialog
          key={open}
          operation={operation}
          onDone={() => undefined}
          onClose={() => setOpen(undefined)}
        />
      )}
    </>
  );
}
