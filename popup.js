import { detectFormsInTab, getActiveSourceTab, getExtensionApi } from './src/tab-client.js';

const extension = getExtensionApi();
const el = Object.fromEntries([
  'scanning', 'detected', 'error', 'error-message', 'retry', 'source-title',
  'form-count', 'field-count', 'form-picker', 'field-sample', 'open-workspace',
].map((id) => [id, document.getElementById(id)]));
let sourceTab;
let forms = [];

function show(state) {
  el.scanning.hidden = state !== 'scanning';
  el.detected.hidden = state !== 'detected';
  el.error.hidden = state !== 'error';
}

function selectedForm() {
  return forms.find((form) => form.id === el['form-picker'].value) ?? forms[0];
}

function renderSelectedForm() {
  const form = selectedForm();
  if (!form) return;
  el['field-count'].textContent = form.fields.length;
  el['field-sample'].textContent = form.fields.slice(0, 4).map((field) => field.label).join(' · ');
}

async function scan() {
  show('scanning');
  try {
    sourceTab = await getActiveSourceTab();
    const result = await detectFormsInTab(sourceTab.id);
    forms = result.forms;
    if (!forms.length) throw new Error('No supported form was found. Open the form, then try again. File inputs, passwords and multi-selects are not included in this version.');
    el['source-title'].textContent = sourceTab.title || sourceTab.url;
    el['form-count'].textContent = forms.length;
    el['form-picker'].replaceChildren();
    forms.forEach((form) => {
      const option = document.createElement('option');
      option.value = form.id;
      option.textContent = `${form.label} (${form.fields.length} fields)`;
      el['form-picker'].append(option);
    });
    renderSelectedForm();
    show('detected');
  } catch (error) {
    el['error-message'].textContent = error instanceof Error ? error.message : String(error);
    show('error');
  }
}

el['form-picker'].addEventListener('change', renderSelectedForm);
el.retry.addEventListener('click', scan);
el['open-workspace'].addEventListener('click', async () => {
  const params = new URLSearchParams({
    session: crypto.randomUUID(),
    sourceTabId: String(sourceTab.id),
    formId: selectedForm().id,
  });
  await extension.tabs.create({ url: extension.runtime.getURL(`workspace.html?${params}`) });
  window.close();
});

scan();
