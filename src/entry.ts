import type { Mode } from "./environment.ts";

/** The only origin that can show the complete page in a frame. */
const EMBEDDING_ORIGIN = "https://www.xila.dev";

/** The parts of the window that decide the mode. */
export interface Surroundings {
  readonly top: unknown;
  readonly self: unknown;
  /** `null` in a frame with a sandbox that removes the origin. */
  readonly origin: string;
  readonly location: {
    /** The browser writes this list, not the page around the frame. */
    readonly ancestorOrigins?: Readonly<ArrayLike<string>>;
  };
}

/**
 * Only `src/main.ts` uses this module, and it imports no other code: the
 * demonstration would share a file with it, and could then load the serial code.
 */
export function modeOf({ top, self, origin, location }: Surroundings): Mode {
  if (top === self) return "complete";
  const ancestors = location.ancestorOrigins;
  return origin !== "null" &&
    ancestors?.length === 1 &&
    ancestors[0] === EMBEDDING_ORIGIN
    ? "embedded"
    : "framed";
}
