import type { ComponentChildren, ComponentType } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";

import { Facts } from "../components/facts.tsx";
import { Title } from "../components/title.tsx";
import { BOARDS } from "../firmware/boards.ts";
import { formatDay, formatSize } from "../format.ts";
import { english } from "../locales/english.ts";
import { addressOf } from "../route.ts";
import {
  BoardSession,
  isSignedIn,
  type BoardSnapshot,
} from "../serial/board_session.ts";
import {
  connectionErrorOf,
  type ConnectionError,
} from "../serial/connection.ts";
import type {
  ConsoleModule,
  Identity,
  Status,
} from "../serial/console_module.ts";
import { hasWebSerial } from "../serial/support.ts";

const text = english.connection;

/** The errors with a text of the board, or for a report of the problem. */
const CODES_WITH_DETAIL: ReadonlySet<string> = new Set([
  "failed",
  "not-available",
  "protocol",
  "unknown",
]);

function Failure({ error }: { error: ConnectionError }) {
  return (
    <div class="stack" role="alert">
      <p class="error">{text.errors[error.code] ?? text.errors.unknown}</p>
      {CODES_WITH_DETAIL.has(error.code) && error.message && (
        <p class="mono dim detail">{error.message}</p>
      )}
    </div>
  );
}

/** Text of the board: a day that is not a day stays as it is. */
function readDay(value: string): string {
  return Number.isNaN(Date.parse(`${value}T00:00:00Z`))
    ? value
    : formatDay(value);
}

function nameOf({ board }: Identity): string {
  const known = BOARDS.find(({ identifier }) => identifier === board);
  return known?.name ?? board ?? text.unknownBoard;
}

function factsOf(identity: Identity): [string, string][] {
  const { version, buildDate, commit, storageFree, storageSize } = identity;
  const rows: [string, string | undefined][] = [
    [text.firmware, version && `Xila ${version}`],
    [text.built, buildDate && readDay(buildDate)],
    [text.commit, commit?.slice(0, 10)],
    [
      text.storage,
      storageFree === undefined || storageSize === undefined
        ? undefined
        : text.storageValue(formatSize(storageFree), formatSize(storageSize)),
    ],
  ];
  return rows.filter((row): row is [string, string] => Boolean(row[1]));
}

function Field({
  id,
  label,
  type = "text",
}: {
  id: string;
  label: string;
  type?: "text" | "password";
}) {
  const properties = {
    id,
    name: id,
    autocomplete: "off",
    autocapitalize: "none",
    spellcheck: false,
    required: true,
  } as const;
  return (
    <div class="field">
      <label for={id}>{label}</label>
      {type === "password" ? (
        <input type="password" {...properties} />
      ) : (
        <input {...properties} />
      )}
    </div>
  );
}

/**
 * Asks for something and sends it to the board. The browser keeps the values:
 * the state of the page never has a password (decision record 0010).
 */
function Form({
  title,
  introduction,
  action,
  working,
  onSubmit,
  onInput,
  children,
}: {
  title: string;
  introduction: ComponentChildren;
  action: string;
  working: string;
  /** Uses the values before it returns, and gives the end of the request. */
  onSubmit: (inputs: HTMLFormControlsCollection) => Promise<void>;
  onInput?: (event: { currentTarget: HTMLElement }) => void;
  children?: ComponentChildren;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const [isWorking, setWorking] = useState(false);
  const [error, setError] = useState<ConnectionError>();

  // The form before it, or the button that connects, is not in the page any more.
  useEffect(() => heading.current?.focus({ preventScroll: true }), []);

  const submit = async (form: HTMLFormElement) => {
    if (isWorking) return;
    setError(undefined);
    setWorking(true);
    try {
      const request = onSubmit(form.elements);
      for (const input of form.querySelectorAll("input"))
        if (input.type === "password") input.value = "";
      await request;
    } catch (cause) {
      setError(connectionErrorOf(cause));
      form.querySelector<HTMLInputElement>("input[type=password]")?.focus();
    } finally {
      setWorking(false);
    }
  };

  return (
    <form
      class="stack"
      aria-labelledby="request"
      {...(onInput && { onInput })}
      onSubmit={(event) => {
        event.preventDefault();
        void submit(event.currentTarget);
      }}
    >
      <h2 id="request" ref={heading} tabIndex={-1}>
        {title}
      </h2>
      {introduction}
      {error && <Failure error={error} />}
      {children}
      {/* A disabled button loses the focus. */}
      <button type="submit" class="button" aria-disabled={isWorking}>
        {action}
      </button>
      <p class="small dim" role="status">
        {isWorking && working}
      </p>
    </form>
  );
}

function valueOf(inputs: HTMLFormControlsCollection, name: string): string {
  const input = inputs.namedItem(name);
  return input instanceof HTMLInputElement ? input.value : "";
}

/** Compares the two inputs. The state of the page never has a password. */
function comparePasswords({ currentTarget }: { currentTarget: HTMLElement }) {
  const [password, repeat] = currentTarget.querySelectorAll<HTMLInputElement>(
    "input[type=password]",
  );
  repeat?.setCustomValidity(
    repeat.value === password?.value ? "" : text.account.different,
  );
}

function SignedIn({ status, userName }: { status: Status; userName: string }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus({ preventScroll: true }), []);
  return (
    <div class="stack">
      <h2 ref={heading} tabIndex={-1}>
        {userName ? text.signedIn.title(userName) : text.signedIn.onConsole}
      </h2>
      <p>
        {status.state === "privileged"
          ? text.signedIn.privileged
          : text.signedIn.unprivileged}
      </p>
      <p class="dim">{text.signedIn.limits}</p>
    </div>
  );
}

/** What the state of the session permits now. */
function Access({
  session,
  snapshot: { status, hasEnded, userName },
}: {
  session: BoardSession;
  snapshot: BoardSnapshot;
}) {
  switch (status.state) {
    case "sign-in-required":
      return (
        <Form
          key="sign-in"
          title={text.signIn.title}
          introduction={
            hasEnded ? (
              <p role="alert">{text.signIn.ended}</p>
            ) : (
              <p>{text.signIn.introduction}</p>
            )
          }
          action={text.signIn.action}
          working={text.signIn.working}
          onSubmit={(inputs) =>
            session.signIn(
              valueOf(inputs, "user-name"),
              valueOf(inputs, "password"),
            )
          }
        >
          <Field id="user-name" label={text.signIn.userName} />
          <Field id="password" label={text.signIn.password} type="password" />
        </Form>
      );
    case "account-required":
      return (
        <Form
          key="account"
          title={text.account.title}
          introduction={<p>{text.account.introduction}</p>}
          action={text.account.action}
          working={text.account.working}
          onInput={comparePasswords}
          onSubmit={(inputs) =>
            session.createFirstAccount(
              valueOf(inputs, "user-name"),
              valueOf(inputs, "password"),
            )
          }
        >
          <Field id="user-name" label={text.signIn.userName} />
          <Field id="password" label={text.signIn.password} type="password" />
          <Field id="repeat" label={text.account.repeat} type="password" />
        </Form>
      );
    case "disabled":
      return (
        <Form
          key="enable"
          title={text.enable.title}
          introduction={
            <>
              <p>{text.enable.introduction}</p>
              <p class="mono dim detail">{text.enable.file}</p>
              <p>{text.enable.administrator}</p>
            </>
          }
          action={text.enable.action}
          working={text.enable.working}
          onSubmit={() => session.enable()}
        />
      );
    default:
      return <SignedIn status={status} userName={userName} />;
  }
}

function ConnectedBoard({
  session,
  snapshot,
}: {
  session: BoardSession;
  snapshot: BoardSnapshot;
}) {
  const { identity, status, isAsleep } = snapshot;
  return (
    <div class="two">
      <div class="stack">
        <Title>{nameOf(identity)}</Title>
        <Facts rows={factsOf(identity)} />
        <button
          type="button"
          class="button secondary"
          onClick={() => void session.disconnect()}
        >
          {isSignedIn(status) ? text.signOut : text.leave}
        </button>
      </div>
      <div>
        {/* The state is possibly old, so the page does not show it. */}
        {isAsleep && <p role="status">{text.asleep}</p>}
        <div hidden={isAsleep}>
          <Access session={session} snapshot={snapshot} />
        </div>
      </div>
    </div>
  );
}

type State =
  | { readonly name: "start"; readonly error?: ConnectionError | undefined }
  | { readonly name: "waiting" }
  | {
      readonly name: "connected";
      readonly session: BoardSession;
      readonly snapshot: BoardSnapshot;
    };

/** Connects one board. The connection ends when the user leaves the view. */
function ConnectionView({ load }: { load: () => Promise<ConsoleModule> }) {
  const [state, setState] = useState<State>({ name: "start" });
  const attempt = useRef<AbortController>(undefined);
  const session = state.name === "connected" ? state.session : undefined;

  useEffect(() => () => attempt.current?.abort(), []);
  useEffect(() => {
    if (session === undefined) return undefined;
    const wake = () => session.wake();
    document.addEventListener("visibilitychange", wake);
    return () => {
      document.removeEventListener("visibilitychange", wake);
      void session.disconnect();
    };
  }, [session]);

  const connect = async () => {
    const { signal } = (attempt.current = new AbortController());
    let port: SerialPort;
    try {
      port = await navigator.serial.requestPort();
    } catch {
      // The user closed the list of ports.
      return;
    }
    if (signal.aborted) return;
    setState({ name: "waiting" });
    try {
      const opened = await BoardSession.open(
        port,
        await load(),
        {
          onChange: (snapshot) =>
            setState((before) =>
              before.name === "connected" ? { ...before, snapshot } : before,
            ),
          onEnd: (error) => setState({ name: "start", error }),
        },
        signal,
      );
      setState({
        name: "connected",
        session: opened,
        snapshot: opened.snapshot,
      });
    } catch (error) {
      setState({
        name: "start",
        error: signal.aborted ? undefined : connectionErrorOf(error),
      });
    }
  };

  if (state.name === "connected")
    return <ConnectedBoard session={state.session} snapshot={state.snapshot} />;
  const error = state.name === "start" ? state.error : undefined;
  return (
    <div class="stack">
      <Title>{text.title}</Title>
      <p class="lead">{text.introduction}</p>
      {!hasWebSerial() ? (
        <div class="warning stack">
          <p>{english.firmware.unsupported}</p>
          <a class="button secondary" href={addressOf("board")}>
            {english.start.explore}
          </a>
        </div>
      ) : state.name === "waiting" ? (
        <>
          <p role="status">{text.waiting}</p>
          <button
            type="button"
            class="button secondary"
            onClick={() => attempt.current?.abort()}
          >
            {english.cancel}
          </button>
        </>
      ) : (
        <>
          {error && <Failure error={error} />}
          <button type="button" class="button" onClick={() => void connect()}>
            {error ? text.again : text.connect}
          </button>
          <p class="small dim">{text.port}</p>
        </>
      )}
    </div>
  );
}

/** The view for one browser module. */
export function connectionView(
  load: () => Promise<ConsoleModule>,
): ComponentType {
  return () => <ConnectionView load={load} />;
}
