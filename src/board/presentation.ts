import type { CatalogEntry } from "./board.ts";
import { SIMULATED_CATALOG } from "./simulated/catalog.ts";

/** The icon of an application that the page does not know. */
const UNKNOWN_COLOR = "#545658";

/**
 * The displayed name, the icon and the capture of an application. The registry
 * and the record of a board have none of them, so the page knows only the ones
 * of its demonstration. Another application has its package name.
 */
export function presentationOf(
  name: string,
): Pick<CatalogEntry, "name" | "displayName" | "icon" | "screen"> {
  const known = SIMULATED_CATALOG.find((entry) => entry.name === name);
  if (known) {
    const { displayName, icon, screen } = known;
    return { name, displayName, icon, ...(screen && { screen }) };
  }
  const letters = name.slice(name.lastIndexOf(".") + 1);
  const text = letters.charAt(0).toUpperCase() + letters.charAt(1);
  return { name, displayName: name, icon: { text, color: UNKNOWN_COLOR } };
}
