// Builds the browser extension and packs it as dist/operionos-extension.zip, which the website offers in Settings
// and the Chrome Web Store takes as it is.
// `node tools/extension.mjs practice` builds the one for the practice company, without the zip.
import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { crc32, deflateRawSync } from "node:zlib";
import { build } from "vite";

const mode = process.argv[2] === "practice" ? "practice" : "production";
process.env.NODE_ENV = "production";
await build({ configFile: "extension/vite.config.ts", configLoader: "runner", mode, logLevel: "warn" });
if (mode === "practice") process.exit(0);

const from = "node_modules/.cache/extension";
const files = (folder) => readdirSync(folder).flatMap((name) => (statSync(join(folder, name)).isDirectory() ? files(join(folder, name)) : [join(folder, name)]));
const parts = [];
const index = [];
let at = 0;
for (const file of files(from)) {
  const name = Buffer.from(relative(from, file).replaceAll("\\", "/"));
  const data = readFileSync(file);
  const packed = deflateRawSync(data);
  // Version, flags, method, time, date (1 Jan 2026), checksum, sizes, length of the name: the same in both headers.
  const facts = Buffer.alloc(26);
  [20, 0, 8, 0, (46 << 9) | (1 << 5) | 1].forEach((value, place) => facts.writeUInt16LE(value, place * 2));
  [crc32(data), packed.length, data.length].forEach((value, place) => facts.writeUInt32LE(value, 10 + place * 4));
  facts.writeUInt16LE(name.length, 22);
  parts.push(Buffer.from("PK\x03\x04"), facts, name, packed);
  const place = Buffer.alloc(14);
  place.writeUInt32LE(at, 10);
  index.push(Buffer.from("PK\x01\x02"), Buffer.from([20, 0]), facts, place, name);
  at += 30 + name.length + packed.length;
}
const list = Buffer.concat(index);
const end = Buffer.alloc(18);
end.writeUInt16LE(index.length / 5, 4);
end.writeUInt16LE(index.length / 5, 6);
end.writeUInt32LE(list.length, 8);
end.writeUInt32LE(at, 12);
mkdirSync("dist", { recursive: true });
writeFileSync("dist/operionos-extension.zip", Buffer.concat([...parts, list, Buffer.from("PK\x05\x06"), end]));
console.log(`Extension packed: ${Math.round((at + list.length) / 1024)} kB`);
