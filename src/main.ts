import { modeOf } from "./entry.ts";

// The first module of the page. It loads no view before this test: a frame of
// another site gets the demonstration only, and never the serial code.
// configuration/frame_isolation.ts checks the result of each build.
const mode = modeOf(window);
if (mode === "framed") void import("./framed.tsx");
else void import("./complete.tsx").then(({ open }) => open(mode));
