import {
  INSTALLATION_STEPS,
  REMOVAL_STEPS,
  RESTART_STEPS,
  SETTINGS_STEPS,
  type Application,
  type Board,
  type BoardDescription,
  type CatalogEntry,
  type Settings,
} from "../board/board.ts";
import type { BoardState } from "../board/state.ts";
import { Facts } from "../components/facts.tsx";
import type { Operation } from "../components/operation_dialog.tsx";
import { formatSize } from "../format.ts";
import { english as text } from "../locales/english.ts";
import { screenAddress } from "./screens.ts";

/** What each view of a board receives. */
export interface ViewProperties {
  readonly board: Board;
  readonly state: BoardState;
  /** Asks the user about an operation, then does it. */
  readonly open: (operation: Operation) => void;
}

/** The names of steps in their order. */
function namesOf<Step extends string>(
  steps: readonly Step[],
  names: Readonly<Record<Step, string>>,
): Record<string, string> {
  return Object.fromEntries(steps.map((step) => [step, names[step]]));
}

/** The installation of an application, or the update of an installed one. */
export function installation(
  board: Board,
  entry: CatalogEntry,
  installed?: Application,
): Operation {
  const { displayName: name, version, size } = entry;
  const words = installed === undefined ? text.installation : text.update;
  const rows = [
    [
      text.applications.version,
      installed === undefined
        ? version
        : text.applications.change(installed.version, version),
    ],
    [text.applications.package, entry.name],
    [text.applications.size, formatSize(size)],
    [text.applications.necessary, formatSize(board.necessaryStorage(entry))],
  ] as const;
  return {
    question: words.question(name),
    title: words.name(name),
    content: (
      <>
        <img
          class="capture"
          src={screenAddress(entry.screen)}
          alt={text.applications.capture(name)}
          width="480"
          height="320"
        />
        <p>{installed === undefined ? entry.summary : text.update.stays}</p>
        <Facts rows={rows} />
      </>
    ),
    action: words.action,
    steps: namesOf(INSTALLATION_STEPS, text.installation.steps),
    note: text.demonstration.faster,
    done: text.installation.done(name, version),
    run: async (progress) => {
      await board.install(entry, progress);
      return undefined;
    },
  };
}

export function removal(
  board: Board,
  { name, displayName, size }: Application,
): Operation {
  return {
    question: text.removal.question(displayName),
    title: text.removal.name(displayName),
    content: <p>{text.removal.content(displayName, formatSize(size))}</p>,
    action: text.removal.name(displayName),
    dangerous: true,
    steps: namesOf(REMOVAL_STEPS, text.removal.steps),
    note: text.demonstration.faster,
    done: text.removal.done(displayName),
    run: async (progress) => {
      await board.remove(name, progress);
      return undefined;
    },
  };
}

export function restart(board: Board, { name }: BoardDescription): Operation {
  return {
    question: text.restart.question(name),
    title: text.restart.action,
    content: <p>{text.restart.content}</p>,
    action: text.restart.action,
    steps: namesOf(RESTART_STEPS, text.restart.steps),
    note: text.demonstration.faster,
    done: text.restart.done,
    run: async (progress) => {
      await board.restart(progress);
      return undefined;
    },
  };
}

export function settingsChange(board: Board, settings: Settings): Operation {
  return {
    question: text.settings.question,
    title: text.settings.action,
    content: <p>{text.restart.content}</p>,
    action: text.settings.action,
    steps: namesOf(SETTINGS_STEPS, {
      write: text.settings.write,
      ...text.restart.steps,
    }),
    note: text.demonstration.faster,
    done: text.settings.done,
    run: async (progress) => {
      await board.saveSettings(settings, progress);
      return undefined;
    },
  };
}
