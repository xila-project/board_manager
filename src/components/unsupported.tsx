import type { ComponentChildren } from "preact";

import { english as text } from "../locales/english.ts";
import { addressOf } from "../route.ts";

/** In the place of an action that needs Web Serial, with another way to do it. */
export function Unsupported({ children }: { children?: ComponentChildren }) {
  return (
    <div class="warning stack">
      <p>{text.unsupported}</p>
      {children}
      <a class="button secondary" href={addressOf("board")}>
        {text.start.explore}
      </a>
    </div>
  );
}
