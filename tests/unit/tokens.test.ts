import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

/**
 * The tokens of the website at a2ecce8a75, `src/styles/xila.css`:
 * the value of the light theme, then the value of the dark theme if it differs.
 * --xila-hover uses --accent there, which has the value of --muted.
 */
const WEBSITE: Readonly<Record<string, readonly [string, string?]>> = {
  "--background": ["#ffffff", "#101112"],
  "--foreground": ["#131415", "#f7f7f5"],
  "--muted": ["#f5f4f0", "#1c1e20"],
  "--muted-foreground": ["#545658", "#b8b9bb"],
  "--border": ["color-mix(in oklab, var(--foreground) 11%, var(--background))"],
  "--xila-signal": ["#e64b20", "#ff7044"],
  "--xila-signal-text": ["#ac3010", "#ff8059"],
  "--xila-passed": ["#15803d", "#3ecf8e"],
  "--xila-hover": ["color-mix(in oklab, var(--muted) 80%, transparent)"],
  "--xila-button-border": [
    "color-mix(in oklab, currentColor 38%, transparent)",
  ],
  "--xila-radius-control": ["4px"],
  "--xila-radius-large": ["8px"],
  "--xila-text-lead": ["1.125rem"],
  "--xila-text-small": ["0.875rem"],
  "--xila-text-label": ["0.8125rem"],
  "--xila-duration": ["180ms"],
  "--xila-ease": ["cubic-bezier(0.2, 0.8, 0.2, 1)"],
};

const tokens = fs
  .readFileSync(new URL("../../src/styles/tokens.css", import.meta.url), "utf8")
  .replace(/\s+/g, " ");

test("each token has the value of the website", () => {
  for (const [name, [light, dark]] of Object.entries(WEBSITE)) {
    const value = dark === undefined ? light : `light-dark(${light}, ${dark})`;
    assert.ok(tokens.includes(` ${name}: ${value};`), `${name} is ${value}`);
  }
});
