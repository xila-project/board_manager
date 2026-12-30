/** The commit that the page was built from. */
declare const __COMMIT__: string;

export const COMMIT = __COMMIT__;
export const REPOSITORY = "https://github.com/xila-project/board_manager";
export const WEBSITE = "https://www.xila.dev";

/**
 * How the page runs (decision record 0012). `embedded` is the complete page in
 * a frame of the website. `framed` is the demonstration in another frame: it
 * loads no serial code.
 */
export type Mode = "complete" | "embedded" | "framed";
