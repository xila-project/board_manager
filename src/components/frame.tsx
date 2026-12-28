import type { ComponentChildren } from "preact";

import { COMMIT, REPOSITORY, WEBSITE, type Mode } from "../environment.ts";
import { english as text } from "../locales/english.ts";
import { useTheme } from "../theme.ts";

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

/** The band above the page in a frame. The link opens a new tab. */
export function FrameBanner() {
  return (
    <div class="banner">
      <div class="wrap">
        <p>{text.frame.demonstration}</p>
        <a href={location.href} target="_blank" rel="noopener noreferrer">
          {text.frame.complete}
        </a>
      </div>
    </div>
  );
}

export function Header({ children }: { children?: ComponentChildren }) {
  return (
    <header class="top">
      <div class="wrap bar">
        <a class="brand" href="#" aria-label={text.header.home}>
          <span class="brand-mark" />
          <span class="brand-name">{text.name}</span>
        </a>
        <div class="state">
          {children}
          <ThemeButton />
        </div>
      </div>
    </header>
  );
}

export function Footer() {
  return (
    <footer class="foot">
      <div class="wrap">
        <p>
          {text.footer.build}{" "}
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

export function Page({
  mode,
  children,
}: {
  mode: Mode;
  children: ComponentChildren;
}) {
  return (
    <>
      {mode === "framed" && <FrameBanner />}
      <Header />
      <main>
        <div class="wrap">{children}</div>
      </main>
      <Footer />
    </>
  );
}
