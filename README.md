# Form Filler for Dynamics 365

A dependency-free Manifest V3 extension for Microsoft Edge and Google Chrome.
Requires a browser with the Chromium side-panel API (Chrome/Edge 116+).
It fills the **open Dynamics 365 / Power Apps model-driven record form**, not a
Dataverse table in bulk. Values are realistic and local to you: names, phone numbers, addresses, states
and postal codes follow your country and language (auto-detected, or pick your
own), so records look like real customers in your market. Everything is
generated on your machine without an AI service, external data provider, or
telemetry.

## Install

1. Open `edge://extensions` or `chrome://extensions`.
2. Enable **Developer mode**, choose **Load unpacked**, and select the
   [extension](./extension) directory (not the workspace root).
3. Open a record form in a **test environment**, wait for the form to load,
   then click **Form Filler for Dynamics 365** in the browser toolbar or extensions menu.
   It opens a persistent side panel beside the form, not a popup.
   The header shows the Form Filler for Dynamics 365 logo and installed version (2.3.0).
   If clicking the form dismisses the tool, check that you reloaded this exact
   unpacked extension and did not open an older duplicate installation.
   The toolbar explicitly opens the window's existing panel rather than toggling
   it closed. Clicking the main form should not close a browser side panel.
4. The current form name is shown as read-only information: there is no form
   selector. The tool automatically prefers the visible dialog/focused record
   context over the background primary form, ignoring hidden frames. It
   re-detects before each action and every 2.5 seconds while the panel is idle.
   If the current context cannot be resolved safely it reports an error instead
   of guessing. Close inactive dialogs or focus the intended record and retry.
5. Choose **Smart fill (recommended)**, **All safe, applicable fields**,
   **Required only**, or **Optional only**. Recommended fields count as optional.
   Use **Preview fields** to preview eligibility and skip individual fields.
6. Optionally select a country/region and sample text language, enable **Replace existing values**, or opt in to
   existing-record lookups (enabled by default). Confirm the test-environment warning and choose
   **Fill form**.
7. Keep the panel open and the form/browser tab unchanged until it finishes.
   Review the report and the form before saving.
   Reopening the panel resets field exclusions and the warning checkbox,
   but retains your saved run-as selection.

### Side panel layout and saved settings

The shared header shows the current form and a single **Run as** indicator,
with **Change** and (when applicable) **Stop** controls.
**Fill** contains a compact persona card and fill options.
Expand persona Details or Files only when needed.
The compact layout keeps the header and action bar fixed while only the content
scrolls. At widths of 520 pixels or more the persona and fill cards sit side by
side. Drag the browser's panel divider to resize it; the extension cannot force
the browser's side-panel width. Routine copy is shortened and explanations live
under Settings > Help & safety; report notices are collapsed behind a count.
Use **New persona**, **Copy**, and **Files** for persona actions.
**Settings** opens a modal drawer for region, language, and run-as management;
Done or Escape closes it. Smart fill explanations are an expandable disclosure
in Fill, rather than a separate main view.
The sticky bottom area keeps the test-record acknowledgment, **Preview fields**,
and **Fill form** available in both views.

After filling, a small **i** button beside the completion message opens a
**Fields & results** view, keeping Fill uncluttered. Fills with field errors
open this view automatically. **Preview fields** opens this view
directly so you can review eligibility and select Skip before returning to
Fill. Result filters, search, and Skip selections remain intact when switching
views. Both view tabs are always available, with an empty state before a report.
Use arrow keys, Home, and End to switch views while a tab has focus.
Changing record, regenerating the persona, or starting another operation clears
the old report. The info button appears only when a report is available.
Result groups collapse independently, with counts by outcome.
Quick filters expose errors, required-empty fields, and skips. Clicking a result
or requirement icon opens its full description; Close or Escape dismisses it.
Collapsed groups retain Skip choices and count matching fields even when closed.
Skip is a **× toggle**, not a checkbox. A highlighted × (pressed) excludes the
field on the next fill; click again to include it. Protected fields have a
disabled × with the exclusion reason on hover. Toggles support keyboard
activation and expose their state through `aria-pressed`.

Fill mode, country/region, sample language, overwrite, and existing-record
lookup usage save automatically in extension local storage. These choices
apply across all forms and panel reopenings. Lookup usage defaults to checked
when no preference exists; explicitly unchecking it is also remembered.
Field exclusions reset on record changes.
An explicitly started run-as selection is saved in extension local storage,
bound to the organization and signed-in caller, until you click Stop.

### Persona preview and refresh

**Copy** copies labeled persona text to your clipboard for Smart Paste.
**Download JSON** exports the generated preview, seed, region, and language.
You can upload that JSON wherever this format is accepted; arbitrary upload
destinations may require a different schema. No current form values or
run-as identity are included.

**Import JSON** accepts an unedited export from this tool and reproduces its
persona preview. It validates the schema and checks that the preview matches
the seed; custom edited personas and incompatible generator versions are
rejected. Import changes the region/language preferences but does not fill or
save the form. Click Fill form to apply it under the usual safety rules.
The imported persona remains for the current form until refreshed or navigation.

The panel shows the generated person's name, company, example.com email, phone,
and coherent regional address. **New persona** generates a new local seed
and preview without writing anything to the form or triggering OnChange.
**Fill form** uses that exact persona. Inspecting fields and filling again
keep the same persona while staying on the same form/record. Navigating to a
different form or record automatically generates a fresh seed and persona,
clears the previous preview, and resets field exclusions. Refresh or
reopening the panel also generates a fresh seed.
Changing region/language updates the preview using the same seed.

Names, company references, building numbers, and email references vary.
Phone variation is limited to the supported US/Canada/UK sample ranges; other
regions retain the profile's illustrative phone. City/state/postcode remain a
coherent regional fixture, not a random real person's location. A refreshed
persona may reuse a name or locality from the finite dataset.

Existing form values are still preserved unless **Replace existing values**
is enabled. Refresh alone never overrides that setting. Persona seeds and
previews are not persisted.

**Important:** The extension never invokes Save or a Dataverse write API.
However, `setValue` followed by `fireOnChange` triggers your form scripts and
business rules. **Dynamics autosave, workflows triggered by a save, or custom
scripts can persist changes or cause other effects.** This is not a sandbox,
transaction, or undo tool. Do not use it on production records.

## Behavior

- **Smart fill** is the initial default for new preferences. It fills safe
  required fields plus recognized optional names, contact details, addresses,
  descriptions, business amounts, selected choices/dates, and common business
  lookups (with lookup consent), including custom lookups targeting Account or
  Contact regardless of their publisher prefix. Unknown optional fields, optional Boolean
  flags, and optional consent/approval/credit-related fields are excluded.
  Existing saved mode preferences are preserved. Other modes remain available,
  but none bypass the safety exclusions below.
  This is a deterministic name/label/type-based eligibility filter, **not AI**.
  Expand **How Smart fill works** in Fill for the same explanation.
- All modes inspect column metadata for autonumber formats, calculated/rollup/
  formula source types, and create/update writability. They also exclude
  detected originating-record relationships, system/process fields, composite
  summaries, and sensitive identifiers such as SSN/passport/tax IDs. These
  exclusions apply even to required fields and with overwrite enabled.
  Custom naming may evade heuristic relationship/identifier detection:
  **inspect and manually skip any unsuitable fields**.
- Column safety metadata is read from the current organization's Dataverse
  Web API. A missing column is excluded; failed or incomplete metadata blocks
  filling rather than guessing. The preview explains blocked fields.
  `Lookup`, `Customer`, and `Owner` columns with `SourceType = null` are not
  classified as calculated: that metadata value denotes no calculation source
  for these relationship types. Create/update permissions and all other safety
  checks still apply. Unknown source metadata on other column types remains
  excluded.
- Displays the original Dynamics form label, not just its table logical name,
  alongside the form ID and signed-in executing user. Uses the current form
  selector item, its single available item, or the page's matching form ID.
  When only an ID is available it reads `systemform.name`. Unavailable names
  and permission failures are reported rather than inventing a form title.
- Enumerates form attributes and all their bound controls, deduplicating
  header/body copies. Collapsed and inactive tabs are included without
  expanding them. Hidden controls, hidden sections/tabs, disabled controls,
  field-security restrictions, and read-only forms are respected.
- Reads each field's *current* requirement level, visibility, and editability.
  Rechecks after every change, revisits earlier fields revealed by rules, and
  stops after two stable passes or eight total passes. Waits 500 ms after each
  write and between passes. Very slow asynchronous rules may require a second
  run. Each field is written at most once per run to avoid rule loops.
- Preserves nonempty values by default, including numeric zero and Boolean
  false. Empty strings, whitespace, null, and empty arrays are fillable.
- Uses the Dynamics user language, then browser language, with a manual locale
  override. Country, state, city, postcode, address, and phone come from one
  coherent regional profile. Supported regions: US, Canada, UK, Australia,
  France, Germany, Spain, Brazil, India, and Japan. Unsupported regions produce
  a visible US-fallback warning. Language is a locale hint, **not geolocation**;
  French Canada currently uses the Ontario regional profile.
- **Sample text language** is independent of country/region. English, French,
  German, Spanish, Portuguese, Japanese, Simplified Chinese, and Hindi templates
  cover subjects, descriptions, job titles, suite labels, and generic sample
  text. Automatic language follows Dynamics/browser language even when the
  country is overridden. Unsupported automatic languages visibly fall back
  to English. Regional names, company names, street addresses, city/state/country
  values, field labels, and existing choice labels retain their source spelling;
  this does not translate the extension interface or every proper noun.
- Matches common logical names and English/French/German/Spanish field-label
  hints for names, contact details, addresses, companies, and descriptions.
  Eligible unknown text columns receive a clearly labeled sample value in
  non-Smart modes, or when required. This is
  heuristic generation, not domain-specific AI or a claim that arbitrary
  custom validation will pass.
- Supports text, memo, Boolean, integer, decimal, double, money, date/datetime,
  choice, multiselect choice, and opt-in lookup columns. Numbers respect the
  client API's limits and precision. Choices use actual available values;
  country/state choices must match the regional profile or are skipped.
  Text respects maximum lengths; structured email/phone/URL values are skipped
  rather than truncated. Email and website values use reserved `example.com`.
  Phone values are illustrative formats; **do not dial them**. Not every region
  has an available reserved fictional telephone range.
- Lookup opt-in reads up to five accessible existing records per target per run using
  `Xrm.WebApi` with the signed-in user's permissions by default, and assigns one to the
  form. **Owner (`ownerid`) uses the active impersonated run-as user, or the
  signed-in user when impersonation is inactive**, never a randomly selected
  user or team, and does not require a record read. Missing user identity is an
  explicit skip. Other `systemuser` lookups select only enabled Read-Write users
  (`isdisabled = false`, `accessmode = 0`, `applicationid = null`), with both a
  server filter and client verification. Administrative-only, read-only,
  non-interactive, disabled, and application users are excluded. Read-Write is
  an access mode, **not a guarantee of administrator roles or unrestricted
  security privileges**. No eligible user produces a skip, not an unsafe fallback.
  Owner assignment still requires lookup consent, eligibility for the selected
  mode, and **Replace existing values** if an owner is already present.
  It never creates lookup records. **Owner, Customer, and currency
  lookups can affect ownership, relationships, and monetary interpretation
  when saved.** Custom lookup view filters and business eligibility rules are
  not reproduced by this read; review the selection manually.
- Reports filled, skipped, failed, and still-empty visible required fields.
  Results are grouped by form tab with columns **Skip, Field, Logical, Result,
  Req't**. Result and requirement icons have hover descriptions and accessible
  labels, with an expandable legend above the table. Error/skip tooltips include
  the full reason. Fields bound to multiple tabs appear in each group with
  synchronized Skip selections. Filtering hides empty groups and counts unique
  fields rather than duplicate tab appearances.
  Values cleared, rejected, or transformed by scripts are explicitly reported.
  It does not roll back earlier changes on an error.
  Lookup verification compares record GUID and table identity, ignoring GUID
  casing/braces, display-name changes, property order, and reference ordering.
  A different record/table, removed reference, or cleared lookup still reports
  an error. Multiselect choice order is likewise ignored.
  **Fields & results** offers All, Errors, Filled, Skipped/excluded, Required still
  empty, and Eligible (inspection) filters, plus a case-insensitive search by
  field name, label, tab, type, or result. Filters can be combined with search;
  filtering does not change Skip selections or modify form values.

### Lookup-only impersonation

When the signed-in user has **Act on Behalf of Another User**
(`prvActOnBehalfOfAnotherUser`), enabling lookup consent unlocks the
lookup impersonation controls in the **Settings** drawer. Find a user by name (up to 25
eligible results) and explicitly select that user. Only enabled Read-Write,
non-application users with an Entra object ID are offered. The privilege and
selected user's eligibility are checked again for each operation.

Click **Start impersonation** to send an impersonated, read-only `systemusers`
query using Dataverse's `EqualUserId` current-user filter. Exactly one returned
user ID must match the selected Dataverse user before the session is activated.
This tests the effective data-read identity rather than relying on `WhoAmI`.
All direct Web API reads bypass the browser cache so results cannot be reused
across lookup identities. Your signed-in account is excluded from impersonation
choices because it is already the default identity.
Failure or a mismatched identity leaves the session inactive
and shows an error. Selecting a user alone does not activate impersonation.
The run-as user's name is shown in the shared header and Settings drawer.

The run-as selection survives form navigation, page refreshes, and panel
reopenings. **Stop impersonating** clears it from extension local storage.
Disabling lookups pauses it rather than forgetting it.
Before each lookup-enabled inspection/fill, Dataverse re-verifies the effective
identity. Organization/caller changes or failed verification block reuse,
rather than silently reverting identities. A denied candidate lookup
read remains an explicit error and is not retried as the signed-in user.

Candidate lookup reads then use the Dataverse `CallerObjectId` header.
Dataverse enforces the intersection of caller and impersonated-user privileges.
Denied reads are reported as errors, **never retried under the signed-in
identity**. Column/entity metadata, form-name discovery, user discovery, and
target-user verification still run as the signed-in user.

This is **not a form-session switch**: form visibility, field security,
business rules, scripts, and any saves/autosave still use the
signed-in session. It cannot simulate the other user's UI or guarantee that a
selected relationship is acceptable on save. No writes or global request
interception are used. Only the run-as selection and its organization/caller
binding are persisted; no credentials or authentication tokens are stored.

## Boundaries

This extension uses the Dynamics Client API instead of scraping rendered input
elements. Because an extension does not receive a form event execution context,
it accesses the primary form through **`Xrm.Page`**. This API is deprecated but
Microsoft still supports its primary-form compatibility surface. Environments
that do not expose it cannot be filled; the panel reports this explicitly.

Only attributes exposed by the **currently loaded form** can be discovered.
A form context is a Client API object for a record form, not a browser tab or
a Dynamics form tab. Browser frames are only used to locate those objects.
Fields on other form definitions, unloaded quick-create dialogs, quick-view
forms, editable grids/subgrids, related-record forms, PCF-internal inputs,
unbound controls, and inaccessible cross-origin frames are not traversed.
The extension does not open tabs to trigger tab-expansion scripts, force hidden
fields visible, bypass security, or discover columns absent from the form.
Scripts that only initialize fields on tab expansion may require manually
opening those tabs first.

State/status transitions, file/image uploads, and unsupported attribute types
are skipped. A standard address composite can supply visibility/editability
for exposed address constituent attributes that have no separate controls.
Explicitly hidden or disabled constituent controls are still respected, and
the composite summary itself is never filled. The tool does not open flyouts
or scrape arbitrary custom widgets. Custom PCF/flyout fields without supported
attributes remain unsupported.

Arbitrary custom regex (including SSN-specific scripts), duplicate checks, lookup
filters, server-side validation, and cross-field business constraints cannot
be inferred completely. Required-only mode does not fill optional driver
fields just to reveal new fields. No claim is made that every generated form
will pass server-side validation.

## Permissions and storage

Only `activeTab`, `scripting`, `storage`, and `sidePanel` are requested. There are no blanket
host permissions or permanent content scripts. Clicking the extension grants
temporary access to the active tab and permitted frames. Scripts run in the
page's MAIN world to reach the Client API. Restricted browser pages cannot be
inspected. The panel stays open while you interact with Dynamics.
It follows the active browser tab while idle, clearing stale form state and
clearing results when the target changes. A different browser
tab is a different target even if the record/form IDs match.
If access is unavailable after navigation or a tab switch, click the extension
toolbar icon on the intended Dynamics tab to grant access again.
If all-frame injection is blocked, discovery retries the main frame and shows
an explicit partial-inspection warning.

Fill mode, locale override, sample text language, overwrite, existing-record
lookup preferences, and the run-as selection with organization/caller binding are saved in extension
local storage. Form contents, lookup records, generated values,
is not stored. Inspection reports show whether
fields have values, not the existing values themselves. Form naming can read
`systemform.name` even without lookup consent; this reads form metadata, not
candidate business records.
Safety metadata reads also occur without lookup consent. All direct HTTP reads
are GET requests restricted to the current form's origin, with redirects
rejected. User search reads up to 25 eligible users only after lookup consent
and impersonation privilege verification.

After updating the unpacked extension, click **Reload** on its browser
extensions card and click its toolbar icon on the Dynamics form.
The new `sidePanel` permission may require approval when updating from a popup
version. No additional site-access permission is requested.

## Development and verification

Requires Node.js 20+ for development tests; the unpacked extension itself needs
no Node installation, build, dependencies, or remote scripts.

```powershell
npm test
npm run check
```

Tests execute the actual serialized injection function against isolated mocked
Client API contexts, including dynamic rules, locales, overwrite semantics,
lookup access errors, and safety limits. They do **not** substitute for a live
Dynamics integration test.

Before deploying, test on a sandbox form with required and optional fields on
collapsed tabs, hidden sections, duplicate controls, field-level security,
an OnChange rule that reveals an earlier field, and a delayed script that
changes requirement levels. Exercise all three fill modes with overwrite off
and on, then try lookup consent off/on. Check errors and remaining required
fields, verify Save happens only with Fill & Save on, and separately observe your
environment's autosave behavior.

### API references

- [Microsoft: Client API form context and Xrm.Page compatibility](https://learn.microsoft.com/power-apps/developer/model-driven-apps/clientapi/clientapi-form-context)
- [Microsoft: setValue and fireOnChange](https://learn.microsoft.com/power-apps/developer/model-driven-apps/clientapi/reference/attributes/setvalue)
- [Microsoft: lookup target types](https://learn.microsoft.com/power-apps/developer/model-driven-apps/clientapi/reference/controls/getentitytypes)
- [Chrome: scripting API and frame injection](https://developer.chrome.com/docs/extensions/reference/api/scripting)
- [Chrome: side panel API](https://developer.chrome.com/docs/extensions/reference/api/sidePanel)
- [Microsoft: impersonation requirements and CallerObjectId](https://learn.microsoft.com/power-apps/developer/data-platform/webapi/impersonate-another-user-web-api)
- [Microsoft: querying column metadata](https://learn.microsoft.com/power-apps/developer/data-platform/webapi/query-metadata-web-api)
