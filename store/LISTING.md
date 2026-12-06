# Store listing (copy and paste)

## Name (75 characters max)
Form Filler for Dynamics 365

## Short description (132 characters max, Chrome "summary")
Fill Dynamics 365 forms with realistic test data that fits your country and language: names, phones, addresses, and more.

## Detailed description
Form Filler for Dynamics 365 fills the open model-driven form with realistic sample data in one click, so you can test, demo, and train faster.

REALISTIC, LOCAL DATA
- Names, phone numbers, addresses, states, and postal codes follow your country and language (auto-detected, or pick your own)
- Rule-based, no AI, no telemetry. Everything is generated in your browser

SMART ABOUT YOUR FORM
- Finds every field across all tabs, including required, recommended, and optional
- Respects business rules and scripts that show, hide, or change requirement levels
- Choose Smart fill, All safe fields, Required only, or Optional only
- Skips auto-number, calculated, system-managed, and sensitive ID fields
- Fills lookups from existing records; Owner uses you (or your run-as user)

YOU STAY IN CONTROL
- Preview fields and skip any with one click
- Results grouped by tab with clear status icons
- Optional Fill & Save, off by default
- Replace existing values only if you choose
- Export and import a persona as JSON
- Optional run-as lookups if you have the Act on Behalf of Another User privilege

Use it on test and sandbox records.

Not affiliated with or endorsed by Microsoft. Dynamics 365 and Power Apps are trademarks of Microsoft Corporation.

## Category
Chrome: Developer Tools. Edge: Developer tools.

## Search terms (Edge, max 7)
dynamics 365, d365, power apps, form filler, test data, sample data, dataverse

## Single purpose (Chrome)
Fill Dynamics 365 / Power Apps model-driven forms with generated sample data for testing.

## Permission justifications
- activeTab: Access only the Dynamics tab the user opens the extension on.
- scripting: Inject the fill engine into that page to read form metadata and set field values.
- storage: Save the user's preferences (scope, region, language, toggles) and optional run-as selection locally.
- sidePanel: Display the tool beside the form so it stays open while the user works in Dynamics.
- Host permissions: none requested.
- Remote code: none. All code ships in the package.

## Data-use disclosures (Chrome Privacy tab)
- Collects no user data: leave every data-type box unchecked.
- Tick the three certifications (no sale of data, no unrelated use, no creditworthiness use).
- Privacy policy URL: https://github.com/jyin191/form-filler-dynamics365/blob/main/PRIVACY.md

## Support / website URL
https://github.com/jyin191/form-filler-dynamics365

## Notes for certification (Edge) / test instructions (Chrome)
No account or sign-in is needed for the extension itself. To test, open a Dynamics 365 / Power Apps model-driven record form in a sandbox, click the toolbar icon to open the side panel, and click Fill form. Fill & Save is off by default. The extension has no server and makes no external requests.

## Assets (this folder)
- screenshots\1-4 (1280x800): upload to both stores
- promo-small-440x280.png: Chrome small promo tile / Edge small tile
- promo-marquee-1400x560.png: Chrome marquee (optional)
- store-icon-128.png: Chrome store icon / Edge logo
- Package: ..\dist\form-filler-for-dynamics-365-2.3.0.zip
