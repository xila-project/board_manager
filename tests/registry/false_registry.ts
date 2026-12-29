/** An application of the false registry. */
export interface FalsePackage {
  readonly name: string;
  readonly version: string;
  readonly summary?: string;
  readonly withdrawn?: string;
  /** Other values in its entry. */
  readonly changes?: Readonly<Record<string, unknown>>;
}

const encode = (value: unknown) =>
  new TextEncoder().encode(
    typeof value === "string" ? value : JSON.stringify(value),
  );

/** The digest in the registry. The test double of the module compares nothing. */
export const digestOf = ({ name, version }: FalsePackage): string =>
  Buffer.from(`${name} ${version}`)
    .toString("hex")
    .padEnd(64, "0")
    .slice(0, 64);

const pathOf = ({ name, version }: FalsePackage) =>
  `packages/${name.replaceAll(".", "/")}/${version}.json`;

const ARCHIVES = "https://xila-project.github.io/applications/packages/";
const REGISTRY = "https://registry.xila.dev/";

/** Each file of a registry and of its archives, by its address. */
export function createFalseRegistry(
  packages: readonly FalsePackage[],
  { rotations = [] as readonly string[], roots = [] as readonly number[] } = {},
): Map<string, Uint8Array> {
  const files = new Map<string, Uint8Array>();
  const add = (path: string, value: unknown) => {
    files.set(REGISTRY + path, encode(value));
    files.set(`${REGISTRY}${path}.sig`, encode(`signature of ${path}`));
  };
  add("root.json", { version: 3 });
  for (const version of roots) add(`roots/${version}.json`, { version });
  for (const path of rotations) add(path, {});
  add("index.json", {
    files: [
      ...packages.map((entry) => ({
        path: pathOf(entry),
        ...(entry.withdrawn && { withdrawn: entry.withdrawn }),
      })),
      ...rotations.map((path) => ({ path })),
    ],
  });
  for (const entry of packages) {
    const { name, version, summary = "", changes } = entry;
    const archive = new Uint8Array(3000);
    const url = `${ARCHIVES}${name}/${version}/${name}.xpk`;
    files.set(url, archive);
    add(pathOf(entry), {
      name,
      version,
      metadata: { summary },
      archive: { url, sha256: digestOf(entry), size: archive.length },
      ...changes,
    });
  }
  return files;
}
