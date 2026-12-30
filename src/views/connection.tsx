import { loadConsole } from "#console_module";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Button, buttonVariants } from "xila-web-interface/ui/button";

import { BoardError } from "../board/board.ts";
import { Facts } from "../components/facts.tsx";
import { Failure } from "../components/failure.tsx";
import {
  emptyPasswords,
  takePassword,
  TextField,
  valueOf,
} from "../components/field.tsx";
import { Navigation } from "../components/navigation.tsx";
import { Title } from "../components/title.tsx";
import { Unsupported } from "../components/unsupported.tsx";
import { BOARDS } from "../firmware/boards.ts";
import { formatDay, formatSize } from "../format.ts";
import { english } from "../locales/english.ts";
import { FIRMWARE_ADDRESS, guardSession, type View } from "../route.ts";
import {
  BoardSession,
  isSignedIn,
  type BoardSnapshot,
  type Credentials,
} from "../serial/board_session.ts";
import {
  connectionErrorOf,
  type ConnectionError,
} from "../serial/connection.ts";
import type { Identity, Status } from "../serial/console_module.ts";
import { SerialBoard } from "../serial/serial_board.ts";
import { hasWebSerial } from "../web_serial.ts";
import { ManagedBoard } from "./managed_board.tsx";
import { describeError } from "./operations.tsx";

const text = english.connection;

type Texts = Partial<Record<string, string>>;

/** The errors that another firmware can correct. An old one can be silent. */
const OLD_FIRMWARE: ReadonlySet<string> = new Set([
  "board-older",
  "no-answer",
  "unsupported",
]);

/** `texts` has the texts of one request, which are better than the general ones. */
function BoardFailure({
  error: { code, message },
  texts,
}: {
  error: { readonly code: string; readonly message: string };
  texts?: Texts | undefined;
}) {
  return (
    <Failure {...describeError(code, message, texts)}>
      {OLD_FIRMWARE.has(code) && (
        <a
          className={buttonVariants({ variant: "outline" })}
          href={FIRMWARE_ADDRESS}
        >
          {english.firmware.title}
        </a>
      )}
    </Failure>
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

/**
 * Asks for something and sends it to the board. The browser keeps the values:
 * the state of the page never has a password (decision record 0010).
 */
function Form({
  title,
  introduction,
  action,
  working,
  errors,
  onSubmit,
  onInput,
  children,
}: {
  title: string;
  introduction: ReactNode;
  action: string;
  working: string;
  errors?: Texts;
  onSubmit: (form: HTMLFormElement) => Promise<void>;
  onInput?: (event: { currentTarget: HTMLElement }) => void;
  children?: ReactNode;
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
      await onSubmit(form);
    } catch (cause) {
      const failure = connectionErrorOf(cause);
      // The page reads the board: the user can send the same input again.
      if (failure.code !== "busy") emptyPasswords(form);
      setError(failure);
      form.querySelector<HTMLInputElement>("input[type=password]")?.focus();
    } finally {
      setWorking(false);
    }
  };

  return (
    <form
      className="stack"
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
      {error && <BoardFailure error={error} texts={errors} />}
      {children}
      {/* A disabled button loses the focus. */}
      <Button type="submit" size="lg" aria-disabled={isWorking}>
        {action}
      </Button>
      <p className="small" role="status">
        {isWorking && working}
      </p>
    </form>
  );
}

/** Reads the inputs one time: the password is not in the page after that. */
function takeCredentials(form: HTMLFormElement): Credentials {
  return {
    userName: valueOf(form, "user-name"),
    password: takePassword(form, "password"),
  };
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

function titleOf(userName: string): string {
  if (userName === "") return text.signedIn.unknownUser;
  // The board gives this name for each member of `sudo` who signed in here.
  if (userName === "root") return text.signedIn.administrator;
  return text.signedIn.title(userName);
}

function SignedIn({ status, userName }: { status: Status; userName: string }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus({ preventScroll: true }), []);
  return (
    <div className="stack">
      <h2 ref={heading} tabIndex={-1}>
        {titleOf(userName)}
      </h2>
      <p>
        {status.state === "privileged"
          ? text.signedIn.privileged
          : text.signedIn.unprivileged}
      </p>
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
          onSubmit={(form) => session.signIn(() => takeCredentials(form))}
        >
          <TextField id="user-name" label={text.signIn.userName} />
          <TextField
            id="password"
            label={text.signIn.password}
            type="password"
          />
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
          errors={{ "invalid-argument": text.account.refused }}
          onInput={comparePasswords}
          onSubmit={(form) =>
            session.createFirstAccount(() => takeCredentials(form))
          }
        >
          <TextField
            id="user-name"
            label={text.signIn.userName}
            rule={text.account.userNameRule}
          />
          <TextField
            id="password"
            label={text.signIn.password}
            rule={text.account.passwordRule}
            type="password"
            autoComplete="new-password"
          />
          <TextField
            id="repeat"
            label={text.account.repeat}
            type="password"
            autoComplete="new-password"
          />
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

/** The user signed in, and the board permits its management. */
function canRead({ state }: Status): boolean {
  return state === "privileged" || state === "unprivileged";
}

function ConnectedBoard({
  session,
  snapshot,
  view,
}: {
  session: BoardSession;
  snapshot: BoardSnapshot;
  view: View;
}) {
  const board = useMemo(() => new SerialBoard(session), [session]);
  if (!canRead(snapshot.status))
    return <Identification session={session} snapshot={snapshot} />;
  return (
    <>
      <Navigation current={view} page="connection" />
      {view === "board" ? (
        <Identification session={session} snapshot={snapshot} />
      ) : (
        <>
          {snapshot.isAsleep && <p>{text.asleep}</p>}
          <div hidden={snapshot.isAsleep}>
            <ManagedBoard
              board={board}
              view={view}
              isHidden={snapshot.isAsleep}
              renderError={(error) =>
                error instanceof BoardError && (
                  <BoardFailure
                    error={{ code: error.kind, message: error.message }}
                  />
                )
              }
            />
          </div>
        </>
      )}
    </>
  );
}

/** Which board it is, and who uses it. */
function Identification({
  session,
  snapshot,
}: {
  session: BoardSession;
  snapshot: BoardSnapshot;
}) {
  const { identity, status, isAsleep } = snapshot;
  return (
    <div className="two">
      <div className="stack">
        <Title replaces>{nameOf(identity)}</Title>
        <Facts rows={factsOf(identity)} />
        <Button variant="outline" onClick={() => void session.disconnect()}>
          {isSignedIn(status) ? text.signOut : text.leave}
        </Button>
      </div>
      <div>
        {/* The state is possibly old, so the page does not show it. */}
        {isAsleep && <p>{text.asleep}</p>}
        <div hidden={isAsleep}>
          <Access session={session} snapshot={snapshot} />
        </div>
      </div>
    </div>
  );
}

/** For a connection that the page does not show. */
const NO_LISTENER = { onChange: () => undefined, onEnd: () => undefined };

type State =
  | { readonly name: "start" }
  | { readonly name: "waiting"; readonly text: string }
  | {
      readonly name: "connected";
      readonly session: BoardSession;
      readonly snapshot: BoardSnapshot;
      /** What occurred before the connection. */
      readonly note?: ReactNode;
    }
  /** After a connection. Without an error, the user ended it. */
  | { readonly name: "end"; readonly error: ConnectionError | undefined };

/** What a screen reader reads when the state changes. An error is an alert. */
function announcementOf(state: State): string {
  if (state.name === "waiting") return state.text;
  if (state.name === "connected" && state.snapshot.isAsleep) return text.asleep;
  if (state.name === "end" && !state.error) return text.disconnected;
  return "";
}

function Disconnected({
  state,
  onConnect,
  onCancel,
}: {
  state: Exclude<State, { name: "connected" }>;
  onConnect: () => void;
  onCancel: () => void;
}) {
  const error = state.name === "end" ? state.error : undefined;
  return (
    <div className="stack">
      {/* The key makes a new title, which takes the focus of the old button. */}
      <Title key={state.name} replaces={state.name !== "start"}>
        {text.title}
      </Title>
      <p className="lead">{text.introduction}</p>
      {!hasWebSerial() ? (
        <Unsupported />
      ) : state.name === "waiting" ? (
        <>
          <p>{state.text}</p>
          <Button size="lg" variant="outline" onClick={onCancel}>
            {english.cancel}
          </Button>
        </>
      ) : (
        <>
          {error && <BoardFailure error={error} />}
          {state.name === "end" && !error && <p>{text.disconnected}</p>}
          <Button size="lg" onClick={onConnect}>
            {error ? text.again : text.connect}
          </Button>
          <p className="small">{text.port}</p>
        </>
      )}
    </div>
  );
}

/** Connects one board. The connection ends when the user leaves the view. */
export function ConnectionView({ view }: { view: View }) {
  const [state, setState] = useState<State>({ name: "start" });
  /** From the click on "Connect" to the end of the connection. */
  const attempt = useRef<AbortController>(undefined);
  const session = state.name === "connected" ? state.session : undefined;

  useEffect(() => () => attempt.current?.abort(), []);
  useEffect(() => {
    if (session === undefined) return undefined;
    const wake = () => session.wake();
    document.addEventListener("visibilitychange", wake);
    return () => document.removeEventListener("visibilitychange", wake);
  }, [session]);

  const isUsed =
    state.name === "connected" && isSignedIn(state.snapshot.status);
  useEffect(() => (isUsed ? guardSession() : undefined), [isUsed]);

  const end = (error?: ConnectionError) => {
    attempt.current = undefined;
    setState({ name: "end", error });
  };

  const open = async (
    port: SerialPort,
    signal: AbortSignal,
  ): Promise<BoardSession> => {
    const session = await BoardSession.open(
      port,
      await loadConsole(),
      {
        onChange: (snapshot) =>
          setState((before) =>
            before.name === "connected"
              ? {
                  ...before,
                  snapshot,
                  // The note stays until somebody signs in or out.
                  note:
                    snapshot.status.state === before.snapshot.status.state &&
                    before.note,
                }
              : before,
          ),
        onEnd: (error) => {
          if (error?.code === "restarted" && !signal.aborted)
            void start(port, signal, session);
          else end(error);
        },
      },
      signal,
    );
    // Not in an effect: a view that closes before its next frame runs none.
    signal.addEventListener("abort", () => void session.disconnect());
    return session;
  };

  const start = async (
    port: SerialPort,
    signal: AbortSignal,
    /** The session that restarted the board. */
    before?: BoardSession,
  ) => {
    setState({
      name: "waiting",
      text: before ? text.restarting : text.waiting,
    });
    try {
      const module = await loadConsole();
      const restart = before?.restarting;
      const hasRestarted = await restart?.hasStopped(
        (port) => BoardSession.open(port, module, NO_LISTENER, signal),
        signal,
      );
      const session = await (restart && hasRestarted
        ? restart.open((port) => open(port, signal), signal)
        : open(port, signal));
      if (before && !hasRestarted) session.needsRestart = before.needsRestart;
      const { snapshot } = session;
      setState({
        name: "connected",
        session,
        snapshot,
        note:
          restart &&
          (hasRestarted ? (
            <p>{text.restarted}</p>
          ) : (
            <BoardFailure error={{ code: "not-restarted", message: "" }} />
          )),
      });
    } catch (error) {
      end(signal.aborted ? undefined : connectionErrorOf(error));
    }
  };

  const connect = async () => {
    // A second attempt would replace the only way to stop the first one.
    if (attempt.current) return;
    const { signal } = (attempt.current = new AbortController());
    let port: SerialPort;
    try {
      port = await navigator.serial.requestPort();
    } catch {
      // The user closed the list of ports.
      attempt.current = undefined;
      return;
    }
    if (!signal.aborted) await start(port, signal);
  };

  return (
    <>
      {/* It exists before its text, so that a screen reader reads each change. */}
      <p className="xila-hidden" role="status">
        {announcementOf(state)}
      </p>
      {state.name === "connected" && state.note && (
        <div className="head">{state.note}</div>
      )}
      {state.name === "connected" ? (
        <ConnectedBoard
          session={state.session}
          snapshot={state.snapshot}
          view={view}
        />
      ) : (
        <Disconnected
          state={state}
          onConnect={() => void connect()}
          onCancel={() => attempt.current?.abort()}
        />
      )}
    </>
  );
}
