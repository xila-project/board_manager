import { render } from "preact";
import { useEffect, useState } from "preact/hooks";

import { Page } from "./components/frame.tsx";
import type { Mode } from "./environment.ts";
import { english as text } from "./locales/english.ts";
import { readRoute, restoreView } from "./route.ts";
import { Demonstration } from "./views/demonstration.tsx";
import { StartView } from "./views/start.tsx";

function Application({ mode }: { mode: Mode }) {
  const [route, setRoute] = useState(() => readRoute(location.hash, mode));

  useEffect(() => {
    const change = () => {
      if (!restoreView()) setRoute(readRoute(location.hash, mode));
    };
    addEventListener("hashchange", change);
    return () => removeEventListener("hashchange", change);
  }, [mode]);

  useEffect(() => {
    document.title =
      route.page === "demonstration"
        ? text.title(text.views[route.view])
        : text.product;
  }, [route]);

  return (
    <Page mode={mode} route={route}>
      {route.page === "demonstration" ? (
        <Demonstration view={route.view} />
      ) : (
        <StartView />
      )}
    </Page>
  );
}

export function start(mode: Mode): void {
  const root = document.getElementById("application");
  if (root === null) throw new Error("the page has no application element");
  render(<Application mode={mode} />, root);
}
