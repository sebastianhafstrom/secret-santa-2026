// Run with: node --test
// Everything happens in memory. No real draw is read, printed or saved.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PEOPLE, GIFTS_EACH, draw, isValid, encrypt, tryDecrypt } from "../draw.mjs";

const RUNS = 3000;

// Rules checked by hand, separately from isValid, so a bug there can't hide here.
function checkRules(assign) {
  assert.deepEqual(Object.keys(assign).sort(), [...PEOPLE].sort(), "everyone is a giver");
  const received = Object.fromEntries(PEOPLE.map((p) => [p, 0]));
  for (const [giver, gives] of Object.entries(assign)) {
    assert.equal(gives.length, GIFTS_EACH, `${giver} gives exactly ${GIFTS_EACH} gifts`);
    assert.equal(new Set(gives).size, GIFTS_EACH, `${giver} gives to ${GIFTS_EACH} different people`);
    for (const r of gives) {
      assert.ok(PEOPLE.includes(r), `${r} is a participant`);
      assert.notEqual(r, giver, `${giver} does not draw themselves`);
      received[r]++;
    }
  }
  for (const p of PEOPLE) assert.equal(received[p], GIFTS_EACH, `${p} receives exactly ${GIFTS_EACH} gifts`);
}

test(`every person gives 2 and gets 2, over ${RUNS} draws`, () => {
  for (let i = 0; i < RUNS; i++) checkRules(draw(PEOPLE));
});

test("every possible pairing shows up, couples included", () => {
  const seen = new Set();
  for (let i = 0; i < RUNS; i++) {
    const a = draw(PEOPLE);
    for (const [g, gives] of Object.entries(a)) for (const r of gives) seen.add(`${g}->${r}`);
  }
  for (const g of PEOPLE) for (const r of PEOPLE) {
    if (g !== r) assert.ok(seen.has(`${g}->${r}`), `${g}->${r} is possible`);
  }
  assert.ok(seen.has("Sebbe->Maja") && seen.has("Krisse->Anders"), "partners can draw each other");
});

test("isValid rejects broken draws", () => {
  const good = draw(PEOPLE);
  assert.ok(isValid(good, PEOPLE));

  const self = structuredClone(good);
  self.Sebbe = ["Sebbe", self.Sebbe[1] === "Sebbe" ? self.Sebbe[0] : self.Sebbe[1]];
  assert.ok(!isValid(self, PEOPLE), "drawing yourself");

  const three = structuredClone(good);
  three.Maja = PEOPLE.filter((p) => p !== "Maja").slice(0, 3);
  assert.ok(!isValid(three, PEOPLE), "giving 3 gifts");

  const dup = structuredClone(good);
  dup.Helena = [dup.Helena[0], dup.Helena[0]];
  assert.ok(!isValid(dup, PEOPLE), "same person twice");

  const missing = structuredClone(good);
  delete missing.Anders;
  assert.ok(!isValid(missing, PEOPLE), "someone left out");

  // Everyone gives 2, but one person receives 3 and another 1.
  const uneven = { Sebbe: ["Maja", "Krisse"], Maja: ["Krisse", "Anders"], Krisse: ["Anders", "Helena"],
                   Anders: ["Helena", "Krisse"], Helena: ["Sebbe", "Maja"] };
  assert.ok(!isValid(uneven, PEOPLE), "uneven receiving");
});

test("only the right link can open an entry", async () => {
  const entry = await encrypt("right-token", { name: "Test", gives: ["A", "B"] });
  assert.deepEqual(await tryDecrypt("right-token", entry), { name: "Test", gives: ["A", "B"] });
  assert.equal(await tryDecrypt("wrong-token", entry), null);
  assert.equal(await tryDecrypt("", entry), null);
});

test("published data.json has one entry per person and no readable names", () => {
  const raw = readFileSync(new URL("../data.json", import.meta.url), "utf8");
  assert.equal(JSON.parse(raw).entries.length, PEOPLE.length);
  for (const p of PEOPLE) assert.ok(!raw.includes(p), `${p} is not readable in data.json`);
});
