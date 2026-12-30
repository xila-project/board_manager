import {
  useEffect,
  useLayoutEffect,
  useState,
  type ComponentType,
} from "react";
import { createRoot } from "react-dom/client";
import { PolicyProvider } from "xila-web-interface/parts/policy_provider";

import { Page } from "./components/frame.tsx";
import type { Mode } from "./environment.ts";
import { english as text } from "./locales/english.ts";
import {
  readRoute,
  restoreView,
  type FirmwareRoute,
  type Route,
  type View,
} from "./route.ts";
import { Demonstration } from "./views/demonstration.tsx";
import { StartView } from "./views/start.tsx";

function titleOf(route: Route): string {
  switch (route.page) {
    case "start":
      return text.product;
    case "firmware":
      return text.title(text.firmware.title);
    case "connection":
      return text.title(
        route.view === "board" ? text.connection.title : text.views[route.view],
      );
    case "demonstration":
      return text.title(text.views[route.view]);
  }
}

/** The views that load serial code. Only the complete page gives them. */
interface SerialViews {
  readonly Firmware?: ComponentType<{ route: FirmwareRoute }>;
  readonly Connection?: ComponentType<{ view: View }>;
}

function Application({
  mode,
  Firmware,
  Connection,
}: { mode: Mode } & SerialViews) {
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
        <Firmware route={route} />
      ) : route.page === "connection" && Connection ? (
        <Connection view={route.view} />
      ) : (
        <StartView />
      )}
    </Page>
  );
}

export function start(mode: Mode, views: SerialViews = {}): void {
  const root = document.getElementById("application");
  if (root === null) throw new Error("the page has no application element");
  createRoot(root).render(
    <PolicyProvider>
      <Application mode={mode} {...views} />
    </PolicyProvider>,
  );
}
