import {
  detectForms,
  fillFormRow,
  getRunState,
  submitDetectedForm,
} from '../src/form-engine.js';

const nativeSetTimeout = globalThis.setTimeout.bind(globalThis);
const wait = (ms = 0) => new Promise((resolve) => nativeSetTimeout(resolve, ms));
async function waitFor(predicate, description, timeout = 8000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    const value = predicate();
    if (value) return value;
    await wait(20);
  }
  throw new Error(`Timed out: ${description}\n${document.getElementById('global-error')?.textContent || ''}`);
}
function assert(condition, message) { if (!condition) throw new Error(message); }
const root = document.getElementById('test-root');
const sourceFrame = document.getElementById('source-frame');
await waitFor(() => sourceFrame.contentDocument?.getElementById('customer-form'), 'demo iframe load');
const sourceDocument = sourceFrame.contentDocument;

async function loadMarkup(path) {
  const html = await fetch(path, { cache: 'no-store' }).then((response) => response.text());
  const doc = new DOMParser().parseFromString(html, 'text/html');
  root.innerHTML = doc.body.innerHTML;
  root.querySelectorAll('img').forEach((image) => {
    image.src = new URL(image.getAttribute('src'), `${location.origin}/`).href;
  });
}

let createdUrl = '';
const permissionRequests = [];
const storageData = {};
const sourceTab = {
  id: 42,
  title: 'Customer intake · Bulk Form Autofill demo',
  url: `${location.origin}/demo/index.html`,
};

globalThis.chrome = {
  permissions: { request: async ({ origins }) => { permissionRequests.push(...origins); return true; } },
  runtime: { getURL: (path) => new URL(path, location.origin).href },
  scripting: { executeScript: async () => [] },
  tabs: {
    query: async () => [sourceTab],
    get: async () => sourceTab,
    create: async ({ url }) => { createdUrl = url; return { id: 99, url }; },
    sendMessage: async (_tabId, message) => {
      if (message.type === 'bfa:ping') return { ok: true };
      if (message.type === 'bfa:detect') {
        return { ok: true, data: { forms: detectForms(sourceDocument), state: getRunState(sourceDocument) } };
      }
      if (message.type === 'bfa:fill') return { ok: true, data: fillFormRow(sourceDocument, message.payload) };
      if (message.type === 'bfa:submit') return { ok: true, data: submitDetectedForm(sourceDocument, message.payload) };
      if (message.type === 'bfa:state') return { ok: true, data: getRunState(sourceDocument) };
      return { ok: false, error: 'Unknown test message' };
    },
  },
  storage: {
    session: {
      set: async (values) => {
        Object.values(values).forEach((stored) => {
          if (stored?.options) {
            stored.options.sleep = async () => {};
            stored.options.settleMs = 0;
          }
        });
        Object.assign(storageData, values);
      },
      get: async (key) => ({ [key]: storageData[key] }),
      remove: async (key) => { delete storageData[key]; },
    },
  },
};

try {
  window.close = () => {};
  window.confirm = () => true;
  await loadMarkup('../popup.html');
  const popupCss = document.createElement('link');
  popupCss.rel = 'stylesheet';
  popupCss.href = '../popup.css';
  document.head.append(popupCss);
  await import(`../popup.js?ui-test=${Date.now()}`);
  await waitFor(() => !document.getElementById('detected')?.hidden, 'popup form detection');
  assert(document.getElementById('field-count').textContent === '7', 'Popup should detect seven fields');
  document.getElementById('open-workspace').click();
  await waitFor(() => createdUrl, 'workspace URL');

  popupCss.remove();
  await loadMarkup('../workspace.html');
  const workspaceCss = document.createElement('link');
  workspaceCss.rel = 'stylesheet';
  workspaceCss.href = '../workspace.css';
  document.head.append(workspaceCss);
  const workspaceUrl = new URL(createdUrl);
  history.replaceState(null, '', `${location.pathname}${workspaceUrl.search}`);
  globalThis.setTimeout = (callback, _delay, ...args) => nativeSetTimeout(callback, 0, ...args);
  await import(`../workspace.js?ui-test=${Date.now()}`);
  await waitFor(() => document.querySelectorAll('#workspace-form-picker option').length === 1, 'workspace initialization');

  document.getElementById('load-sample').click();
  await waitFor(() => document.getElementById('data-summary')?.textContent.startsWith('25 rows'), 'sample CSV load');
  const mappingSelects = Array.from(document.querySelectorAll('#mapping-body select'));
  assert(mappingSelects.length === 7, 'Workspace should show seven mappings');
  assert(mappingSelects.every((select) => select.value !== '-1'), 'Every field should be auto-mapped');

  document.getElementById('dry-run').click();
  await waitFor(() => document.getElementById('run-message')?.textContent.includes('Dry run complete'), 'dry run');
  assert(sourceDocument.getElementById('full-name').value === 'Alice Martin', 'Dry run should fill Alice');
  assert(sourceDocument.querySelectorAll('#records-body tr').length === 0, 'Dry run must not create a record');

  const submitToggle = document.getElementById('submit-records');
  submitToggle.checked = true;
  submitToggle.dispatchEvent(new Event('change'));
  const delay = document.getElementById('delay-ms');
  delay.value = '0';
  delay.dispatchEvent(new Event('change'));
  document.getElementById('start-run').click();
  await waitFor(() => document.getElementById('session-status')?.textContent === 'RUN COMPLETE', '25-row batch', 60000);

  assert(document.querySelectorAll('#log-body tr').length === 25, 'Report should contain 25 rows');
  assert(document.querySelectorAll('#log-body .log-status.submitted').length === 25, 'Every row should be submitted');
  assert(sourceDocument.querySelectorAll('#records-body tr').length === 25, 'Demo should contain 25 customer records');
  assert(sourceDocument.getElementById('record-count').textContent === '25 records', 'Demo counter should show 25');
  assert(sourceDocument.querySelector('#records-body tr td').textContent === 'Alice Martin', 'First record should be Alice');
  assert(sourceDocument.querySelector('#records-body tr:last-child td').textContent === 'Zachary Moore', 'Last record should be Zachary');
  assert(sourceDocument.querySelectorAll('#records-body tr')[7].lastElementChild.textContent === 'Notes with a comma, kept intact', 'Quoted notes should survive');
  assert(permissionRequests.includes(`${location.origin}/*`), 'Batch should request exact-origin access');

  let reportBlob = null;
  const nativeCreateObjectURL = URL.createObjectURL.bind(URL);
  const nativeAnchorClick = HTMLAnchorElement.prototype.click;
  URL.createObjectURL = (blob) => { reportBlob = blob; return nativeCreateObjectURL(blob); };
  HTMLAnchorElement.prototype.click = function capture() { if (!this.download) nativeAnchorClick.call(this); };
  document.getElementById('download-report').click();
  HTMLAnchorElement.prototype.click = nativeAnchorClick;
  URL.createObjectURL = nativeCreateObjectURL;
  const reportText = new TextDecoder().decode(await reportBlob.arrayBuffer());
  assert(reportText.trimEnd().split(/\r?\n/).length === 26, 'Downloaded report should have a header and 25 rows');

  globalThis.uiTestResults = { passed: true, rows: 25, mappings: 7, reportRows: 25 };
} catch (error) {
  globalThis.uiTestResults = { passed: false, error: error.message, stack: error.stack };
} finally {
  globalThis.setTimeout = nativeSetTimeout;
  const result = document.createElement('div');
  result.id = 'ui-test-result';
  result.style.cssText = 'position:fixed;top:8px;right:8px;z-index:9999;padding:10px 14px;border-radius:8px;font:700 13px system-ui;color:white;background:' + (globalThis.uiTestResults.passed ? '#197149' : '#a43d28');
  result.textContent = globalThis.uiTestResults.passed
    ? 'UI TEST PASSED · 25 submitted customers / 7 mappings'
    : `UI TEST FAILED · ${globalThis.uiTestResults.error}`;
  document.body.append(result);
  sourceFrame.style.cssText = 'display:block;width:100%;height:650px;margin-top:20px;border:0';
  document.title = globalThis.uiTestResults.passed ? 'UI TEST PASSED' : 'UI TEST FAILED';
}
