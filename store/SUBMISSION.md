# Submission checklist

## 0. One-time prep
- [ ] Push this project to https://github.com/jyin191/form-filler-dynamics365 (include `PRIVACY.md`) so the privacy-policy URL works.
- [ ] Test the package in both Chrome and Edge: Load unpacked, open a sandbox Dynamics form, fill.

## 1. Chrome Web Store
1. https://chrome.google.com/webstore/devconsole : sign in, pay the one-time $5 fee.
2. New item > upload `dist\form-filler-for-dynamics-365-2.3.0.zip`.
3. Store listing: paste from `LISTING.md`; upload screenshots, small promo tile, store icon (128).
4. Privacy tab: single purpose, permission justifications, "no data collected", privacy policy URL.
5. Distribution: Public, all regions. Submit for review.

## 2. Microsoft Edge Add-ons
1. https://partner.microsoft.com/dashboard/microsoftedge : register (free).
2. Create new extension > upload the same zip.
3. Availability: Public, markets. Properties: category, privacy policy URL, support URL.
4. Store listing: description, screenshots, logo, small tile, search terms.
5. Notes for certification: paste from `LISTING.md`. Submit.

## 3. Later updates
Raise `version` in `extension\manifest.json`, rebuild the zip, upload as a new version in both dashboards.
