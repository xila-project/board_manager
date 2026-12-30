import type { ComponentChildren } from "preact";
import { useEffect, useRef } from "preact/hooks";

import { isEmbedded } from "../embedding.ts";

let navigated = false;
addEventListener("hashchange", () => {
  navigated = true;
});

/** Shows the start of the page, and moves the focus to a title there. */
export function focusTitle(title: HTMLElement | null): void {
  scrollTo(0, 0);
  // The page around the frame of the website scrolls too.
  if (isEmbedded()) document.body.scrollIntoView();
  title?.focus({ preventScroll: true });
}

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
    if (navigated || replaces) focusTitle(title.current);
  }, []);
  // The website has its own main title.
  const Heading = isEmbedded() ? "h2" : "h1";
  return (
    <Heading class="title" ref={title} tabIndex={-1}>
      {children}
    </Heading>
  );
}
