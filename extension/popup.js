import { dynamicsTool } from "./engine.js";
import { selectCurrentForm } from "./target.js";
import { personaExport, parsePersonaExport, personaText } from "./persona.js";

const $ = (id) => document.getElementById(id);
$("app-version").textContent = `v${chrome.runtime.getManifest().version}`;
let tabId;
let currentForm;
let busy = false;
let discoveryWarning;
let personaSeed = crypto.randomUUID();
let pollTimer;
let impersonationSession;
let impersonationInvalidated = false;
let currentPersona;
let personaContext;
const sessionStorageKey = "runAsSession";
const preferences = ["mode", "locale", "language", "overwrite", "lookups", "saveAfter", "confirmFill"];
const excludedFields = new Set();
const collapsedGroups = new Set();
const status = (message, error = false) => {
  $("status-message").textContent = message;
  $("status").classList.toggle("error", error);
  if ($("settings-drawer").open) {
    $("settings-feedback").hidden = false;
    $("settings-feedback").textContent = message;
    $("settings-feedback").classList.toggle("error", error);
  }
};
const updateFillLabel = () => {
  $("fill").textContent = $("saveAfter").checked ? "Fill & Save" : "Fill form";
};
const updateButtons = () => {
  updateFillLabel();
  const selected = currentForm;
  const missingUser = impersonationInvalidated;
  $("scan").disabled = busy || !selected || missingUser;
  $("fill").disabled = busy || !selected?.editable || missingUser;
  $("refresh-persona").disabled = busy || !selected;
  for (const id of ["copy-persona", "export-persona"]) $(id).disabled = busy || !currentPersona;
  $("import-persona").disabled = busy || !selected;
  for (const id of ["mode", "locale", "language", "overwrite", "lookups", "saveAfter", "confirmFill"]) $(id).disabled = busy;
  const canImpersonate = Boolean(selected?.impersonation?.allowed && $("lookups").checked);
  $("load-users").disabled = busy || !canImpersonate || Boolean(impersonationSession);
  $("lookup-user").disabled = busy || !canImpersonate || Boolean(impersonationSession);
  $("user-search").disabled = busy || !canImpersonate || Boolean(impersonationSession);
  $("start-impersonation").disabled = busy || !canImpersonate || !$("lookup-user").value || Boolean(impersonationSession);
  $("stop-impersonation").disabled = busy || (!impersonationSession && !impersonationInvalidated);
  $("stop-identity").hidden = !impersonationSession && !impersonationInvalidated;
  $("stop-identity").disabled = $("stop-impersonation").disabled;
  $("impersonation-capability").textContent = !selected ? "No form detected." :
    !selected.impersonation?.allowed ? selected.impersonation?.reason || "Run-as is not available." :
    !$("lookups").checked ? "Turn on existing-record lookups first." :
    "Permission detected. Pick a user.";
  const sessionText = impersonationInvalidated ? "Run-as is blocked. Stop to clear it." :
    impersonationSession ? `Run-as: ${impersonationSession.name}${$("lookups").checked ? "" : " (paused: lookups off)"}` :
    "Lookups use your account.";
  $("lookup-identity").textContent = sessionText;
  showIdentity(selected);
};
function showIdentity(candidate) {
  $("form-details").textContent = candidate ?
    `${candidate.formName || "Original form name unavailable"} / ${candidate.entity}` : "Current form unavailable";
  $("form-details").title = candidate?.formId || "";
  const runAs = $("lookups").checked ? impersonationSession || candidate?.currentUser : candidate?.currentUser;
  $("executing-user").textContent = runAs?.name ?
    `Run as: ${runAs.name}${impersonationInvalidated ? " (blocked)" : impersonationSession && !$("lookups").checked ? " (saved identity paused)" : ""}` :
    "Run-as user unavailable; Owner will be skipped.";
  $("executing-user").title = `Signed in: ${candidate?.currentUser?.name || "unavailable"}. Owner uses the run-as user when eligible.`;
}
function render(result) {
  showIdentity(result);
  showPersona(result.persona);
  $("report").hidden = false;
  $("results-empty").hidden = true;
  $("view-results").hidden = false;
  $("summary").textContent = result.filled
    ? `${result.filled.length} filled / ${result.skipped.length} skipped / ${result.errors.length} errors - ${result.locale} / ${result.language}`
    : `${result.fields.length} bound fields / ${result.fields.filter((field) => field.required).length} required - ${result.locale} / ${result.language}`;
  $("warnings").replaceChildren();
  for (const warning of result.warnings || []) {
    const li = document.createElement("li");
    li.textContent = warning;
    $("warnings").append(li);
  }
  $("report-notices").hidden = !result.warnings?.length;
  $("notice-count").textContent = `${result.warnings?.length || 0} notices`;
  $("report-notices").open = false;
  const outcomes = new Map();
  const categories = new Map();
  for (const field of result.skipped || []) outcomes.set(field.name, field.reason);
  for (const field of result.filled || []) outcomes.set(field.name, "Filled");
  for (const field of result.errors || []) outcomes.set(field.name, `Error: ${field.reason}`);
  for (const field of result.skipped || []) categories.set(field.name, "skipped");
  for (const field of result.filled || []) categories.set(field.name, "filled");
  for (const field of result.errors || []) categories.set(field.name, "error");
  $("fields").replaceChildren();
  collapsedGroups.clear();
  const groups = new Map();
  for (const field of result.fields) {
    for (const tab of new Set(field.tabs.length ? field.tabs : ["Header / other"])) {
      if (!groups.has(tab)) groups.set(tab, []);
      groups.get(tab).push(field);
    }
  }
  const icon = (symbol, description, kind) => {
    const span = document.createElement("button");
    span.type = "button";
    span.className = `field-icon ${kind}`;
    span.textContent = symbol;
    span.title = description;
    span.setAttribute("aria-label", description);
    span.addEventListener("click", () => {
      $("reason-text").textContent = description;
      $("reason-dialog").showModal();
    });
    return span;
  };
  for (const [tabName, fields] of groups) {
    const heading = document.createElement("tr");
    heading.dataset.tabGroup = tabName;
    const title = document.createElement("th");
    title.scope = "rowgroup";
    title.colSpan = 5;
    const toggle = document.createElement("button");
    toggle.type = "button";
    toggle.className = "group-toggle";
    toggle.setAttribute("aria-expanded", "true");
    const totals = new Map();
    for (const field of fields) {
      const category = categories.get(field.name) || (field.plannedReason ? "skipped" : result.filled ? "other" : "eligible");
      totals.set(category, (totals.get(category) || 0) + 1);
    }
    toggle.append(tabName);
    const counts = document.createElement("small");
    counts.textContent = `${fields.length} fields / ${[...totals].map(([category, count]) => `${count} ${category === "other" ? "not filled" : category}`).join(" / ")}`;
    toggle.append(counts);
    toggle.addEventListener("click", () => {
      if (collapsedGroups.has(tabName)) collapsedGroups.delete(tabName);
      else collapsedGroups.add(tabName);
      toggle.setAttribute("aria-expanded", String(!collapsedGroups.has(tabName)));
      filterResults();
    });
    title.append(toggle);
    heading.append(title);
    $("fields").append(heading);
    for (const field of fields) {
      const tr = document.createElement("tr");
      tr.dataset.fieldName = field.name;
      tr.dataset.tab = tabName;
      tr.dataset.category = categories.get(field.name) || (field.plannedReason ? "skipped" : result.filled ? "other" : "eligible");
      tr.dataset.requiredEmpty = String(field.visible && field.required && field.empty);
      const name = document.createElement("td");
      name.textContent = field.label;
      const logical = document.createElement("td");
      logical.textContent = field.name;
      const requirement = document.createElement("td");
      const required = field.requirement === "required";
      const recommended = field.requirement === "recommended";
      requirement.append(icon(required ? "*" : recommended ? "+" : "\u25cb",
        required ? "Required" : recommended ? "Recommended" : "Optional", required ? "required" : recommended ? "recommended" : "optional"));
      const outcome = document.createElement("td");
      const description = outcomes.get(field.name) ||
        field.plannedReason || (result.filled ? "Not filled" : "Eligible for generation");
      const symbols = { filled: "\u2713", error: "\u00d7", skipped: "\u2013", eligible: "\u25c7", other: "?" };
      outcome.append(icon(symbols[tr.dataset.category], description, tr.dataset.category));
      tr.dataset.search = [field.name, field.label, field.type, ...field.tabs, field.requirement, description].join(" ").toLowerCase();
      const skip = document.createElement("td");
      const exclude = document.createElement("button");
      exclude.type = "button";
      exclude.className = "skip-toggle";
      exclude.textContent = "\u00d7";
      exclude.dataset.fieldSkip = "";
      exclude.dataset.fieldName = field.name;
      exclude.setAttribute("aria-pressed", String(excludedFields.has(field.name)));
      exclude.disabled = Boolean(field.blockReason);
      exclude.dataset.blocked = String(Boolean(field.blockReason));
      exclude.setAttribute("aria-label", `Skip ${field.label}`);
      exclude.title = field.blockReason || `Skip ${field.label} on the next fill`;
      exclude.addEventListener("click", () => {
        const skipping = !excludedFields.has(field.name);
        if (skipping) excludedFields.add(field.name);
        else excludedFields.delete(field.name);
        for (const button of document.querySelectorAll("[data-field-skip]")) {
          if (button.dataset.fieldName === field.name) button.setAttribute("aria-pressed", String(skipping));
        }
      });
      skip.append(exclude);
      tr.append(skip, name, logical, outcome, requirement);
      $("fields").append(tr);
    }
  }
  filterResults();
}
function filterResults() {
  const filter = $("result-filter").value;
  const search = $("field-search").value.trim().toLowerCase();
  const rows = [...$("fields").querySelectorAll("tr[data-field-name]")];
  for (const row of rows) {
    const matches = filter === "all" || (filter === "required" ?
      row.dataset.requiredEmpty === "true" : row.dataset.category === filter);
    row.dataset.matchesFilter = String(matches && row.dataset.search.includes(search));
    row.hidden = row.dataset.matchesFilter !== "true" || collapsedGroups.has(row.dataset.tab);
  }
  for (const heading of $("fields").querySelectorAll("[data-tab-group]")) {
    heading.hidden = !rows.some((row) => row.dataset.tab === heading.dataset.tabGroup && row.dataset.matchesFilter === "true");
  }
  const visible = new Set(rows.filter((row) => row.dataset.matchesFilter === "true").map((row) => row.dataset.fieldName)).size;
  const total = new Set(rows.map((row) => row.dataset.fieldName)).size;
  $("result-count").textContent = `${visible} of ${total} fields shown${visible ? "" : " - no matching fields"}.`;
  for (const chip of document.querySelectorAll("[data-result-filter]")) {
    chip.setAttribute("aria-pressed", String(chip.dataset.resultFilter === filter));
  }
}
function clearResults() {
  $("report").hidden = true;
  $("results-empty").hidden = false;
  $("view-results").hidden = true;
  $("fields").replaceChildren();
  collapsedGroups.clear();
}
for (const chip of document.querySelectorAll("[data-result-filter]")) {
  chip.addEventListener("click", () => {
    $("result-filter").value = chip.dataset.resultFilter;
    filterResults();
  });
}
$("result-filter").addEventListener("change", filterResults);
$("field-search").addEventListener("input", filterResults);
function showPersona(persona) {
  if (!persona) return;
  currentPersona = persona;
  personaContext = { seed: personaSeed, locale: $("locale").value || currentForm?.locale, language: $("language").value || currentForm?.language };
  $("persona-name").textContent = persona.name;
  $("persona-name").title = `Reference: ${persona.id}`;
  $("persona-region").textContent = `${persona.country} / ${personaContext.language}`;
  $("persona-details").textContent = [
    persona.company, persona.email, persona.phone,
    `${persona.street}, ${persona.city}, ${persona.state} ${persona.postal}, ${persona.country}`
  ].join("\n");
}
const targetKey = (target) => target ? JSON.stringify([
  target.browserTabId, target.organization, target.frameId, target.entity, target.formId, target.recordId, target.currentUser?.id
]) : "";
async function detectCurrentForm() {
  const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tabs[0]?.id) throw new Error("No active browser tab.");
  if (tabId !== undefined && tabId !== tabs[0].id) currentForm = undefined;
  tabId = tabs[0].id;
  let results;
  discoveryWarning = undefined;
  try {
    results = await chrome.scripting.executeScript({
      target: { tabId, allFrames: true }, world: "MAIN", func: dynamicsTool, args: ["probe"]
    });
  } catch (error) {
    results = await chrome.scripting.executeScript({
      target: { tabId, frameIds: [0] }, world: "MAIN", func: dynamicsTool, args: ["probe"]
    });
    discoveryWarning = `Some frames could not be inspected (${error.message}). Only the main frame was checked.`;
  }
  const detected = selectCurrentForm(results);
  detected.browserTabId = tabId;
  if (impersonationSession && (impersonationSession.organization !== detected.organization ||
    impersonationSession.actor !== detected.currentUser?.id || !detected.impersonation?.allowed)) {
    impersonationInvalidated = true;
    $("lookup-user").replaceChildren(new Option("Select a user", ""));
    status("Saved run-as identity blocked: organization, signed-in identity, or permission changed. Stop to clear it.", true);
  }
  const changed = targetKey(currentForm) !== targetKey(detected);
  currentForm = detected;
  if (changed) {
    personaSeed = crypto.randomUUID();
    currentPersona = undefined;
    $("persona-name").textContent = "Preparing persona for the current form...";
    $("persona-region").textContent = "";
    $("persona-details").textContent = "";
    resetTarget();
    clearResults();
  } else {
    showIdentity(currentForm);
  }
  return changed;
}
async function invoke(action, options = {}) {
  const previous = targetKey(currentForm);
  await detectCurrentForm();
  if (previous !== targetKey(currentForm) && action !== "persona") {
    const preview = await invoke("persona", { locale: $("locale").value, language: $("language").value });
    showPersona(preview.persona);
    throw new Error("The current form changed. Review its identity and inspect it before continuing.");
  }
  if (["scan", "fill"].includes(action) && impersonationSession && $("lookups").checked) {
    if (impersonationSession.organization !== currentForm.organization ||
      impersonationSession.actor !== currentForm.currentUser?.id) {
      throw new Error("Saved run-as identity belongs to a different organization or signed-in user. Stop it before continuing.");
    }
    try {
      const verified = await invoke("start-impersonation", { lookups: true, impersonate: impersonationSession.id });
      if (!verified.verified) throw new Error("Dataverse did not confirm the saved run-as identity.");
      impersonationSession.name = verified.lookupUser.name;
      impersonationInvalidated = false;
    } catch (error) {
      impersonationInvalidated = true;
      throw error;
    }
  }
  const results = await chrome.scripting.executeScript({
    target: { tabId, frameIds: [currentForm.frameId] },
    world: "MAIN", func: dynamicsTool,
    args: [action, {
      ...options, personaSeed,
      expectedForm: { entity: currentForm.entity, formId: currentForm.formId, recordId: currentForm.recordId }
    }]
  });
  const result = results[0]?.result;
  if (!result?.available || result.error) throw new Error(result?.error || "The form is no longer available.");
  return result;
}
async function run(action) {
  if (busy) return;
  busy = true;
  updateButtons();
  for (const button of document.querySelectorAll("[data-field-skip]")) button.disabled = true;
  status(action === "fill" ? "Filling..." : "Inspecting...");
  clearResults();
  try {
    const result = await invoke(action, {
      mode: $("mode").value,
      locale: $("locale").value,
      language: $("language").value,
      overwrite: $("overwrite").checked,
      lookups: $("lookups").checked,
      acknowledged: true,
      saveAfter: $("saveAfter").checked,
      excludedFields: [...excludedFields],
      impersonate: $("lookups").checked ? impersonationSession?.id || "" : ""
    });
    if (discoveryWarning) result.warnings.unshift(discoveryWarning);
    render(result);
    const hasErrors = Boolean(result.errors?.length);
    status(action === "fill" ?
      `Finished${hasErrors ? " with errors" : ""}. Review results.` :
      "Fields ready.", hasErrors);
    if (action === "scan" || hasErrors) activatePane("results", true);
  } catch (error) {
    status(error.message || String(error), true);
  } finally {
    busy = false;
    updateButtons();
    for (const button of document.querySelectorAll("[data-field-skip]")) {
      button.disabled = button.dataset.blocked === "true";
    }
  }
}
function resetTarget() {
  excludedFields.clear();
  if (!impersonationSession) $("lookup-user").replaceChildren(new Option("Select a user", ""));
  const selected = currentForm;
  showIdentity(selected);
}
function activatePane(id, focus = false) {
  for (const name of ["settings", "results"]) {
    const active = name === id;
    $(`${name}-pane`).hidden = !active;
    $(`${name}-tab`).setAttribute("aria-selected", String(active));
    $(`${name}-tab`).tabIndex = active ? 0 : -1;
  }
  if (focus) $(`${id}-tab`).focus();
}
$("view-results").addEventListener("click", () => activatePane("results", true));
for (const name of ["settings", "results"]) {
  $(`${name}-tab`).addEventListener("click", () => activatePane(name));
  $(`${name}-tab`).addEventListener("keydown", (event) => {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    const panes = ["settings", "results"];
    const next = event.key === "Home" ? 0 : event.key === "End" ? panes.length - 1 :
      (panes.indexOf(name) + (event.key === "ArrowRight" ? 1 : -1) + panes.length) % panes.length;
    activatePane(panes[next], true);
  });
}
async function initialize() {
  busy = true;
  updateButtons();
  try {
    const saved = await chrome.storage.local.get([...preferences, sessionStorageKey]);
    for (const id of preferences) {
      if (saved[id] !== undefined) {
        if ($(id).type === "checkbox") $(id).checked = saved[id];
        else $(id).value = saved[id];
      }
    }
    if (saved[sessionStorageKey]) {
      const session = saved[sessionStorageKey];
      if (typeof session.id !== "string" || typeof session.name !== "string" ||
        typeof session.organization !== "string" || typeof session.actor !== "string") {
        impersonationInvalidated = true;
        throw new Error("Saved run-as selection is invalid. Use Stop impersonating to clear it.");
      }
      impersonationSession = session;
    }
    await detectCurrentForm();
    showPersona((await invoke("persona", { locale: $("locale").value, language: $("language").value })).persona);
    if (!impersonationInvalidated) status(discoveryWarning || "Ready");
  } catch (error) {
    status(error.message || String(error), true);
  } finally {
    busy = false;
    updateButtons();
    pollTimer = setInterval(async () => {
      if (busy) return;
      busy = true;
      updateButtons();
      try {
        const changed = await detectCurrentForm();
        if (changed) {
          showPersona((await invoke("persona", { locale: $("locale").value, language: $("language").value })).persona);
          if (!impersonationInvalidated) status(discoveryWarning || "Form changed. Ready.");
        }
      } catch (error) {
        currentForm = undefined;
        currentPersona = undefined;
        $("persona-name").textContent = "Open a Dynamics form to generate a persona.";
        $("persona-details").textContent = "";
        $("persona-region").textContent = "";
            excludedFields.clear();
        $("form-details").textContent = "Current form unavailable.";
        clearResults();
        status(`${error.message || String(error)} Open the extension from the toolbar on the intended Dynamics tab to grant access.`, true);
      } finally {
        busy = false;
        updateButtons();
      }
    }, 2500);
  }
}
$("scan").addEventListener("click", () => run("scan"));
$("fill").addEventListener("click", () => {
  if (!$("confirmFill").checked) return run("fill");
  $("confirm-text").textContent = $("saveAfter").checked ?
    "Use test records only. The form will be saved automatically after filling." :
    "Use test records only. Values are filled but not saved by this tool.";
  $("confirm-dialog").showModal();
});
$("confirm-fill").addEventListener("click", () => {
  if ($("confirm-skip").checked) {
    $("confirmFill").checked = false;
    $("confirmFill").dispatchEvent(new Event("change"));
  }
  $("confirm-dialog").close();
  run("fill");
});
$("confirm-cancel").addEventListener("click", () => $("confirm-dialog").close());
async function refreshPersona(newSeed = true) {
  if (busy) return;
  busy = true;
  updateButtons();
  const previousSeed = personaSeed;
  const previousTarget = targetKey(currentForm);
  try {
    if (newSeed) personaSeed = crypto.randomUUID();
    const result = await invoke("persona", { locale: $("locale").value, language: $("language").value });
    showPersona(result.persona);
    clearResults();
    status("New persona ready. Form unchanged.");
  } catch (error) {
    if (previousTarget === targetKey(currentForm)) personaSeed = previousSeed;
    status(error.message || String(error), true);
  } finally {
    busy = false;
    updateButtons();
  }
}
$("refresh-persona").addEventListener("click", () => refreshPersona());
for (const id of ["locale", "language"]) $(id).addEventListener("change", () => refreshPersona(false));
window.addEventListener("pagehide", () => clearInterval(pollTimer));
$("saveAfter").addEventListener("change", updateFillLabel);
$("lookups").addEventListener("change", updateButtons);
$("start-impersonation").addEventListener("click", async () => {
  if (busy) return;
  busy = true;
  updateButtons();
  status("Verifying impersonated identity with Dataverse...");
  try {
    const result = await invoke("start-impersonation", {
      lookups: $("lookups").checked, impersonate: $("lookup-user").value
    });
    if (!result.verified || !result.lookupUser) throw new Error("Server did not confirm impersonation.");
    const session = {
      ...result.lookupUser, organization: result.organization, actor: result.currentUser.id
    };
    await chrome.storage.local.set({ [sessionStorageKey]: session });
    impersonationSession = session;
    impersonationInvalidated = false;
    clearResults();
    status(`Lookup impersonation active as ${impersonationSession.name}. Form session and saves are unchanged.`);
  } catch (error) {
    impersonationSession = undefined;
    status(`Impersonation was not started: ${error.message || String(error)}`, true);
  } finally {
    busy = false;
    updateButtons();
  }
});
$("stop-impersonation").addEventListener("click", async () => {
  if (busy) return;
  busy = true;
  updateButtons();
  try {
    await chrome.storage.local.remove(sessionStorageKey);
    impersonationSession = undefined;
    impersonationInvalidated = false;
    clearResults();
    status("Impersonation stopped and saved selection cleared. Lookup requests now use the signed-in user.");
  } catch (error) {
    status(`Could not clear the saved run-as selection: ${error.message}`, true);
  } finally {
    busy = false;
    updateButtons();
  }
});
$("stop-identity").addEventListener("click", () => $("stop-impersonation").click());
function openSettings(identity = false) {
  $("settings-feedback").hidden = true;
  $("settings-drawer").showModal();
  if (identity) $("identity-title").focus();
}
$("open-settings").addEventListener("click", () => openSettings());
$("change-identity").addEventListener("click", () => openSettings(true));
$("close-settings").addEventListener("click", () => $("settings-drawer").close());
for (const id of ["settings-drawer", "reason-dialog", "confirm-dialog"]) {
  $(id).addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      event.preventDefault();
      $(id).close();
    }
  });
}
$("lookup-user").addEventListener("change", updateButtons);
$("load-users").addEventListener("click", async () => {
  if (busy) return;
  busy = true;
  updateButtons();
  try {
    const result = await invoke("users", { lookups: $("lookups").checked, search: $("user-search").value });
    $("lookup-user").replaceChildren(new Option("Select a user", ""));
    for (const user of result.users) $("lookup-user").append(new Option(user.name, user.id));
    status(result.users.length ? result.warnings.join(" ") : "No eligible users found. Refine the name search.");
  } catch (error) {
    $("lookup-user").replaceChildren(new Option("Select a user", ""));
    status(error.message || String(error), true);
  } finally {
    busy = false;
    updateButtons();
  }
});
for (const id of preferences) {
  $(id).addEventListener("change", async () => {
    try {
      await chrome.storage.local.set({ [id]: $(id).type === "checkbox" ? $(id).checked : $(id).value });
    } catch (error) {
      status(`Could not save preferences: ${error.message}`, true);
    }
  });
}
$("copy-persona").addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(personaText(currentPersona));
    status("Persona copied as labeled text for Smart Paste. Review any pasted values before saving.");
  } catch (error) {
    status(`Could not copy persona: ${error.message}`, true);
  }
});
$("export-persona").addEventListener("click", () => {
  const data = personaExport(personaContext.seed, personaContext.locale, personaContext.language, currentPersona);
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `sample-persona-${currentPersona.id}.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  status("Persona JSON download requested. This file contains generated persona data, not form values or lookup identities.");
});
$("import-persona").addEventListener("click", () => $("persona-file").click());
$("persona-file").addEventListener("change", async () => {
  const file = $("persona-file").files[0];
  if (!file || busy) return;
  busy = true;
  updateButtons();
  const previous = { seed: personaSeed, locale: $("locale").value, language: $("language").value };
  try {
    if (file.size > 20000) throw new Error("Persona JSON must be smaller than 20 KB.");
    const data = parsePersonaExport(await file.text());
    await detectCurrentForm();
    personaSeed = data.seed;
    $("locale").value = data.locale;
    $("language").value = data.language;
    if ($("locale").value !== data.locale) throw new Error("The imported country / region is not supported.");
    const result = await invoke("persona", { locale: data.locale, language: data.language });
    if (Object.keys(result.persona).some((key) => result.persona[key] !== data.persona[key])) {
      throw new Error("Persona data does not match its seed. Import an unedited export from a compatible generator.");
    }
    await chrome.storage.local.set({ locale: data.locale, language: data.language });
    showPersona(result.persona);
    clearResults();
    status("Persona imported. Form values unchanged; use Fill form to apply.");
  } catch (error) {
    personaSeed = previous.seed;
    $("locale").value = previous.locale;
    $("language").value = previous.language;
    status(`Could not import persona: ${error.message}`, true);
  } finally {
    $("persona-file").value = "";
    busy = false;
    updateButtons();
  }
});
initialize();
