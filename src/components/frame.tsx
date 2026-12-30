import type { ComponentChildren } from "preact";

import { COMMIT, REPOSITORY, WEBSITE, type Mode } from "../environment.ts";
import { english as text } from "../locales/english.ts";
import { addressOf, type Route, type View } from "../route.ts";
import { useTheme } from "../theme.ts";
import { Navigation } from "./navigation.tsx";

function ThemeButton() {
  const [theme, change] = useTheme();
  const label =
    theme === "dark" ? text.header.theme.light : text.header.theme.dark;
  return (
    <button
      type="button"
      class="icon-button"
      aria-label={label}
      title={label}
      onClick={change}
    >
      <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
        <circle
          cx="10"
          cy="10"
          r="7.25"
          fill="none"
          stroke="currentColor"
          stroke-width="1.5"
        />
        <path d="M10 2.75a7.25 7.25 0 0 1 0 14.5z" fill="currentColor" />
      </svg>
    </button>
  );
}

/**
 * The band above each view of the demonstration. In a frame, its link opens the
 * complete page in a new tab.
 */
function DemonstrationBanner({ mode, view }: { mode: Mode; view: View }) {
  return (
    <section class="banner" aria-label={text.demonstration.name}>
      <div class="wrap">
        <p>
          <strong>{text.demonstration.title}</strong>
        </p>
        {mode === "framed" ? (
          <a
            href={new URL(addressOf(view), location.href).href}
            target="_blank"
            rel="noopener noreferrer"
          >
            {text.frame.complete}
          </a>
        ) : (
          <a href="#">{text.demonstration.leave}</a>
        )}
      </div>
    </section>
  );
}

function Header({ children }: { children?: ComponentChildren }) {
  return (
    <header class="top">
      <div class="wrap bar">
        <a class="brand" href="#" aria-label={text.header.home}>
          <span class="brand-mark" />
          <span class="brand-name">{text.name}</span>
        </a>
        {children}
        <ThemeButton />
      </div>
    </header>
  );
}

function Footer() {
  return (
    <footer class="foot">
      <div class="wrap">
        <p>
          {text.footer.page}{" "}
          <a class="mono" href={`${REPOSITORY}/commit/${COMMIT}`}>
            {COMMIT.slice(0, 10)}
          </a>
        </p>
        <a href={REPOSITORY}>{text.footer.source}</a>
        <a href={`${REPOSITORY}/issues`}>{text.footer.problem}</a>
        <a href={WEBSITE}>{text.footer.website}</a>
      </div>
    </footer>
  );
}

/** In the place of the header: the ways to the other views and pages. */
function EmbeddedBar({ route }: { route: Route }) {
  return (
    <div class="embedded-bar small">
      {(route.page === "firmware" || route.page === "connection") && (
        <a href="#">{text.frame.overview}</a>
      )}
      <a href={REPOSITORY}>{text.footer.source}</a>
      <a href={location.href} target="_blank" rel="noopener noreferrer">
        {text.frame.full}
      </a>
    </div>
  );
}

export function Page({
  mode,
  route,
  children,
}: {
  mode: Mode;
  route: Route;
  children: ComponentChildren;
}) {
  const view = route.page === "demonstration" ? route.view : undefined;
  const navigation = view && <Navigation current={view} />;
  const isEmbedded = mode === "embedded";
  // The website has its own main part.
  const Main = isEmbedded ? "div" : "main";
  return (
    <>
      {view && <DemonstrationBanner mode={mode} view={view} />}
      {isEmbedded ? (
        <EmbeddedBar route={route} />
      ) : (
        <Header>{navigation}</Header>
      )}
      <Main class="main">
        <div class="wrap">
          {isEmbedded && navigation}
          {children}
        </div>
      </Main>
      {!isEmbedded && <Footer />}
    </>
  );
}
