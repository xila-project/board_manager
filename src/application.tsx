import { render } from "preact";

import { Page } from "./components/frame.tsx";
import type { Mode } from "./environment.ts";
import { StartView } from "./views/start.tsx";

export function start(mode: Mode): void {
  const root = document.getElementById("application");
  if (root === null) throw new Error("the page has no application element");
  render(
    <Page mode={mode}>
      <StartView />
    </Page>,
    root,
  );
}
