import { DEFAULTS } from "./data.js";
import { tripIdPattern } from "./model.js";
import { invalidLogin, readLegacy, unlock } from "./vault.js";

export const conflict =
  "Die Reise wurde inzwischen geändert. Bitte prüfe den neuen Stand und versuche es erneut.";

export const unconfirmed =
  "Keine Bestätigung vom Server. Prüfe, sobald du wieder Netz hast, ob die Änderung angekommen ist.";

export async function connect(store, { id, passphrase, create }) {
  if (!tripIdPattern.test(id) || passphrase.length < 6) throw new Error(invalidLogin);
  if (create && passphrase.trim().length < 12) throw new Error("Bitte wähle mindestens 12 Zeichen.");
  const vault = await unlock(id, passphrase);
  let record = await store.read(vault.address);
  if (create && record) throw new Error("Diese Reise existiert bereits.");
  if (!record) {
    // Never seed a missing login from local state. A v1 upgrade requires authenticated decryption.
    const data = create ? DEFAULTS : await readLegacy(id, passphrase, await store.legacy(id));
    record = await vault.seal(data, 1);
    await store.replace(vault.address, null, record);
  }
  const data = await vault.open(record);
  return session(store, vault, record, data);
}

function session(store, vault, initial, data) {
  let current = initial;
  let stopped = false;
  let unsubscribe;
  let delivered = () => {};
  return {
    data,
    get revision() {
      return current.revision;
    },
    watch(onChange, onFailure, onConnection = () => {}) {
      unsubscribe = store.watch(
        vault.address,
        async (record) => {
          if (stopped) return;
          try {
            if (!record) throw new Error("Die Reise ist nicht mehr verfügbar.");
            if (record.revision < current.revision) return;
            if (record.revision === current.revision && record.cipher === current.cipher) return;
            const next = await vault.open(record);
            if (stopped || record.revision <= current.revision) return;
            current = record;
            onChange(next);
            delivered();
          } catch (error) {
            if (!stopped) onFailure(error);
          }
        },
        onFailure,
        (online) => {
          if (!stopped) onConnection(online);
        },
      );
    },
    // Without an answer the outcome is unknown. Repeating the change is safe even if the first attempt
    // still arrives, because both are based on the same revision and only one of them can win.
    async save(data, revision, patience = 15000) {
      const previous = current;
      if (stopped || previous.revision !== revision) throw new Error(conflict);
      const record = await vault.seal(data, revision + 1);
      if (stopped) throw new Error(conflict);
      const landed = () => current.cipher === record.cipher;
      let timer;
      try {
        await Promise.race([
          store.replace(vault.address, previous, record),
          new Promise((resolve) => {
            delivered = () => landed() && resolve();
          }),
          new Promise((_, reject) => {
            timer = setTimeout(() => reject(new Error(unconfirmed)), patience);
          }),
        ]);
      } catch (error) {
        if (stopped || !landed()) throw error;
      } finally {
        clearTimeout(timer);
        delivered = () => {};
      }
      // A listener may already have delivered this or a later server revision.
      if (stopped || current.revision >= record.revision) return false;
      current = record;
      return true;
    },
    close() {
      stopped = true;
      unsubscribe?.();
    },
  };
}
