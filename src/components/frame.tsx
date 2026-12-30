import type { ReactNode } from "react";
import { SiteFooter } from "xila-web-interface/parts/footer";
import { SiteHeader } from "xila-web-interface/parts/header";
import { ThemeButton } from "xila-web-interface/parts/theme_button";

import { COMMIT, REPOSITORY, WEBSITE, type Mode } from "../environment.ts";
import { english as text } from "../locales/english.ts";
import {
  addressOf,
  CONNECTION_ADDRESS,
  FIRMWARE_ADDRESS,
  type Route,
  type View,
} from "../route.ts";
import { Navigation } from "./navigation.tsx";

const PAGES = [
  { page: "firmware", href: FIRMWARE_ADDRESS },
  { page: "connection", href: CONNECTION_ADDRESS },
  { page: "demonstration", href: addressOf("board") },
] as const;

/** The frame of another site has only the demonstration, thus no other page. */
function Header({ mode, route }: { mode: Mode; route: Route }) {
  const { home, theme, pages, ...labels } = text.header;
  const isFramed = mode === "framed";
  return (
    <header className="top">
      <SiteHeader
        home={{ href: "#", label: home, name: text.name }}
        links={(isFramed ? [] : PAGES).map(({ page, href }) => ({
          label: pages[page],
          href,
          current: page === route.page ? "true" : undefined,
        }))}
        labels={labels}
        tools={<ThemeButton labels={theme} />}
        menu={!isFramed && <ThemeButton labels={theme} showLabel />}
      />
    </header>
  );
}

/**
 * Above each view of the demonstration. In a frame, its link opens the complete
 * page in a new tab.
 */
function DemonstrationBanner({ mode, view }: { mode: Mode; view: View }) {
  return (
    <section className="banner" aria-label={text.demonstration.name}>
      <strong>{text.demonstration.title}</strong>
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
    </section>
  );
}

function Footer() {
  return (
    <SiteFooter>
      <span>
        {text.footer.page}{" "}
        <a className="mono" href={`${REPOSITORY}/commit/${COMMIT}`}>
          {COMMIT.slice(0, 10)}
        </a>
      </span>
      <a href={REPOSITORY}>{text.footer.source}</a>
      <a href={`${REPOSITORY}/issues`}>{text.footer.problem}</a>
      <a href={WEBSITE}>{text.footer.website}</a>
    </SiteFooter>
  );
}

/** In the place of the header: the ways to the other views and pages. */
function EmbeddedBar({ route }: { route: Route }) {
  return (
    <div className="embedded-bar">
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
  children: ReactNode;
}) {
  const view = route.page === "demonstration" ? route.view : undefined;
  const isEmbedded = mode === "embedded";
  // The website has its own main part.
  const Main = isEmbedded ? "div" : "main";
  return (
    <>
      {isEmbedded ? (
        <EmbeddedBar route={route} />
      ) : (
        <Header mode={mode} route={route} />
      )}
      {view && <DemonstrationBanner mode={mode} view={view} />}
      <Main className="main">
        {view && <Navigation current={view} page="demonstration" />}
        {children}
      </Main>
      {!isEmbedded && <Footer />}
    </>
  );
}
