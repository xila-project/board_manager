import { useState } from "preact/hooks";

import type { Board, Settings } from "../board/board.ts";
import { Facts } from "../components/facts.tsx";
import { Field, takePassword, valueOf } from "../components/field.tsx";
import { Title } from "../components/title.tsx";
import { english } from "../locales/english.ts";
import {
  networkChange,
  restart,
  settingsChange,
  type Open,
} from "./operations.tsx";

const text = english.settings;

interface ViewProperties {
  readonly board: Board;
  readonly state: Settings;
  readonly open: Open;
}

const joinServers = ({ timeServers = [] }: Settings) => timeServers.join(" ");

/** The settings of the form that are different from the ones of the board. */
function changesOf(form: HTMLFormElement, state: Settings): Settings {
  const timeZone = valueOf(form, "time-zone");
  const servers = valueOf(form, "time-servers").trim();
  const hostName = valueOf(form, "host-name").trim();
  return {
    ...(timeZone !== (state.timeZone ?? "") && { timeZone }),
    ...(servers !== joinServers(state) && {
      timeServers: servers.split(/[\s,]+/),
    }),
    ...(hostName !== (state.hostName ?? "") && { hostName }),
  };
}

function SettingsForm({ state, board, open }: ViewProperties) {
  const [isSame, setSame] = useState(false);
  const { timeZone = "", hostName = "" } = state;
  // The board can have a zone that this browser does not know, or no zone.
  const zones = new Set([timeZone, ...board.timeZones]);
  return (
    <form
      class="stack"
      aria-labelledby="general"
      noValidate
      onInput={() => setSame(false)}
      onSubmit={(event) => {
        event.preventDefault();
        const changes = changesOf(event.currentTarget, state);
        const hasChanges = Object.keys(changes).length > 0;
        setSame(!hasChanges);
        if (hasChanges) open(settingsChange(board, changes));
      }}
    >
      <h2 id="general">{text.general}</h2>
      <div class="field">
        <label for="time-zone">{text.timeZone}</label>
        <select id="time-zone" name="time-zone">
          {[...zones].map((zone) => (
            <option key={zone} value={zone} selected={zone === timeZone}>
              {zone || text.unset}
            </option>
          ))}
        </select>
      </div>
      <Field
        id="time-servers"
        label={text.timeServers}
        value={joinServers(state)}
        rule={text.timeServersRule}
      />
      <Field
        id="host-name"
        label={text.hostName}
        value={hostName}
        rule={text.hostNameRule}
      />
      <button type="submit" class="button">
        {text.action}
      </button>
      <p class="small dim" role="status">
        {isSame && text.same}
      </p>
    </form>
  );
}

function NetworkForm({ board, open }: Omit<ViewProperties, "state">) {
  const [isOpen, setOpen] = useState(false);
  return (
    <form
      class="stack"
      aria-labelledby="wireless"
      onSubmit={(event) => {
        event.preventDefault();
        const form = event.currentTarget;
        const name = valueOf(form, "network");
        // The password stays in its input until the user starts the operation.
        const take = () => takePassword(form, "network-password");
        open(networkChange(board, name, isOpen ? undefined : take));
      }}
    >
      <h2 id="wireless">{text.wireless}</h2>
      <p>{text.networkNote}</p>
      <Field id="network" label={text.network} />
      {!isOpen && (
        <Field
          id="network-password"
          label={text.password}
          type="password"
          rule={board.passwordNote}
        />
      )}
      <label class="condition">
        <input
          type="checkbox"
          checked={isOpen}
          onChange={({ currentTarget }) => setOpen(currentTarget.checked)}
        />
        <span>{text.open}</span>
      </label>
      <button type="submit" class="button">
        {text.networkAction}
      </button>
    </form>
  );
}

/** The settings, for an account that cannot change them. */
function SettingsList({ state }: { state: Settings }) {
  return (
    <div class="stack">
      <p>{text.unprivileged}</p>
      <Facts
        rows={[
          [text.timeZone, state.timeZone ?? text.unset],
          [text.timeServers, joinServers(state) || text.unset],
          [text.hostName, state.hostName ?? text.unset],
        ]}
      />
    </div>
  );
}

export function SettingsView({ state, board, open }: ViewProperties) {
  return (
    <>
      <div class="head">
        <Title>{english.views.settings}</Title>
        <p class="lead">{text.introduction}</p>
        {board.needsRestart && <p class="new">{text.done}</p>}
      </div>
      {board.canChange ? (
        <>
          <div class="two">
            {/* The key gives the form the values of the board after a change. */}
            <SettingsForm
              key={JSON.stringify(state)}
              state={state}
              board={board}
              open={open}
            />
            <NetworkForm board={board} open={open} />
          </div>
          <section class="stack">
            <h2>{english.restart.title}</h2>
            <p>{english.restart.purpose}</p>
            <button
              type="button"
              class="button secondary"
              onClick={() => open(restart(board))}
            >
              {english.restart.action}
            </button>
          </section>
        </>
      ) : (
        <SettingsList state={state} />
      )}
    </>
  );
}
