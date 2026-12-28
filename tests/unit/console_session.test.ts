import assert from "node:assert/strict";
import test from "node:test";

import type {
  ConsoleEvent,
  ConsoleSession,
  SessionState,
} from "../../src/serial/console_module.ts";
import { loadConsole } from "../console/console_session.ts";

/** Takes the output and gives the kind of each message. */
function sentBy(session: ConsoleSession): string[] {
  const kinds: string[] = [];
  for (let bytes = session.takeOutput(); bytes; bytes = session.takeOutput())
    kinds.push(JSON.parse(new TextDecoder().decode(bytes)).kind);
  return kinds;
}

function eventsOf(session: ConsoleSession): string[] {
  const events: string[] = [];
  const nameOf = (event: ConsoleEvent) => {
    if (event.type === "status") return event.status.state;
    if (event.type === "completed") return event.result.request;
    return "error" in event && event.error ? event.error.code : event.type;
  };
  for (let event = session.nextEvent(); event; event = session.nextEvent())
    events.push(nameOf(event));
  return events;
}

/** A session with the state that the board gave at 100 milliseconds. */
async function open(state: SessionState) {
  const { ConsoleSession } = await loadConsole();
  const session = new ConsoleSession();
  let number = 0;
  const answer = (next: SessionState, now: number) => {
    number += 1;
    const text = JSON.stringify({ number, kind: "welcome", state: next });
    session.receive(new TextEncoder().encode(`${text}\n`), now);
  };
  session.advance(50);
  session.open();
  assert.equal(session.lastAnswer(), undefined);
  answer(state, 100);
  assert.deepEqual(sentBy(session), ["hello"]);
  assert.deepEqual(eventsOf(session), ["open"]);
  assert.equal(session.lastAnswer(), 100);
  return { session, answer };
}

test("a request that waits is not sent when the new state does not permit it", async () => {
  const { session, answer } = await open("disabled");
  session.advance(20_000);
  session.enable();
  assert.throws(() => session.describe(), { code: "busy" });
  assert.deepEqual(sentBy(session), ["hello"]);
  answer("sign-in-required", 20_100);
  assert.deepEqual(eventsOf(session), ["sign-in-required", "not-permitted"]);
  assert.deepEqual(sentBy(session), []);
  assert.equal(session.lastAnswer(), 20_100);
});

test("a request that waits is sent when the new state permits it", async () => {
  const { session, answer } = await open("privileged");
  session.advance(20_000);
  session.describe();
  answer("sign-in-required", 20_100);
  assert.deepEqual(eventsOf(session), ["sign-in-required"]);
  assert.deepEqual(sentBy(session), ["hello", "describe"]);
});

test("a password leaves the module only after the state", async () => {
  for (const [state, method, kind] of [
    ["sign-in-required", "authenticate", "authenticate"],
    ["account-required", "createFirstAccount", "create-first-account"],
  ] as const) {
    const same = await open(state);
    same.session[method]("alix", "secret");
    assert.deepEqual(sentBy(same.session), ["hello"]);
    same.answer(state, 200);
    assert.deepEqual(sentBy(same.session), [kind]);
    assert.deepEqual(eventsOf(same.session), []);

    const other = await open(state);
    other.session[method]("alix", "secret");
    assert.deepEqual(sentBy(other.session), ["hello"]);
    other.answer("privileged", 200);
    assert.deepEqual(eventsOf(other.session), ["privileged", "not-permitted"]);
    assert.deepEqual(sentBy(other.session), []);
  }
});

test("a password that no board accepts does not leave the module", async () => {
  const { session } = await open("account-required");
  const long = "\u00e9".repeat(129);
  for (const password of ["", "~XC", "~XCa", "a\tb", long])
    assert.throws(() => session.createFirstAccount("alix", password), {
      code: "invalid-argument",
    });
  assert.deepEqual(sentBy(session), []);
  assert.deepEqual(eventsOf(session), []);
  session.createFirstAccount("alix", "a~XC");
  assert.deepEqual(sentBy(session), ["hello"]);
});
