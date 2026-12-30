import { english as text } from "../locales/english.ts";
import { addressOf, VIEWS, type BoardPage, type View } from "../route.ts";

/** The views of a board. */
export function Navigation({
  current,
  page,
}: {
  current: View;
  page: BoardPage;
}) {
  return (
    <nav className="xila-navigation views" aria-label={text.navigation}>
      {VIEWS.map((view) => (
        <a
          key={view}
          href={addressOf(view, page)}
          aria-current={view === current ? "page" : undefined}
        >
          {text.views[view]}
        </a>
      ))}
    </nav>
  );
}
