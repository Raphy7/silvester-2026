import { firebaseConfig } from "./firebase-config.js";
import { conflict } from "./trip-sync.js";
import {
  initializeApp,
  initializeAuth,
  inMemoryPersistence,
  signInAnonymously,
  getFirestore,
  doc,
  getDocFromServer,
  runTransaction,
  onSnapshot,
} from "./vendor/firebase.js";

const app = initializeApp(firebaseConfig);
const auth = initializeAuth(app, { persistence: inMemoryPersistence });
const db = getFirestore(app);
const ref = (address) => doc(db, "vaults", address);

export async function openStore() {
  if (!auth.currentUser) await signInAnonymously(auth);
  return {
    async read(address) {
      return (await getDocFromServer(ref(address))).data();
    },
    async legacy(id) {
      try {
        return (await getDocFromServer(doc(db, "trips", id))).data();
      } catch (error) {
        // New installations and migrated projects can disable the v1 collection entirely.
        if (error.code === "permission-denied") return undefined;
        throw error;
      }
    },
    replace(address, previous, next) {
      const target = ref(address);
      return runTransaction(db, async (transaction) => {
        const actual = (await transaction.get(target)).data();
        // Firestore retries if only the response got lost. Every record has a unique cipher text.
        if (actual?.revision === next.revision && actual.cipher === next.cipher) return;
        if (actual?.revision !== previous?.revision || actual?.cipher !== previous?.cipher) {
          throw new Error(conflict);
        }
        transaction.set(target, next);
      });
    },
    // `fail` ends the session. A lost connection is only reported, Firestore reconnects by itself.
    watch(address, receive, fail, connection) {
      // Firestore may emit a cache snapshot first even after a successful server read.
      let confirmed = false;
      const timer = setTimeout(() => connection(false), 15000);
      const stop = onSnapshot(
        ref(address),
        { includeMetadataChanges: true },
        (snapshot) => {
          if (snapshot.metadata.hasPendingWrites) return;
          if (snapshot.metadata.fromCache) {
            if (confirmed) connection(false);
            return;
          }
          clearTimeout(timer);
          confirmed = true;
          receive(snapshot.data());
          connection(true);
        },
        fail,
      );
      return () => {
        clearTimeout(timer);
        stop();
      };
    },
  };
}
