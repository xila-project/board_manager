import { english as text } from "../locales/english.ts";
import { addressOf } from "../route.ts";

/** In the place of an action that needs Web Serial. */
export function Unsupported() {
  return (
    <div class="warning stack">
      <p>{text.unsupported}</p>
      <a class="button secondary" href={addressOf("board")}>
        {text.start.explore}
      </a>
    </div>
  );
}
