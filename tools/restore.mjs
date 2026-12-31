// Puts back what is missing, from the backup file of Settings > Backup. What still exists stays as it is.
//   node tools/restore.mjs FILE            only shows what is missing
//   node tools/restore.mjs FILE --write    puts it back
// Live needs OPERION_TOKEN (gcloud auth print-access-token). With --emulator it uses the local practice database.
// Logins are not in the file: someone whose login is gone too must be added again.
import { readFileSync } from "node:fs";
import { connect } from "./firestore-rest.mjs";

const { exportedAt, docs } = JSON.parse(readFileSync(process.argv[2], "utf8"), (_, value) =>
  value?.type === "firestore/timestamp/1.0" ? new Date(value.seconds * 1000 + value.nanoseconds / 1e6) : value);
if (!docs) throw new Error("This is not a backup file, or one from before the end of December 2026.");
const db = process.argv.includes("--emulator")
  ? connect("demo-operionos", "http://127.0.0.1:8085", "owner")
  : connect("operionos", "https://firestore.googleapis.com", process.env.OPERION_TOKEN);

const paths = Object.keys(docs);
const missing = [];
for (let start = 0; start < paths.length; start += 300) missing.push(...(await db.missing(paths.slice(start, start + 300))));
const kinds = {};
for (const path of missing) {
  const kind = path.split("/").filter((_, index) => index % 2 === 0).slice(-2).join("/");
  kinds[kind] = (kinds[kind] ?? 0) + 1;
}
console.log(`Backup of ${exportedAt}: ${paths.length} entries, ${missing.length} of them are missing now.`, kinds);
// Putting a person back also gives them access again.
for (const path of missing.filter((path) => path.startsWith("operionUserProfiles/"))) console.log(`  person: ${docs[path].name}`);

if (process.argv.includes("--write")) {
  let batch = [];
  let size = 0;
  let done = 0;
  const send = async () => {
    if (batch.length) await db.commit(batch);
    done += batch.length;
    batch = [];
    size = 0;
  };
  for (const path of missing) {
    const write = db.set(path, docs[path]);
    const bytes = JSON.stringify(write).length;
    if (batch.length === 400 || size + bytes > 8_000_000) await send(); // one request may hold 500 writes and 10 MB
    batch.push(write);
    size += bytes;
  }
  await send();
  console.log(`Put back ${done}.`);
} else if (missing.length) console.log("Nothing was changed. Add --write to put them back.");
