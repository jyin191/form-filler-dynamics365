import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { webcrypto } from "node:crypto";
import { dynamicsTool } from "../extension/engine.js";

function field(name, config = {}) {
  const state = {
    name, value: null, type: "string", requirement: "none", visible: true,
    disabled: false, tabVisible: true, sectionVisible: true,
    tab: "General", label: name, writes: 0, events: 0, maxLength: 200,
    ...config
  };
  const tab = {
    getVisible: () => state.tabVisible,
    getDisplayState: () => "collapsed",
    getLabel: () => state.tab,
    getParent: () => null
  };
  const section = { getVisible: () => state.sectionVisible, getParent: () => tab };
  const control = {
    getVisible: () => state.visible,
    getDisabled: () => state.disabled,
    getLabel: () => state.label,
    getParent: () => section,
    getEntityTypes: () => state.targets || []
  };
  const attribute = {
    controls: { get: () => state.noControls ? [] : [control, ...(state.extraControls || [])] },
    getName: () => name,
    getValue: () => state.value,
    getAttributeType: () => state.type,
    getRequiredLevel: () => state.requirement,
    getUserPrivilege: () => state.privilege || { canRead: true, canCreate: true, canUpdate: true },
    getFormat: () => state.format,
    getMaxLength: () => state.maxLength,
    getMin: () => state.min ?? -100000,
    getMax: () => state.max ?? 100000,
    getPrecision: () => state.precision ?? 2,
    getOptions: () => state.choices || [],
    setValue: (value) => {
      if (state.throwSet) throw new Error("Write rejected");
      state.value = value;
      state.writes++;
    },
    fireOnChange: () => {
      state.events++;
      state.onChange?.();
    }
  };
  return { state, attribute };
}
function harness(fields = [], config = {}) {
  let ticks = 0;
  const apiCalls = [];
  const fetchCalls = [];
  const context = vm.createContext({
    Intl, Date, URL, crypto: webcrypto,
    location: { origin: "https://sandbox.crm.dynamics.com" },
    fetch: async (url, init) => {
      fetchCalls.push({ url, ...init });
      if (config.fetchError) throw new Error("Network unavailable");
      const stringMetadata = url.includes("StringAttributeMetadata");
      const isMetadata = url.includes("EntityDefinitions");
      const definitions = fields.map(({ state }) => ({
        LogicalName: state.name, AttributeType: state.type,
        IsValidForCreate: true, IsValidForUpdate: true, SourceType: 0,
        ...state.metadata
      }));
      const status = isMetadata ? (config.columnMetadataStatus || 200) : (config.lookupStatus || 200);
      return {
        ok: status === 200, status, text: async () => "Access denied",
        json: async () => url.endsWith("/WhoAmI") ? {
          UserId: "00000000-0000-0000-0000-000000000002"
        } : url.includes("Microsoft.Dynamics.CRM.EqualUserId") ? {
          value: [{ systemuserid: "00000000-0000-0000-0000-000000000003" }],
          ...config.effectiveUserResponse
        } : ({
          value: isMetadata ?
            (stringMetadata ? definitions.filter((column) => column.AttributeType === "string")
              .map((column) => ({ LogicalName: column.LogicalName, AutoNumberFormat: column.AutoNumberFormat || null })) :
              definitions.filter((column) => column.LogicalName !== config.missingColumn)) :
            (config.impersonatedRecords || []),
          ...(config.metadataNextLink && isMetadata ? { "@odata.nextLink": "more" } : {})
        })
      };
    },
    navigator: { languages: [config.browserLocale || "en-US"] },
    setTimeout: (callback) => {
      ticks++;
      config.onTick?.(ticks);
      queueMicrotask(callback);
    },
    Xrm: {
      Page: {
        data: { entity: {
          attributes: { get: () => fields.map((item) => item.attribute) },
          getEntityName: () => config.entity || "contact"
        }, save: async () => {
          apiCalls.push(["save"]);
          if (config.saveError) throw new Error(config.saveError);
        } },
        ui: {
          tabs: { get: () => [] }, getFormType: () => config.formType ?? 2,
          formSelector: {
            getCurrentItem: () => config.currentForm === null ? null : {
              getId: () => config.formId || "00000000-0000-0000-0000-000000000010",
              getLabel: () => config.formName || "Contact Main"
            },
            items: { get: () => config.formItems || [] }
          }
        }
      },
      Utility: {
        getGlobalContext: () => ({ userSettings: {
          languageId: config.languageId,
          userId: config.userId ?? "{00000000-0000-0000-0000-000000000002}",
          userName: config.userName ?? "Test Operator",
          getSecurityRolePrivilegesInfo: async () => {
            if (config.privilegeError) throw new Error("Privilege access denied");
            return config.canImpersonate ? { "privilege-id": { privilegeName: "prvActOnBehalfOfAnotherUser" } } : {};
          }
        }, getClientUrl: () => config.clientUrl || "https://sandbox.crm.dynamics.com" }),
        getPageContext: () => ({ input: config.pageInput }),
        getEntityMetadata: async (target) => {
          apiCalls.push(["metadata", target]);
          if (config.metadataError) throw new Error("Metadata access denied");
          return {
            PrimaryIdAttribute: `${target}id`, PrimaryNameAttribute: target === "systemuser" ? "fullname" : "name",
            EntitySetName: target === "systemuser" ? "systemusers" : `${target}s`
          };
        }
      },
      WebApi: {
        retrieveRecord: async (target, id, query) => {
          apiCalls.push(["record", target, id, query]);
          if (target === "systemuser") {
            if (config.userVerifyError) throw new Error("User verification denied");
            return config.impersonationUser || {
              fullname: "Read Identity", isdisabled: false, accessmode: 0, applicationid: null,
              azureactivedirectoryobjectid: "00000000-0000-0000-0000-000000000088"
            };
          }
          if (config.formMetadataError) throw new Error("Form metadata access denied");
          return { name: config.metadataFormName };
        },
        retrieveMultipleRecords: async (target, query) => {
        apiCalls.push(["read", target, query]);
        if (config.readError) throw new Error("Read access denied");
        config.onRead?.();
        return { entities: config.records || [] };
      } }
    }
  });
  const run = (action = "fill", options = {}) => vm.runInContext(
    `(${dynamicsTool.toString()})(action, options)`,
    Object.assign(context, { action, options: { mode: "all", acknowledged: true, ...options } })
  );
  return { run, apiCalls, fetchCalls, context };
}

test("scan includes every bound tab without exposing existing values", async () => {
  const fields = [field("firstname", { value: "private" }), field("hidden", { visible: false, tab: "Details" })];
  const result = await harness(fields).run("scan");
  assert.equal(result.fields.length, 2);
  assert.equal(result.fields[1].tabs[0], "Details");
  assert.equal(result.fields[1].visible, false);
  assert.equal(JSON.stringify(result).includes("private"), false);
  assert.equal(fields[0].state.writes, 0);
});

for (const mode of ["all", "required", "optional"]) {
  test(`requirement mode: ${mode}`, async () => {
    const fields = [
      field("required", { requirement: "required" }),
      field("optional"),
      field("recommended", { requirement: "recommended" })
    ];
    const result = await harness(fields).run("fill", { mode });
    assert.equal(result.filled.length, mode === "all" ? 3 : mode === "required" ? 1 : 2);
    assert.equal(fields[0].state.writes, mode === "optional" ? 0 : 1);
    assert.equal(fields[2].state.writes, mode === "required" ? 0 : 1);
  });
}

test("preserves existing strings, zero and false; fills empty lists and whitespace", async () => {
  const fields = [
    field("name", { value: "Existing" }),
    field("count", { type: "integer", value: 0 }),
    field("flag", { type: "boolean", value: false }),
    field("blank", { value: "  " }),
    field("choices", { type: "multiselectoptionset", value: [], choices: [{ value: 7 }] })
  ];
  const result = await harness(fields).run();
  assert.equal(result.filled.length, 2);
  assert.equal(fields[0].state.value, "Existing");
  assert.equal(fields[1].state.value, 0);
  assert.equal(fields[2].state.value, false);
});

test("overwrite is explicit and writes each field only once", async () => {
  const name = field("firstname", { value: "Existing" });
  const result = await harness([name]).run("fill", { overwrite: true });
  assert.equal(result.filled.length, 1);
  assert.equal(name.state.value, "Jordan");
  assert.equal(name.state.writes, 1);
  assert.equal(name.state.events, 1);
});

test("hidden controls, sections, tabs, no controls, disabled and secured fields are skipped", async () => {
  const fields = [
    field("hidden", { visible: false }),
    field("section", { sectionVisible: false }),
    field("tab", { tabVisible: false }),
    field("none", { noControls: true }),
    field("disabled", { disabled: true }),
    field("secured", { privilege: { canCreate: true, canUpdate: false } }),
    field("collapsed")
  ];
  const result = await harness(fields).run();
  assert.equal(result.filled.length, 1);
  assert.equal(result.filled[0].name, "collapsed");
  assert.equal(result.skipped.length, 6);
});

test("duplicate header/body controls use any visible editable control, once per attribute", async () => {
  const item = field("firstname", {
    visible: false,
    extraControls: [{ getVisible: () => true, getDisabled: () => false, getParent: () => null }]
  });
  const result = await harness([item]).run();
  assert.equal(result.filled.length, 1);
  assert.equal(item.state.writes, 1);
});

test("required mode revisits earlier fields revealed and made required by OnChange", async () => {
  const dependent = field("dependent", { visible: false });
  const driver = field("driver", { requirement: "required", onChange: () => {
    dependent.state.visible = true;
    dependent.state.requirement = "required";
  } });
  const result = await harness([dependent, driver]).run("fill", { mode: "required" });
  assert.equal(result.filled.length, 2);
  assert.equal(dependent.state.writes, 1);
});

test("does not overwrite a value populated by a business rule", async () => {
  const dependent = field("dependent");
  const driver = field("driver", { onChange: () => { dependent.state.value = "From rule"; } });
  const result = await harness([driver, dependent]).run();
  assert.equal(result.filled.length, 1);
  assert.equal(dependent.state.value, "From rule");
});

test("a later rule clearing an already filled field is reported, not called success", async () => {
  const first = field("firstname", { requirement: "required" });
  const driver = field("driver", { onChange: () => { first.state.value = null; } });
  const result = await harness([first, driver]).run();
  assert.equal(result.filled.length, 1);
  assert.match(result.errors[0].reason, /cleared/);
  assert.equal(result.unresolved.length, 1);
});

test("rejected or transformed nonempty values are reported", async () => {
  const first = field("firstname");
  const driver = field("driver", { onChange: () => { first.state.value = "Changed"; } });
  const result = await harness([first, driver]).run();
  assert.equal(result.filled.length, 1);
  assert.match(result.errors[0].reason, /changed or rejected/);
});

test("a failing field does not stop the rest and is not retried", async () => {
  const rejected = field("rejected", { throwSet: true });
  const good = field("firstname");
  const result = await harness([rejected, good]).run();
  assert.equal(result.errors.length, 1);
  assert.equal(result.errors[0].reason, "Write rejected");
  assert.equal(result.filled.length, 1);
});

test("OnChange failures report the partial write without also counting success", async () => {
  const item = field("firstname", { onChange: () => { throw new Error("Script failed"); } });
  const result = await harness([item]).run();
  assert.equal(item.state.value, "Jordan");
  assert.equal(item.state.writes, 1);
  assert.equal(result.filled.length, 0);
  assert.equal(result.errors.length, 1);
  assert.match(result.errors[0].reason, /Value set, but OnChange failed: Script failed/);
});

test("a revealed field that fails is not double-counted as skipped and failed", async () => {
  const dependent = field("dependent", { visible: false, throwSet: true });
  const driver = field("driver", { onChange: () => { dependent.state.visible = true; } });
  const result = await harness([dependent, driver]).run();
  assert.equal(result.errors.length, 1);
  assert.equal(result.skipped.length, 0);
  assert.equal(result.filled.length, 1);
});

test("asynchronous rules are rechecked while settling", async () => {
  const later = field("later", { visible: false, requirement: "required" });
  const result = await harness([later], { onTick: (tick) => {
    if (tick === 1) later.state.visible = true;
  } }).run();
  assert.equal(result.filled.length, 1);
});

test("oscillating rules terminate with a safety-limit warning", async () => {
  const item = field("field", { disabled: true });
  const result = await harness([item], { onTick: () => {
    item.state.visible = !item.state.visible;
  } }).run();
  assert.equal(result.passes, 8);
  assert.ok(result.warnings.some((warning) => warning.includes("safety limit")));
});

test("Dynamics language takes precedence over browser language", async () => {
  const fields = ["address1_country", "address1_stateorprovince", "address1_city", "address1_postalcode", "telephone1"].map((name) => field(name));
  const result = await harness(fields, { languageId: 2057, browserLocale: "en-US" }).run();
  assert.equal(result.locale, "en-GB");
  assert.deepEqual(fields.map((item) => item.state.value), ["United Kingdom", "Greater London", "London", "SW1A 1AA", "+44 7700 900142"]);
});

test("browser locale is fallback; explicit locale overrides both", async () => {
  const city = field("address1_city");
  const runtime = harness([city], { browserLocale: "de-DE" });
  assert.equal((await runtime.run()).locale, "de-DE");
  assert.equal(city.state.value, "Berlin");
  await runtime.run("fill", { locale: "en-AU", overwrite: true });
  assert.equal(city.state.value, "Sydney");
});

for (const [locale, country, city, postal] of [
  ["en-US", "United States", "Seattle", "98101"],
  ["fr-CA", "Canada", "Toronto", "M5V 2T6"],
  ["fr-FR", "France", "Paris", "75002"],
  ["de-DE", "Deutschland", "Berlin", "10115"],
  ["es-ES", "Espana", "Madrid", "28013"],
  ["pt-BR", "Brasil", "Sao Paulo", "01310-100"],
  ["hi-IN", "India", "Bengaluru", "560001"],
  ["ja-JP", "Japan", "Chiyoda", "100-0001"]
]) {
  test(`coherent geography for ${locale}`, async () => {
    const fields = ["country", "city", "postalcode"].map((name) => field(name));
    await harness(fields).run("fill", { locale });
    assert.deepEqual(fields.map((item) => item.state.value), [country, city, postal]);
  });
}

test("unsupported regions warn instead of silently claiming localization", async () => {
  const result = await harness([field("city")]).run("fill", { locale: "nl-NL" });
  assert.ok(result.warnings.some((warning) => /No regional dataset for NL/.test(warning)));
});

test("short country/state fields use codes and structured values are never truncated", async () => {
  const fields = [
    field("country", { maxLength: 2 }),
    field("state", { maxLength: 2 }),
    field("emailaddress1", { maxLength: 5 }),
    field("short", { maxLength: 4 })
  ];
  const result = await harness(fields).run();
  assert.equal(fields[0].state.value, "US");
  assert.equal(fields[1].state.value, "WA");
  assert.equal(fields[2].state.value, null);
  assert.equal(fields[3].state.value.length, 4);
  assert.match(result.skipped[0].reason, /maximum length/);
});

test("generated email and website use reserved example.com", async () => {
  const fields = [field("emailaddress1"), field("websiteurl")];
  await harness(fields).run();
  assert.match(fields[0].state.value, /^[a-z.]+\.[a-f0-9]{8}@example\.com$/);
  assert.match(fields[1].state.value, /^https:\/\/example\.com\//);
});

test("numeric types respect limits and precision, including negative-only fields", async () => {
  const fields = [
    field("quantity", { type: "integer", min: 20, max: 30 }),
    field("revenue", { type: "money", min: -50, max: -10, precision: 2 }),
    field("fraction", { type: "decimal", min: 0.1, max: 0.8, precision: 1 }),
    field("probability", { type: "double", min: 0, max: 100 })
  ];
  const result = await harness(fields).run();
  assert.equal(result.errors.length, 0);
  assert.deepEqual(fields.map((item) => item.state.value), [20, -10, 0.8, 50]);
});

test("choices use actual numeric options including zero; unsupported/status fields skip", async () => {
  const fields = [
    field("choice", { type: "optionset", choices: [{ value: null }, { value: 0 }] }),
    field("multi", { type: "multiselectoptionset", choices: [{ value: 100000001 }] }),
    field("emptychoice", { type: "optionset" }),
    field("statuscode", { type: "optionset", choices: [{ value: 1 }] }),
    field("document", { type: "file" })
  ];
  const result = await harness(fields).run();
  assert.equal(fields[0].state.value, 0);
  assert.equal(fields[1].state.value[0], 100000001);
  assert.equal(result.skipped.length, 3);
});

test("dates vary per field and end dates follow start dates regardless of field order", async () => {
  const fields = [
    field("enddate", { type: "datetime" }),
    field("startdate", { type: "datetime" }),
    field("birthdate", { type: "datetime", format: "date" }),
    field("scheduledstart", { type: "datetime" })
  ];
  await harness(fields).run();
  assert.ok(fields[0].state.value > fields[1].state.value);
  assert.ok(fields[0].state.value > fields[3].state.value);
  assert.ok(fields[2].state.value.getFullYear() <= new Date().getFullYear() - 22);
  assert.equal(fields[2].state.value.getHours(), 0);
  const starts = new Set();
  for (let i = 0; i < 12; i++) {
    const item = field("startdate", { type: "datetime" });
    await harness([item]).run();
    starts.add(item.state.value.getTime());
  }
  assert.ok(starts.size > 1);
});

test("geographic choices match the profile rather than selecting an inconsistent country", async () => {
  const country = field("country", { type: "optionset", choices: [
    { text: "United States", value: 1 }, { text: "Canada", value: 2 }
  ] });
  const state = field("province", { type: "optionset", choices: [{ text: "Quebec", value: 3 }] });
  const result = await harness([country, state]).run("fill", { locale: "en-CA" });
  assert.equal(country.state.value, 2);
  assert.equal(state.state.value, null);
  assert.match(result.skipped[0].reason, /No choice matches/);
});

test("lookups do not read records without explicit opt-in", async () => {
  const runtime = harness([field("customerid", { type: "lookup", targets: ["account"] })]);
  const result = await runtime.run();
  assert.equal(result.skipped.length, 1);
  assert.equal(runtime.apiCalls.length, 0);
});

test("opt-in lookup uses metadata primary columns and a bounded read", async () => {
  const lookup = field("customerid", { type: "lookup", targets: ["account"] });
  const runtime = harness([lookup], { records: [{ accountid: "00000000-0000-0000-0000-000000000001", name: "Sample Account" }] });
  const result = await runtime.run("fill", { lookups: true });
  assert.equal(result.filled.length, 1);
  assert.equal(lookup.state.value[0].id, "{00000000-0000-0000-0000-000000000001}");
  assert.equal(lookup.state.value[0].entityType, "account");
  assert.equal(lookup.state.value[0].name, "Sample Account");
  assert.equal(runtime.apiCalls[1][2], "?$select=accountid,name&$top=5");
});

test("lookup rechecks visibility after an asynchronous record read", async () => {
  const lookup = field("customerid", { type: "lookup", targets: ["account"] });
  const result = await harness([lookup], {
    records: [{ accountid: "00000000-0000-0000-0000-000000000001", name: "Sample" }],
    onRead: () => { lookup.state.visible = false; }
  }).run("fill", { lookups: true });
  assert.equal(result.filled.length, 0);
  assert.equal(lookup.state.writes, 0);
});

for (const config of [{ metadataError: true }, { readError: true }]) {
  test(`lookup API failure is explicit: ${Object.keys(config)[0]}`, async () => {
    const lookup = field("customerid", { type: "lookup", targets: ["account"] });
    const result = await harness([lookup], config).run("fill", { lookups: true });
    assert.equal(result.errors.length, 1);
    assert.match(result.errors[0].reason, /access denied/);
    assert.equal(result.filled.length, 0);
  });
}

test("empty lookup result is a skip, not a fabricated reference", async () => {
  const lookup = field("customerid", { type: "lookup", targets: ["account"] });
  const runtime = harness([lookup]);
  const result = await runtime.run("fill", { lookups: true });
  assert.equal(result.filled.length, 0);
  assert.match(result.skipped[0].reason, /No eligible accessible records/);
  assert.equal(runtime.apiCalls.filter(([type]) => type === "read").length, 1);
});

test("read-only forms, invalid modes/locales, and missing acknowledgment never write", async () => {
  const item = field("firstname");
  assert.match((await harness([item], { formType: 3 }).run()).error, /read-only/);
  assert.match((await harness([item]).run("fill", { mode: "invalid" })).error, /Choose/);
  assert.match((await harness([item]).run("fill", { locale: "!!" })).error, /Invalid locale/);
  assert.match((await harness([item]).run("fill", { acknowledged: false })).error, /Confirm/);
  assert.equal(item.state.writes, 0);
});

test("unrecognized memo fields get lorem ipsum, truncated to the maximum length", async () => {
  const long = field("zzz_details", { type: "memo", maxLength: 2000 });
  const short = field("zzz_other", { type: "memo", maxLength: 40 });
  const plain = field("zzz_text");
  await harness([long, short, plain]).run();
  assert.match(long.state.value, /^Lorem ipsum dolor sit amet/);
  assert.equal(short.state.value.length, 40);
  assert.doesNotMatch(plain.state.value, /Lorem/);
});

test("Fill & Save saves once after a clean fill and never by default", async () => {
  const plain = harness([field("firstname")]);
  assert.equal((await plain.run("fill")).save, undefined);
  assert.equal(plain.apiCalls.filter(([kind]) => kind === "save").length, 0);
  const withSave = harness([field("firstname")]);
  const result = await withSave.run("fill", { saveAfter: true });
  assert.equal(result.save.ok, true);
  assert.equal(withSave.apiCalls.filter(([kind]) => kind === "save").length, 1);
});

test("Fill & Save is skipped on errors or empty fills and reports save failures", async () => {
  const failing = harness([field("firstname")], { saveError: "Duplicate detected" });
  const failed = await failing.run("fill", { saveAfter: true });
  assert.equal(failed.save.ok, false);
  assert.match(failed.save.message, /Duplicate detected/);
  const none = harness([field("firstname", { value: "Existing" })]);
  assert.equal((await none.run("fill", { saveAfter: true })).save.ok, false);
  assert.equal(none.apiCalls.filter(([kind]) => kind === "save").length, 0);
  const required = harness([field("lastname", { requirement: "required", visible: false })]);
  const blocked = await required.run("fill", { saveAfter: true });
  assert.equal(blocked.save.ok, false);
  assert.equal(required.apiCalls.filter(([kind]) => kind === "save").length, 0);
});

test("per-frame lock prevents overlapping runs and is released on completion", async () => {
  const runtime = harness([field("firstname")]);
  const first = runtime.run();
  const second = await runtime.run();
  assert.match(second.error, /already running/);
  await first;
  assert.equal((await runtime.run()).error, undefined);
});

test("ordinary pages return an explicit unavailable result", async () => {
  const runtime = harness();
  runtime.context.Xrm = undefined;
  const result = await runtime.run("probe");
  assert.equal(result.available, false);
  assert.match(result.error, /No accessible/);
});

test("probe returns the original Dynamics form label and signed-in user", async () => {
  const result = await harness([], { formName: "Sales - Detailed Contact" }).run("probe");
  assert.equal(result.formName, "Sales - Detailed Contact");
  assert.equal(result.formId, "00000000-0000-0000-0000-000000000010");
  assert.equal(result.currentUser.name, "Test Operator");
  assert.equal(result.currentUser.id, "00000000-0000-0000-0000-000000000002");
});

test("single-form selector uses its original label when getCurrentItem returns null", async () => {
  const result = await harness([], { currentForm: null, formItems: [{
    getLabel: () => "Original Single Form", getId: () => "00000000-0000-0000-0000-000000000010"
  }] }).run("probe");
  assert.equal(result.formName, "Original Single Form");
});

test("page form ID selects the correct item rather than the first available form", async () => {
  const result = await harness([], {
    currentForm: null,
    pageInput: { entityName: "contact", formId: "{00000000-0000-0000-0000-000000000020}" },
    formItems: [
      { getLabel: () => "Wrong", getId: () => "00000000-0000-0000-0000-000000000010" },
      { getLabel: () => "Original Selected Form", getId: () => "00000000-0000-0000-0000-000000000020" }
    ]
  }).run("probe");
  assert.equal(result.formName, "Original Selected Form");
});

test("form name falls back to systemform metadata and surfaces permission failures", async () => {
  const config = {
    currentForm: null,
    pageInput: { entityName: "contact", formId: "{00000000-0000-0000-0000-000000000020}" },
    metadataFormName: "Original Metadata Name"
  };
  const runtime = harness([], config);
  assert.equal((await runtime.run("probe")).formName, "Original Metadata Name");
  assert.deepEqual(runtime.apiCalls[0], ["record", "systemform", "00000000-0000-0000-0000-000000000020", "?$select=name"]);
  const failed = await harness([], { ...config, formMetadataError: true }).run("scan");
  assert.equal(failed.formName, "");
  assert.ok(failed.warnings.some((warning) => warning.includes("Form metadata access denied")));
});

test("does not mistake a parent page's different entity form ID for this form", async () => {
  const runtime = harness([], {
    currentForm: null, pageInput: { entityName: "account", formId: "00000000-0000-0000-0000-000000000020" }
  });
  const result = await runtime.run("probe");
  assert.equal(result.formName, "");
  assert.equal(runtime.apiCalls.length, 0);
});

for (const [language, phrase] of [
  ["en", "Product enquiry"], ["fr", "Demande de renseignements"],
  ["de", "Produktanfrage"], ["es", "Consulta de producto"],
  ["pt", "Consulta de produto"], ["ja", "製品のお問い合わせ"],
  ["zh", "产品咨询"], ["hi", "उत्पाद पूछताछ"]
]) {
  test(`sample language ${language} is independent of geographic region`, async () => {
    const fields = [field("subject"), field("description"), field("city"), field("country"), field("jobtitle")];
    const result = await harness(fields).run("fill", { locale: "en-CA", language });
    assert.equal(result.language, language);
    assert.ok(fields[0].state.value.startsWith(phrase));
    assert.equal(fields[2].state.value, "Toronto");
    assert.equal(fields[3].state.value, "Canada");
    assert.ok(fields[1].state.value.includes("Toronto"));
    assert.ok(fields[4].state.value);
  });
}

test("automatic sample language follows the user, not the country override", async () => {
  const item = field("subject");
  const result = await harness([item], { languageId: 1036 }).run("fill", { locale: "en-US" });
  assert.equal(result.language, "fr");
  assert.ok(item.state.value.startsWith("Demande"));
});

test("invalid or unsupported explicit sample language never writes", async () => {
  const item = field("subject");
  const runtime = harness([item]);
  assert.match((await runtime.run("fill", { language: "!!" })).error, /Invalid sample language/);
  assert.match((await runtime.run("fill", { language: "xx" })).error, /Unsupported sample language/);
  assert.equal(item.state.writes, 0);
});

test("owner uses the signed-in user without reading arbitrary users or teams", async () => {
  const owner = field("ownerid", { type: "lookup", targets: ["team", "systemuser"] });
  const runtime = harness([owner]);
  const result = await runtime.run("fill", { lookups: true });
  assert.equal(result.filled.length, 1);
  assert.equal(owner.state.value[0].id, "{00000000-0000-0000-0000-000000000002}");
  assert.equal(owner.state.value[0].name, "Test Operator");
  assert.equal(owner.state.value[0].entityType, "systemuser");
  assert.equal(runtime.apiCalls.length, 0);
});

test("owner still respects lookup consent, overwrite, and requirement mode", async () => {
  const owner = field("ownerid", { type: "lookup", value: [{ id: "original" }], targets: ["systemuser"] });
  const runtime = harness([owner]);
  assert.equal((await runtime.run("fill", { lookups: true })).filled.length, 0);
  assert.equal((await runtime.run("fill", { overwrite: true })).filled.length, 0);
  assert.equal((await runtime.run("fill", { overwrite: true, lookups: true, mode: "required" })).filled.length, 0);
  assert.equal(owner.state.value[0].id, "original");
  assert.equal((await runtime.run("fill", { overwrite: true, lookups: true })).filled.length, 1);
  assert.equal(owner.state.value[0].name, "Test Operator");
});

test("missing executing identity or team-only owner is skipped without guessing", async () => {
  const owner = field("ownerid", { type: "lookup", targets: ["systemuser"] });
  const missing = await harness([owner], { userId: "", userName: "" }).run("fill", { lookups: true });
  assert.match(missing.skipped[0].reason, /identity is unavailable/);
  const team = field("ownerid", { type: "lookup", targets: ["team"] });
  const result = await harness([team]).run("fill", { lookups: true });
  assert.match(result.skipped[0].reason, /does not allow users/);
});

test("other user lookups filter enabled Read-Write non-application users on server and client", async () => {
  const user = (config) => ({
    systemuserid: "00000000-0000-0000-0000-000000000003", fullname: "Human Test User",
    accessmode: 0, isdisabled: false, applicationid: null, ...config
  });
  const lookup = field("new_approver", { type: "lookup", targets: ["systemuser"] });
  const runtime = harness([lookup], { records: [
    user({ fullname: "App", applicationid: "00000000-0000-0000-0000-000000000099" }),
    user({ fullname: "Disabled", isdisabled: true }),
    user({ fullname: "Read Only", accessmode: 2 }),
    user({ fullname: "Non-interactive", accessmode: 4 }),
    user({})
  ] });
  const result = await runtime.run("fill", { lookups: true });
  assert.equal(result.filled.length, 1);
  assert.equal(lookup.state.value[0].name, "Human Test User");
  const query = runtime.apiCalls.find(([type]) => type === "read")[2];
  assert.ok(query.includes("accessmode,isdisabled,applicationid"));
  assert.ok(decodeURIComponent(query).includes("$filter=isdisabled eq false and accessmode eq 0 and applicationid eq null"));
});

test("no matching human user is an explicit skip; never falls back to an application user", async () => {
  const lookup = field("new_approver", { type: "lookup", targets: ["systemuser"] });
  const result = await harness([lookup], { records: [{
    systemuserid: "00000000-0000-0000-0000-000000000003", fullname: "Application User",
    accessmode: 4, isdisabled: false, applicationid: "00000000-0000-0000-0000-000000000099"
  }] }).run("fill", { lookups: true });
  assert.equal(result.filled.length, 0);
  assert.match(result.skipped[0].reason, /No enabled Read-Write human users/);
});

test("Smart fill includes required and recognized optional data, not arbitrary optional fields", async () => {
  const fields = [
    field("firstname"), field("description"), field("revenue", { type: "money" }),
    field("industrycode", { type: "optionset", choices: [{ value: 1 }] }),
    field("new_requiredcustom", { requirement: "required" }),
    field("new_unknown"), field("new_consent", { type: "boolean" }),
    field("new_creditapproved", { type: "boolean" }), field("new_randomdate", { type: "datetime" }),
    field("new_workflowflag", { type: "optionset", choices: [{ value: 1 }] })
  ];
  const result = await harness(fields).run("fill", { mode: "smart" });
  assert.equal(result.filled.length, 5);
  assert.equal(result.skipped.length, 5);
  assert.ok(result.skipped.every((item) => item.reason.startsWith("Smart fill:")));
});

for (const mode of ["smart", "all", "required", "optional"]) {
  test(`protected fields cannot be filled in ${mode} mode, even with overwrite`, async () => {
    const fields = [
      field("new_number", { metadata: { AutoNumberFormat: "TEST-{SEQNUM:6}" } }),
      field("new_calculated", { metadata: { SourceType: 1 } }),
      field("new_rollup", { metadata: { SourceType: 2 } }),
      field("new_formula", { metadata: { SourceType: 3 } }),
      field("new_readonly", { metadata: { IsValidForUpdate: false } }),
      field("originatingleadid", { type: "lookup", targets: ["lead"] }),
      field("new_originatingcontactid", { type: "lookup", targets: ["contact"] }),
      field("new_ssn", { label: "SSN", requirement: "required" }),
      field("new_passportnumber", { requirement: "required" }),
      field("createdby", { type: "lookup", targets: ["systemuser"] }),
      field("statuscode", { type: "optionset", choices: [{ value: 1 }] })
    ];
    const runtime = harness(fields);
    const result = await runtime.run("fill", { mode, overwrite: true, lookups: true });
    assert.equal(result.filled.length, 0);
    assert.equal(result.skipped.length, fields.length);
    assert.ok(fields.every((item) => item.state.writes === 0));
    assert.equal(runtime.apiCalls.length, 0);
  });
}

test("column operation permissions distinguish create from update", async () => {
  const createOnly = field("name", { metadata: { IsValidForCreate: true, IsValidForUpdate: false } });
  assert.equal((await harness([createOnly], { formType: 1 }).run()).filled.length, 1);
  const updateOnly = field("name", { metadata: { IsValidForCreate: false, IsValidForUpdate: true } });
  assert.equal((await harness([updateOnly], { formType: 1 }).run()).filled.length, 0);
  assert.equal((await harness([updateOnly], { formType: 2 }).run()).filled.length, 1);
});

test("missing and unknown source metadata fail closed for the affected column", async () => {
  const fields = [field("missing"), field("unknown", { metadata: { SourceType: null } }), field("firstname")];
  const result = await harness(fields, { missingColumn: "missing" }).run();
  assert.equal(result.filled.length, 1);
  assert.match(result.skipped[0].reason, /metadata is missing/);
  assert.match(result.skipped[1].reason, /unknown source/);
});

for (const config of [{ columnMetadataStatus: 403 }, { fetchError: true }, { metadataNextLink: true }]) {
  test(`unavailable or incomplete safety metadata blocks all filling: ${Object.keys(config)[0]}`, async () => {
    const name = field("firstname");
    const runtime = harness([name], config);
    const result = await runtime.run();
    assert.match(result.error, /Column safety metadata unavailable/);
    assert.equal(name.state.writes, 0);
    const preview = await runtime.run("scan");
    assert.ok(preview.fields[0].plannedReason.includes("metadata"));
    assert.ok(preview.warnings.length);
  });
}

test("metadata reads never send credentials to another origin", async () => {
  const runtime = harness([field("firstname")], { clientUrl: "https://different.crm.dynamics.com" });
  const result = await runtime.run();
  assert.match(result.error, /must stay on the current form's origin/);
  assert.equal(runtime.fetchCalls.length, 0);
});

test("preview reports eligibility and explicit field exclusions without writing", async () => {
  const fields = [field("firstname"), field("new_ssn"), field("new_unknown")];
  const runtime = harness(fields);
  const result = await runtime.run("scan", { mode: "smart", excludedFields: ["firstname"] });
  assert.match(result.fields[0].plannedReason, /Excluded in the field preview/);
  assert.match(result.fields[1].plannedReason, /Sensitive identifier/);
  assert.match(result.fields[2].plannedReason, /Smart fill/);
  assert.ok(fields.every((item) => item.state.writes === 0));
  assert.equal((await runtime.run("fill", { excludedFields: ["firstname"] })).filled.length, 1);
  assert.equal(fields[0].state.writes, 0);
});

test("standard composite addresses use exposed constituents, never their composite summary", async () => {
  const composite = field("address1_composite", { type: "memo" });
  const street = field("address1_line1", { noControls: true });
  const city = field("address1_city", { noControls: true });
  const hiddenCountry = field("address1_country", { visible: false });
  const result = await harness([composite, street, city, hiddenCountry]).run("fill", { mode: "smart" });
  assert.equal(result.filled.length, 2);
  assert.equal(street.state.value, "142 Cedar Avenue");
  assert.equal(city.state.value, "Seattle");
  assert.equal(hiddenCountry.state.writes, 0);
  assert.equal(composite.state.writes, 0);
});

test("hidden or disabled address composites do not make constituents fillable", async () => {
  for (const config of [{ visible: false }, { disabled: true }]) {
    const composite = field("address1_composite", { type: "memo", ...config });
    const street = field("address1_line1", { noControls: true });
    assert.equal((await harness([composite, street]).run()).filled.length, 0);
  }
});

test("permission capability is explicit, including privilege lookup failures", async () => {
  assert.equal((await harness([], { canImpersonate: true }).run("probe")).impersonation.allowed, true);
  const denied = await harness().run("probe");
  assert.equal(denied.impersonation.allowed, false);
  assert.match(denied.impersonation.reason, /privilege is required/);
  const failed = await harness([], { privilegeError: true }).run("probe");
  assert.match(failed.impersonation.reason, /Privilege access denied/);
});

test("impersonation rejects missing permission, consent, invalid IDs, and application targets before writing", async () => {
  const id = "00000000-0000-0000-0000-000000000003";
  const item = field("firstname");
  assert.match((await harness([item]).run("fill", { impersonate: id, lookups: true })).error, /privilege is required/);
  const allowed = harness([item], { canImpersonate: true });
  assert.match((await allowed.run("fill", { impersonate: id })).error, /requires lookup consent/);
  assert.match((await allowed.run("fill", { impersonate: "invalid", lookups: true })).error, /Invalid impersonation user ID/);
  const app = await harness([item], {
    canImpersonate: true, impersonationUser: {
      fullname: "App", isdisabled: false, accessmode: 4, applicationid: id, azureactivedirectoryobjectid: id
    }
  }).run("fill", { impersonate: id, lookups: true });
  assert.match(app.error, /enabled Read-Write human user/);
  assert.equal(item.state.writes, 0);
});

test("impersonation user discovery requires permission and safely encodes name filters", async () => {
  const record = {
    systemuserid: "00000000-0000-0000-0000-000000000003", fullname: "O'Brien",
    isdisabled: false, accessmode: 0, applicationid: null,
    azureactivedirectoryobjectid: "00000000-0000-0000-0000-000000000088"
  };
  assert.match((await harness().run("users", { lookups: true })).error, /privilege is required/);
  const runtime = harness([], { canImpersonate: true, records: [
    record, { ...record, applicationid: record.systemuserid }, { ...record, accessmode: 2 }
  ] });
  assert.match((await runtime.run("users")).error, /lookup consent/);
  const result = await runtime.run("users", { lookups: true, search: "O'Brien" });
  assert.equal(result.users.length, 1);
  assert.equal(result.users[0].name, "O'Brien");
  const query = runtime.apiCalls[0][2];
  assert.ok(decodeURIComponent(query).includes("contains(fullname,'O''Brien')"));
  assert.ok(query.endsWith("$top=25"));
});

test("impersonation uses the run-as user for Owner and candidate reads, not metadata reads", async () => {
  const owner = field("ownerid", { type: "lookup", targets: ["systemuser", "team"] });
  const customer = field("customerid", { type: "lookup", targets: ["account"] });
  const runtime = harness([owner, customer], {
    canImpersonate: true,
    impersonatedRecords: [{ accountid: "00000000-0000-0000-0000-000000000004", name: "Visible to read identity" }]
  });
  const result = await runtime.run("fill", {
    impersonate: "00000000-0000-0000-0000-000000000003", lookups: true
  });
  assert.equal(result.filled.length, 2);
  assert.equal(owner.state.value[0].name, "Read Identity");
  assert.equal(owner.state.value[0].id, "{00000000-0000-0000-0000-000000000003}");
  assert.equal(owner.state.value[0].entityType, "systemuser");
  assert.equal(customer.state.value[0].name, "Visible to read identity");
  assert.equal(result.lookupUser.name, "Read Identity");
  const lookup = runtime.fetchCalls.find((call) => call.url.includes("/accounts?"));
  assert.equal(lookup.headers.CallerObjectId, "00000000-0000-0000-0000-000000000088");
  assert.ok(runtime.fetchCalls.filter((call) => call.url.includes("EntityDefinitions"))
    .every((call) => !call.headers.CallerObjectId));
  assert.ok(runtime.fetchCalls.every((call) =>
    call.method === "GET" && call.redirect === "error" && call.cache === "no-store"));
  assert.ok(runtime.apiCalls.every(([type]) => type !== "read"));
});

test("run-as Owner assignment respects existing values, mode, exclusions, and lookup consent", async () => {
  const options = { impersonate: "00000000-0000-0000-0000-000000000003", lookups: true };
  for (const [extra, expected] of [
    [{}, "original"],
    [{ overwrite: true, mode: "required" }, "original"],
    [{ overwrite: true, excludedFields: ["ownerid"] }, "original"],
    [{ overwrite: true, lookups: false }, "original"],
    [{ overwrite: true }, "{00000000-0000-0000-0000-000000000003}"]
  ]) {
    const owner = field("ownerid", { type: "lookup", value: [{ id: "original" }], targets: ["systemuser"] });
    const runtime = harness([owner], { canImpersonate: true });
    await runtime.run("fill", { ...options, ...extra });
    assert.equal(owner.state.value[0].id, expected);
    assert.equal(runtime.fetchCalls.some((call) => call.url.includes("/systemusers?")), false);
  }
});

test("a server impersonation denial is reported without retrying as the signed-in user", async () => {
  const lookup = field("customerid", { type: "lookup", targets: ["account"] });
  const runtime = harness([lookup], { canImpersonate: true, lookupStatus: 403 });
  const result = await runtime.run("fill", {
    impersonate: "00000000-0000-0000-0000-000000000003", lookups: true
  });
  assert.equal(result.filled.length, 0);
  assert.match(result.errors[0].reason, /Dataverse read failed \(403\)/);
  assert.ok(runtime.apiCalls.every(([type]) => type !== "read"));
  assert.equal(lookup.state.writes, 0);
});

test("persona preview needs no column metadata, writes no fields and has stable values per seed", async () => {
  const first = field("firstname");
  const runtime = harness([first], { columnMetadataStatus: 403 });
  const options = { personaSeed: "aaaaaaaa-1111-2222-3333-444444444444", locale: "en-US" };
  const a = await runtime.run("persona", options);
  const b = await runtime.run("persona", options);
  assert.equal(a.error, undefined);
  assert.equal(JSON.stringify(a.persona), JSON.stringify(b.persona));
  assert.equal(first.state.writes, 0);
  assert.equal(runtime.fetchCalls.length, 0);
  assert.match(a.persona.email, /@example\.com$/);
});

test("refreshing the seed changes persona data, not just the reference", async () => {
  const runtime = harness([]);
  const a = (await runtime.run("persona", { personaSeed: "aaaaaaaa-1111-2222-3333-444444444444" })).persona;
  const b = (await runtime.run("persona", { personaSeed: "bbbbbbbb-1111-2222-3333-444444444444" })).persona;
  assert.notEqual(a.id, b.id);
  assert.notEqual(a.name, b.name);
  assert.notEqual(a.street, b.street);
  assert.notEqual(a.email, b.email);
  assert.equal(a.city, b.city);
  assert.equal(a.postal, b.postal);
});

for (const locale of ["en-US", "en-CA", "en-GB", "en-AU", "fr-FR", "de-DE", "es-ES", "pt-BR", "hi-IN", "ja-JP"]) {
  test(`preview persona is the same one applied to the form for ${locale}`, async () => {
    const fields = ["firstname", "lastname", "emailaddress1", "telephone1", "address1_line1", "address1_city", "address1_country"].map((name) => field(name));
    const runtime = harness(fields);
    const options = { personaSeed: "aaaaaaaa-1111-2222-3333-444444444444", locale };
    const preview = (await runtime.run("persona", options)).persona;
    const result = await runtime.run("fill", options);
    assert.equal(result.filled.length, fields.length);
    assert.equal(`${fields[0].state.value} ${fields[1].state.value}`, preview.name);
    assert.equal(fields[2].state.value, preview.email);
    assert.equal(fields[3].state.value, preview.phone);
    assert.equal(fields[4].state.value, preview.street);
    assert.equal(fields[5].state.value, preview.city);
    assert.equal(fields[6].state.value, preview.country);
  });
}

test("persona refresh does not bypass existing value preservation", async () => {
  const first = field("firstname");
  const runtime = harness([first]);
  await runtime.run("fill", { personaSeed: "aaaaaaaa-1111-2222-3333-444444444444" });
  const before = first.state.value;
  const options = { personaSeed: "bbbbbbbb-1111-2222-3333-444444444444" };
  await runtime.run("persona", options);
  assert.equal(first.state.value, before);
  assert.equal((await runtime.run("fill", options)).filled.length, 0);
  await runtime.run("fill", { ...options, overwrite: true });
  assert.notEqual(first.state.value, before);
});

test("stale form identity and invalid persona seeds block writes", async () => {
  const first = field("firstname");
  const runtime = harness([first]);
  const stale = await runtime.run("fill", { expectedForm: { entity: "account", formId: "", recordId: "" } });
  assert.match(stale.error, /current form changed/);
  const invalid = await runtime.run("fill", { personaSeed: "bad!" });
  assert.match(invalid.error, /Invalid persona seed/);
  assert.equal(first.state.writes, 0);
});

test("navigation during filling stops subsequent writes", async () => {
  let record = "00000000-0000-0000-0000-000000000001";
  const first = field("driver", { onChange: () => { record = "00000000-0000-0000-0000-000000000002"; } });
  const second = field("firstname");
  const runtime = harness([first, second]);
  runtime.context.Xrm.Page.data.entity.getId = () => record;
  const result = await runtime.run();
  assert.equal(first.state.writes, 1);
  assert.equal(second.state.writes, 0);
  assert.ok(result.warnings.some((warning) => warning.includes("record changed during filling")));
});

for (const mode of ["smart", "all", "required"]) {
  for (const attributeType of ["Lookup", "Customer", "Owner"]) {
    test(`${mode} fills writable required ${attributeType} lookup with null SourceType`, async () => {
      const lookup = field("pafo_accountid", {
        type: "lookup", label: "Account", targets: ["account"], requirement: "required",
        metadata: { AttributeType: attributeType, SourceType: null }
      });
      const runtime = harness([lookup], { records: [{
        accountid: "00000000-0000-0000-0000-000000000001", name: "Test Account"
      }] });
      const scan = await runtime.run("scan", { mode, lookups: true });
      assert.equal(scan.fields[0].blockReason, "");
      assert.equal(scan.fields[0].plannedReason, "");
      const result = await runtime.run("fill", { mode, lookups: true });
      assert.equal(result.filled.length, 1);
      assert.equal(lookup.state.value[0].entityType, "account");
      assert.equal(lookup.state.value[0].name, "Test Account");
    });
  }
}

test("Smart fill recognizes optional custom account/contact relationships by target, not publisher prefix", async () => {
  const fields = ["account", "contact"].map((target) => field(`pafo_${target}id`, {
    type: "lookup", label: target, targets: [target],
    metadata: { AttributeType: "Lookup", SourceType: null }
  }));
  const runtime = harness(fields, { records: [{
    accountid: "00000000-0000-0000-0000-000000000001",
    contactid: "00000000-0000-0000-0000-000000000002", name: "Sample relationship"
  }] });
  const result = await runtime.run("fill", { mode: "smart", lookups: true });
  assert.equal(result.filled.length, 2);
  assert.equal(fields[0].state.value[0].entityType, "account");
  assert.equal(fields[1].state.value[0].entityType, "contact");
});

test("null lookup source does not bypass permission, managed-field or unknown-metadata exclusions", async () => {
  const definitions = [
    { name: "new_readonly", metadata: { IsValidForUpdate: false } },
    { name: "originatingleadid", metadata: {} },
    { name: "new_calculated", metadata: { SourceType: 1 } },
    { name: "new_missing_source", metadata: { SourceType: undefined } },
    { name: "new_unknown_type", metadata: { AttributeType: "Unknown" } }
  ];
  const fields = definitions.map(({ name, metadata }) => field(name, {
    type: "lookup", targets: ["account"], requirement: "required",
    metadata: { AttributeType: "Lookup", SourceType: null, ...metadata }
  }));
  const result = await harness(fields).run("fill", { mode: "all", lookups: true });
  assert.equal(result.filled.length, 0);
  assert.equal(result.skipped.length, fields.length);
  assert.ok(fields.every((item) => item.state.writes === 0));
});

test("lookup normalization of GUID, label, and property order is not a rejected write", async () => {
  const lookup = field("customerid", {
    type: "lookup", targets: ["account"],
    onChange: () => {
      const record = lookup.state.value[0];
      lookup.state.value = [{
        entityType: record.entityType.toUpperCase(),
        name: "Server-resolved display label",
        id: record.id.replace(/[{}]/g, "").toUpperCase()
      }];
    }
  });
  const result = await harness([lookup], { records: [{
    accountid: "abcdefab-1234-5678-90ab-abcdefabcdef", name: "Original label"
  }] }).run("fill", { lookups: true });
  assert.equal(result.filled.length, 1);
  assert.equal(result.errors.length, 0);
});

for (const mutation of ["record", "table", "clear", "add-reference"]) {
  test(`lookup change is still reported: ${mutation}`, async () => {
    const lookup = field("customerid", { type: "lookup", targets: ["account"], onChange: () => {
      if (mutation === "record") lookup.state.value[0].id = "{00000000-0000-0000-0000-000000000002}";
      if (mutation === "table") lookup.state.value[0].entityType = "contact";
      if (mutation === "clear") lookup.state.value = [];
      if (mutation === "add-reference") lookup.state.value.push({ ...lookup.state.value[0] });
    } });
    const result = await harness([lookup], { records: [{
      accountid: "00000000-0000-0000-0000-000000000001", name: "Original label"
    }] }).run("fill", { lookups: true });
    assert.equal(result.filled.length, 0);
    assert.equal(result.errors.length, 1);
    assert.match(result.errors[0].reason, mutation === "clear" ? /cleared/ : /changed or rejected/);
  });
}

test("references injected by a mutating setter are detected", async () => {
  const lookup = field("customerid", { type: "lookup", targets: ["account"] });
  const set = lookup.attribute.setValue;
  lookup.attribute.setValue = (value) => {
    value.push({
      id: "{00000000-0000-0000-0000-000000000002}", entityType: "account", name: "Second"
    });
    set(value);
  };
  // Capture-before-set also detects references injected by the setter.
  const result = await harness([lookup], { records: [{
    accountid: "00000000-0000-0000-0000-000000000001", name: "Original"
  }] }).run("fill", { lookups: true });
  assert.equal(result.errors.length, 1);
});

test("multiselect order normalization is not a rejected write", async () => {
  const multi = field("categories", {
    type: "multiselectoptionset", choices: [{ value: 1 }],
    onChange: () => { multi.state.value = [...multi.state.value].reverse(); }
  });
  const result = await harness([multi]).run();
  assert.equal(result.filled.length, 1);
});

test("start impersonation verifies the server identity with CallerObjectId", async () => {
  const runtime = harness([], { canImpersonate: true });
  const result = await runtime.run("start-impersonation", {
    lookups: true, impersonate: "00000000-0000-0000-0000-000000000003"
  });
  assert.equal(result.verified, true);
  assert.equal(result.lookupUser.name, "Read Identity");
  assert.equal(runtime.fetchCalls.length, 1);
  const request = runtime.fetchCalls[0];
  const url = new URL(request.url);
  assert.equal(url.pathname, "/api/data/v9.2/systemusers");
  assert.equal(url.searchParams.get("$filter"), "Microsoft.Dynamics.CRM.EqualUserId(PropertyName='systemuserid')");
  assert.equal(url.searchParams.get("$select"), "systemuserid");
  assert.equal(url.searchParams.get("$top"), "2");
  assert.equal(request.cache, "no-store");
  assert.equal(request.method, "GET");
  assert.equal(request.credentials, "same-origin");
  assert.equal(runtime.fetchCalls[0].headers.CallerObjectId, "00000000-0000-0000-0000-000000000088");
  assert.equal(result.organization, "https://sandbox.crm.dynamics.com");
});

test("start impersonation cannot succeed with a mismatched server identity", async () => {
  const runtime = harness([], {
    canImpersonate: true,
    effectiveUserResponse: { value: [{ systemuserid: "00000000-0000-0000-0000-000000000002" }] }
  });
  const result = await runtime.run("start-impersonation", {
    lookups: true, impersonate: "00000000-0000-0000-0000-000000000003"
  });
  assert.equal(result.verified, undefined);
  assert.match(result.error, /did not confirm.*effective lookup-read identity/);
});

test("start impersonation surfaces server denial without falling back", async () => {
  const runtime = harness([], { canImpersonate: true, lookupStatus: 403 });
  await assert.rejects(runtime.run("start-impersonation", {
    lookups: true, impersonate: "00000000-0000-0000-0000-000000000003"
  }), /Dataverse read failed \(403\)/);
  assert.equal(runtime.fetchCalls.length, 1);
});

test("start impersonation requires selection, permission, and consent", async () => {
  const runtime = harness([], { canImpersonate: true });
  assert.match((await runtime.run("start-impersonation")).error, /Select a user/);
  const options = { impersonate: "00000000-0000-0000-0000-000000000003" };
  assert.match((await runtime.run("start-impersonation", options)).error, /requires lookup consent/);
  assert.match((await harness().run("start-impersonation", { ...options, lookups: true })).error, /privilege is required/);
  assert.equal(runtime.fetchCalls.length, 0);
});

test("impersonation excludes the signed-in user from discovery and rejects self activation", async () => {
  const self = "00000000-0000-0000-0000-000000000002";
  const other = "00000000-0000-0000-0000-000000000003";
  const user = (id) => ({
    systemuserid: id, fullname: "Eligible User", isdisabled: false, accessmode: 0,
    applicationid: null, azureactivedirectoryobjectid: id
  });
  const runtime = harness([], {
    canImpersonate: true, records: [user(`{${self}}`), user(other)]
  });
  const found = await runtime.run("users", { lookups: true });
  assert.deepEqual(Array.from(found.users, (record) => record.id), [other]);
  assert.ok(decodeURIComponent(runtime.apiCalls[0][2]).includes(`systemuserid ne ${self}`));
  const result = await runtime.run("start-impersonation", { lookups: true, impersonate: `{${self}}` });
  assert.match(result.error, /Select a different user/);
  assert.equal(result.verified, undefined);
  assert.equal(runtime.fetchCalls.length, 0);
});

for (const [name, response] of [
  ["empty", { value: [] }],
  ["missing", { value: null }],
  ["missing user ID", { value: [{}] }],
  ["multiple users", { value: [
    { systemuserid: "00000000-0000-0000-0000-000000000003" },
    { systemuserid: "00000000-0000-0000-0000-000000000002" }
  ] }],
  ["incomplete", {
    value: [{ systemuserid: "00000000-0000-0000-0000-000000000003" }],
    "@odata.nextLink": "more"
  }]
]) {
  test(`start impersonation rejects ${name} effective-user results`, async () => {
    const runtime = harness([], { canImpersonate: true, effectiveUserResponse: response });
    const result = await runtime.run("start-impersonation", {
      lookups: true, impersonate: "00000000-0000-0000-0000-000000000003"
    });
    assert.equal(result.verified, undefined);
    assert.match(result.error, /did not confirm/);
    assert.equal(runtime.fetchCalls.length, 1);
  });
}

test("effective-user verification compares normalized GUIDs", async () => {
  const id = "aabbccdd-0000-0000-0000-000000000003";
  const runtime = harness([], {
    canImpersonate: true, effectiveUserResponse: { value: [{ systemuserid: `{${id.toUpperCase()}}` }] }
  });
  const result = await runtime.run("start-impersonation", { lookups: true, impersonate: id });
  assert.equal(result.verified, true);
});
