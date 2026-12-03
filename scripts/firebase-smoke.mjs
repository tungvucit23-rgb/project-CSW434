/**
 * npm run test:firebase  (Backend plan stage 9)
 *
 * The 16 integration checks of scripts/smoke.mjs, run against the Firestore backend:
 * FIRESTORE_DOMAINS=catalogue,core and AUTH_PROVIDER=firebase on the emulators.
 *   firebase emulators:exec --only firestore,auth --project demo-di-chung "npm run test:firebase"
 * Steps: wipe the emulators → migrate the DEMO dataset SQL → Firestore → run smoke.mjs.
 */
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const firestoreHost = process.env.FIRESTORE_EMULATOR_HOST;
const authHost = process.env.FIREBASE_AUTH_EMULATOR_HOST;
const project = process.env.GOOGLE_CLOUD_PROJECT || process.env.GCLOUD_PROJECT;
if (!firestoreHost || !authHost || !project) {
  console.error("test:firebase needs the Firestore and Auth emulators: firebase emulators:exec --only firestore,auth --project demo-di-chung \"npm run test:firebase\"");
  process.exit(2);
}
if (!project.startsWith("demo-")) {
  console.error(`Refusing to wipe project ${project}: test:firebase only runs on a demo-* emulator project.`);
  process.exit(2);
}
await fetch(`http://${firestoreHost}/emulator/v1/projects/${project}/databases/(default)/documents`, { method: "DELETE" });
await fetch(`http://${authHost}/emulator/v1/projects/${project}/accounts`, { method: "DELETE" });

const migrate = spawnSync(process.execPath, [path.join(root, "node_modules", "tsx", "dist", "cli.mjs"), "src/firebase/migrate-cli.ts", "--demo", "--manifest", path.join(root, "artifacts", "firebase-smoke-manifest.json")], {
  cwd: path.join(root, "apps", "server"),
  env: { ...process.env, GOOGLE_CLOUD_PROJECT: project },
  encoding: "utf8",
});
if (migrate.status !== 0) {
  console.error("DEMO migration failed:\n" + migrate.stdout + migrate.stderr);
  process.exit(1);
}
console.log("DEMO data migrated to the Firestore emulator.");

// smoke.mjs starts the server with process.env: switch the server to the Firestore backend.
Object.assign(process.env, { FIRESTORE_DOMAINS: "catalogue,core", AUTH_PROVIDER: "firebase", GOOGLE_CLOUD_PROJECT: project });
await import("./smoke.mjs");
