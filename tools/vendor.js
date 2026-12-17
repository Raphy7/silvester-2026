// The checked-in browser files keep GitHub Pages deployable directly from main.
import { copyFile, mkdir } from "node:fs/promises";
import { build } from "esbuild";

await mkdir("vendor", { recursive: true });
await build({
  stdin: {
    contents: `
      export { initializeApp } from "firebase/app";
      export { initializeAuth, inMemoryPersistence, signInAnonymously } from "firebase/auth";
      export { getFirestore, doc, getDocFromServer, runTransaction, onSnapshot } from "firebase/firestore";
    `,
    resolveDir: process.cwd(),
  },
  bundle: true,
  format: "esm",
  minify: true,
  legalComments: "eof",
  outfile: "vendor/firebase.js",
});

for (const name of ["dm-sans", "newsreader"]) {
  const dir = `node_modules/@fontsource-variable/${name}`;
  await copyFile(`${dir}/LICENSE`, `vendor/${name}-LICENSE.txt`);
  await copyFile(`${dir}/files/${name}-latin-wght-normal.woff2`, `vendor/${name}.woff2`);
}
