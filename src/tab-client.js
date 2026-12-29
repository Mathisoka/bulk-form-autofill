const extension = globalThis.browser ?? globalThis.chrome;

export function getExtensionApi() {
  return extension;
}

export async function getActiveSourceTab() {
  const tabs = await extension.tabs.query({ active: true, currentWindow: true });
  const tab = tabs[0];
  if (!tab?.id) throw new Error('No active tab was found.');
  return tab;
}

function assertSupportedUrl(url = '') {
  if (/^(chrome|edge|about|devtools|moz-extension|chrome-extension):/i.test(url)) {
    throw new Error('Browser internal pages cannot be used. Open a regular web form and try again.');
  }
  if (/^https:\/\/(chrome\.google\.com\/webstore|addons\.mozilla\.org)/i.test(url)) {
    throw new Error('The browser add-on store blocks extensions. Try another page.');
  }
}

function friendlyInjectionError(error) {
  const message = error instanceof Error ? error.message : String(error);
  if (/cannot access|missing host permission|permission|denied|not allowed/i.test(message)) {
    return new Error('The extension cannot access this page. Allow site access for batch submissions, or enable file URL access for a local demo.');
  }
  return new Error(`The form page could not be read: ${message}`);
}

async function sendMessage(tabId, message) {
  const response = await extension.tabs.sendMessage(tabId, message);
  if (!response?.ok) throw new Error(response?.error || 'The form page did not respond.');
  return response.data ?? response;
}

async function ensureContentScript(tabId) {
  const tab = await extension.tabs.get(tabId);
  assertSupportedUrl(tab.url);
  try {
    await sendMessage(tabId, { type: 'bfa:ping' });
    return;
  } catch {
    // Inject below when the script is absent or the page has just navigated.
  }
  try {
    await extension.scripting.executeScript({ target: { tabId }, files: ['content.js'] });
    await sendMessage(tabId, { type: 'bfa:ping' });
  } catch (error) {
    throw friendlyInjectionError(error);
  }
}

export async function detectFormsInTab(tabId) {
  await ensureContentScript(tabId);
  return sendMessage(tabId, { type: 'bfa:detect' });
}

export async function fillRowInTab(tabId, payload) {
  await ensureContentScript(tabId);
  return sendMessage(tabId, { type: 'bfa:fill', payload });
}

export async function submitFormInTab(tabId, payload) {
  await ensureContentScript(tabId);
  return sendMessage(tabId, { type: 'bfa:submit', payload });
}

export async function getTabRunState(tabId) {
  await ensureContentScript(tabId);
  return sendMessage(tabId, { type: 'bfa:state' });
}
