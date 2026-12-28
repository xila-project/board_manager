// Keeps a number and its unit on one line.
const SPACE = "\u00a0";

/** Formats a size with the units of the registry: 1 KB is 1000 bytes. */
export function formatSize(bytes: number): string {
  return bytes < 1_000_000
    ? `${Math.round(bytes / 1000)}${SPACE}KB`
    : `${(bytes / 1_000_000).toFixed(1)}${SPACE}MB`;
}

const DAY = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

/** Formats a day such as 2026-12-28. */
export function formatDay(day: string): string {
  return DAY.format(new Date(`${day}T00:00:00Z`));
}
