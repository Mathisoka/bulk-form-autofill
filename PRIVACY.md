# Privacy Policy — Bulk Form Autofill

Last updated: December 29, 2026

## Data collection

Bulk Form Autofill does not collect, transmit, sell or share CSV contents, form values, personal data or browsing data. It has no analytics, advertising, account system or remote backend.

## Local processing

CSV files and pasted data are parsed locally. Form detection, mapping, dry runs and batch execution happen between the extension workspace and the user-selected source tab. Sessions are stored in browser extension session storage so the workspace can be restored.

Run reports contain row numbers, statuses, error messages and durations. They do not intentionally include submitted field values. Downloading a report is optional and initiated by the user.

## Permissions

- **activeTab**: inspect and fill the selected form after the user invokes the extension.
- **scripting**: inject the local form engine into that tab.
- **storage**: retain the current CSV, mapping, options and run report for the browser session.
- **Optional per-site host access**: requested only before a submitting batch on an HTTP(S) site. It is limited to the exact source origin and allows execution to continue after same-site navigation. It can be revoked in browser settings.

The extension does not request browsing history, cookies, identity, downloads or broad required host access.

## Submission safety

Setup and dry runs never submit forms. Submitting a batch requires an explicit confirmation. The runner does not retry a submission after a timeout or uncertain result. CAPTCHA, payment forms, file uploads and password fields are outside the supported scope.

Users are responsible for reviewing mappings, using authorized test or production accounts, complying with website terms and avoiding duplicate or unwanted records.

## External websites

No data is sent to the developer or a third-party service. Form submissions go only to the website the user deliberately runs the extension on.
