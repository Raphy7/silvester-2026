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
        if (actual?.revision !== previous?.revision || actual?.cipher !== previous?.cipher) {
          throw new Error(conflict);
        }
        transaction.set(target, next);
      });
    },
    watch(address, receive, fail) {
      // Firestore may emit a cache snapshot first even after a successful server read.
      let confirmed = false;
      const offline = () => fail(new Error("Cloud-Verbindung unterbrochen. Bitte melde dich erneut an."));
      const timer = setTimeout(offline, 15000);
      const stop = onSnapshot(
        ref(address),
        { includeMetadataChanges: true },
        (snapshot) => {
          if (snapshot.metadata.hasPendingWrites) return;
          if (snapshot.metadata.fromCache) {
            if (confirmed) offline();
            return;
          }
          clearTimeout(timer);
          confirmed = true;
          receive(snapshot.data());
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
