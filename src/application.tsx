import { render, type ComponentType } from "preact";
import { useEffect, useLayoutEffect, useState } from "preact/hooks";

import { Page } from "./components/frame.tsx";
import type { Mode } from "./environment.ts";
import { english as text } from "./locales/english.ts";
import {
  readRoute,
  restoreView,
  type FirmwareRoute,
  type Route,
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
      return text.title(text.connection.title);
    case "demonstration":
      return text.title(text.views[route.view]);
  }
}

/** The views that load serial code. Only the complete page gives them. */
interface SerialViews {
  readonly Firmware?: ComponentType<{ route: FirmwareRoute }>;
  /** Missing in a build without the browser module of `tools`. */
  readonly Connection?: ComponentType;
}

function Application({
  mode,
  Firmware,
  Connection,
}: { mode: Mode } & SerialViews) {
  const [address, setAddress] = useState(() => readRoute(location.hash, mode));
  const route: Route =
    address.page === "connection" && !Connection ? { page: "start" } : address;

  // Before the first paint, so that no change of the address is missed.
  useLayoutEffect(() => {
    const change = () => {
      if (!restoreView()) setAddress(readRoute(location.hash, mode));
    };
    addEventListener("hashchange", change);
    return () => removeEventListener("hashchange", change);
  }, [mode]);

  useEffect(() => {
    document.title = titleOf(route);
  }, [address]);

  return (
    <Page mode={mode} route={route}>
      {route.page === "demonstration" ? (
        <Demonstration view={route.view} />
      ) : route.page === "firmware" && Firmware ? (
        <Firmware route={route} />
      ) : route.page === "connection" && Connection ? (
        <Connection />
      ) : (
        <StartView canConnect={Connection !== undefined} />
      )}
    </Page>
  );
}

export function start(mode: Mode, views: SerialViews = {}): void {
  const root = document.getElementById("application");
  if (root === null) throw new Error("the page has no application element");
  render(<Application mode={mode} {...views} />, root);
}
