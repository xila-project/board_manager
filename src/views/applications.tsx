import { useState } from "preact/hooks";

import {
  freeStorage,
  necessaryStorage,
  type CatalogEntry,
} from "../board/board.ts";
import { availableUpdates, searchCatalog } from "../board/session.ts";
import { SIMULATED_CATALOG } from "../board/simulated/catalog.ts";
import { ApplicationIcon } from "../components/application_icon.tsx";
import { Title } from "../components/title.tsx";
import { formatSize } from "../format.ts";
import { english as text } from "../locales/english.ts";
import { installation, removal, type ViewProperties } from "./operations.tsx";

function Installed({ state, board, open }: ViewProperties) {
  const updates = new Map(
    availableUpdates(state, SIMULATED_CATALOG).map(({ entry }) => [
      entry.name,
      entry,
    ]),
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
                <span>{application.version}</span>
                <span>{formatSize(application.size)}</span>
                {entry && (
                  <span class="new">
                    {text.applications.available(entry.version)}
                  </span>
                )}
              </p>
            </div>
            <div class="row">
              {entry && (
                <button
                  type="button"
                  class="button short"
                  aria-label={text.update.name(displayName)}
                  onClick={() =>
                    open(
                      installation(
                        board,
                        state.description,
                        entry,
                        application,
                      ),
                    )
                  }
                >
                  {text.update.action}
                </button>
              )}
              <button
                type="button"
                class="button secondary short"
                aria-label={text.removal.name(displayName)}
                onClick={() => open(removal(board, application))}
              >
                {text.removal.action}
              </button>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function CatalogItem({
  entry,
  free,
  onInstall,
}: {
  entry: CatalogEntry;
  free: number;
  onInstall: () => void;
}) {
  const necessary = necessaryStorage(entry);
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
      {necessary <= free && (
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

export function ApplicationsView({ state, board, open }: ViewProperties) {
  const [search, setSearch] = useState("");
  const free = freeStorage(state.description);
  const entries = searchCatalog(state, SIMULATED_CATALOG, search);
  return (
    <>
      <div class="head">
        <Title>{text.views.applications}</Title>
        <p class="lead">
          {text.applications.summary(
            state.applications.length,
            formatSize(free),
          )}
        </p>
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
        {entries.length > 0 ? (
          <ul class="list columns">
            {entries.map((entry) => (
              <CatalogItem
                key={entry.name}
                entry={entry}
                free={free}
                onInstall={() =>
                  open(installation(board, state.description, entry))
                }
              />
            ))}
          </ul>
        ) : (
          <p class="dim">{text.applications.results(0)}</p>
        )}
      </section>
    </>
  );
}
