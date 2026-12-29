import { BoardError, type CatalogEntry } from "../board/board.ts";
import { presentationOf } from "../board/presentation.ts";
import { isLater } from "../board/state.ts";
import { ARCHIVES, REGISTRY } from "./addresses.ts";

const TIMEOUT_MILLISECONDS = 120_000;
/** The registry accepts no larger archive. */
const LARGEST_ARCHIVE = 16 * 1024 * 1024;
/** The index has at most 8192 files. */
const LARGEST_FILE = 4 * 1024 * 1024;
/** A board with an earlier root than these cannot check the present one. */
const MAXIMUM_ROOTS = 32;
const PACKAGE = /^packages\/(.+)\/([^/]+)\.json$/;

interface Index {
  readonly files: readonly {
    readonly path: string;
    /** Why the registry withdrew this version. */
    readonly withdrawn?: string;
  }[];
}

/** The parts of a registry entry that the page shows. The board checks the entry. */
interface Entry {
  readonly name: unknown;
  readonly version: unknown;
  readonly metadata: { readonly summary?: unknown } | null;
  readonly archive: Partial<Record<keyof Archive, unknown>> | null;
}

interface Archive {
  readonly url: string;
  readonly sha256: string;
  readonly size: number;
}

interface RegistryEntry extends CatalogEntry {
  readonly path: string;
  readonly archive: Archive;
}

/** What a board needs to install one application. */
export interface Package {
  readonly archive: Uint8Array;
  /** The SHA-256 of the archive in the registry. */
  readonly digest: string;
  readonly registryFiles: readonly (readonly [string, Uint8Array])[];
}

/** Reads a file. Missing when the server does not have it, or when it is larger than the limit. */
async function read(
  address: string,
  limit: number,
  onProgress: (bytes: number) => void = () => undefined,
): Promise<Uint8Array | undefined> {
  const response = await fetch(address, {
    // The index and its signature must be from the same publication.
    cache: "no-cache",
    referrerPolicy: "no-referrer",
    signal: AbortSignal.timeout(TIMEOUT_MILLISECONDS),
  });
  if (response.status === 404) return undefined;
  if (!response.ok || !response.body)
    throw new Error(`${address}: ${response.status}`);
  const parts: Uint8Array<ArrayBuffer>[] = [];
  let size = 0;
  const reader = response.body.getReader();
  for (let part = await reader.read(); part.value; part = await reader.read()) {
    size += part.value.length;
    if (size > limit) {
      await reader.cancel();
      return undefined;
    }
    parts.push(part.value);
    onProgress(size);
  }
  return new Uint8Array(await new Blob(parts).arrayBuffer());
}

async function readFile(path: string): Promise<Uint8Array> {
  const content = await read(REGISTRY + path, LARGEST_FILE);
  if (!content) throw new Error(`${path} is missing or too large`);
  return content;
}

const parse = <Value>(content: Uint8Array) =>
  JSON.parse(new TextDecoder().decode(content)) as Value;

/**
 * The parts of an entry that the page uses. Missing when one of them is not
 * correct, or when the entry is not for the application of its path.
 */
function parseEntry(
  content: Uint8Array,
  name: string,
  version: string,
): Pick<RegistryEntry, "summary" | "archive"> | undefined {
  let entry: Partial<Entry> | null;
  try {
    entry = parse(content);
  } catch {
    return undefined;
  }
  const { url, sha256, size } = entry?.archive ?? {};
  const summary = entry?.metadata?.summary ?? "";
  const isCorrect =
    entry?.name === name &&
    entry.version === version &&
    typeof summary === "string" &&
    typeof sha256 === "string" &&
    // The policy of the page permits no other address (decision record 0011).
    typeof url === "string" &&
    url.startsWith(ARCHIVES) &&
    Number.isSafeInteger(size) &&
    Number(size) > 0;
  return isCorrect
    ? { summary, archive: { url, sha256, size: Number(size) } }
    : undefined;
}

/** A file and its signature. */
const readSigned = (path: string) =>
  Promise.all(
    [path, `${path}.sig`].map(
      async (name) => [name, await readFile(name)] as const,
    ),
  );

/** Any failure of a download has one text for the user. */
async function orRegistryError<Value>(work: Promise<Value>): Promise<Value> {
  try {
    return await work;
  } catch (error) {
    throw new BoardError("registry", String(error));
  }
}

/** The package registry of Xila. The page checks no signature: the board does. */
export class Registry {
  #entries = new Map<string, RegistryEntry>();

  /** The latest version of each application. */
  catalog(): Promise<readonly CatalogEntry[]> {
    return orRegistryError(this.#readCatalog());
  }

  async #readCatalog(): Promise<readonly CatalogEntry[]> {
    const { files } = parse<Index>(await readFile("index.json"));
    const latest = new Map<string, { version: string; path: string }>();
    for (const { path, withdrawn } of files) {
      const [, directory = "", version] = PACKAGE.exec(path) ?? [];
      const name = directory.replaceAll("/", ".");
      // A version with a `-` is a preview.
      if (!version || withdrawn !== undefined || version.includes("-"))
        continue;
      const other = latest.get(name)?.version;
      if (!other || isLater(version, other))
        latest.set(name, { version, path });
    }
    const entries = await Promise.all(
      [...latest].map(async ([name, { version, path }]) => {
        // One incorrect entry must not hide the other applications.
        const content = await read(REGISTRY + path, LARGEST_FILE);
        const entry = content && parseEntry(content, name, version);
        return entry
          ? [
              {
                ...presentationOf(name),
                ...entry,
                version,
                size: entry.archive.size,
                path,
              },
            ]
          : [];
      }),
    );
    const available = entries.flat();
    this.#entries = new Map(available.map((entry) => [entry.name, entry]));
    return available.sort((left, right) =>
      left.displayName.localeCompare(right.displayName, "en"),
    );
  }

  /** Reads the archive of an entry of `catalog`, and the files that prove it. */
  download(
    { name }: CatalogEntry,
    onProgress: (completed: number) => void,
  ): Promise<Package> {
    return orRegistryError(this.#download(name, onProgress));
  }

  async #download(
    name: string,
    onProgress: (completed: number) => void,
  ): Promise<Package> {
    const entry = this.#entries.get(name);
    if (!entry) throw new Error(`${name} is not in the catalog`);
    const { url, size, sha256 } = entry.archive;
    const [archive, files] = await Promise.all([
      read(url, Math.min(size, LARGEST_ARCHIVE), (bytes) =>
        onProgress(bytes / size),
      ),
      this.#readProof(entry.path),
    ]);
    if (!archive) throw new Error(`${url} is not available`);
    return { archive, digest: sha256, registryFiles: files };
  }

  /** The signed files of an entry, with each rotation of its key and each root. */
  async #readProof(path: string) {
    const [root, index, entry] = await Promise.all(
      ["root.json", "index.json", path].map(readSigned),
    );
    const files = [...(root ?? []), ...(index ?? []), ...(entry ?? [])];
    const [rootFile, indexFile] = [root?.[0]?.[1], index?.[0]?.[1]];
    if (!rootFile || !indexFile) return files;
    const rotations = path.replace(/^packages(\/.+\/)[^/]+$/, "rotations$1");
    for (const { path } of parse<Index>(indexFile).files)
      if (path.startsWith(rotations)) files.push(...(await readSigned(path)));
    // A board can have an earlier root. The registry has the versions from one
    // that only the board and the registry know, without a list.
    const { version } = parse<{ version: number }>(rootFile);
    for (let age = 0; age < Math.min(version, MAXIMUM_ROOTS); age += 1) {
      const name = `roots/${version - age}.json`;
      const content = await read(REGISTRY + name, LARGEST_FILE);
      if (!content) break;
      files.push(
        [name, content],
        [`${name}.sig`, await readFile(`${name}.sig`)],
      );
    }
    return files;
  }
}
