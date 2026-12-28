/** The commit that the page was built from. */
declare const __COMMIT__: string;

export const COMMIT = __COMMIT__;
export const REPOSITORY = "https://github.com/xila-project/board_manager";
export const WEBSITE = "https://www.xila.dev";

/**
 * How the page runs. `framed` is the demonstration in another page: it loads no
 * serial code (decision record 0003).
 */
export type Mode = "complete" | "framed";
