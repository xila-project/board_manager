import { useState } from "preact/hooks";

import type { ApplicationManager, CatalogEntry } from "../board/board.ts";
import {
  availableUpdates,
  searchCatalog,
  type ApplicationsState,
} from "../board/state.ts";
import { ApplicationIcon } from "../components/application_icon.tsx";
import { Title } from "../components/title.tsx";
import { formatSize } from "../format.ts";
import { english as text } from "../locales/english.ts";
import { installation, recovery, removal, type Open } from "./operations.tsx";

interface ViewProperties {
  readonly board: ApplicationManager;
  readonly state: ApplicationsState;
  readonly open: Open;
}

function Installed({ state, board, open }: ViewProperties) {
  const updates = new Map(
    availableUpdates(state).map(({ entry }) => [entry.name, entry]),
  );
  return (
    <ul class="list">
      {state.applications.map((application) => {
        const { name, displayName } = application;
        const entry = updates.get(name);
        return (
          <li key={name}>
            <ApplicationIcon icon={application.icon} />
            <div>
              <h2 class="name">{displayName}</h2>
              <p class="mono meta">
                <span>
                  {application.version ?? text.applications.unknownVersion}
                </span>
                {application.size !== undefined && (
                  <span>{formatSize(application.size)}</span>
                )}
                {entry && (
                  <span class="new">
                    {text.applications.available(entry.version)}
                  </span>
                )}
              </p>
            </div>
            {board.canChange && (
              <div class="row">
                {entry && (
                  <button
                    type="button"
                    class="button short"
                    aria-label={text.update.name(displayName)}
                    onClick={() =>
                      open(installation(board, open, entry, application))
                    }
                  >
                    {text.update.action}
                  </button>
                )}
                <button
                  type="button"
                  class="button secondary short"
                  aria-label={text.removal.name(displayName)}
                  onClick={() => open(removal(board, open, application))}
                >
                  {text.removal.action}
                </button>
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function CatalogItem({
  entry,
  necessary = 0,
  free = Infinity,
  onInstall,
}: {
  entry: CatalogEntry;
  necessary: number | undefined;
  free: number | undefined;
  /** Missing when the account cannot change the board. */
  onInstall: (() => void) | undefined;
}) {
  return (
    <li>
      <ApplicationIcon icon={entry.icon} />
      <div>
        <h3>{entry.displayName}</h3>
        <p class="small dim">{entry.summary}</p>
        <p class="mono meta">
          <span>{entry.version}</span>
          <span>{formatSize(entry.size)}</span>
          {necessary > free && (
            <span class="new">
              {text.applications.needs(formatSize(necessary))}
            </span>
          )}
        </p>
      </div>
      {necessary <= free && onInstall && (
        <button
          type="button"
          class="button secondary short"
          aria-label={text.installation.name(entry.displayName)}
          onClick={onInstall}
        >
          {text.installation.action}
        </button>
      )}
    </li>
  );
}

export function ApplicationsView({
  state,
  board,
  open,
  onRead,
}: ViewProperties & {
  /** Reads the applications and the catalog again. */
  readonly onRead: () => void;
}) {
  const [search, setSearch] = useState("");
  const { free, catalog } = state;
  const entries = searchCatalog(state, search);
  return (
    <>
      <div class="head">
        <Title>{text.views.applications}</Title>
        <p class="lead">
          {text.applications.summary(
            state.applications.length,
            free === undefined ? undefined : formatSize(free),
          )}
        </p>
        {!board.canChange && <p>{text.applications.unprivileged}</p>}
      </div>
      {state.applications.length > 0 && (
        <Installed state={state} board={board} open={open} />
      )}
      <section>
        <div class="toolbar">
          <h2>{text.applications.add}</h2>
          <div class="field">
            <label for="search">{text.applications.search}</label>
            <input
              id="search"
              type="search"
              autocomplete="off"
              value={search}
              onInput={(event) => setSearch(event.currentTarget.value)}
            />
          </div>
        </div>
        <p class="visually-hidden" role="status">
          {search && text.applications.results(entries.length)}
        </p>
        {catalog === undefined ? (
          <div class="stack" role="alert">
            <p class="error">{text.errors.registry}</p>
            <button type="button" class="button secondary" onClick={onRead}>
              {text.again}
            </button>
          </div>
        ) : entries.length > 0 ? (
          <ul class="list columns">
            {entries.map((entry) => (
              <CatalogItem
                key={entry.name}
                entry={entry}
                necessary={board.necessaryStorage(entry)}
                free={free}
                onInstall={
                  board.canChange
                    ? () => open(installation(board, open, entry))
                    : undefined
                }
              />
            ))}
          </ul>
        ) : (
          <p class="dim">
            {search ? text.applications.results(0) : text.applications.noOther}
          </p>
        )}
      </section>
      {board.canChange && (
        <section class="stack">
          <h2>{text.recovery.title}</h2>
          <p>{text.recovery.purpose}</p>
          <button
            type="button"
            class="button secondary"
            onClick={() => open(recovery(board))}
          >
            {text.recovery.action}
          </button>
        </section>
      )}
    </>
  );
}
