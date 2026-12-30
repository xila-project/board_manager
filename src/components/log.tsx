import { english as text } from "../locales/english.ts";

/** The messages of an operation, for a report of a problem. Closed at the start. */
export function Log({ lines }: { lines: readonly string[] }) {
  if (lines.length === 0) return null;
  return (
    <details className="xila-details log">
      <summary>{text.log}</summary>
      <div className="xila-code">
        {/* The keyboard can move a long log only when it takes the focus. */}
        <pre tabIndex={0} role="group" aria-label={text.log}>
          {lines.join("\n")}
        </pre>
      </div>
    </details>
  );
}
