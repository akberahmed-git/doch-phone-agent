// Run: npm run test:names
import { test } from "node:test";
import assert from "node:assert/strict";
import { stripArticle } from "../src/lib/germanName.ts";

test("strips a leading article", () => {
  assert.equal(stripArticle("der Mimi Nails"), "Mimi Nails");
  assert.equal(stripArticle("Der Praxis Dr. Atmaca"), "Praxis Dr. Atmaca");
  assert.equal(stripArticle("  dem Bürgeramt "), "Bürgeramt");
  assert.equal(stripArticle("die Hausverwaltung Müller"), "Hausverwaltung Müller");
});

test("leaves names without an article alone", () => {
  assert.equal(stripArticle("Mimi Nails"), "Mimi Nails");
  assert.equal(stripArticle("Saal Digital"), "Saal Digital");
  assert.equal(stripArticle("Dermatologie Mitte"), "Dermatologie Mitte");
  assert.equal(stripArticle("Desi Store"), "Desi Store");
});

test("keeps articles inside the name", () => {
  assert.equal(stripArticle("Haus der Gesundheit"), "Haus der Gesundheit");
});

test("never returns an empty name", () => {
  assert.equal(stripArticle("der"), "der");
  assert.equal(stripArticle(""), "");
});
