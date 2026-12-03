/**
 * npm run migrate:firestore -w @di-chung/server -- [--dry-run] [--demo] [--allow-production] [--manifest <file>]
 *
 * Copies the SQL/PGlite data into Firestore (DB plan §6). Source = the configured database
 * (DATABASE_URL or PGLITE_DATA_DIR); stop the app first so the source does not change.
 *   --dry-run           validate and count only; nothing is written (no Firestore needed)
 *   --demo              source = a fresh in-memory copy with the DEMO seed (emulator/tests)
 *   --allow-production  required to write to a cloud project (owner approval, backup done)
 *   --manifest <file>   where the ID manifest goes (default: artifacts/migration/, git-ignored)
 * Exit code 0 = written and verified (or dry-run clean); 1 = problems found; 2 = refused.
 */
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

const args = process.argv.slice(2);
const flag = (name: string) => args.includes(name);
const dryRun = flag("--dry-run"),
  demo = flag("--demo");
if (demo) {
  process.env.PGLITE_DATA_DIR = ":memory:";
  process.env.DATABASE_URL = "";
  process.env.SEED_DEMO = "true";
  process.env.ALLOW_DEMO = "true";
}
process.env.ENABLE_WORKER = "false";

if (!dryRun && !process.env.FIRESTORE_EMULATOR_HOST && !flag("--allow-production")) {
  console.error(
    "Refusing to write to a cloud Firestore project. Use the emulator (FIRESTORE_EMULATOR_HOST), --dry-run, or pass --allow-production after the owner approves and the SQL backup is taken.",
  );
  process.exit(2);
}

const { db } = await import("../db.js");
const { seed } = await import("../seed.js");
const { firestore } = await import("./admin.js");
const { migrateCore } = await import("./migrate-core.js");

await db.migrate();
if (demo) await seed();
const report = await migrateCore(db, dryRun ? (null as any) : firestore(), { dryRun });
await db.close();

const manifestArg = args.indexOf("--manifest");
const manifestPath =
  manifestArg >= 0 ? path.resolve(args[manifestArg + 1]) : path.resolve(process.cwd(), "../../artifacts/migration", `manifest-${new Date().toISOString().replace(/[:.]/g, "-")}.json`);
if (!dryRun && !report.problems.length) {
  await mkdir(path.dirname(manifestPath), { recursive: true });
  await writeFile(manifestPath, JSON.stringify({ project: process.env.GOOGLE_CLOUD_PROJECT, at: new Date().toISOString(), manifest: report.manifest }, null, 2));
}
const { manifest: _manifest, ...summary } = report;
console.log(JSON.stringify({ project: process.env.GOOGLE_CLOUD_PROJECT ?? null, ...summary, manifestPath: dryRun ? null : manifestPath }, null, 2));
const failed = report.problems.length > 0 || (report.verification && (report.verification.missing.length || report.verification.mismatches.length));
process.exit(failed ? 1 : 0);
