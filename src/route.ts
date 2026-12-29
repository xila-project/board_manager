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

/** The views of a real board. */
export const CONNECTION_VIEWS = ["board", "applications"] as const;

export const FIRMWARE_ADDRESS = "#firmware";
/** The address that selects a board. Other websites use it. */
export function addressOfBoard(identifier: string): string {
  return `${FIRMWARE_ADDRESS}/${identifier}`;
}

export const CONNECTION_ADDRESS = "#connection";

const viewOf = (name: string | undefined, views: readonly View[]): View =>
  views.find((view) => view === name) ?? "board";

/** Reads the fragment of an address. An unknown fragment gives the first view. */
export function readRoute(fragment: string, mode: Mode): Route {
  const [page, name] = fragment.replace(/^#/, "").split("/");
  if (page !== "demonstration" && mode === "complete") {
    if (page === "firmware") return { page, ...(name && { board: name }) };
    if (page === "connection")
      return { page, view: viewOf(name, CONNECTION_VIEWS) };
    return { page: "start" };
  }
  return { page: "demonstration", view: viewOf(name, VIEWS) };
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
