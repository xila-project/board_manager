// The first module of the page. It loads no other module before this test: a
// page in a frame gets the demonstration only, and never the serial code.
// configuration/frame_isolation.ts checks the result of each build.
if (window.top === window.self) void import("./complete.tsx");
else void import("./framed.tsx");
