# Form Filler for Dynamics 365

> **One click, realistic test data.** Fill every tab of a Dynamics 365 / Power Apps model-driven form with names, phones, addresses and postal codes that fit your country and language — required fields, lookups and business-rule visibility respected. Rule-based, no AI, no telemetry, nothing leaves your browser.

**Install:** [Chrome Web Store](https://chromewebstore.google.com/detail/form-filler-for-dynamics/gglfokaaikddadligpkkpfoeggpelmlj) · [Microsoft Edge Add-ons](https://microsoftedge.microsoft.com/addons/detail/form-filler-for-dynamics-365/bebiljanfacjfdbhdgmjjlmpdknfancn). Test environments only.

Fill Dynamics 365 / Power Apps model-driven forms with **realistic test data that fits your country and language**: names, phones, addresses, states and postal codes. It is rule-based, with no AI, no external service and no telemetry. A Manifest V3 extension for Edge and Chrome 116+, with no dependencies.

<p align="center">
  <img src="store/screenshots/1-fill-in-one-click.png" alt="Fill a form in one click" width="320">
  &nbsp;
  <img src="store/screenshots/2-review-by-tab.png" alt="Review fields by tab" width="320">
</p>

## Features

- **Fills every tab**, with required and optional fields recognized and business-rule visibility respected.
- **Four scopes:** Smart fill (recommended), All applicable, Required only, Optional only.
- **Local data:** auto-detects your region and language, or pick your own.
- **Skips what shouldn't be filled:** read-only, auto-number and system fields.
- **Lookups:** picks real existing records. Owner defaults to you, and other user lookups use full-access users, not application users.
- **Fill & Save** (optional): saves the form after a clean fill.
- **Run as** (optional): read-only impersonation for lookup selection, if you have permission.
- **Preview fields** to review and skip individual fields before filling.

## Install

**Easiest — install from your browser's store:**
- [Chrome Web Store](https://chromewebstore.google.com/detail/form-filler-for-dynamics/gglfokaaikddadligpkkpfoeggpelmlj)
- [Microsoft Edge Add-ons](https://microsoftedge.microsoft.com/addons/detail/form-filler-for-dynamics-365/bebiljanfacjfdbhdgmjjlmpdknfancn)

Or load it unpacked from source:

1. Open `edge://extensions` or `chrome://extensions` and enable **Developer mode**.
2. Choose **Load unpacked** and select the [extension](./extension) folder.
3. Open a record form in a **test environment**, then click the extension icon to open the side panel.
4. Pick a scope and click **Fill form**.

## Usage tips

- The panel shows the current form; there is no form picker. It re-detects the form every few seconds.
- **Replace values** overwrites existing values; otherwise only empty fields are filled.
- Fill asks for confirmation first. You can turn this off in **Settings**.
- Always review the form before saving.

<p align="center">
  <img src="store/screenshots/3-settings.png" alt="Settings" width="320">
  &nbsp;
  <img src="store/screenshots/4-confirm.png" alt="Confirm before filling" width="320">
</p>

## Limits

- Fields guarded by custom scripts (for example SSN validation) or fly-outs (such as address cards) may not be filled.
- Lookups with no existing records are left blank and reported.
- Use in test environments only.

## Privacy and permissions

Nothing leaves your browser. Settings are kept in local browser storage. See [PRIVACY.md](./PRIVACY.md). The extension needs `activeTab`, `scripting`, `storage` and `sidePanel`.

## Development

```
npm test
```

Runs the engine tests. Store listing text and images are in [store](./store).

Not affiliated with or endorsed by Microsoft. Dynamics 365 is a trademark of Microsoft.

## License

MIT
