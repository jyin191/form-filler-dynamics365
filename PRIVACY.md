# Privacy Policy: Form Filler for Dynamics 365

_Last updated: 2026-12-06_

Form Filler for Dynamics 365 ("the extension") generates sample test data for
Dynamics 365 and Power Apps model-driven forms.

## Data we collect

**None.** The extension has no server, no analytics, no telemetry, no
advertising, and no account. The developer receives no data from your use of it.

## How the extension works with your data

- Sample values are generated locally in your browser by built-in rules. No AI
  service or external data provider is used.
- The extension reads form structure (field names, types, requirement levels,
  visibility) from the Dynamics page you open it on, only when you use it.
- It makes read-only requests to **your own Dynamics/Dataverse environment**
  (the same origin as the page) to read metadata and to look up existing
  records for lookup fields. These requests go nowhere else.
- Field values already on your form are used only to decide whether a field is
  empty. They are not stored or transmitted.
- If you turn on **Fill & Save**, the extension asks the form to save using
  Dynamics' own save function. It is off by default.

## Data stored on your device

The extension stores these settings in your browser's local extension storage
(`chrome.storage.local`): fill scope, country/region, language, "Fill lookups",
"Fill & Save", "Confirm before filling", and, if you start one, the selected
run-as user (name, ID, organization ID). You can remove them by clicking
**Stop** on the run-as user or by removing the extension. This data never
leaves your device.

## Permissions

| Permission | Why |
|---|---|
| `activeTab` | Access the Dynamics tab you opened the extension on |
| `scripting` | Read the form and set field values on that tab |
| `storage` | Remember your settings |
| `sidePanel` | Show the tool beside the form |

The extension requests no host permissions and loads no remote code.

## Third parties

None. The extension is not affiliated with or endorsed by Microsoft. Dynamics
365 and Power Apps are trademarks of Microsoft Corporation.

## Contact

Open an issue at https://github.com/jyin191/form-filler-dynamics365/issues
