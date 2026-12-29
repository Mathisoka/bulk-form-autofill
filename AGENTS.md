# Agent notes — Bulk Form Autofill

## Constraints

- Manifest V3, modern JavaScript, no build and no runtime dependencies.
- English UI and store copy. Keep CSV and form values local.
- Never submit during form detection, mapping or dry run.
- Do not auto-retry a submit click after a timeout or uncertain result.
- No CAPTCHA bypass, payment automation, password fields, file uploads or broad required host permissions.
- Batch submission requests optional access for the exact source origin directly from the user's click gesture.
- Keep submitted values out of run logs and reports.

## Validation

Node.js is unavailable. Serve the repository and run browser tests:

```powershell
py -3 -m http.server 8766 --bind 127.0.0.1
```

- `tests/index.html`: unit and real-form fixture tests.
- `tests/ui.html`: popup → workspace → 25 submitted rows integration test.
- `demo/index.html`: safe local customer-intake form.

Run all tests after changing CSV parsing, mapping, filling or the runner. Add a regression fixture for every new field-layout bug.

## Structure

- `src/form-engine.js`: DOM detection, validation, filling, submit controls and page-state hashes.
- `src/csv.js`: CSV parser and safe report serializer.
- `src/mapper.js`: automatic and per-row field mapping.
- `src/runner.js`: batch state machine with injectable client/sleep for tests.
- `src/tab-client.js`: real browser API boundary.
- `workspace.js`: session and user-explicit submission flow.
