import type { ComponentChildren } from "preact";
import { useEffect, useRef } from "preact/hooks";

let navigated = false;
addEventListener("hashchange", () => {
  navigated = true;
});

/**
 * The title of a view. After a change of the view it takes the focus, so that a
 * screen reader reads it. The first view does not take the focus from the page
 * around a frame. `replaces` tells that this title replaces another part of the
 * same view, which possibly had the focus.
 */
export function Title({
  replaces = false,
  children,
}: {
  replaces?: boolean;
  children: ComponentChildren;
}) {
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (!navigated && !replaces) return;
    scrollTo(0, 0);
    title.current?.focus({ preventScroll: true });
  }, []);
  return (
    <h1 ref={title} tabIndex={-1}>
      {children}
    </h1>
  );
}
