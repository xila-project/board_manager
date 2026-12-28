import type { CatalogEntry } from "../board.ts";
import entries from "./catalog.json" with { type: "json" };

interface SimulatedEntry extends CatalogEntry {
  readonly previous: { readonly version: string; readonly size: number };
}

/**
 * The applications of the demonstration. The names, versions and sizes are the
 * ones of registry.xila.dev on 28 December 2026. The icons come from
 * xila-project/applications at 938c0366, the captures from public/screens of
 * xila-project/website. The list has no Shortcuts, which has no capture.
 */
export const SIMULATED_CATALOG: readonly SimulatedEntry[] = entries;

/** The version of an application before the one of the catalog. */
export function previousVersion(name: string): CatalogEntry {
  const entry = SIMULATED_CATALOG.find((candidate) => candidate.name === name);
  if (entry === undefined) throw new Error(`no application ${name}`);
  return { ...entry, ...entry.previous };
}
