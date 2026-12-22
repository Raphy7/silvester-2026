import test from "node:test";
import assert from "node:assert/strict";
import { DEFAULTS } from "../data.js";
import { normalize } from "../model.js";
import { conflict, connect, unconfirmed } from "../trip-sync.js";
import { unlock } from "../vault.js";

// No Firebase SDK, network calls, real IDs or persistent storage in these tests.
function memoryStore(legacy) {
  const records = new Map();
  const listeners = new Set();
  return {
    records,
    read: (key) => records.get(key),
    legacy: () => legacy,
    replace(key, previous, next) {
      if (records.get(key)?.revision !== previous?.revision) throw new Error(conflict);
      records.set(key, next);
    },
    watch(key, receive) {
      const listener = () => receive(records.get(key));
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    flush: () => Promise.all([...listeners].map((send) => send())),
  };
}
const credentials = () => ({ id: crypto.randomUUID(), passphrase: crypto.randomUUID() });

test("unknown trips and invalid IDs fail closed without seeding any data", async () => {
  const store = memoryStore();
  await assert.rejects(connect(store, credentials()), /Trip-ID/);
  await assert.rejects(connect(store, { ...credentials(), id: "unknown", create: true }), /Trip-ID/);
  await assert.rejects(
    connect(store, { ...credentials(), passphrase: "shortest", create: true }),
    /12 Zeichen/,
  );
  assert.equal(store.records.size, 0);
});

test("encrypted records bind the revision and reject changed ciphertext", async () => {
  const { id, passphrase } = credentials();
  const vault = await unlock(id, passphrase);
  const record = await vault.seal(DEFAULTS, 1);
  assert.match(vault.address, /^[a-f0-9]{64}$/);
  assert.deepEqual(await vault.open(record), normalize(DEFAULTS));
  assert.notEqual((await vault.seal(DEFAULTS, 1)).iv, record.iv);
  await assert.rejects(vault.open({ ...record, revision: 2 }));
  await assert.rejects(vault.open({ ...record, cipher: record.cipher.slice(4) }));
});

test("concurrent devices cannot overwrite stale changes, and logout stops delivery", async () => {
  const store = memoryStore();
  const login = credentials();
  const a = await connect(store, { ...login, create: true });
  const b = await connect(store, login);
  let received;
  b.watch((data) => {
    received = data;
  }, assert.fail);
  const next = structuredClone(a.data);
  next.packing[0][1] = true;
  assert.equal(await a.save(next, 1), true);
  await assert.rejects(b.save(b.data, 1), { message: conflict });
  await store.flush();
  assert.equal(received.packing[0][1], true);
  assert.equal(b.revision, 2);
  b.close();
  await a.save(a.data, 2);
  await store.flush();
  assert.equal(b.revision, 2);
  assert.equal(store.records.size, 1);
  assert.deepEqual(Object.keys([...store.records.values()][0]).sort(), ["cipher", "iv", "revision", "v"]);
});

test("a lost response neither blocks the app nor duplicates or loses a change", async () => {
  const store = memoryStore();
  const replace = store.replace;
  const session = await connect(store, { ...credentials(), create: true });
  const states = [];
  let received;
  let report;
  const watch = store.watch;
  store.watch = (key, receive, fail, connection) => {
    report = connection;
    return watch(key, receive);
  };
  session.watch(
    (data) => {
      received = data;
    },
    assert.fail,
    (online) => states.push(online),
  );
  report(false);
  report(true);
  assert.deepEqual(states, [false, true]);

  // Nothing arrives at the server: the save gives up, and the same change can be repeated.
  const next = structuredClone(session.data);
  next.packing.unshift(["Schal", false]);
  store.replace = () => new Promise(() => {});
  await assert.rejects(session.save(next, 1, 20), { message: unconfirmed });
  assert.equal(session.revision, 1);

  // It arrives late, after the timeout: repeating it is a conflict instead of a duplicate.
  let late;
  store.replace = (...args) => {
    late = () => replace(...args);
    return new Promise(() => {});
  };
  await assert.rejects(session.save(next, 1, 20), { message: unconfirmed });
  late();
  store.replace = replace;
  await assert.rejects(session.save(next, 1), { message: conflict });
  await store.flush();
  assert.equal(session.revision, 2);
  assert.equal(received.packing.filter(([name]) => name === "Schal").length, 1);

  // The write arrives but its response is lost or replaced by an error: the listener confirms it.
  store.replace = async (...args) => {
    replace(...args);
    await store.flush();
    return new Promise(() => {});
  };
  await session.save(next, 2, 5000);
  assert.equal(session.revision, 3);
  store.replace = async (...args) => {
    replace(...args);
    await store.flush();
    throw Object.assign(new Error("offline"), { code: "unavailable" });
  };
  await session.save(next, 3, 5000);
  assert.equal(session.revision, 4);
  session.close();
  report(false);
  assert.equal(states.length, 2);
});

test("v1 upgrades require the original passphrase and leave the old document untouched", async () => {
  const { id, passphrase } = credentials();
  const utf8 = new TextEncoder();
  const material = await crypto.subtle.importKey("raw", utf8.encode(passphrase), "PBKDF2", false, [
    "deriveKey",
  ]);
  const key = await crypto.subtle.deriveKey(
    {
      name: "PBKDF2",
      hash: "SHA-256",
      iterations: 120000,
      salt: utf8.encode(`silvester-trip:${id}`),
    },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt"],
  );
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = { ...DEFAULTS, bookings: [{ k: "Test", v: "Legacy" }] };
  const cipher = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, utf8.encode(JSON.stringify(data)));
  const legacy = Object.freeze({
    v: 1,
    iv: Buffer.from(iv).toString("base64"),
    cipher: Buffer.from(cipher).toString("base64"),
  });
  const store = memoryStore(legacy);
  await assert.rejects(connect(store, { id, passphrase: crypto.randomUUID() }), /Passphrase/);
  assert.equal(store.records.size, 0);
  const session = await connect(store, { id, passphrase });
  assert.deepEqual(session.data.bookings, data.bookings);
  assert.equal(store.records.size, 1);
  await assert.rejects(connect(store, { id, passphrase, create: true }), /bereits/);
});
