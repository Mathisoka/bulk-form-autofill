# Bulk Form Autofill

A dependency-free browser extension that fills web forms from CSV rows. It maps spreadsheet columns to form fields, validates every row, offers a no-submit dry run and produces a clear batch report.

**Local by design. No account, no analytics, no remote server.**

**[Download the latest release](https://github.com/Mathisoka/bulk-form-autofill/releases/latest)**

## Screenshots

![CSV workspace with 25 parsed customer rows](docs/screenshots/csv-workspace.png)

![Run report with 25 processed rows, 25 submissions and no errors](docs/screenshots/run-report.png)

## What it demonstrates

On the included customer-intake demo, the extension:

- parses 25 realistic fictitious customer rows;
- detects seven logical fields, including a radio group;
- automatically maps every CSV column;
- fills text, email, select, radio, checkbox and textarea controls;
- fills the first row without creating a record;
- submits 25 rows and produces 25 corresponding report entries;
- stops on an unknown country without processing the next row.

## Install for development

### Firefox

1. Open `about:debugging#/runtime/this-firefox`.
2. Click **Load Temporary Add-on…** and select this project's `manifest.json`.
3. Serve the safe demo (see below), then open `http://127.0.0.1:8766/demo/index.html`.
4. Click **Bulk Form Autofill** in the toolbar and open the CSV workspace.

Temporary add-ons are removed when Firefox restarts.

### Chrome / Edge

1. Open `chrome://extensions` or `edge://extensions`.
2. Enable **Developer mode**, click **Load unpacked**, and select this directory.
3. Open the demo page, invoke the extension and open the workspace.

## Safe demo

No Node.js or package installation is required:

```powershell
py -3 -m http.server 8766 --bind 127.0.0.1
```

Open `http://127.0.0.1:8766/demo/index.html`.

In the extension workspace:

1. Click **Load 25-row sample**, or import `demo/customers.csv`.
2. Review the seven automatic field mappings.
3. Click **Fill first row — no submit**. The source form changes, but the record counter stays at zero.
4. Enable **Submit each form after filling it** and start the batch.
5. Confirm the batch and approve access to the exact demo origin if the browser asks.
6. The demo shows **25 records** and the workspace shows 25 submitted rows.

For the failure case, import `demo/customers-with-error.csv`: the first row is accepted, the second contains an unknown country, and the third is not processed when **Stop on the first error** is enabled.

## Run the tests

With the same local server running:

- `http://127.0.0.1:8766/tests/index.html` — CSV, detection, mapping, filling, validation, runner and report tests;
- `http://127.0.0.1:8766/tests/ui.html` — real popup → workspace → dry run → 25 submitted customers integration test.

The UI test uses an actual demo document and its real submit handler. Browser extension APIs are mocked only at the API boundary; CSV parsing, mapping, filling, submission and the batch controller run the production code.

## Supported controls and limits

Supported: text, email, telephone, number, date, URL, search, textarea, single-select, radio groups and single checkboxes.

Not included in v0.1: CAPTCHA, payment forms, password fields, file inputs, multi-selects, iframes, cross-origin workflows or automatic retries after an uncertain submission. A submitting batch works best with forms that return to the same form or update it in place. A confirmation page with no reusable form cannot be iterated automatically.

The runner reports that a submit control was clicked and a page change was detected; it does not claim to verify server-side business logic. Always use a dry run and an authorized test environment before running against real records.

## Architecture

```text
popup.*                    Form scan and workspace launcher
workspace.*                CSV, mapping, options, dry run, progress and report
content.js                 Small browser content-script bootstrap
src/
  form-engine.js           Form/label detection, validation, filling and submit controls
  csv.js                   Quoted CSV parser and formula-safe report serializer
  mapper.js                Automatic one-to-one field mapping and row values
  runner.js                Batch loop, navigation waits, cancellation and error policy
  tab-client.js            Permission-aware browser API boundary
  session-store.js         Local session persistence
 demo/                     Safe customer form and fictitious CSV data
 tests/                    Browser-based unit and UI integration tests
scripts/                   Icon generation and release packaging (Python stdlib)
```

The batch controller lives in the workspace tab rather than an MV3 service worker. Required fields are validated before any input is changed. A submit click is never retried after a timeout or uncertain result.

## Security and privacy

- CSV contents and form values remain local.
- Run logs contain row numbers, statuses, messages and durations, not submitted records.
- Setup and dry runs never submit.
- Submitting a batch requires explicit confirmation.
- Optional host access is requested for the exact source origin only when a submitting batch needs to survive navigation.
- Scraped or submitted HTML is rendered with `textContent`.

See [PRIVACY.md](PRIVACY.md).

## Package a release

```powershell
py -3 scripts/package.py
```

The versioned ZIP is written to `dist/`.

## License

MIT © 2026 Mathis MAHTALI. See [LICENSE](LICENSE).
