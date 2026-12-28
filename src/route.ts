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
  | { readonly page: "connection" }
  | { readonly page: "demonstration"; readonly view: View };

export function addressOf(view: View): string {
  return `#demonstration/${view}`;
}

export const FIRMWARE_ADDRESS = "#firmware";
/** The address that selects a board. Other websites use it. */
export function addressOfBoard(identifier: string): string {
  return `${FIRMWARE_ADDRESS}/${identifier}`;
}

export const CONNECTION_ADDRESS = "#connection";

/** Reads the fragment of an address. An unknown fragment gives the first view. */
export function readRoute(fragment: string, mode: Mode): Route {
  const [page, name] = fragment.replace(/^#/, "").split("/");
  if (page !== "demonstration" && mode === "complete") {
    if (page === "firmware") return { page, ...(name && { board: name }) };
    return { page: page === "connection" ? page : "start" };
  }
  return {
    page: "demonstration",
    view: VIEWS.find((view) => view === name) ?? VIEWS[0],
  };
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
