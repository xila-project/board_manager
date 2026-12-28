import type { Plugin } from "vite";

/** One file of the build, as far as the check needs it. */
export interface BuiltChunk {
  readonly modules: readonly string[];
  readonly imports: readonly string[];
}

/** The module that starts the page in a frame. */
export const FRAMED_ENTRY = "/src/framed.tsx";

/** Code that opens a serial port, or that writes to a board. */
export function isSerialModule(module: string): boolean {
  return (
    module.includes("/src/serial/") ||
    module.includes("/node_modules/nanoflash/")
  );
}

/**
 * The serial modules that the page can load when it starts at `entry`. The
 * imports of a chunk include the imports that run later.
 */
export function reachableSerialModules(
  chunks: ReadonlyMap<string, BuiltChunk>,
  entry: string,
): string[] {
  const found = new Set<string>();
  const seen = new Set<string>();
  const waiting = [...chunks.keys()].filter((name) =>
    chunks.get(name)?.modules.some((module) => module.endsWith(entry)),
  );
  if (waiting.length === 0) throw new Error(`no chunk holds ${entry}`);
  for (let name = waiting.pop(); name !== undefined; name = waiting.pop()) {
    const chunk = chunks.get(name);
    if (seen.has(name) || chunk === undefined) continue;
    seen.add(name);
    for (const module of chunk.modules)
      if (isSerialModule(module)) found.add(module);
    waiting.push(...chunk.imports);
  }
  return [...found].sort();
}

/** Stops the build when the page in a frame can load serial code. */
export function frameIsolation(): Plugin {
  return {
    name: "xila-frame-isolation",
    apply: "build",
    generateBundle(_options, bundle) {
      const chunks = new Map<string, BuiltChunk>();
      for (const [name, output] of Object.entries(bundle))
        if (output.type === "chunk")
          chunks.set(name, {
            modules: output.moduleIds,
            imports: [...output.imports, ...output.dynamicImports],
          });
      const serial = reachableSerialModules(chunks, FRAMED_ENTRY);
      if (serial.length > 0)
        this.error(`The page in a frame loads ${serial.join(", ")}`);
    },
  };
}
