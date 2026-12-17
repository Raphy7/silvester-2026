import { normalize } from "./model.js";

const utf8 = new TextEncoder();
const decode = (value) => Uint8Array.from(atob(value), (char) => char.charCodeAt(0));
function encode(bytes) {
  let str = "";
  for (const byte of new Uint8Array(bytes)) str += String.fromCharCode(byte);
  return btoa(str);
}

export const invalidLogin = "Trip-ID oder Passphrase stimmt nicht. Bitte prüfe beides.";

async function derive(passphrase, salt, iterations) {
  const material = await crypto.subtle.importKey("raw", utf8.encode(passphrase), "PBKDF2", false, [
    "deriveBits",
  ]);
  return crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      salt: utf8.encode(salt),
      iterations,
      hash: "SHA-256",
    },
    material,
    256,
  );
}

async function decrypt(key, record, additionalData) {
  let bytes;
  try {
    bytes = await crypto.subtle.decrypt(
      {
        name: "AES-GCM",
        iv: decode(record.iv),
        additionalData,
      },
      key,
      decode(record.cipher),
    );
  } catch {
    throw new Error(invalidLogin);
  }
  return normalize(JSON.parse(new TextDecoder().decode(bytes)));
}

export async function readLegacy(id, passphrase, record) {
  if (record?.v !== 1) throw new Error(invalidLogin);
  const bits = await derive(passphrase, `silvester-trip:${id}`, 120000);
  const key = await crypto.subtle.importKey("raw", bits, "AES-GCM", false, ["decrypt"]);
  return decrypt(key, record);
}

// The document address is a capability, not the encryption key. Never put either in a URL or storage.
export async function unlock(id, passphrase) {
  const root = await derive(passphrase, `nordreise:v2:${id}`, 600000);
  const digest = await crypto.subtle.digest("SHA-256", root);
  const address = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
  const material = await crypto.subtle.importKey("raw", root, "HKDF", false, ["deriveKey"]);
  const key = await crypto.subtle.deriveKey(
    {
      name: "HKDF",
      hash: "SHA-256",
      salt: utf8.encode(id),
      info: utf8.encode("trip-data"),
    },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
  const context = (revision) => utf8.encode(`nordreise:v2:${id}:${revision}`);
  return {
    address,
    async seal(data, revision) {
      const bytes = utf8.encode(JSON.stringify(normalize(data)));
      if (bytes.length > 370000) throw new Error("Die Reise ist zu groß für die Synchronisierung.");
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const cipher = await crypto.subtle.encrypt(
        {
          name: "AES-GCM",
          iv,
          additionalData: context(revision),
        },
        key,
        bytes,
      );
      return { v: 2, revision, iv: encode(iv), cipher: encode(cipher) };
    },
    open(record) {
      if (record?.v !== 2 || !Number.isSafeInteger(record.revision) || record.revision < 1) {
        throw new Error("Ungültiger Cloud-Stand.");
      }
      return decrypt(key, record, context(record.revision));
    },
  };
}
