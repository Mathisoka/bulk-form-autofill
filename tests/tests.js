import { parseCsv, serializeReport } from '../src/csv.js';
import { suggestMapping, valuesForRow } from '../src/mapper.js';
import {
  detectForms,
  fillFormRow,
  getRunState,
  parseBoolean,
} from '../src/form-engine.js';
import { runBatch } from '../src/runner.js';

const tests = [];
const test = (name, run) => tests.push({ name, run });
function assert(condition, message = 'Assertion failed') { if (!condition) throw new Error(message); }
function equal(actual, expected, message = '') {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    throw new Error(`${message}\nExpected: ${JSON.stringify(expected)}\nActual:   ${JSON.stringify(actual)}`);
  }
}
const fetchText = (path) => fetch(path, { cache: 'no-store' }).then((response) => response.text());
async function demoDocument() {
  const html = await fetchText('../demo/index.html');
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const base = doc.createElement('base');
  base.href = 'http://127.0.0.1:8766/demo/index.html';
  doc.head.prepend(base);
  return doc;
}
const immediate = async () => {};

const sampleText = await fetchText('../demo/customers.csv');
const sample = parseCsv(sampleText);

test('parses the 25-row sample and preserves quoted commas', () => {
  equal(sample.rows.length, 25);
  equal(sample.headers, ['full_name', 'email', 'company', 'country', 'plan', 'active', 'notes']);
  equal(sample.rows[7][6], 'Notes with a comma, kept intact');
  equal(sample.rows[0][0], 'Alice Martin');
});

test('parses quoted fields, semicolons and escaped quotes', () => {
  const result = parseCsv('name;note\r\n"Doe; Jane";"He said ""hello"""\r\n');
  equal(result.delimiter, ';');
  equal(result.rows, [['Doe; Jane', 'He said "hello"']]);
});

test('rejects an unclosed quoted CSV value', () => {
  let error = '';
  try { parseCsv('name\n"unclosed'); } catch (caught) { error = caught.message; }
  assert(error.includes('unclosed'));
});

test('detects the real demo form and its seven logical fields', async () => {
  const forms = detectForms(await demoDocument());
  equal(forms.length, 1);
  equal(forms[0].label, 'Add customer');
  equal(forms[0].fields.length, 7);
  equal(forms[0].fields.map((field) => field.type), ['text', 'email', 'text', 'select', 'radio', 'checkbox', 'textarea']);
  equal(forms[0].fields.map((field) => field.label), ['Full name', 'Email address', 'Company', 'Country', 'Plan', 'Active customer', 'Notes']);
  equal(forms[0].fields[4].options.map((option) => option.value), ['Starter', 'Pro', 'Enterprise']);
});

test('maps every CSV column to the correct demo field', async () => {
  const form = detectForms(await demoDocument())[0];
  const mapping = suggestMapping(sample.headers, form.fields);
  equal(Object.values(mapping).filter((index) => index >= 0).length, 7);
  equal(new Set(Object.values(mapping)).size, 7);
  equal(mapping[form.fields[0].key], 0);
  equal(mapping[form.fields[1].key], 1);
  equal(mapping[form.fields[4].key], 4);
});

test('fills text, email, select, radio, checkbox and textarea', async () => {
  const doc = await demoDocument();
  const form = detectForms(doc)[0];
  const mapping = suggestMapping(sample.headers, form.fields);
  const result = fillFormRow(doc, { formId: form.id, values: valuesForRow(mapping, sample.rows[0]) });
  equal(result.errors, []);
  equal(result.filled.length, 7);
  equal(doc.getElementById('full-name').value, 'Alice Martin');
  equal(doc.getElementById('email').value, 'alice.martin@example.test');
  equal(doc.getElementById('country').value, 'France');
  assert(doc.querySelector('input[name="plan"][value="Pro"]').checked);
  assert(doc.getElementById('active').checked);
  equal(doc.getElementById('notes').value, 'Priority onboarding');
});

test('validates all required fields before changing any input', async () => {
  const doc = await demoDocument();
  const form = detectForms(doc)[0];
  const mapping = suggestMapping(sample.headers, form.fields);
  const invalid = [...sample.rows[0]];
  invalid[1] = '';
  const result = fillFormRow(doc, { formId: form.id, values: valuesForRow(mapping, invalid) });
  assert(result.errors.some((error) => error.message.includes('Email address is required')));
  equal(result.filled, []);
  equal(doc.getElementById('full-name').value, '');
});

test('rejects an unknown select option without logging its value', async () => {
  const doc = await demoDocument();
  const form = detectForms(doc)[0];
  const mapping = suggestMapping(sample.headers, form.fields);
  const invalid = [...sample.rows[0]];
  invalid[3] = 'SecretInvalidCountry';
  const result = fillFormRow(doc, { formId: form.id, values: valuesForRow(mapping, invalid) });
  assert(result.errors[0].message.includes('no option matches'));
  assert(!result.errors[0].message.includes('SecretInvalidCountry'));
  equal(result.filled, []);
});

test('leaves an unmapped optional checkbox unchanged', async () => {
  const doc = await demoDocument();
  const form = detectForms(doc)[0];
  const mapping = suggestMapping(sample.headers, form.fields);
  const activeKey = form.fields.find((field) => field.type === 'checkbox').key;
  delete mapping[activeKey];
  doc.getElementById('active').checked = true;
  const result = fillFormRow(doc, { formId: form.id, values: valuesForRow(mapping, sample.rows[0]) });
  equal(result.errors, []);
  assert(doc.getElementById('active').checked);
});

test('parses common boolean representations safely', () => {
  equal([parseBoolean('yes'), parseBoolean('0'), parseBoolean('Oui'), parseBoolean('invalid')], [true, false, true, null]);
});

test('submits three rows through the batch controller', async () => {
  let state = { url: 'https://example.test/form', formHash: 'a', bodyHash: 'a' };
  let submissions = 0;
  const client = {
    fill: async () => ({ filled: ['field'], errors: [] }),
    state: async () => state,
    submit: async () => {
      submissions += 1;
      state = { ...state, bodyHash: String(submissions) };
      return { submitted: true };
    },
  };
  const result = await runBatch({
    tabId: 1, formId: 'form-0', rows: sample.rows.slice(0, 3), mapping: { field: 0 }, client,
    options: { submitRecords: true, sleep: immediate, delayMs: 0, settleMs: 0 },
  });
  equal(result.status, 'done');
  equal(result.submitted, 3);
  equal(result.failed, 0);
});

test('stops on the invalid country and never processes the next row', async () => {
  const doc = await demoDocument();
  const form = detectForms(doc)[0];
  const errorData = parseCsv(await fetchText('../demo/customers-with-error.csv'));
  const mapping = suggestMapping(errorData.headers, form.fields);
  const client = {
    fill: async (_tab, payload) => fillFormRow(doc, payload),
    state: async () => getRunState(doc),
    submit: async () => {
      doc.querySelector('#records-body').append(doc.createElement('tr'));
      doc.getElementById('customer-form').reset();
      return { submitted: true };
    },
  };
  const result = await runBatch({
    tabId: 1, formId: form.id, rows: errorData.rows, mapping, client,
    options: { submitRecords: true, stopOnError: true, sleep: immediate, delayMs: 0, settleMs: 0 },
  });
  equal(result.processed, 2);
  equal(result.submitted, 1);
  equal(result.failed, 1);
  assert(result.stoppedOnError);
  assert(result.log[1].message.includes('no option matches'));
});

test('cancels after a logged submission without losing its report entry', async () => {
  let cancel = false;
  let state = { url: 'x', formHash: 'a', bodyHash: 'a' };
  const client = {
    fill: async () => ({ filled: ['field'], errors: [] }),
    state: async () => state,
    submit: async () => { state = { ...state, bodyHash: 'changed' }; return { submitted: true }; },
  };
  const result = await runBatch({
    tabId: 1, formId: 'form-0', rows: sample.rows.slice(0, 3), mapping: { field: 0 }, client,
    shouldCancel: () => cancel,
    onUpdate: async (progress) => { if (progress.log?.length) cancel = true; },
    options: { submitRecords: true, sleep: immediate, delayMs: 0, settleMs: 0 },
  });
  equal(result.status, 'cancelled');
  equal(result.processed, 1);
  equal(result.submitted, 1);
});

test('serializes reports with formula-injection protection', () => {
  const report = serializeReport([{ row: 1, status: 'error', message: '=unsafe', durationMs: 12 }]);
  assert(report.includes("'=unsafe"));
  assert(report.trimEnd().split(/\r?\n/).length === 2);
});

const results = document.getElementById('results');
const summary = document.getElementById('summary');
let passed = 0;
const failures = [];
for (const { name, run } of tests) {
  const item = document.createElement('li');
  try {
    await run();
    passed += 1;
    item.className = 'pass';
    item.textContent = `PASS · ${name}`;
  } catch (error) {
    failures.push({ name, error: error.message });
    item.className = 'fail';
    item.textContent = `FAIL · ${name}`;
    const detail = document.createElement('pre');
    detail.textContent = `${error.message}\n${error.stack || ''}`;
    item.append(detail);
  }
  results.append(item);
}
summary.className = failures.length ? 'fail' : 'pass';
summary.textContent = `${passed}/${tests.length} tests passed${failures.length ? ` · ${failures.length} failed` : ''}`;
globalThis.testResults = { passed, total: tests.length, failures };
