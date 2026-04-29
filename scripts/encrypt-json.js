import {
  readdirSync,
  readFileSync,
  writeFileSync,
  mkdirSync,
  existsSync,
} from "fs";
import { join } from "path";

const KEY = process.argv[2];
if (!KEY) {
  console.error("Usage: node scripts/encrypt-puzzles.js <key>");
  process.exit(1);
}

const SRC = "../frontend/public/puzzles";
const DST = "../frontend/public/puzzles_enc";
if (!existsSync(DST)) mkdirSync(DST, { recursive: true });

function xorB64(text, key) {
  const buf = Buffer.from(text, "utf8");
  for (let i = 0; i < buf.length; i++) buf[i] ^= key.charCodeAt(i % key.length);
  return buf.toString("base64");
}

for (const f of readdirSync(SRC)) {
  if (!f.endsWith(".json")) continue;
  const data = readFileSync(join(SRC, f), "utf8");
  writeFileSync(join(DST, f.replace(/\.json$/, ".dat")), xorB64(data, KEY));
  console.log("encrypted", f);
}
