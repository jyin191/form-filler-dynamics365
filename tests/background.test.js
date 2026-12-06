import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { readFile } from "node:fs/promises";

const source = await readFile(new URL("../extension/background.js", import.meta.url), "utf8");

test("toolbar opens the side panel without a popup or broad host permissions", async () => {
  const manifest = JSON.parse(await readFile(new URL("../extension/manifest.json", import.meta.url), "utf8"));
  assert.equal(manifest.side_panel.default_path, "popup.html");
  assert.equal(manifest.background.service_worker, "background.js");
  assert.equal(manifest.action.default_popup, undefined);
  assert.equal(manifest.host_permissions, undefined);
  assert.ok(manifest.permissions.includes("activeTab"));
  assert.ok(manifest.permissions.includes("sidePanel"));
  assert.ok(Number(manifest.minimum_chrome_version) >= 116);
});

test("toolbar explicitly opens the window panel without toggling or recreating it", async () => {
  let behavior;
  let clicked;
  const opened = [];
  const context = vm.createContext({
    chrome: {
      sidePanel: {
        setPanelBehavior: async (value) => { behavior = value; },
        open: async (value) => { opened.push(value.windowId); }
      },
      action: {
        onClicked: { addListener: (listener) => { clicked = listener; } },
        setBadgeText: async () => {},
        setTitle: async () => {}
      }
    },
    console: { error: () => assert.fail("Unexpected setup error") }
  });
  await vm.runInContext(source, context);
  assert.equal(behavior.openPanelOnActionClick, false);
  clicked({ windowId: 7 });
  clicked({ windowId: 7 });
  assert.deepEqual(opened, [7, 7]);
});

test("side panel setup failure is logged and visible on the toolbar", async () => {
  const calls = [];
  const context = vm.createContext({
    chrome: {
      sidePanel: { setPanelBehavior: async () => { throw new Error("API unavailable"); } },
      action: {
        onClicked: { addListener: () => {} },
        setBadgeText: async (value) => calls.push(["badge", value.text]),
        setTitle: async (value) => calls.push(["title", value.title])
      }
    },
    console: { error: (...args) => calls.push(["error", args[1].message]) }
  });
  await vm.runInContext(source, context);
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(calls.map(([type]) => type), ["error", "badge", "title"]);
  assert.equal(calls[0][1], "API unavailable");
  assert.equal(calls[1][1], "!");
  assert.match(calls[2][1], /Reload the extension/);
});

test("failure to open a panel is surfaced instead of falling back to a popup", async () => {
  const calls = [];
  let clicked;
  const context = vm.createContext({
    chrome: {
      sidePanel: {
        setPanelBehavior: async () => {},
        open: async () => { throw new Error("Open denied"); }
      },
      action: {
        onClicked: { addListener: (listener) => { clicked = listener; } },
        setBadgeText: async (value) => calls.push(value.text),
        setTitle: async (value) => calls.push(value.title)
      }
    },
    console: { error: (...args) => calls.push(args[1].message) }
  });
  await vm.runInContext(source, context);
  clicked({ windowId: 7 });
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(calls[0], "Open denied");
  assert.equal(calls[1], "!");
  assert.match(calls[2], /Reload the extension/);
});
