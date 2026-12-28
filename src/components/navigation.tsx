import { english as text } from "../locales/english.ts";
import { addressOf, VIEWS, type View } from "../route.ts";

export function Navigation({ current }: { current: View }) {
  return (
    <nav class="tabs" aria-label={text.navigation}>
      {VIEWS.map((view) => (
        <a
          key={view}
          href={addressOf(view)}
          aria-current={view === current ? "page" : undefined}
        >
          {text.views[view]}
        </a>
      ))}
    </nav>
  );
}
