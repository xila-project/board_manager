import { WEBSITE } from "../environment.ts";
import { english as text } from "../locales/english.ts";

export function StartView() {
  return (
    <div class="stack">
      <h1 tabIndex={-1}>{text.start.title}</h1>
      <p class="lead">{text.start.development}</p>
      <a class="button" href={`${WEBSITE}/board-flasher/`}>
        {text.start.flasher}
      </a>
    </div>
  );
}
