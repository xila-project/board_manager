import { english as text } from "../locales/english.ts";

/** The messages of an operation, for a report of a problem. Closed at the start. */
export function Log({ lines }: { lines: readonly string[] }) {
  if (lines.length === 0) return null;
  return (
    <details class="log">
      <summary>{text.log}</summary>
      {/* The keyboard can move a long log only when it takes the focus. */}
      <pre class="mono" tabIndex={0} role="group" aria-label={text.log}>
        {lines.join("\n")}
      </pre>
    </details>
  );
}
