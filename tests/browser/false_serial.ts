import fs from "node:fs";

import type { Page } from "@playwright/test";

/** A byte, a number of bytes with any value, or any bytes before the next byte. */
type Token = number | { readonly count: number } | "any";

type PortEvent =
  | { readonly kind: "host"; readonly tokens: readonly Token[] }
  | { readonly kind: "device"; readonly bytes: readonly number[] }
  | {
      readonly kind: "signals";
      readonly dtr: boolean;
      readonly rts: boolean;
    }
  | { readonly kind: "baud"; readonly rate: number }
  | { readonly kind: "disconnect" };

/** What happens on one port, from the choice of the user to the last byte. */
export interface Session {
  readonly vendor: number;
  readonly product: number;
  readonly events: readonly PortEvent[];
  /** Another program uses the port. */
  readonly busy?: boolean;
  /**
   * The page first asks the firmware on this port for its storage format, and
   * gets no answer. The events start after that.
   */
  readonly isAsked?: boolean;
}

export const asked = (session: Session): Session => ({
  ...session,
  isAsked: true,
});

function readTokens(text: string): Token[] {
  return (text.match(/"[^"]*"|\S+/g) ?? []).flatMap((word): Token[] => {
    if (word.startsWith('"'))
      return [...Buffer.from(JSON.parse(word) as string, "latin1")];
    if (word === "..") return ["any"];
    if (word.startsWith("..")) return [{ count: Number(word.slice(2)) }];
    return [Number.parseInt(word, 16)];
  });
}

/** Reads a recorded session. A board that changes its identity gives two. */
export function readSessions(name: string): Session[] {
  const file = new URL(`sessions/${name}.transcript`, import.meta.url);
  const sessions: { vendor: number; product: number; events: PortEvent[] }[] =
    [];
  for (const line of fs.readFileSync(file, "utf8").split("\n")) {
    const text = line.slice(1).trim();
    const events = sessions.at(-1)?.events ?? [];
    if (line.startsWith(">"))
      events.push({ kind: "host", tokens: readTokens(text) });
    if (line.startsWith("<"))
      events.push({ kind: "device", bytes: readTokens(text) as number[] });
    if (!line.startsWith("!")) continue;
    const [kind, ...values] = text.split(" ");
    if (kind === "signals")
      events.push({
        kind,
        dtr: values.includes("dtr=1"),
        rts: values.includes("rts=1"),
      });
    if (kind === "baud") events.push({ kind, rate: Number(values[0]) });
    if (kind === "reopen") events.push({ kind: "disconnect" });
    if (kind === "identity" || kind === "reopen") {
      const [vendor = 0, product = 0] = (values[0] ?? "")
        .split(":")
        .map((value) => Number.parseInt(value, 16));
      sessions.push({ vendor, product, events: [] });
    }
  }
  return sessions;
}

/**
 * Gives the page a false `navigator.serial`. Each request for a port takes the
 * next session. The user closes the window of the browser for a `null`.
 */
export async function useSessions(
  page: Page,
  sessions: readonly (Session | null)[],
): Promise<void> {
  await page.addInitScript(playSessions, sessions);
}

/** The number of events that did not happen, for each port. */
export function remainingEvents(page: Page): Promise<number[]> {
  return page.evaluate(() =>
    (window as unknown as { remaining: () => number[] }).remaining(),
  );
}

/** The USB filters of each request for a port. None means all ports. */
export function portRequests(page: Page): Promise<SerialPortFilter[][]> {
  return page.evaluate(
    () =>
      (window as unknown as { portRequests: SerialPortFilter[][] })
        .portRequests,
  );
}

// The browser receives the text of this function: it uses no other name of
// this file.
function playSessions(sessions: readonly (Session | null)[]): void {
  const lost = () => new DOMException("The device is lost.", "NetworkError");

  function createPort({ vendor, product, events, busy, isAsked }: Session) {
    let isFirmware = isAsked;
    let next = 0;
    let position = 0;
    let taken = 0;
    let present = true;
    let input: ReadableStreamDefaultController<Uint8Array> | undefined;
    let output: WritableStreamDefaultController | undefined;

    /** Does the events that the page does not start. */
    const settle = () => {
      for (let event = events[next]; event; event = events[++next]) {
        if (event.kind === "device")
          input?.enqueue(new Uint8Array(event.bytes));
        else if (event.kind === "disconnect") {
          present = false;
          input?.error(lost());
          output?.error(lost());
        } else return;
      }
    };
    const advance = () => {
      next += 1;
      position = 0;
      settle();
    };
    const fail = (action: string): never => {
      throw new Error(`event ${next} is not ${action}`);
    };
    const receive = (byte: number) => {
      const event = events[next];
      if (event?.kind !== "host") return fail("a write");
      const token = event.tokens[position];
      const following = event.tokens[position + 1];
      if (token === "any") {
        if (byte === following) position += 2;
      } else if (typeof token === "object") {
        taken += 1;
        if (taken < token.count) return;
        taken = 0;
        position += 1;
      } else if (token === byte) position += 1;
      else fail(`a write of ${byte} at ${position}`);
      if (position === event.tokens.length) advance();
    };

    const port = {
      readable: null as ReadableStream<Uint8Array> | null,
      writable: null as WritableStream<Uint8Array> | null,
      getInfo: () => ({ usbVendorId: vendor, usbProductId: product }),
      open({ baudRate }: { baudRate: number }) {
        if (!present) return Promise.reject(lost());
        if (busy)
          return Promise.reject(
            new DOMException("Failed to open serial port.", "NetworkError"),
          );
        // Without a stream, the connection is lost.
        if (isFirmware) return Promise.resolve();
        port.readable = new ReadableStream({
          start: (controller) => void (input = controller),
          cancel: () => void (input = undefined),
        });
        port.writable = new WritableStream({
          start: (controller) => void (output = controller),
          write: (bytes: Uint8Array) => bytes.forEach(receive),
        });
        const event = events[next];
        if (event?.kind === "baud" && event.rate === baudRate) advance();
        else settle();
        return Promise.resolve();
      },
      close() {
        port.readable = port.writable = null;
        input = output = undefined;
        isFirmware = false;
        return Promise.resolve();
      },
      async setSignals(signals: SerialOutputSignals) {
        if (!present) throw lost();
        if (isFirmware) return;
        const event = events[next];
        if (
          event?.kind !== "signals" ||
          event.dtr !== signals.dataTerminalReady ||
          event.rts !== signals.requestToSend
        )
          fail(`the signals ${JSON.stringify(signals)}`);
        advance();
      },
    };
    return {
      port,
      isPresent: () => present,
      remaining: () => events.length - next,
    };
  }

  const waiting = [...sessions];
  const granted: ReturnType<typeof createPort>[] = [];
  const requests: SerialPortFilter[][] = [];
  const serial = Object.assign(new EventTarget(), {
    requestPort(options: SerialPortRequestOptions = {}) {
      requests.push(options.filters ?? []);
      const session = waiting.shift();
      if (!session)
        return Promise.reject(
          new DOMException("No port selected by the user.", "NotFoundError"),
        );
      const created = createPort(session);
      granted.push(created);
      return Promise.resolve(created.port);
    },
    getPorts: () =>
      Promise.resolve(
        granted.filter((entry) => entry.isPresent()).map(({ port }) => port),
      ),
  });
  Object.defineProperty(navigator, "serial", {
    value: serial,
    configurable: true,
  });
  Object.assign(window, {
    remaining: () => granted.map((entry) => entry.remaining()),
    portRequests: requests,
  });
}
