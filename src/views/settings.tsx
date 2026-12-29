import { useState } from "preact/hooks";

import type { Board, Settings, SettingsFault } from "../board/board.ts";
import { countChanges } from "../board/state.ts";
import { Title } from "../components/title.tsx";
import { english as text } from "../locales/english.ts";
import { settingsChange, type Open } from "./operations.tsx";

interface ViewProperties {
  readonly board: Board;
  readonly state: Settings;
  readonly open: Open;
}

const TIME_ZONES = [
  "America/New_York",
  "America/Sao_Paulo",
  "Asia/Kolkata",
  "Asia/Tokyo",
  "Australia/Sydney",
  "Europe/London",
  "Europe/Paris",
  "UTC",
];

function TextField({
  id,
  label,
  value,
  fault,
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  fault: string | undefined;
  onChange: (value: string) => void;
}) {
  return (
    <div class="field">
      <label for={id}>{label}</label>
      <input
        id={id}
        autocomplete="off"
        spellcheck={false}
        value={value}
        aria-invalid={fault !== undefined}
        aria-describedby={fault && `${id}-fault`}
        onInput={(event) => onChange(event.currentTarget.value)}
      />
      {fault && (
        <p id={`${id}-fault`} class="error small" role="alert">
          {fault}
        </p>
      )}
    </div>
  );
}

export function SettingsView({ state, board, open }: ViewProperties) {
  // The key of the form gives it the new values after an operation.
  return (
    <SettingsForm
      key={JSON.stringify(state)}
      state={state}
      board={board}
      open={open}
    />
  );
}

function SettingsForm({ state, board, open }: ViewProperties) {
  const [settings, setSettings] = useState<Settings>(state);
  const [fault, setFault] = useState<SettingsFault>();
  const count = countChanges(state, settings);
  const change = (values: Partial<Settings>) => {
    setSettings({ ...settings, ...values });
    setFault(undefined);
  };
  const faultOf = (name: SettingsFault) =>
    fault === name ? text.settings.faults[name] : undefined;

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        const found = board.checkSettings(settings);
        setFault(found);
        if (found !== undefined) document.getElementById(found)?.focus();
        else if (count > 0) open(settingsChange(board, settings));
      }}
    >
      <div class="head">
        <Title>{text.views.settings}</Title>
      </div>
      <div class="two">
        <div class="stack">
          <h2>{text.settings.time}</h2>
          <div class="field">
            <label for="time-zone">{text.settings.timeZone}</label>
            <select
              id="time-zone"
              value={settings.timeZone}
              onChange={(event) =>
                change({ timeZone: event.currentTarget.value })
              }
            >
              {TIME_ZONES.map((zone) => (
                <option key={zone}>{zone}</option>
              ))}
            </select>
          </div>
          <TextField
            id="time-server"
            label={text.settings.timeServer}
            value={settings.timeServer}
            fault={faultOf("time-server")}
            onChange={(timeServer) => change({ timeServer })}
          />
        </div>
        <div class="stack">
          <h2>{text.settings.wireless}</h2>
          <TextField
            id="network"
            label={text.settings.network}
            value={settings.network}
            fault={faultOf("network")}
            onChange={(network) => change({ network })}
          />
          <p class="small dim">{text.settings.noPassword}</p>
        </div>
      </div>
      {count > 0 && (
        <div class="changes">
          <p>{text.settings.changes(count)}</p>
          <button type="submit" class="button">
            {text.settings.action}
          </button>
        </div>
      )}
    </form>
  );
}
