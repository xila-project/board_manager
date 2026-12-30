import { buttonVariants } from "xila-web-interface/ui/button";

import { WEBSITE } from "../environment.ts";
import { english as text } from "../locales/english.ts";
import { addressOf } from "../route.ts";

/** In the place of an action that needs Web Serial, with another way to do it. */
export function Unsupported() {
  const { message, link } = text.unsupported;
  return (
    <div className="xila-callout stack" data-kind="caution">
      <p>
        {message} <a href={`${WEBSITE}${link.path}`}>{link.name}</a>
      </p>
      <a
        className={buttonVariants({ variant: "outline" })}
        href={addressOf("board")}
      >
        {text.start.explore}
      </a>
    </div>
  );
}
