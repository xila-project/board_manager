import type { Mode } from "./environment.ts";

export const VIEWS = ["board", "applications", "settings"] as const;
export type View = (typeof VIEWS)[number];

/** What the page shows. An address never starts an operation. */
export type Route =
  | { readonly page: "start" }
  | { readonly page: "demonstration"; readonly view: View };

export function addressOf(view: View): string {
  return `#demonstration/${view}`;
}

/** Reads the fragment of an address. An unknown fragment gives the first view. */
export function readRoute(fragment: string, mode: Mode): Route {
  const [page, name] = fragment.replace(/^#/, "").split("/");
  if (page !== "demonstration" && mode === "complete") return { page: "start" };
  return {
    page: "demonstration",
    view: VIEWS.find((view) => view === name) ?? VIEWS[0],
  };
}
