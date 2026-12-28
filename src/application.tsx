import { render, type ComponentType } from "preact";
import { useEffect, useLayoutEffect, useState } from "preact/hooks";

import { Page } from "./components/frame.tsx";
import type { Mode } from "./environment.ts";
import { english as text } from "./locales/english.ts";
import { readRoute, restoreView, type Route } from "./route.ts";
import { Demonstration } from "./views/demonstration.tsx";
import { StartView } from "./views/start.tsx";

function titleOf(route: Route): string {
  switch (route.page) {
    case "start":
      return text.product;
    case "firmware":
      return text.title(text.firmware.title);
    case "demonstration":
      return text.title(text.views[route.view]);
  }
}

/** The views that load serial code. Only the complete page gives them. */
interface SerialViews {
  readonly Firmware?: ComponentType;
}

function Application({ mode, Firmware }: { mode: Mode } & SerialViews) {
  const [route, setRoute] = useState(() => readRoute(location.hash, mode));

  // Before the first paint, so that no change of the address is missed.
  useLayoutEffect(() => {
    const change = () => {
      if (!restoreView()) setRoute(readRoute(location.hash, mode));
    };
    addEventListener("hashchange", change);
    return () => removeEventListener("hashchange", change);
  }, [mode]);

  useEffect(() => {
    document.title = titleOf(route);
  }, [route]);

  return (
    <Page mode={mode} route={route}>
      {route.page === "demonstration" ? (
        <Demonstration view={route.view} />
      ) : route.page === "firmware" && Firmware ? (
        <Firmware />
      ) : (
        <StartView />
      )}
    </Page>
  );
}

export function start(mode: Mode, views: SerialViews = {}): void {
  const root = document.getElementById("application");
  if (root === null) throw new Error("the page has no application element");
  render(<Application mode={mode} {...views} />, root);
}
