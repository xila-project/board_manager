import type { Mode } from "./environment.ts";

export const VIEWS = ["board", "applications", "settings"] as const;
export type View = (typeof VIEWS)[number];

/** `board` is the text of the address, possibly without a board of this name. */
export interface FirmwareRoute {
  readonly page: "firmware";
  readonly board?: string;
}

/** What the page shows. An address never starts an operation. */
export type Route =
  | { readonly page: "start" }
  | FirmwareRoute
  /** The views of a real board need its sign-in. */
  | { readonly page: "connection"; readonly view: View }
  | { readonly page: "demonstration"; readonly view: View };

/** The pages with the views of a board. */
export type BoardPage = "demonstration" | "connection";

export function addressOf(
  view: View,
  page: BoardPage = "demonstration",
): string {
  return `#${page}/${view}`;
}

export const FIRMWARE_ADDRESS = "#firmware";
/** The address that selects a board. Other websites use it. */
export function addressOfBoard(identifier: string): string {
  return `${FIRMWARE_ADDRESS}/${identifier}`;
}

export const CONNECTION_ADDRESS = "#connection";

const viewOf = (name: string | undefined): View =>
  VIEWS.find((view) => view === name) ?? "board";

/** Reads the fragment of an address. An unknown fragment gives the first view. */
export function readRoute(fragment: string, mode: Mode): Route {
  const [page, name] = fragment.replace(/^#/, "").split("/");
  if (page !== "demonstration" && mode !== "framed") {
    if (page === "firmware") return { page, ...(name && { board: name }) };
    if (page === "connection") return { page, view: viewOf(name) };
    return { page: "start" };
  }
  return { page: "demonstration", view: viewOf(name) };
}

let hasSession = false;
let onSessionEnd: (() => void) | undefined;

/**
 * The user is signed in on a board, until the returned function is called. A
 * new view would end the session without a question. An operation has its own
 * listener, because the browser keeps one of two equal listeners.
 */
export function guardSession(): () => void {
  const keepPage = (event: BeforeUnloadEvent) => event.preventDefault();
  hasSession = true;
  addEventListener("beforeunload", keepPage);
  return () => {
    hasSession = false;
    removeEventListener("beforeunload", keepPage);
    onSessionEnd?.();
  };
}

/**
 * Restores the address of a session that the new one would end. Returns the new
 * address for `leaveSession`, or undefined if no session ends. If the session
 * ends before the answer of the user, `onEnd` closes the question.
 */
export function keepSession(
  { oldURL }: HashChangeEvent,
  { page }: Route,
  onEnd: () => void,
): string | undefined {
  if (!hasSession || page === "connection") return undefined;
  const address = location.hash;
  history.pushState(null, "", oldURL);
  onSessionEnd = onEnd;
  return address;
}

/** Opens an address that `keepSession` returned, after a question. */
export function leaveSession(address: string): void {
  hasSession = false;
  location.hash = address;
}

let held: string | undefined;

/**
 * Keeps the view until the returned function is called. The Back button must not
 * hide an operation that changes a board.
 */
export function holdView(): () => void {
  held = location.href;
  return () => {
    held = undefined;
  };
}

/** Restores the address of a view that must stay. Returns false without such a view. */
export function restoreView(): boolean {
  if (held === undefined) return false;
  history.pushState(null, "", held);
  return true;
}
