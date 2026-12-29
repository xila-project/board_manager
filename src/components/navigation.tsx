import { english as text } from "../locales/english.ts";
import { addressOf, VIEWS, type BoardPage, type View } from "../route.ts";

export function Navigation({
  current,
  page = "demonstration",
  views = VIEWS,
}: {
  current: View;
  page?: BoardPage;
  views?: readonly View[];
}) {
  return (
    <nav class="tabs" aria-label={text.navigation}>
      {views.map((view) => (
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
