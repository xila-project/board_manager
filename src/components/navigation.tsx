import { english as text } from "../locales/english.ts";
import { addressOf, VIEWS, type BoardPage, type View } from "../route.ts";

export function Navigation({
  current,
  page = "demonstration",
}: {
  current: View;
  page?: BoardPage;
}) {
  return (
    <nav class="tabs" aria-label={text.navigation}>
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
