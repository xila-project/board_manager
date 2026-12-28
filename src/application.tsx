import { render } from "preact";

import { Page } from "./components/frame.tsx";
import { StartView } from "./views/start.tsx";

export function start(): void {
  const root = document.getElementById("application");
  if (root === null) throw new Error("the page has no application element");
  render(
    <Page>
      <StartView />
    </Page>,
    root,
  );
}
