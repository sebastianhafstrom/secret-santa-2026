// Secret Santa draw. Runs locally, never prints who got whom.
//
//   node draw.mjs            -> writes data.json (encrypted, safe to commit)
//                               and links.txt (secret links, NEVER commit)
//   node draw.mjs --verify   -> checks links.txt against data.json, prints only OK/FAIL
//
// Each person's two names are encrypted with AES-GCM using a key derived from
// the random token in their personal link. The token lives in the URL #fragment,
// which browsers never send to the server.

import { webcrypto as crypto } from "node:crypto";
import { readFileSync, writeFileSync, existsSync } from "node:fs";

const PEOPLE = ["Sebbe", "Maja", "Krisse", "Anders", "Helena"];
// Pairs listed here can never be drawn for each other. Couples are allowed, so it is empty.
const COUPLES = [];
const GIFTS_EACH = 2;
const BASE_URL = "https://sebastianhafstrom.github.io/secret-santa-2026/";

const DATA_FILE = process.env.DATA_FILE || "data.json";
const LINKS_FILE = process.env.LINKS_FILE || "links.txt";
const NAMES = process.env.TEST_NAMES ? process.env.TEST_NAMES.split(",") : PEOPLE;

const b64 = (buf) => Buffer.from(buf).toString("base64");
const b64url = (buf) => Buffer.from(buf).toString("base64url");
const unb64 = (s) => new Uint8Array(Buffer.from(s, "base64"));

function randInt(n) {
  const a = new Uint32Array(1);
  crypto.getRandomValues(a);
  return a[0] % n;
}

function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = randInt(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function forbidden(a, b) {
  if (a === b) return true;
  return COUPLES.some(([x, y]) => (a === x && b === y) || (a === y && b === x));
}

function isValid(assign, names) {
  const received = Object.fromEntries(names.map((n) => [n, 0]));
  for (const giver of names) {
    const r = assign[giver];
    if (!r || r.length !== GIFTS_EACH || new Set(r).size !== GIFTS_EACH) return false;
    for (const x of r) {
      if (!names.includes(x) || forbidden(giver, x)) return false;
      received[x]++;
    }
  }
  return names.every((n) => received[n] === GIFTS_EACH);
}

// Rejection sampling: uniform over all valid assignments.
function draw(names) {
  for (let attempt = 0; attempt < 1_000_000; attempt++) {
    const assign = {};
    for (const giver of names) {
      const options = names.filter((n) => !forbidden(giver, n));
      assign[giver] = shuffle(options).slice(0, GIFTS_EACH);
    }
    if (isValid(assign, names)) return assign;
  }
  throw new Error("No valid draw found");
}

async function keyFromToken(token) {
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return crypto.subtle.importKey("raw", hash, "AES-GCM", false, ["encrypt", "decrypt"]);
}

async function encrypt(token, obj) {
  const key = await keyFromToken(token);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, new TextEncoder().encode(JSON.stringify(obj)));
  return { iv: b64(iv), ct: b64(ct) };
}

async function tryDecrypt(token, entry) {
  try {
    const key = await keyFromToken(token);
    const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(entry.iv) }, key, unb64(entry.ct));
    return JSON.parse(new TextDecoder().decode(pt));
  } catch {
    return null;
  }
}

async function generate() {
  if (existsSync(LINKS_FILE) && !process.argv.includes("--force")) {
    console.error(`${LINKS_FILE} already exists. A new draw would replace everyone's links. Use --force to redraw.`);
    process.exit(1);
  }
  const assign = draw(NAMES);
  const tokens = Object.fromEntries(NAMES.map((n) => [n, b64url(crypto.getRandomValues(new Uint8Array(18)))]));
  const entries = [];
  for (const n of shuffle(NAMES)) entries.push(await encrypt(tokens[n], { name: n, gives: assign[n] }));
  writeFileSync(DATA_FILE, JSON.stringify({ entries }, null, 2) + "\n");
  const lines = NAMES.map((n) => `${n}: ${BASE_URL}#${tokens[n]}`);
  writeFileSync(LINKS_FILE, lines.join("\n") + "\n");
  console.log(`Draw done. Wrote ${DATA_FILE} and ${LINKS_FILE} (${NAMES.length} links).`);
}

async function verify() {
  const { entries } = JSON.parse(readFileSync(DATA_FILE, "utf8"));
  const links = readFileSync(LINKS_FILE, "utf8").trim().split("\n");
  const assign = {};
  let ok = entries.length === NAMES.length && links.length === NAMES.length;
  for (const line of links) {
    const label = line.slice(0, line.indexOf(":"));
    const token = line.slice(line.indexOf("#") + 1);
    const matches = [];
    for (const e of entries) {
      const d = await tryDecrypt(token, e);
      if (d) matches.push(d);
    }
    if (matches.length !== 1 || matches[0].name !== label) ok = false;
    else assign[label] = matches[0].gives;
  }
  ok = ok && isValid(assign, NAMES);
  console.log(ok ? "OK: every link opens exactly its owner's entry, and all rules hold." : "FAIL");
  process.exit(ok ? 0 : 1);
}

export { PEOPLE, COUPLES, GIFTS_EACH, forbidden, isValid, draw, encrypt, tryDecrypt };

if (import.meta.main) {
  if (process.argv.includes("--verify")) await verify();
  else await generate();
}
