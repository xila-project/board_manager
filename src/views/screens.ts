/** The addresses of the captures. A capture loads only when a view shows it. */
const addresses = import.meta.glob<string>("../assets/screens/*.webp", {
  eager: true,
  import: "default",
  query: "?url",
});

/** The address of the capture of an application. */
export function screenAddress(name: string): string {
  const address = addresses[`../assets/screens/${name}.webp`];
  if (address === undefined) throw new Error(`no capture ${name}`);
  return address;
}
