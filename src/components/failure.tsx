import type { ReactNode } from "react";

/** An error, for a screen reader too. `detail` is the text of a board or a library. */
export function Failure({
  message,
  detail,
  children,
}: {
  message: string | undefined;
  detail?: string | undefined;
  children?: ReactNode;
}) {
  return (
    <div className="xila-callout stack" data-kind="danger" role="alert">
      <p className="error">{message}</p>
      {detail && <p className="mono detail">{detail}</p>}
      {children}
    </div>
  );
}
