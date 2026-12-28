import { useEffect, useMemo, useState } from "preact/hooks";

import { Facts } from "../components/facts.tsx";
import {
  OperationDialog,
  OperationError,
  type Operation,
} from "../components/operation_dialog.tsx";
import { Title } from "../components/title.tsx";
import { WEBSITE } from "../environment.ts";
import { BOARDS, type SupportedBoard } from "../firmware/boards.ts";
import {
  downloadSize,
  manifestAddress,
  readTag,
  RELEASE,
} from "../firmware/release.ts";
import { formatDay, formatSize } from "../format.ts";
import { english } from "../locales/english.ts";
import { addressOf } from "../route.ts";
import {
  INSTALLATION_STEPS,
  InstallationError,
  Installer,
} from "../serial/installer.ts";
import { hasWebSerial } from "../serial/support.ts";

const text = english.firmware;
const BUILD = readTag(RELEASE.tag);

/** Asks before the page closes: an interrupted write leaves a board that does not start. */
const keepOpen = (event: Event) => event.preventDefault();

function errorOf(error: unknown): unknown {
  if (!(error instanceof InstallationError)) return error;
  const cause = text.errors[error.kind] ?? text.errors.unknown;
  const effect = error.written ? text.written : text.unwritten;
  const detail = error.kind === "no-port-chosen" ? undefined : error.message;
  return new OperationError(`${cause} ${effect}`, detail);
}

function installation(
  board: SupportedBoard,
  onRestart: (restarted: boolean) => void,
): Operation {
  const installer = new Installer(manifestAddress(board), downloadSize(board));
  // An error shows when the user starts the installation.
  installer.prepare().catch(() => undefined);
  return {
    question: text.question(board.name),
    title: text.working(board.name),
    content: (
      <div class="warning stack">
        <Facts rows={effects(board)} />
        <p>{text.warning}</p>
      </div>
    ),
    action: text.action,
    dangerous: true,
    confirmation: board.name,
    steps: Object.fromEntries(
      INSTALLATION_STEPS.map((step) => [step, text.steps[step]]),
    ),
    note: text.note,
    done: text.done(board.name),
    run: async (progress) => {
      addEventListener("beforeunload", keepOpen);
      try {
        const result = await installer.install(progress);
        if (result.name === "bootloader") return text.bootloader;
        onRestart(result.restarted);
        return undefined;
      } catch (error) {
        throw errorOf(error);
      } finally {
        removeEventListener("beforeunload", keepOpen);
      }
    },
  };
}

function effects({ screen }: SupportedBoard): [string, string][] {
  return [
    [text.erased, text.erasedValue],
    [text.stays, screen ? text.staysWithScreen : text.staysValue],
    [text.duration, text.durationValue],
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

function BoardDetails({
  board,
  onInstall,
}: {
  board: SupportedBoard;
  onInstall: () => void;
}) {
  const notes = [
    ...(board.generic ? text.generic : []),
    ...(text.notes[board.identifier] ?? []),
  ];
  return (
    <div class="stack">
      <h2>{board.name}</h2>
      {notes.map((note) => (
        <p key={note}>{note}</p>
      ))}
      <Facts
        rows={[
          [text.chip, board.chipName],
          [text.build, BUILD.commit],
          [text.download, formatSize(downloadSize(board))],
          ...effects(board),
        ]}
      />
      {hasWebSerial() ? (
        <button type="button" class="button danger" onClick={onInstall}>
          {text.action}
        </button>
      ) : (
        <Unsupported />
      )}
      <p class="small dim">{text.update}</p>
      <p class="small">
        <a href={`${WEBSITE}/how-to/install-on-a-board/`}>{text.guide}</a>
      </p>
    </div>
  );
}

function Unsupported() {
  return (
    <div class="warning stack">
      <p>{text.unsupported}</p>
      <a class="button secondary" href={addressOf("board")}>
        {english.start.explore}
      </a>
    </div>
  );
}

interface Installed {
  readonly board: SupportedBoard;
  readonly restarted: boolean;
}

/** What the user does after an installation. */
function Result({ installed: { board, restarted } }: { installed: Installed }) {
  return (
    <div class="result" role="status">
      <p>
        <strong>{text.done(board.name)}</strong>
      </p>
      {!restarted && <p>{text.reset}</p>}
      <p>{board.screen ? text.next : text.nextWithoutScreen}</p>
      <p>{text.limits}</p>
    </div>
  );
}

export function FirmwareView() {
  const [board, setBoard] = useState<SupportedBoard>();
  const [open, setOpen] = useState(false);
  const [installed, setInstalled] = useState<Installed>();
  const operation = useMemo(
    () =>
      open && board
        ? installation(board, (restarted) => setInstalled({ board, restarted }))
        : undefined,
    [board, open],
  );
  useEffect(() => {
    if (installed) scrollTo(0, 0);
  }, [installed]);

  return (
    <>
      <div class="head">
        <Title>{text.title}</Title>
        <p class="lead">{text.introduction(formatDay(BUILD.date))}</p>
      </div>
      {installed && <Result installed={installed} />}
      <div class="two">
        <BoardList selected={board} onSelect={setBoard} />
        {board ? (
          <BoardDetails board={board} onInstall={() => setOpen(true)} />
        ) : (
          <p class="dim">{text.select}</p>
        )}
      </div>
      {operation && (
        <OperationDialog
          operation={operation}
          onDone={() => undefined}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}
