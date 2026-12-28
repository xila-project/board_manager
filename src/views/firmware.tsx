import type { ComponentChildren } from "preact";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";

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
import { english, type Note } from "../locales/english.ts";
import { addressOf } from "../route.ts";
import {
  INSTALLATION_STEPS,
  InstallationError,
  Installer,
} from "../serial/installer.ts";
import { hasWebSerial } from "../serial/support.ts";

const text = english.firmware;
const BUILD = readTag(RELEASE.tag);
const RELEASE_PAGE = `https://github.com/${RELEASE.repository}/releases/tag/${RELEASE.tag}`;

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
  onChange: (installed: Installed | undefined) => void,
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
        <p>
          {text.port} {text.portName[board.identifier]}
        </p>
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
      // The result of an earlier installation is not true any more.
      onChange(undefined);
      addEventListener("beforeunload", keepOpen);
      try {
        const result = await installer.install(progress);
        if (result.name === "bootloader") return text.bootloader;
        onChange({ ...result, board });
        return undefined;
      } catch (error) {
        throw errorOf(error);
      } finally {
        removeEventListener("beforeunload", keepOpen);
      }
    },
  };
}

function effects({
  memoryCard,
}: SupportedBoard): [string, ComponentChildren][] {
  return [
    [text.erased, text.erasedValue],
    [text.stays, memoryCard ? text.staysWithCard : text.staysValue],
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
      {notes.map(({ text, link }: Note) => (
        <p key={text}>
          {text}
          {link && (
            <>
              {" "}
              <a href={`${WEBSITE}${link.path}`}>{link.name}</a>
            </>
          )}
        </p>
      ))}
      <Facts
        rows={[
          [text.chip, board.chipName],
          [text.firmware, <a href={RELEASE_PAGE}>{BUILD.commit}</a>],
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
  readonly compared: boolean;
}

/** What the user does after an installation. The title takes the focus. */
function Result({
  installed: { board, restarted, compared },
}: {
  installed: Installed;
}) {
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    scrollTo(0, 0);
    title.current?.focus({ preventScroll: true });
  }, []);
  return (
    <div class="result" role="region" aria-labelledby="result">
      <h2 id="result" ref={title} tabIndex={-1}>
        {text.done(board.name)}
      </h2>
      {!restarted && <p>{text.reset}</p>}
      {!compared && <p>{text.notCompared}</p>}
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
    () => (open && board ? installation(board, setInstalled) : undefined),
    [board, open],
  );
  return (
    <>
      <div class="head">
        <Title>{text.title}</Title>
        <p class="lead">{text.introduction(formatDay(BUILD.date))}</p>
      </div>
      {/* An open window keeps the focus, so the result shows after it. */}
      {installed && !open && <Result installed={installed} />}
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
