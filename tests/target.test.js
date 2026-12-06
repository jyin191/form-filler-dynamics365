import test from "node:test";
import assert from "node:assert/strict";
import { selectCurrentForm } from "../extension/target.js";

const entry = (frameId, config = {}) => ({
  frameId, result: {
    available: true, visible: true, entity: "contact", formId: "main", recordId: "record",
    priority: 10, ...config
  }
});

test("primary form wins over ordinary embedded forms without a selector", () => {
  assert.equal(selectCurrentForm([entry(2, { recordId: "embedded" }), entry(0)]).frameId, 0);
});
test("visible dialog form wins over the background primary form", () => {
  assert.equal(selectCurrentForm([entry(0, { priority: -10 }), entry(2, { priority: 100 })]).frameId, 2);
});
test("focused embedded form wins; hidden forms are never selected", () => {
  assert.equal(selectCurrentForm([
    entry(0), entry(2, { priority: 50 }), entry(3, { priority: 100, visible: false })
  ]).frameId, 2);
});
test("duplicate contexts for the same record do not require a choice", () => {
  assert.equal(selectCurrentForm([entry(2), entry(3)]).frameId, 2);
});
test("unresolved conflicting contexts fail safely without offering a selector", () => {
  assert.throws(() => selectCurrentForm([entry(2), entry(3, { recordId: "other" })]), /Cannot identify/);
  assert.throws(() => selectCurrentForm([entry(0, { priority: -10 })]), /Cannot identify/);
});
test("no visible current form is explicit", () => {
  assert.throws(() => selectCurrentForm([entry(0, { visible: false })]), /No visible/);
  assert.throws(() => selectCurrentForm([{ frameId: 0, result: { available: false } }]), /No visible/);
});
