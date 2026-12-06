const keys = ["id", "name", "company", "email", "phone", "street", "city", "state", "postal", "country"];

export function personaExport(seed, locale, language, persona) {
  return { format: "dynamics-sample-persona", version: 1, seed, locale, language, persona };
}

export function parsePersonaExport(text) {
  if (text.length > 20000) throw new Error("Persona JSON must be smaller than 20 KB.");
  const data = JSON.parse(text);
  if (data?.format !== "dynamics-sample-persona" || data.version !== 1 ||
    typeof data.seed !== "string" || !/^[a-f0-9-]{8,64}$/i.test(data.seed) ||
    typeof data.locale !== "string" || data.locale.length > 35 ||
    !["en", "fr", "de", "es", "pt", "ja", "zh", "hi"].includes(data.language) ||
    !keys.every((key) => typeof data.persona?.[key] === "string" && data.persona[key].length <= 1000)) {
    throw new Error("Import a version 1 persona JSON exported by this tool.");
  }
  new Intl.Locale(data.locale);
  return data;
}

export function personaText(persona) {
  const labels = ["Reference", "Full name", "Company", "Email", "Phone", "Street", "City", "State / province", "Postal code", "Country"];
  return keys.map((key, index) => `${labels[index]}: ${persona[key]}`).join("\n");
}
