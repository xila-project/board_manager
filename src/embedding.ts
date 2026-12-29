import { WEBSITE } from "./environment.ts";
import type { SupportedBoard } from "./firmware/boards.ts";
import type { Variant } from "./firmware/release.ts";

/**
 * The complete page as a part of a page of the website.
 * documentation/embedding.md describes the messages.
 */
const HEIGHT = "xila-board-manager-height";
const RESULT = "xila-board-manager-result";
const THEME = "xila-board-manager-theme";

const send = (message: object) => window.parent.postMessage(message, WEBSITE);

const root = () => document.documentElement;

/** Whether the page has the layout for the frame of the website. */
export const isEmbedded = () => root().dataset["layout"] === "embedded";

/** Selects the layout, and starts the messages. Call it before the first view. */
export function embed(): void {
  root().dataset["layout"] = "embedded";
  addEventListener("message", ({ origin, source, data }: MessageEvent) => {
    if (origin !== WEBSITE || source !== window.parent) return;
    const { type, theme } = (data ?? {}) as { type?: unknown; theme?: unknown };
    // Not stored: it is not a selection of the user in this page.
    if (type === THEME && (theme === "light" || theme === "dark"))
      root().dataset["theme"] = theme;
  });
  // Another page opens in the place of the website, not in its frame.
  addEventListener("click", ({ target }) => {
    const link = target instanceof Element && target.closest("a");
    if (link && link.origin !== location.origin) link.target = "_top";
  });
  new ResizeObserver(() => {
    const height = Math.ceil(document.body.getBoundingClientRect().height);
    send({ type: HEIGHT, height });
  }).observe(document.body);
}

/** The time in which the page around the frame scrolls. */
const SCROLL_MILLISECONDS = 100;

/**
 * Shows something at a fixed place of the window. The frame is as high as its
 * content, so its middle is possibly not visible: the styles then need the part
 * that the user sees, which only the browser knows. The button that the user
 * selected moves to the lower edge first, which makes this part large.
 */
export function showInView(show: () => void): void {
  if (!isEmbedded()) return show();
  const button = document.activeElement;
  if (button !== document.body)
    button?.scrollIntoView({ block: "end", behavior: "instant" });
  const visible = new IntersectionObserver(([entry]) => {
    visible.disconnect();
    if (entry) {
      const { top, height } = entry.intersectionRect;
      root().style.setProperty("--visible-top", `${top}px`);
      root().style.setProperty("--visible-height", `${height}px`);
    }
    show();
  });
  setTimeout(() => visible.observe(document.body), SCROLL_MILLISECONDS);
}

/**
 * Tells the website that an installation or an update ended, so that it can
 * count them. Only these three values leave the frame. Outside the frame of the
 * website, the page sends nothing.
 */
export function reportResult(
  action: Variant,
  { identifier }: SupportedBoard,
  result: "success" | "failure" | "cancelled",
): void {
  if (isEmbedded()) send({ type: RESULT, action, board: identifier, result });
}
