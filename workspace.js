import { parseCsv, serializeReport } from './src/csv.js';
import { suggestMapping, valuesForRow } from './src/mapper.js';
import { runBatch } from './src/runner.js';
import {
  detectFormsInTab,
  fillRowInTab,
  getExtensionApi,
  getTabRunState,
  submitFormInTab,
} from './src/tab-client.js';
import { loadSession, saveSession } from './src/session-store.js';

const extension = getExtensionApi();
const params = new URLSearchParams(location.search);
const el = Object.fromEntries([
  'reset-session', 'session-status', 'source-title', 'source-url', 'global-error',
  'csv-file', 'csv-paste', 'use-pasted', 'load-sample', 'data-summary',
  'workspace-form-picker', 'auto-map', 'mapping-body', 'submit-records', 'delay-ms',
  'stop-on-error', 'dry-run', 'start-run', 'cancel-run', 'run-progress', 'run-message',
  'download-report', 'processed-count', 'submitted-count', 'failed-count',
  'report-empty', 'log-wrap', 'log-body',
].map((id) => [id, document.getElementById(id)]));

const client = {
  detect: detectFormsInTab,
  fill: fillRowInTab,
  submit: submitFormInTab,
  state: getTabRunState,
};
let session;
let activeRun = null;

const currentForm = () => session.forms.find((form) => form.id === session.formId) ?? session.forms[0];
const isRunning = () => session.status === 'running';
const hasMapping = () => Object.values(session.mapping).some((index) => index >= 0);

function showError(message = '') {
  el['global-error'].hidden = !message;
  el['global-error'].textContent = message;
}

async function persist() {
  session = await saveSession(session);
}

function renderSource() {
  el['source-title'].textContent = session.source.title || session.source.url;
  el['source-url'].textContent = session.source.url;
  el['source-url'].href = session.source.url;
  el['session-status'].textContent = {
    editing: 'SETUP', running: 'RUNNING', done: 'RUN COMPLETE',
    cancelled: 'STOPPED', interrupted: 'INTERRUPTED', error: 'ERROR',
  }[session.status] ?? session.status.toUpperCase();
  el['session-status'].className = `status ${session.status}`;
}

function renderFormPicker() {
  el['workspace-form-picker'].replaceChildren();
  session.forms.forEach((form) => {
    const option = document.createElement('option');
    option.value = form.id;
    option.textContent = `${form.label} (${form.fields.length} fields)`;
    el['workspace-form-picker'].append(option);
  });
  el['workspace-form-picker'].value = currentForm().id;
  el['workspace-form-picker'].disabled = isRunning();
}

function renderData() {
  if (!session.rows.length) {
    el['data-summary'].textContent = 'No data loaded yet.';
  } else {
    el['data-summary'].textContent = `${session.rows.length} rows · ${session.headers.length} columns${
      session.truncated ? ` · ${session.skippedRows} rows above the 500-row limit were ignored` : ''
    }`;
  }
}

function renderMapping() {
  el['mapping-body'].replaceChildren();
  const fields = currentForm()?.fields ?? [];
  if (!fields.length) {
    el['mapping-body'].innerHTML = '<tr><td colspan="2">No supported fields detected.</td></tr>';
    return;
  }
  fields.forEach((field) => {
    const row = document.createElement('tr');
    const fieldCell = document.createElement('td');
    const label = document.createElement('span');
    label.className = 'field-label';
    label.textContent = field.label;
    label.title = field.label;
    const meta = document.createElement('span');
    meta.className = 'field-meta';
    meta.textContent = field.type;
    fieldCell.append(label, meta);
    if (field.required) {
      const required = document.createElement('span');
      required.className = 'required';
      required.textContent = ' · required';
      meta.append(required);
    }

    const mappingCell = document.createElement('td');
    const select = document.createElement('select');
    select.setAttribute('aria-label', `CSV column for ${field.label}`);
    select.disabled = !session.rows.length || isRunning();
    const ignore = document.createElement('option');
    ignore.value = '-1';
    ignore.textContent = session.rows.length ? '— Ignore —' : 'Load a CSV first';
    select.append(ignore);
    session.headers.forEach((header, index) => {
      const option = document.createElement('option');
      option.value = String(index);
      const sample = session.rows[0]?.[index];
      option.textContent = `${header}${sample ? ` · ${sample.slice(0, 24)}` : ''}`;
      select.append(option);
    });
    select.value = String(session.mapping[field.key] ?? -1);
    select.addEventListener('change', async () => {
      session.mapping[field.key] = Number(select.value);
      await persist();
      renderRunControls();
    });
    mappingCell.append(select);
    row.append(fieldCell, mappingCell);
    el['mapping-body'].append(row);
  });
}

function renderRunControls() {
  const unavailable = isRunning() || !session.rows.length || !hasMapping();
  el['dry-run'].disabled = unavailable;
  el['start-run'].disabled = unavailable;
  el['cancel-run'].hidden = !isRunning();
  el['run-progress'].hidden = !isRunning();
  el['run-progress'].max = Math.max(1, session.rows.length);
  el['run-progress'].value = session.log.length;
  el['submit-records'].disabled = isRunning();
  el['delay-ms'].disabled = isRunning();
  el['stop-on-error'].disabled = isRunning();
}

function renderReport() {
  const log = session.log ?? [];
  el['processed-count'].textContent = log.length;
  el['submitted-count'].textContent = log.filter((entry) => entry.status === 'submitted').length;
  el['failed-count'].textContent = log.filter((entry) => entry.status === 'error').length;
  el['download-report'].disabled = !log.length;
  el['report-empty'].hidden = Boolean(log.length);
  el['log-wrap'].hidden = !log.length;
  el['log-body'].replaceChildren();
  log.forEach((entry) => {
    const row = document.createElement('tr');
    const number = document.createElement('td');
    number.textContent = entry.row;
    const status = document.createElement('td');
    const badge = document.createElement('span');
    badge.className = `log-status ${entry.status}`;
    badge.textContent = entry.status;
    status.append(badge);
    const message = document.createElement('td');
    message.textContent = entry.message;
    const duration = document.createElement('td');
    duration.textContent = `${entry.durationMs} ms`;
    row.append(number, status, message, duration);
    el['log-body'].append(row);
  });
}

function renderAll({ rebuildMapping = true } = {}) {
  renderSource();
  renderFormPicker();
  renderData();
  if (rebuildMapping) renderMapping();
  renderRunControls();
  renderReport();
}

function applyOptions() {
  session.options = {
    submitRecords: el['submit-records'].checked,
    stopOnError: el['stop-on-error'].checked,
    delayMs: Math.min(10000, Math.max(0, Number(el['delay-ms'].value) || 0)),
  };
}

async function loadCsvText(text) {
  try {
    showError();
    const parsed = parseCsv(text);
    session.csvText = text;
    session.headers = parsed.headers;
    session.rows = parsed.rows;
    session.truncated = parsed.truncated;
    session.skippedRows = parsed.skippedRows;
    session.mapping = suggestMapping(session.headers, currentForm().fields);
    session.log = [];
    session.status = 'editing';
    el['run-message'].textContent = 'Review the suggested mapping, then fill the first row without submitting.';
    await persist();
    renderAll();
  } catch (error) {
    showError(error instanceof Error ? error.message : String(error));
  }
}

el['csv-file'].addEventListener('change', async () => {
  const file = el['csv-file'].files[0];
  if (!file) return;
  if (file.size > 2_000_000) { showError('Choose a CSV smaller than 2 MB.'); return; }
  await loadCsvText(await file.text());
});
el['use-pasted'].addEventListener('click', () => loadCsvText(el['csv-paste'].value));
el['load-sample'].addEventListener('click', async () => {
  const response = await fetch(extension.runtime.getURL('demo/customers.csv'));
  if (!response.ok) { showError('The bundled sample CSV could not be loaded.'); return; }
  const text = await response.text();
  el['csv-paste'].value = text;
  await loadCsvText(text);
});
el['auto-map'].addEventListener('click', async () => {
  if (!session.rows.length) { showError('Load a CSV before matching fields.'); return; }
  session.mapping = suggestMapping(session.headers, currentForm().fields);
  await persist();
  renderMapping();
  renderRunControls();
});
el['workspace-form-picker'].addEventListener('change', async () => {
  session.formId = el['workspace-form-picker'].value;
  session.mapping = session.rows.length ? suggestMapping(session.headers, currentForm().fields) : {};
  await persist();
  renderAll();
});
['submit-records', 'stop-on-error', 'delay-ms'].forEach((id) => {
  el[id].addEventListener('change', async () => { applyOptions(); await persist(); });
});

el['dry-run'].addEventListener('click', async () => {
  showError();
  el['dry-run'].disabled = true;
  el['run-message'].textContent = 'Filling row 1 without submitting…';
  try {
    const result = await client.fill(session.sourceTabId, {
      formId: currentForm().id,
      values: valuesForRow(session.mapping, session.rows[0]),
      highlight: true,
    });
    if (result.errors.length) {
      showError(`Dry run failed: ${result.errors.map((error) => error.message).join(' ')}`);
      el['run-message'].textContent = 'Fix the mapping or the first CSV row, then try again.';
    } else {
      el['run-message'].textContent = `Dry run complete: ${result.filled.length} fields filled in the source tab. Nothing was submitted.`;
    }
  } catch (error) {
    showError(error instanceof Error ? error.message : String(error));
  } finally {
    renderRunControls();
  }
});

el['start-run'].addEventListener('click', async () => {
  showError();
  applyOptions();
  if (session.options.submitRecords) {
    const confirmed = window.confirm(
      `Submit ${session.rows.length} form${session.rows.length === 1 ? '' : 's'} on ${new URL(session.source.url).origin}? This can create real records. Test one row first.`,
    );
    if (!confirmed) return;
    if (/^https?:/i.test(session.source.url)) {
      let granted = false;
      try {
        // Keep this request directly in the click gesture.
        granted = await extension.permissions.request({
          origins: [`${new URL(session.source.url).origin}/*`],
        });
      } catch {
        granted = false;
      }
      if (!granted) {
        showError('Site access is required for submissions that navigate. You can still run without submitting.');
        return;
      }
    }
  }

  activeRun = { cancelled: false };
  session.log = [];
  session.status = 'running';
  await persist();
  renderAll();
  try {
    const result = await runBatch({
      tabId: session.sourceTabId,
      formId: currentForm().id,
      rows: session.rows,
      mapping: session.mapping,
      options: session.options,
      client,
      shouldCancel: () => activeRun.cancelled,
      onUpdate: async (progress) => {
        session = { ...session, ...progress };
        renderSource();
        renderRunControls();
        renderReport();
        await persist();
      },
    });
    session = { ...session, ...result };
    el['run-message'].textContent = result.status === 'cancelled'
      ? `Stopped after ${result.processed} rows. Records already submitted remain submitted.`
      : `Run complete: ${result.submitted} submitted, ${result.filled} filled, ${result.failed} errors.`;
  } catch (error) {
    session.status = session.log.length ? 'done' : 'error';
    showError(error instanceof Error ? error.message : String(error));
  } finally {
    activeRun = null;
    await persist();
    renderAll();
  }
});

el['cancel-run'].addEventListener('click', () => {
  if (!activeRun) return;
  activeRun.cancelled = true;
  el['cancel-run'].disabled = true;
  el['run-message'].textContent = 'Stopping after the current action. No submitted row will be retried.';
});
el['download-report'].addEventListener('click', () => {
  const blob = new Blob(['\uFEFF', serializeReport(session.log)], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `bulk-form-autofill-report-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});
el['reset-session'].addEventListener('click', () => {
  if (activeRun) activeRun.cancelled = true;
  params.set('session', crypto.randomUUID());
  location.href = `workspace.html?${params}`;
});

async function initialize() {
  const id = params.get('session');
  const sourceTabId = Number(params.get('sourceTabId'));
  if (!id || !Number.isInteger(sourceTabId)) throw new Error('This workspace link is incomplete. Open it again from the extension popup.');
  const stored = await loadSession(id);
  if (stored) {
    session = stored;
    if (session.status === 'running') {
      session.status = 'interrupted';
      el['run-message'].textContent = 'The workspace was reloaded. Review the source page before starting another run; submitted rows are never retried automatically.';
    }
    el['csv-paste'].value = session.csvText;
    el['submit-records'].checked = session.options.submitRecords;
    el['stop-on-error'].checked = session.options.stopOnError;
    el['delay-ms'].value = session.options.delayMs;
    renderAll();
    return;
  }

  const sourceTab = await extension.tabs.get(sourceTabId);
  const detected = await client.detect(sourceTabId);
  if (!detected.forms.length) throw new Error('The target form is no longer available. Return to the form page and scan again.');
  session = {
    id,
    sourceTabId,
    source: { title: sourceTab.title, url: sourceTab.url },
    forms: detected.forms,
    formId: detected.forms.some((form) => form.id === params.get('formId'))
      ? params.get('formId')
      : detected.forms[0].id,
    csvText: '', headers: [], rows: [], mapping: {}, log: [],
    options: { submitRecords: false, stopOnError: true, delayMs: 400 },
    status: 'editing',
    createdAt: Date.now(),
  };
  renderAll();
  await persist();
}

initialize().catch((error) => showError(error instanceof Error ? error.message : String(error)));
