// Self-contained: Chrome serializes this function into the page's MAIN world.
export async function dynamicsTool(action, options = {}) {
  const xrm = globalThis.Xrm;
  const form = xrm?.Page;
  if (!form?.data?.entity?.attributes || !form?.ui?.tabs) {
    return { available: false, error: "No accessible Dynamics primary form in this frame." };
  }
  const items = (collection) => {
    if (!collection) return [];
    if (Array.isArray(collection)) return collection;
    if (typeof collection.get === "function") return collection.get();
    return Object.values(collection);
  };
  const attributes = () => items(form.data.entity.attributes);
  const entity = form.data.entity.getEntityName();
  const formType = form.ui.getFormType();
  const editable = formType === 1 || formType === 2;
  const globalContext = xrm.Utility?.getGlobalContext();
  const normalizeGuid = (value) => String(value || "").replace(/^\{|\}$/g, "");
  const validGuid = (value) => /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(value);
  const languageId = globalContext?.userSettings?.languageId;
  const languages = {
    1033: "en-US", 2057: "en-GB", 4105: "en-CA", 3081: "en-AU",
    1036: "fr-FR", 3084: "fr-CA", 1031: "de-DE", 1034: "es-ES",
    3082: "es-ES", 1046: "pt-BR", 1041: "ja-JP", 1030: "da-DK",
    1043: "nl-NL", 1040: "it-IT", 1081: "hi-IN", 2052: "zh-CN"
  };
  const detectedLocale = languages[languageId] ||
    globalThis.navigator?.languages?.[0] || globalThis.navigator?.language || "en-US";
  const locale = options.locale || detectedLocale;
  const warnings = [];
  let region;
  try {
    region = new Intl.Locale(locale).maximize().region;
  } catch {
    return { available: true, error: `Invalid locale: ${locale}` };
  }
  const textLanguages = {
    en: { job: "Operations Manager", suite: "Suite 200", subject: "Product enquiry", sample: "Sample", reference: "Reference", enquiry: "Please arrange a product demonstration for", in: "in" },
    fr: { job: "Responsable des opérations", suite: "Bureau 200", subject: "Demande de renseignements", sample: "Exemple", reference: "Référence", enquiry: "Veuillez organiser une démonstration du produit pour", in: "à" },
    de: { job: "Betriebsleiter", suite: "Büro 200", subject: "Produktanfrage", sample: "Beispiel", reference: "Referenz", enquiry: "Bitte vereinbaren Sie eine Produktvorführung für", in: "in" },
    es: { job: "Gerente de operaciones", suite: "Oficina 200", subject: "Consulta de producto", sample: "Ejemplo", reference: "Referencia", enquiry: "Organice una demostración del producto para", in: "en" },
    pt: { job: "Gerente de operações", suite: "Sala 200", subject: "Consulta de produto", sample: "Exemplo", reference: "Referência", enquiry: "Organize uma demonstração do produto para", in: "em" },
    ja: { job: "業務責任者", suite: "200号室", subject: "製品のお問い合わせ", sample: "サンプル", reference: "参照", enquiry: "製品デモのご依頼：", in: "所在地：" },
    zh: { job: "运营经理", suite: "200室", subject: "产品咨询", sample: "示例", reference: "参考编号", enquiry: "请安排产品演示：", in: "所在地：" },
    hi: { job: "संचालन प्रबंधक", suite: "कक्ष 200", subject: "उत्पाद पूछताछ", sample: "नमूना", reference: "संदर्भ", enquiry: "कृपया उत्पाद प्रदर्शन की व्यवस्था करें:", in: "स्थान:" }
  };
  let language;
  try {
    language = new Intl.Locale(options.language || detectedLocale).language;
  } catch {
    return { available: true, error: `Invalid sample language: ${options.language}` };
  }
  if (!textLanguages[language]) {
    if (options.language) return { available: true, error: `Unsupported sample language: ${options.language}` };
    warnings.push(`No sample text translations for ${language}; using English.`);
    language = "en";
  }
  const text = textLanguages[language];
  const currentUser = {
    id: normalizeGuid(globalContext?.userSettings?.userId),
    name: globalContext?.userSettings?.userName || ""
  };
  const selector = form.ui.formSelector;
  const currentItem = selector?.getCurrentItem?.();
  const formItems = items(selector?.items);
  const pageInput = xrm.Utility?.getPageContext?.()?.input;
  const pageFormId = pageInput?.entityName === entity ? normalizeGuid(pageInput.formId) : "";
  const selectedItem = currentItem ||
    (pageFormId ? formItems.find((item) => normalizeGuid(item.getId?.()).toLowerCase() === pageFormId.toLowerCase()) :
      formItems.length === 1 ? formItems[0] : null);
  const formId = normalizeGuid(selectedItem?.getId?.()) || pageFormId;
  let formName = selectedItem?.getLabel?.() || "";
  if (!formName && validGuid(formId) && xrm.WebApi?.retrieveRecord) {
    try {
      const metadata = await xrm.WebApi.retrieveRecord("systemform", formId, "?$select=name");
      formName = metadata.name || "";
    } catch (error) {
      warnings.push(`Could not read the original form name: ${error.message || String(error)}`);
    }
  }
  if (!formName) warnings.push("The original form name is unavailable from the Client API.");
  const recordId = normalizeGuid(form.data.entity.getId?.());
  const identity = {
    entity, formName, formId, recordId, currentUser, locale, language, editable,
    organization: globalContext?.getClientUrl?.() || ""
  };
  if (options.expectedForm && (options.expectedForm.entity !== entity ||
    options.expectedForm.formId !== formId || options.expectedForm.recordId !== recordId)) {
    return { available: true, error: "The current form changed. Inspect the new form before continuing." };
  }
  const impersonationCapability = async () => {
    if (!globalContext?.userSettings?.getSecurityRolePrivilegesInfo) {
      return { allowed: false, reason: "Impersonation privilege verification is unavailable." };
    }
    try {
      const privileges = await globalContext.userSettings.getSecurityRolePrivilegesInfo();
      const allowed = Object.values(privileges).some((privilege) =>
        privilege.privilegeName === "prvActOnBehalfOfAnotherUser");
      return { allowed, reason: allowed ? "" : "Act on Behalf of Another User privilege is required." };
    } catch (error) {
      return { allowed: false, reason: `Could not verify impersonation privilege: ${error.message || String(error)}` };
    }
  };
  const apiUrl = (relative) => {
    const clientUrl = globalContext?.getClientUrl?.();
    if (!clientUrl) throw new Error("Dataverse organization URL is unavailable.");
    const url = new URL(`${clientUrl.replace(/\/$/, "")}/api/data/v9.2/${relative}`);
    if (url.origin !== globalThis.location?.origin) {
      throw new Error("Dataverse requests must stay on the current form's origin.");
    }
    return url.href;
  };
  const readApi = async (relative, callerObjectId) => {
    const headers = { Accept: "application/json", "OData-MaxVersion": "4.0", "OData-Version": "4.0" };
    if (callerObjectId) headers.CallerObjectId = callerObjectId;
    const response = await globalThis.fetch(apiUrl(relative), {
      method: "GET", credentials: "same-origin", redirect: "error", cache: "no-store", headers
    });
    if (!response.ok) throw new Error(`Dataverse read failed (${response.status}): ${await response.text()}`);
    return response.json();
  };
  if (action === "probe") {
    let visible = globalThis.document?.visibilityState !== "hidden";
    let priority = 10;
    try {
      const doc = globalThis.document;
      const activeDialog = doc ? [...doc.querySelectorAll('[role="dialog"], dialog[open]')]
        .filter((node) => node.getClientRects().length && globalThis.getComputedStyle(node).visibility !== "hidden").at(-1) : null;
      const insideDialog = activeDialog && doc.activeElement && activeDialog.contains(doc.activeElement);
      if (activeDialog?.querySelector("iframe")) priority = -10;
      else if (activeDialog && (insideDialog || doc.activeElement === doc.body)) priority = 100;
      let frame = globalThis.frameElement;
      while (frame) {
        const view = frame.ownerDocument.defaultView;
        const style = view.getComputedStyle(frame);
        if (!frame.getClientRects().length || style.visibility === "hidden" || style.display === "none") visible = false;
        if (frame.closest('[role="dialog"], dialog[open]')) priority = Math.max(priority, 100);
        else if (frame.ownerDocument.activeElement === frame) priority = Math.max(priority, 50);
        frame = view.frameElement;
      }
    } catch (error) {
      visible = false;
      warnings.push(`Cannot establish the current frame: ${error.message || String(error)}`);
    }
    return { available: true, ...identity, visible, priority, warnings, impersonation: await impersonationCapability() };
  }
  if (action === "users") {
    const capability = await impersonationCapability();
    if (!capability.allowed) return { available: true, error: capability.reason };
    if (!options.lookups) return { available: true, error: "Enable lookup consent before choosing an impersonated user." };
    if (!xrm.WebApi?.retrieveMultipleRecords) return { available: true, error: "Dataverse read API is unavailable." };
    const search = String(options.search || "").trim();
    if (search.length > 100) return { available: true, error: "User search must be at most 100 characters." };
    const filter = "isdisabled eq false and accessmode eq 0 and applicationid eq null and azureactivedirectoryobjectid ne null" +
      (validGuid(currentUser.id) ? ` and systemuserid ne ${currentUser.id}` : "") +
      (search ? ` and contains(fullname,'${search.replace(/'/g, "''")}')` : "");
    const response = await xrm.WebApi.retrieveMultipleRecords("systemuser",
      `?$select=systemuserid,fullname,azureactivedirectoryobjectid,isdisabled,accessmode,applicationid&$filter=${encodeURIComponent(filter)}&$orderby=fullname&$top=25`);
    const users = response.entities.filter((user) => user.isdisabled === false &&
      user.accessmode === 0 && user.applicationid === null &&
      validGuid(normalizeGuid(user.azureactivedirectoryobjectid)) && validGuid(normalizeGuid(user.systemuserid)) &&
      normalizeGuid(user.systemuserid).toLowerCase() !== currentUser.id.toLowerCase())
      .map((user) => ({
        id: normalizeGuid(user.systemuserid), name: user.fullname,
        objectId: normalizeGuid(user.azureactivedirectoryobjectid)
      }));
    return { available: true, users, warnings: ["Showing up to 25 eligible users; refine the name search if needed."] };
  }
  if (!["scan", "fill", "persona", "start-impersonation"].includes(action)) return { available: true, error: "Unknown operation." };
  if (!["all", "required", "optional", "smart"].includes(options.mode || "smart")) {
    return { available: true, error: "Choose all, required, optional, or smart fields." };
  }
  let callerObjectId;
  if (options.impersonate) {
    const capability = await impersonationCapability();
    if (!capability.allowed) return { available: true, error: capability.reason };
    if (!options.lookups) return { available: true, error: "Lookup impersonation requires lookup consent." };
    const targetId = normalizeGuid(options.impersonate);
    if (!validGuid(targetId)) return { available: true, error: "Invalid impersonation user ID." };
    if (targetId.toLowerCase() === currentUser.id.toLowerCase()) {
      return { available: true, error: "You already use the signed-in identity. Select a different user to impersonate." };
    }
    // Validate the selected user again, under the signed-in identity, for each operation.
    if (!xrm.WebApi?.retrieveRecord) return { available: true, error: "User verification API is unavailable." };
    const target = await xrm.WebApi.retrieveRecord("systemuser", targetId,
      "?$select=fullname,azureactivedirectoryobjectid,isdisabled,accessmode,applicationid");
    if (target.isdisabled !== false || target.accessmode !== 0 || target.applicationid !== null ||
      !validGuid(normalizeGuid(target.azureactivedirectoryobjectid))) {
      return { available: true, error: "Impersonation requires an enabled Read-Write human user with an Entra object ID." };
    }
    callerObjectId = normalizeGuid(target.azureactivedirectoryobjectid);
    identity.lookupUser = { id: targetId, name: target.fullname };
    warnings.push(`Lookup reads run as ${target.fullname}; eligible Owner fields use that user. Form scripts and saves still use the signed-in session.`);
  }
  if (action === "start-impersonation") {
    if (!callerObjectId) return { available: true, error: "Select a user before starting impersonation." };
    // Verify the effective data-read user, not the authentication identity from WhoAmI.
    const verified = await readApi(
      "systemusers?$select=systemuserid&$filter=Microsoft.Dynamics.CRM.EqualUserId(PropertyName='systemuserid')&$top=2",
      callerObjectId);
    if (!Array.isArray(verified.value) || verified.value.length !== 1 || verified["@odata.nextLink"] ||
      normalizeGuid(verified.value[0]?.systemuserid).toLowerCase() !== identity.lookupUser.id.toLowerCase()) {
      return { available: true, error: "Dataverse did not confirm the selected user as the effective lookup-read identity. Impersonation was not started. Check the caller's directly assigned Act on Behalf of Another User privilege and the selected user's access." };
    }
    return { available: true, ...identity, warnings, verified: true };
  }
  const columns = new Map();
  let metadataError;
  if (action !== "persona") try {
    if (!/^[a-z][a-z0-9_]*$/i.test(entity)) throw new Error("Invalid entity logical name.");
    const base = `EntityDefinitions(LogicalName='${entity}')/Attributes`;
    const readColumns = async (path) => {
      const result = await readApi(path);
      if (!Array.isArray(result.value) || result["@odata.nextLink"]) {
        throw new Error("Column metadata response is incomplete. No fields will be filled.");
      }
      return result.value;
    };
    const [definitions, strings] = await Promise.all([
      readColumns(`${base}?$select=LogicalName,AttributeType,IsValidForCreate,IsValidForUpdate,SourceType`),
      readColumns(`${base}/Microsoft.Dynamics.CRM.StringAttributeMetadata?$select=LogicalName,AutoNumberFormat`)
    ]);
    for (const column of definitions) columns.set(column.LogicalName, column);
    for (const column of strings) {
      const definition = columns.get(column.LogicalName);
      if (definition) Object.assign(definition, column);
    }
  } catch (error) {
    metadataError = `Column safety metadata unavailable: ${error.message || String(error)}. Filling is blocked; no guessing.`;
    warnings.push(metadataError);
  }
  const safetyReason = (attribute) => {
    const name = attribute.getName();
    const labels = items(attribute.controls).map((control) => control.getLabel?.() || "").join(" ");
    const key = `${name} ${labels}`.toLowerCase().replace(/[_-]/g, " ");
    if (/(^|\W)ssn(\W|$)|social\s*security|socialsecurity|national\s*(id|identification|insurance)|passport|tax\s*(id|number)|taxpayer/.test(key)) {
      return "Sensitive identifier: custom validation cannot be inferred. Enter approved test data manually.";
    }
    if (/(^|_)originating.*id$/i.test(name) || /(^|\W)originating(\W|$)/.test(key)) {
      return "Originating-record relationship is managed by the business process.";
    }
    if (["statecode", "statuscode", "createdby", "createdonbehalfby", "modifiedby", "modifiedonbehalfby",
      "createdon", "modifiedon", "versionnumber", "exchangerate", "importsequencenumber", "overriddencreatedon",
      "owninguser", "owningteam", "owningbusinessunit", "processid", "stageid", "traversedpath"].includes(name)) {
      return "System-managed or process-managed field.";
    }
    if (/^address[123]_composite$/.test(name) ||
      (name === "fullname" && ["contact", "lead", "systemuser"].includes(entity))) {
      return "Composite summary: fill its exposed constituent fields instead.";
    }
    if (metadataError) return metadataError;
    const column = columns.get(name);
    if (!column) return "Column safety metadata is missing; field is excluded.";
    if (attribute.getAttributeType() === "string" && !Object.hasOwn(column, "AutoNumberFormat")) {
      return "Autonumber metadata is missing; text field is excluded.";
    }
    if (column.AutoNumberFormat) return "Autonumber: generated by Dataverse.";
    // Lookup/Customer/Owner metadata can have no calculation source (null).
    const simpleLookup = attribute.getAttributeType() === "lookup" &&
      ["Lookup", "Customer", "Owner"].includes(column.AttributeType) && column.SourceType === null;
    if (column.SourceType !== 0 && !simpleLookup) {
      return "Calculated, rollup, formula, or unknown source: not generated.";
    }
    if ((formType === 1 ? column.IsValidForCreate : column.IsValidForUpdate) !== true) {
      return "Column metadata does not permit writing on this form operation.";
    }
    return "";
  };
  const profiles = {
    US: { country: "United States", code: "US", state: "Washington", stateCode: "WA", city: "Seattle", postal: "98101", street: "142 Cedar Avenue", phone: "+1 206 555 0142", first: "Jordan", last: "Morgan", company: "Cedar Ridge Supplies", currency: "USD" },
    CA: { country: "Canada", code: "CA", state: "Ontario", stateCode: "ON", city: "Toronto", postal: "M5V 2T6", street: "142 Maple Street", phone: "+1 416 555 0142", first: "Alex", last: "Tremblay", company: "Maple Ridge Supplies", currency: "CAD" },
    GB: { country: "United Kingdom", code: "GB", state: "Greater London", stateCode: "LND", city: "London", postal: "SW1A 1AA", street: "42 Cedar Road", phone: "+44 7700 900142", first: "Alex", last: "Taylor", company: "Cedar Grove Trading", currency: "GBP" },
    AU: { country: "Australia", code: "AU", state: "New South Wales", stateCode: "NSW", city: "Sydney", postal: "2000", street: "42 Wattle Street", phone: "+61 491 570 006", first: "Sam", last: "Wilson", company: "Wattle Grove Supplies", currency: "AUD" },
    FR: { country: "France", code: "FR", state: "Ile-de-France", stateCode: "IDF", city: "Paris", postal: "75002", street: "42 rue des Lilas", phone: "+33 1 99 00 01 42", first: "Camille", last: "Martin", company: "Atelier des Lilas", currency: "EUR" },
    DE: { country: "Deutschland", code: "DE", state: "Berlin", stateCode: "BE", city: "Berlin", postal: "10115", street: "Lindenstrasse 42", phone: "+49 30 23125 000", first: "Alex", last: "Weber", company: "Linden Handel", currency: "EUR" },
    ES: { country: "Espana", code: "ES", state: "Madrid", stateCode: "M", city: "Madrid", postal: "28013", street: "Calle del Olmo 42", phone: "+34 910 000 142", first: "Alex", last: "Garcia", company: "Olmo Servicios", currency: "EUR" },
    BR: { country: "Brasil", code: "BR", state: "Sao Paulo", stateCode: "SP", city: "Sao Paulo", postal: "01310-100", street: "Rua das Flores 142", phone: "+55 11 0000 0142", first: "Alex", last: "Silva", company: "Flores Comercio", currency: "BRL" },
    IN: { country: "India", code: "IN", state: "Karnataka", stateCode: "KA", city: "Bengaluru", postal: "560001", street: "42 Garden Road", phone: "+91 00000 00142", first: "Kiran", last: "Sharma", company: "Garden Trading", currency: "INR" },
    JP: { country: "Japan", code: "JP", state: "Tokyo", stateCode: "13", city: "Chiyoda", postal: "100-0001", street: "1-2-3 Marunouchi", phone: "+81 3 0000 0142", first: "Haru", last: "Tanaka", company: "Sakura Trading", currency: "JPY" }
  };
  const profile = { ...(profiles[region] || profiles.US) };
  if (!profiles[region]) warnings.push(`No regional dataset for ${region}; using US sample addresses and phone formats. Choose a locale override if needed.`);
  let seedState = 2166136261;
  if (options.personaSeed !== undefined && (typeof options.personaSeed !== "string" ||
    !/^[a-f0-9-]{8,64}$/i.test(options.personaSeed))) {
    return { available: true, error: "Invalid persona seed. Refresh the persona and try again." };
  }
  for (const char of options.personaSeed || "") {
    seedState = Math.imul(seedState ^ char.charCodeAt(0), 16777619) >>> 0;
  }
  const randomInt = (min, max) => {
    if (options.personaSeed) {
      seedState = (Math.imul(seedState, 1664525) + 1013904223) >>> 0;
      return min + Math.floor((seedState / 4294967296) * (max - min + 1));
    }
    const data = new Uint32Array(1);
    globalThis.crypto.getRandomValues(data);
    return min + Math.floor((data[0] / 4294967296) * (max - min + 1));
  };
  const token = () => globalThis.crypto.randomUUID().slice(0, 8);
  const sampleId = options.personaSeed ? options.personaSeed.replace(/-/g, "").slice(0, 8) : token();
  if (options.personaSeed) {
    const names = {
      US: [["Jordan", "Taylor", "Casey", "Avery", "Morgan"], ["Morgan", "Bennett", "Parker", "Reed", "Hayes"]],
      CA: [["Alex", "Camille", "Jamie", "Robin", "Sophie"], ["Tremblay", "Gagnon", "Martin", "Roy", "Wilson"]],
      GB: [["Alex", "Charlie", "Jamie", "Sam", "Robin"], ["Taylor", "Clarke", "Evans", "Walker", "Bennett"]],
      AU: [["Sam", "Alex", "Charlie", "Jamie", "Casey"], ["Wilson", "Cooper", "Taylor", "Walker", "Martin"]],
      FR: [["Camille", "Alex", "Louise", "Gabriel", "Manon"], ["Martin", "Bernard", "Dubois", "Petit", "Moreau"]],
      DE: [["Alex", "Lena", "Lukas", "Mia", "Jonas"], ["Weber", "Schmidt", "Fischer", "Wagner", "Becker"]],
      ES: [["Alex", "Lucia", "Mateo", "Sofia", "Daniel"], ["Garcia", "Martin", "Lopez", "Sanchez", "Romero"]],
      BR: [["Alex", "Marina", "Lucas", "Julia", "Rafael"], ["Silva", "Santos", "Oliveira", "Costa", "Lima"]],
      IN: [["Kiran", "Priya", "Arjun", "Ananya", "Rohan"], ["Sharma", "Patel", "Rao", "Gupta", "Singh"]],
      JP: [["Haru", "Aoi", "Ren", "Yui", "Sora"], ["Tanaka", "Sato", "Suzuki", "Takahashi", "Ito"]]
    };
    const [first, last] = names[region] || names.US;
    profile.first = first[randomInt(0, first.length - 1)];
    profile.last = last[randomInt(0, last.length - 1)];
    // Keep locality/postcode coherent; vary building numbers, not geography.
    if (region !== "JP") profile.street = profile.street.replace(/\d+/, String(randomInt(10, 250)));
    else profile.street = profile.street.replace("1-2-3", `1-2-${randomInt(1, 25)}`);
    if (["US", "CA"].includes(region)) profile.phone = profile.phone.replace(/0142$/, String(randomInt(100, 199)).padStart(4, "0"));
    else if (region === "GB") profile.phone = `+44 7700 900${String(randomInt(0, 999)).padStart(3, "0")}`;
  }
  const persona = {
    id: sampleId, name: `${profile.first} ${profile.last}`, company: profile.company,
    email: `${profile.first}.${profile.last}.${sampleId}@example.com`.toLowerCase(),
    phone: profile.phone, street: profile.street, city: profile.city,
    state: profile.state, postal: profile.postal, country: profile.country
  };
  if (action === "persona") return { available: true, ...identity, persona, warnings };
  const sampleDate = new Date();
  const isEmpty = (value) => value === null || value === undefined ||
    (typeof value === "string" && value.trim() === "") ||
    (Array.isArray(value) && value.length === 0);
  const ancestorsVisible = (control) => {
    let node = control;
    for (let depth = 0; node && depth < 8; depth++) {
      if (typeof node.getVisible === "function" && !node.getVisible()) return false;
      node = typeof node.getParent === "function" ? node.getParent() : null;
    }
    return true;
  };
  const describe = (attribute) => {
    let controls = items(attribute.controls);
    const component = /^(address[123])_(line[123]|city|stateorprovince|postalcode|country)$/.exec(attribute.getName());
    if (!controls.length && component) {
      const composite = attributes().find((item) => item.getName() === `${component[1]}_composite`);
      controls = items(composite?.controls);
    }
    const visible = controls.filter(ancestorsVisible);
    const writable = visible.filter((control) =>
      typeof control.getDisabled === "function" && !control.getDisabled());
    const privilege = attribute.getUserPrivilege?.();
    const permitted = !privilege || (formType === 1 ? privilege.canCreate : privilege.canUpdate);
    const tabs = [...new Set(controls.map((control) => {
      let node = control.getParent?.();
      while (node) {
        if (typeof node.getDisplayState === "function") return node.getLabel?.() || node.getName();
        node = node.getParent?.();
      }
      return "Header / other";
    }))];
    return {
      name: attribute.getName(),
      label: controls.find((control) => control.getLabel?.())?.getLabel() || attribute.getName(),
      type: attribute.getAttributeType(),
      lookupTargets: attribute.getAttributeType() === "lookup" ?
        [...new Set(controls.flatMap((control) => control.getEntityTypes?.() || []))] : [],
      required: attribute.getRequiredLevel() === "required",
      requirement: attribute.getRequiredLevel(),
      visible: visible.length > 0,
      writable: editable && writable.length > 0 && Boolean(permitted),
      empty: isEmpty(attribute.getValue()),
      blockReason: safetyReason(attribute),
      tabs
    };
  };
  const excluded = new Set(Array.isArray(options.excludedFields) ? options.excludedFields : []);
  const smartOptional = (field) => {
    const key = `${field.name} ${field.label}`.toLowerCase().replace(/[_-]/g, " ");
    if (/consent|donot|do not|opt out|credit|approved|approval|verified|fraud/.test(key)) return false;
    if (field.type === "lookup") return ["ownerid", "customerid", "parentcustomerid", "parentaccountid", "primarycontactid"].includes(field.name) ||
      field.lookupTargets.some((target) => ["account", "contact"].includes(target));
    if (["string", "memo"].includes(field.type)) {
      return /name|email|e mail|phone|mobile|telephone|fax|website|url|address|street|city|town|country|state|province|postal|zip|company|organisation|organization|job|position|description|notes|comment|summary|subject|title|topic/.test(key);
    }
    if (["integer", "decimal", "double", "money"].includes(field.type)) {
      return /revenue|budget|amount|price|quantity|count|employees|percent|probability/.test(key);
    }
    if (["optionset", "multiselectoptionset"].includes(field.type)) {
      return /industry|category|priority|preferred|country|state|province/.test(key);
    }
    return field.type === "datetime" && /birth|followup|follow up|scheduled|start|end|due/.test(key);
  };
  const matchesMode = (field) => {
    const mode = options.mode || "smart";
    return mode === "all" || (mode === "smart" ? field.required || smartOptional(field) :
      mode === "required" ? field.required : !field.required);
  };
  const eligibilityReason = (field) => {
    if (excluded.has(field.name)) return "Excluded in the field preview.";
    if (field.blockReason) return field.blockReason;
    if (!field.visible) return "Hidden or has no visible bound control.";
    if (!field.writable) return "Read-only, disabled, or not permitted.";
    if (!matchesMode(field)) return (options.mode || "smart") === "smart" ?
      "Smart fill: optional field has no recognized business-data generator." : "Outside the selected requirement mode.";
    if (!options.overwrite && !field.empty) return "Existing value preserved.";
    if (field.type === "lookup" && !options.lookups) return "Lookup selection is not enabled.";
    if (!["string", "memo", "boolean", "integer", "decimal", "double", "money", "datetime",
      "optionset", "multiselectoptionset", "lookup"].includes(field.type)) return `Unsupported field type: ${field.type}.`;
    return "";
  };
  const inventory = () => attributes().map(describe);
  if (action === "scan") {
    return { available: true, ...identity, persona, fields: inventory().map((field) => ({
      ...field, plannedReason: eligibilityReason(field)
    })), warnings };
  }
  if (action !== "fill") return { available: true, error: "Unknown operation." };
  if (metadataError) return { available: true, error: metadataError };
  if (!editable) return { available: true, error: "This form is read-only. Open a create or update form." };
  if (options.acknowledged !== true) {
    return { available: true, error: "Confirm the test-environment warning before filling." };
  }
  const lockKey = "__dynamicsSampleDataRunning_v1";
  if (globalThis[lockKey]) return { available: true, error: "A fill is already running in this frame." };
  globalThis[lockKey] = true;
  try {
    const metadataCache = new Map();
    const lookupCache = new Map();
    const metadataFor = async (target) => {
      if (!metadataCache.has(target)) {
        if (!xrm.Utility?.getEntityMetadata) throw new Error("Dataverse metadata API is unavailable.");
        metadataCache.set(target, xrm.Utility.getEntityMetadata(target));
      }
      return metadataCache.get(target);
    };
    const lookupValue = async (attribute) => {
      if (!options.lookups) return { skip: "Lookup selection is not enabled." };
      const targets = [...new Set(items(attribute.controls).flatMap((control) =>
        control.getEntityTypes?.() || []))];
      if (!targets.length) return { skip: "Lookup target types are unavailable." };
      if (attribute.getName() === "ownerid") {
        const owner = identity.lookupUser || currentUser;
        if (!targets.includes("systemuser")) return { skip: "Owner lookup does not allow users; run-as user cannot be assigned." };
        if (!validGuid(owner.id) || !owner.name) {
          return { skip: "Run-as user identity is unavailable. Owner was not changed." };
        }
        return { value: [{ id: `{${owner.id}}`, name: owner.name, entityType: "systemuser" }] };
      }
      if (!xrm.WebApi?.retrieveMultipleRecords) return { skip: "Dataverse read API is unavailable." };
      for (const target of targets) {
        if (!/^[a-z][a-z0-9_]*$/i.test(target)) throw new Error("Invalid lookup target metadata.");
        const metadata = await metadataFor(target);
        const id = metadata.PrimaryIdAttribute;
        const name = metadata.PrimaryNameAttribute;
        if (![id, name].every((value) => typeof value === "string" && /^[a-z][a-z0-9_]*$/i.test(value))) {
          return { skip: `No usable primary columns for ${target}.` };
        }
        const userTarget = target === "systemuser";
        const query = userTarget ?
          `?$select=${id},${name},accessmode,isdisabled,applicationid&$filter=${encodeURIComponent("isdisabled eq false and accessmode eq 0 and applicationid eq null")}&$top=5` :
          `?$select=${id},${name}&$top=5`;
        if (!lookupCache.has(target)) {
          lookupCache.set(target, callerObjectId ? (async () => {
            const setName = metadata.EntitySetName;
            if (typeof setName !== "string" || !/^[a-z][a-z0-9_]*$/i.test(setName)) {
              throw new Error(`Entity set metadata is unavailable for ${target}.`);
            }
            const result = await readApi(`${setName}${query}`, callerObjectId);
            if (!Array.isArray(result.value)) throw new Error("Invalid impersonated lookup response.");
            return { entities: result.value };
          })() : xrm.WebApi.retrieveMultipleRecords(target, query));
        }
        const response = await lookupCache.get(target);
        const records = userTarget ? response.entities.filter((record) =>
          record.isdisabled === false && record.accessmode === 0 && record.applicationid === null) : response.entities;
        if (records.length) {
          const record = records[randomInt(0, records.length - 1)];
          if (!record[id] || !record[name]) return { skip: `Record in ${target} has no usable ID or name.` };
          const guid = normalizeGuid(record[id]);
          if (!validGuid(guid)) {
            throw new Error(`Record in ${target} has an invalid lookup GUID.`);
          }
          return { value: [{ id: `{${guid}}`, name: record[name], entityType: target }] };
        }
      }
      return { skip: targets.length === 1 && targets[0] === "systemuser" ?
        "No enabled Read-Write human users found. Application users are excluded." :
        "No eligible accessible records found for this lookup." };
    };
    const textValue = (attribute, field) => {
      const key = `${field.name} ${field.label}`.toLowerCase().replace(/[_-]/g, " ");
      const format = attribute.getFormat?.();
      const max = attribute.getMaxLength?.() ?? 200;
      const email = `${profile.first}.${profile.last}.${sampleId}@example.com`.toLowerCase();
      let value;
      let structured;
      if (format === "email" || /e ?mail/.test(key)) { value = email; structured = "email"; }
      else if (format === "phone" || /phone|mobile|telephone|fax/.test(key)) { value = profile.phone; structured = "phone"; }
      else if (format === "url" || /website|web site|url/.test(key)) { value = `https://example.com/${sampleId}`; structured = "url"; }
      else if (/first ?name|given ?name|prenom|vorname/.test(key)) value = profile.first;
      else if (/last ?name|sur ?name|family ?name|nom de famille|nachname/.test(key)) value = profile.last;
      else if (/full ?name|contact ?name/.test(key)) value = `${profile.first} ${profile.last}`;
      else if (/country.*(code|iso)|(code|iso).*country/.test(key)) value = profile.code;
      else if (/country|pays|land\b|pais/.test(key)) value = max === 2 ? profile.code : profile.country;
      else if (/state.*code|province.*code/.test(key)) value = profile.stateCode;
      else if (/state|province|county|region/.test(key)) value = max <= 3 ? profile.stateCode : profile.state;
      else if (/city|town|ville|stadt/.test(key)) value = profile.city;
      else if (/postal|zip|postcode|post code|code postal/.test(key)) value = profile.postal;
      else if (/line ?[23]|address ?[23]/.test(key)) value = text.suite;
      else if (/street|line ?1|address|adresse/.test(key)) value = profile.street;
      else if (/company|organisation|organization|account ?name|business ?name/.test(key) ||
        (field.name === "name" && entity === "account")) value = profile.company;
      else if (/job ?title|position/.test(key)) value = text.job;
      else if (/description|notes|comment|summary/.test(key)) value = `${text.enquiry} ${profile.company} ${text.in} ${profile.city}. ${text.reference} ${sampleId}.`;
      else if (/subject|title|topic/.test(key)) value = `${text.subject} - ${profile.company}`;
      else if (/currency/.test(key)) value = profile.currency;
      else if (/number|reference|code|identifier/.test(key)) value = `TEST-${sampleId.toUpperCase()}`;
      else if (/name/.test(key)) value = `${profile.first} ${profile.last}`;
      else if (field.type === "memo") value = "Lorem ipsum dolor sit amet, consectetur adipiscing elit. Sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris.";
      else value = `${text.sample} ${field.label} ${sampleId}`;
      if (value.length > max && structured) {
        return { skip: `Sample ${structured} exceeds the field's maximum length (${max}).` };
      }
      return { value: value.slice(0, max) };
    };
    const generate = async (attribute, field) => {
      if (["statecode", "statuscode"].includes(field.name)) return { skip: "Record state/status transitions are not generated." };
      switch (field.type) {
        case "string":
        case "memo": return textValue(attribute, field);
        case "boolean": return { value: true };
        case "integer":
        case "decimal":
        case "double":
        case "money": {
          const min = attribute.getMin?.();
          const max = attribute.getMax?.();
          if (!Number.isFinite(min) || !Number.isFinite(max) || min > max) {
            return { skip: "Numeric limits are unavailable or invalid." };
          }
          const key = `${field.name} ${field.label}`.toLowerCase();
          const desired = /percent|probability/.test(key) ? 50 :
            /age/.test(key) ? 35 : /quantity|count|number/.test(key) ? 10 : 1250.5;
          const precision = field.type === "integer" ? 0 : (attribute.getPrecision?.() ?? 2);
          const value = Number(Math.min(max, Math.max(min, desired)).toFixed(precision));
          if (value < min || value > max) return { skip: "Numeric precision and limits have no usable sample." };
          return { value };
        }
        case "datetime": {
          const date = new Date(sampleDate);
          const key = `${field.name} ${field.label}`.toLowerCase();
          // Ends and expiries always land after starts; the two ranges do not overlap.
          if (/birth|dob/.test(key)) {
            date.setFullYear(date.getFullYear() - randomInt(22, 65));
            date.setDate(date.getDate() - randomInt(0, 364));
          } else if (/end|due|expire|close/.test(key)) date.setDate(date.getDate() + randomInt(31, 120));
          else date.setDate(date.getDate() + randomInt(1, 30));
          date.setHours(randomInt(9, 17), randomInt(0, 3) * 15, 0, 0);
          if (attribute.getFormat?.() === "date") date.setHours(0, 0, 0, 0);
          return { value: date };
        }
        case "optionset":
        case "multiselectoptionset": {
          let choices = attribute.getOptions?.().filter((choice) =>
            typeof choice.value === "number" && Number.isFinite(choice.value)) || [];
          if (!choices.length) return { skip: "No available choices." };
          const key = `${field.name} ${field.label}`.toLowerCase();
          const normalize = (text) => String(text).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
          const geographic = /country|pays|pais/.test(key) ? [profile.country, profile.code] :
            /state|province/.test(key) ? [profile.state, profile.stateCode] : null;
          if (geographic) {
            choices = choices.filter((choice) => geographic.some((value) => normalize(value) === normalize(choice.text)));
            if (!choices.length) return { skip: "No choice matches the sample's country or state. Select a value manually." };
          }
          const value = choices[randomInt(0, choices.length - 1)].value;
          return { value: field.type === "multiselectoptionset" ? [value] : value };
        }
        case "lookup": return lookupValue(attribute);
        default: return { skip: `Unsupported field type: ${field.type}.` };
      }
    };
    const written = new Map();
    const expected = new Map();
    const valueKey = (value, type) => {
      if (type === "lookup" && Array.isArray(value)) {
        return JSON.stringify(value.map((record) => [
          normalizeGuid(record.id).toLowerCase(),
          String(record.entityType || "").toLowerCase()
        ]).sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b))));
      }
      if (type === "multiselectoptionset" && Array.isArray(value)) {
        return JSON.stringify([...value].sort((a, b) => a - b));
      }
      return JSON.stringify(value);
    };
    const failures = new Map();
    const skipped = new Map();
    const wait = () => new Promise((resolve) => setTimeout(resolve, 500));
    let stablePasses = 0;
    let passes = 0;
    fillPasses: for (; passes < 8 && stablePasses < 2; passes++) {
      let changed = 0;
      for (const attribute of attributes()) {
        const field = describe(attribute);
        if (written.has(field.name) || failures.has(field.name)) continue;
        const reason = eligibilityReason(field);
        if (reason) {
          skipped.set(field.name, { ...field, reason });
          continue;
        }
        try {
          const generated = await generate(attribute, field);
          if (generated.skip) {
            skipped.set(field.name, { ...field, reason: generated.skip });
            continue;
          }
          // Lookup reads can yield to rules/scripts; recheck immediately before writing.
          const current = describe(attribute);
          if (eligibilityReason(current)) {
            skipped.set(field.name, { ...current, reason: "Eligibility changed during generation." });
            continue;
          }
          const liveForm = globalThis.Xrm?.Page;
          const liveFormId = normalizeGuid(liveForm?.ui?.formSelector?.getCurrentItem?.()?.getId?.());
          if (liveForm !== form || normalizeGuid(liveForm.data.entity.getId?.()) !== recordId ||
            liveForm.data.entity.getEntityName() !== entity || (liveFormId && liveFormId !== formId)) {
            warnings.push("The current record changed during filling. Stopped before writing further values.");
            break fillPasses;
          }
          const generatedKey = valueKey(generated.value, current.type);
          attribute.setValue(generated.value);
          expected.set(field.name, generatedKey);
          written.set(field.name, { ...current, outcome: "filled" });
          skipped.delete(field.name);
          changed++;
          attribute.fireOnChange();
          await wait();
        } catch (error) {
          skipped.delete(field.name);
          const message = typeof error?.message === "string" ? error.message : String(error);
          failures.set(field.name, { ...field, reason: written.has(field.name) ?
            `Value set, but OnChange failed: ${message}` : message });
        }
      }
      const before = JSON.stringify(inventory());
      await wait();
      const after = JSON.stringify(inventory());
      stablePasses = changed === 0 && before === after ? stablePasses + 1 : 0;
    }
    const fields = inventory();
    const unresolved = fields.filter((field) => field.visible && field.required && field.empty);
    if (stablePasses < 2) warnings.push("Stopped at the 8-pass safety limit. Rules may still be changing; inspect and run again.");
    if (unresolved.length) warnings.push(`${unresolved.length} visible required field(s) remain empty. See the report.`);
    const retained = [];
    for (const [name, result] of written) {
      if (failures.has(name)) continue;
      const attribute = attributes().find((item) => item.getName() === name);
      if (!attribute || isEmpty(attribute.getValue())) {
        failures.set(name, { ...result, reason: "The field was removed or cleared by a rule/script after filling." });
      } else if (valueKey(attribute.getValue(), result.type) !== expected.get(name)) {
        failures.set(name, { ...result, reason: "The generated value was changed or rejected by the form. Review its current value." });
      } else {
        retained.push(result);
      }
    }
    let save;
    if (options.saveAfter === true) {
      const liveForm = globalThis.Xrm?.Page;
      if (!retained.length) save = { ok: false, message: "Nothing was filled, so the form was not saved." };
      else if (failures.size || unresolved.length) save = { ok: false, message: "Not saved: some fields have errors or required fields are empty." };
      else if (liveForm !== form || liveForm.data.entity.getEntityName() !== entity) save = { ok: false, message: "Not saved: the current form changed." };
      else if (typeof form.data?.save !== "function") save = { ok: false, message: "Not saved: the form's save API is unavailable." };
      else {
        try {
          await form.data.save();
          save = { ok: true, message: "Saved." };
        } catch (error) {
          save = { ok: false, message: `Save failed: ${typeof error?.message === "string" ? error.message : String(error)}` };
        }
      }
    }
    return {
      available: true, ...identity, persona, fields, passes, warnings,
      filled: retained,
      skipped: [...skipped.values()],
      errors: [...failures.values()],
      unresolved,
      save
    };
  } finally {
    delete globalThis[lockKey];
  }
}
