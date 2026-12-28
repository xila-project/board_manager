import type { Plugin } from "vite";

/** The WebAssembly modules of nanoflash that a supported board needs. */
export const USED_MODULES = ["espressif", "samba"] as const;

const MODULE = /\/nanoflash\/dist\/wasm\/nanoflash_([a-z0-9-]+)\.js$/;

/** Whether a file of nanoflash is a module for boards that the page does not have. */
export function isUnusedModule(file: string): boolean {
  const name = MODULE.exec(file)?.[1];
  return (
    name !== undefined && !(USED_MODULES as readonly string[]).includes(name)
  );
}

/**
 * Leaves out the modules of nanoflash that no supported board uses. They are
 * about 4 MB, and the page would publish them without a use.
 */
export function nanoflashModules(): Plugin {
  return {
    name: "xila-nanoflash-modules",
    enforce: "pre",
    load(id) {
      return isUnusedModule(id)
        ? 'throw new Error("this module of nanoflash is not in the page");'
        : null;
    },
  };
}
