import test from "node:test";
import assert from "node:assert/strict";
import { personaExport, parsePersonaExport, personaText } from "../extension/persona.js";

const persona = {
  id: "abcdef12", name: "Test Person", company: "Example Company", email: "test@example.com",
  phone: "+1 206 555 0100", street: "10 Example Street", city: "Seattle",
  state: "Washington", postal: "98101", country: "United States"
};
const exported = () => personaExport("abcdef12-0000-0000-0000-000000000001", "en-US", "en", persona);

test("persona JSON round trips without form values or run-as identities", () => {
  const data = exported();
  assert.deepEqual(parsePersonaExport(JSON.stringify(data)), data);
  assert.deepEqual(Object.keys(data), ["format", "version", "seed", "locale", "language", "persona"]);
});

test("Smart Paste text contains labeled persona details", () => {
  const text = personaText(persona);
  assert.equal(text.split("\n").length, 10);
  assert.ok(text.includes("Full name: Test Person"));
  assert.ok(text.includes("Email: test@example.com"));
  assert.ok(text.includes("Country: United States"));
});

for (const [name, change] of [
  ["version", { version: 2 }],
  ["seed", { seed: "not-a-seed" }],
  ["locale", { locale: "invalid_locale" }],
  ["language", { language: "not-supported" }],
  ["missing details", { persona: {} }]
]) {
  test(`invalid import rejects ${name}`, () => {
    assert.throws(() => parsePersonaExport(JSON.stringify({ ...exported(), ...change })));
  });
}
test("import rejects malformed and oversized JSON", () => {
  assert.throws(() => parsePersonaExport("{"));
  assert.throws(() => parsePersonaExport(" ".repeat(20001)), /20 KB/);
});
