import { useState } from "react";
import { Button } from "xila-web-interface/ui/button";
import { Input } from "xila-web-interface/ui/input";

import type { Board, CatalogEntry } from "../board/board.ts";
import {
  availableUpdates,
  searchCatalog,
  type ApplicationsState,
} from "../board/state.ts";
import { ApplicationIcon } from "../components/application_icon.tsx";
import { Failure } from "../components/failure.tsx";
import { Labelled } from "../components/field.tsx";
import { Title } from "../components/title.tsx";
import { formatSize } from "../format.ts";
import { english as text } from "../locales/english.ts";
import { installation, recovery, removal, type Open } from "./operations.tsx";

interface ViewProperties {
  readonly board: Board;
  readonly state: ApplicationsState;
  readonly open: Open;
}

function Installed({ state, board, open }: ViewProperties) {
  const updates = new Map(
    availableUpdates(state).map(({ entry }) => [entry.name, entry]),
  );
  return (
    <ul className="list">
      {state.applications.map((application) => {
        const { name, displayName } = application;
        const entry = updates.get(name);
        return (
          <li key={name}>
            <ApplicationIcon icon={application.icon} />
            <div>
              <h2 className="name">{displayName}</h2>
              <p className="mono meta">
                <span>
                  {application.version ?? text.applications.unknownVersion}
                </span>
                {application.size !== undefined && (
                  <span>{formatSize(application.size)}</span>
                )}
                {entry && (
                  <span className="new">
                    {text.applications.available(entry.version)}
                  </span>
                )}
              </p>
            </div>
            {board.canChange && (
              <div className="row">
                {entry && (
                  <Button
                    size="sm"
                    aria-label={text.update.name(displayName)}
                    onClick={() =>
                      open(installation(board, open, entry, application))
                    }
                  >
                    {text.update.action}
                  </Button>
                )}
                <Button
                  variant="outline"
                  size="sm"
                  aria-label={text.removal.name(displayName)}
                  onClick={() => open(removal(board, open, application))}
                >
                  {text.removal.action}
                </Button>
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
        <p className="small dim">{entry.summary}</p>
        <p className="mono meta">
          <span>{entry.version}</span>
          <span>{formatSize(entry.size)}</span>
          {necessary > free && (
            <span className="new">
              {text.applications.needs(formatSize(necessary))}
            </span>
          )}
        </p>
      </div>
      {necessary <= free && onInstall && (
        <Button
          variant="outline"
          size="sm"
          aria-label={text.installation.name(entry.displayName)}
          onClick={onInstall}
        >
          {text.installation.action}
        </Button>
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
      <div className="head">
        <Title>{text.views.applications}</Title>
        <p className="lead">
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
      <section className="part stack">
        <div className="toolbar">
          <h2>{text.applications.add}</h2>
          <Labelled id="search" label={text.applications.search}>
            <Input
              id="search"
              type="search"
              autoComplete="off"
              value={search}
              onChange={(event) => setSearch(event.currentTarget.value)}
            />
          </Labelled>
        </div>
        <p className="xila-hidden" role="status">
          {search && text.applications.results(entries.length)}
        </p>
        {catalog === undefined ? (
          <Failure message={text.errors.registry}>
            <Button variant="outline" onClick={onRead}>
              {text.again}
            </Button>
          </Failure>
        ) : entries.length > 0 ? (
          <ul className="list columns">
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
          <p className="dim">
            {search ? text.applications.results(0) : text.applications.noOther}
          </p>
        )}
      </section>
      {board.canChange && (
        <section className="part stack">
          <h2>{text.recovery.title}</h2>
          <p>{text.recovery.purpose}</p>
          <Button variant="outline" onClick={() => open(recovery(board))}>
            {text.recovery.action}
          </Button>
        </section>
      )}
    </>
  );
}
