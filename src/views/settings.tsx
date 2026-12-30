import { useState } from "react";
import { Button } from "xila-web-interface/ui/button";

import type { Board, Settings } from "../board/board.ts";
import { Facts } from "../components/facts.tsx";
import {
  CheckField,
  Labelled,
  takePassword,
  TextField,
  valueOf,
} from "../components/field.tsx";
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
      className="stack"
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
      <Labelled id="time-zone" label={text.timeZone}>
        {/* A list of the browser: it also opens in the visible part of a frame. */}
        <select
          id="time-zone"
          name="time-zone"
          defaultValue={timeZone}
          data-slot="input"
        >
          {[...zones].map((zone) => (
            <option key={zone} value={zone}>
              {zone || text.unset}
            </option>
          ))}
        </select>
      </Labelled>
      <TextField
        id="time-servers"
        label={text.timeServers}
        defaultValue={joinServers(state)}
        rule={text.timeServersRule}
      />
      <TextField
        id="host-name"
        label={text.hostName}
        defaultValue={hostName}
        rule={text.hostNameRule}
      />
      <Button type="submit" size="lg">
        {text.action}
      </Button>
      <p className="small" role="status">
        {isSame && text.same}
      </p>
    </form>
  );
}

function NetworkForm({ board, open }: Omit<ViewProperties, "state">) {
  const [isOpen, setOpen] = useState(false);
  return (
    <form
      className="stack"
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
      <TextField id="network" label={text.network} />
      {!isOpen && (
        <TextField
          id="network-password"
          label={text.password}
          type="password"
          rule={board.passwordNote}
        />
      )}
      <CheckField label={text.open} onChange={setOpen} />
      <Button type="submit" size="lg">
        {text.networkAction}
      </Button>
    </form>
  );
}

/** The settings, for an account that cannot change them. */
function SettingsList({ state }: { state: Settings }) {
  return (
    <div className="stack">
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
      <div className="head">
        <Title>{english.views.settings}</Title>
        <p className="lead">{text.introduction}</p>
        {board.needsRestart && <p className="new">{text.done}</p>}
      </div>
      {board.canChange ? (
        <>
          <div className="two">
            {/* The key gives the form the values of the board after a change. */}
            <SettingsForm
              key={JSON.stringify(state)}
              state={state}
              board={board}
              open={open}
            />
            <NetworkForm board={board} open={open} />
          </div>
          <section className="part stack">
            <h2>{english.restart.title}</h2>
            <p>{english.restart.purpose}</p>
            <Button variant="outline" onClick={() => open(restart(board))}>
              {english.restart.action}
            </Button>
          </section>
        </>
      ) : (
        <SettingsList state={state} />
      )}
    </>
  );
}
