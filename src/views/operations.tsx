import {
  BoardError,
  type Application,
  type Board,
  type CatalogEntry,
  type Settings,
} from "../board/board.ts";
import { Facts } from "../components/facts.tsx";
import {
  OperationError,
  type Alternative,
  type Operation,
} from "../components/operation_dialog.tsx";
import { formatSize } from "../format.ts";
import { english as text } from "../locales/english.ts";
import { FIRMWARE_ADDRESS } from "../route.ts";
import { screenAddress } from "./screens.ts";

/** Asks the user about an operation, then does it. */
export type Open = (operation: Operation) => void;

/** The values that the module refuses, with its rule in the message. */
const INVALID_VALUE = /^invalid-(host|time|wifi)-/;

/** The errors with a text of the board, or for a report of the problem. */
const KINDS_WITH_DETAIL: ReadonlySet<string> = new Set([
  "failed",
  "invalid-argument",
  "not-available",
  "protocol",
  "registry",
  "several-entries",
  "unexpected-file",
  "unknown",
]);

/** The text of an error, and the text of the board or of a library for it. */
export function describeError(
  kind: string,
  message: string,
  texts: Readonly<Partial<Record<string, string>>> = text.errors,
): { message: string; detail: string | undefined } {
  const known = texts[kind] ?? text.errors[kind];
  const hasDetail = known === undefined || KINDS_WITH_DETAIL.has(kind);
  return {
    message:
      known ??
      (INVALID_VALUE.test(kind) ? text.invalidValue : text.errors.unknown),
    detail: hasDetail ? message || kind : undefined,
  };
}

/** Gives an error of the board its text, and what the user can do. */
async function explain<Value>(
  work: Promise<Value>,
  alternatives: Readonly<Partial<Record<string, Alternative>>> = {},
  isFinal = false,
): Promise<Value> {
  try {
    return await work;
  } catch (error) {
    if (!(error instanceof BoardError)) throw error;
    const { kind, report } = error;
    const { message, detail } = describeError(kind, error.message);
    const update: Alternative = {
      ...text.operations.firmware,
      dangerous: false,
      open: () => (location.hash = FIRMWARE_ADDRESS),
    };
    const alternative = kind === "unsupported" ? update : alternatives[kind];
    throw new OperationError(message, {
      detail,
      alternative,
      isFinal: isFinal || kind === "not-trusted" || INVALID_VALUE.test(kind),
      report,
    });
  }
}

/** The way out when an earlier operation, or this one, is not complete. */
const recoveryAfter = (board: Board, open: Open): Alternative => ({
  ...text.recovery.alternative,
  dangerous: false,
  open: () => open(recovery(board)),
});

/** The installation of an application, or the update of an installed one. */
export function installation(
  board: Board,
  open: Open,
  entry: CatalogEntry,
  installed?: Application,
): Operation {
  const { displayName: name, version, size } = entry;
  const words = installed === undefined ? text.installation : text.update;
  const necessary = board.necessaryStorage(entry);
  let areServicesAccepted = false;
  const recover = recoveryAfter(board, open);
  const remove: Alternative = {
    message: text.removal.alternative,
    action: text.removal.name(name),
    dangerous: true,
    open: () => open(removal(board, open, installed ?? entry)),
  };
  const rows: (readonly [string, string])[] = [
    [
      text.applications.version,
      installed === undefined
        ? version
        : text.applications.change(installed.version ?? "", version),
    ],
    [text.applications.package, entry.name],
    [text.applications.size, formatSize(size)],
  ];
  if (necessary !== undefined)
    rows.push([text.applications.necessary, formatSize(necessary)]);
  return {
    question: words.question(name),
    title: words.name(name),
    content: (
      <>
        {entry.screen && (
          <img
            className="capture"
            src={screenAddress(entry.screen)}
            alt={text.applications.capture(name)}
            width="480"
            height="320"
          />
        )}
        <p>{installed === undefined ? entry.summary : text.update.stays}</p>
        <Facts rows={rows} />
      </>
    ),
    action: words.action,
    steps: text.installation.steps,
    note: board.installationNote,
    done: text.installation.done(name, version),
    run: async (progress) => {
      const question = await explain(
        board.install(entry, progress, areServicesAccepted),
        {
          incomplete: recover,
          "package-busy": recover,
          "local-origin": remove,
          "other-repository": remove,
          "unknown-origin": remove,
        },
      );
      if (question === undefined) return undefined;
      areServicesAccepted = true;
      return {
        message: (
          <>
            <p>{text.installation.consent(name)}</p>
            <pre className="mono detail">{question}</pre>
          </>
        ),
        action: text.installation.accept,
      };
    },
  };
}

export function removal(
  board: Board,
  open: Open,
  { name, displayName, size }: Application,
): Operation {
  return {
    question: text.removal.question(displayName),
    title: text.removal.name(displayName),
    content: (
      <p>
        {text.removal.content(
          displayName,
          size === undefined ? undefined : formatSize(size),
        )}
      </p>
    ),
    action: text.removal.name(displayName),
    dangerous: true,
    steps: text.removal.steps,
    note: board.note,
    done: text.removal.done(displayName),
    run: async () => {
      const recover = recoveryAfter(board, open);
      await explain(board.remove(name), {
        incomplete: recover,
        "package-busy": recover,
      });
      return undefined;
    },
  };
}

/** Ends an installation, an update or a removal that stopped. */
export function recovery(board: Board): Operation {
  return {
    question: text.recovery.question,
    title: text.recovery.title,
    content: <p>{text.recovery.content}</p>,
    action: text.recovery.action,
    steps: text.recovery.steps,
    note: board.note,
    done: text.recovery.done,
    run: async () => {
      await explain(board.recover());
      return undefined;
    },
  };
}

export function restart(board: Board): Operation {
  return {
    question: text.restart.question,
    title: text.restart.action,
    content: <p>{text.restart.content}</p>,
    action: text.restart.action,
    steps: text.restart.steps,
    note: board.note,
    done: text.restart.done,
    run: async () => {
      await explain(board.restart());
      return undefined;
    },
  };
}

/** Writes values that the board uses after its next restart. */
const writing = (
  board: Board,
  question: string,
  rows: readonly (readonly [string, string])[],
  write: () => Promise<void>,
  isFinal?: boolean,
): Operation => ({
  question,
  title: text.settings.title,
  content: (
    <>
      <Facts rows={rows} />
      <p>{text.settings.later}</p>
    </>
  ),
  action: text.settings.save,
  steps: text.settings.steps,
  note: board.note,
  done: text.settings.done,
  run: async () => {
    await explain(write(), {}, isFinal);
    return undefined;
  },
});

export function settingsChange(board: Board, changes: Settings): Operation {
  const { timeZone, timeServers, hostName } = changes;
  const rows = [
    [text.settings.timeZone, timeZone],
    [text.settings.timeServers, timeServers?.join(" ")],
    [text.settings.hostName, hostName],
  ] as const;
  return writing(
    board,
    text.settings.question,
    rows.flatMap(([name, value]) =>
      value === undefined ? [] : [[name, value] as const],
    ),
    () => board.changeSettings(changes),
  );
}

/** `takePassword` gives the password one time. It is missing for an open network. */
export function networkChange(
  board: Board,
  name: string,
  takePassword: (() => string) | undefined,
): Operation {
  return writing(
    board,
    takePassword ? text.settings.networkQuestion : text.settings.openQuestion,
    [
      [text.settings.network, name],
      [
        text.settings.password,
        takePassword ? text.settings.withPassword : text.settings.noPassword,
      ],
    ],
    () => board.setNetwork(name, takePassword ? takePassword() : null),
    // The page does not have the password any more.
    takePassword !== undefined,
  );
}
