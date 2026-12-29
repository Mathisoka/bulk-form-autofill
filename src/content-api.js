import {
  detectForms,
  fillFormRow,
  getRunState,
  submitDetectedForm,
} from './form-engine.js';

export async function handleMessage(message) {
  switch (message?.type) {
    case 'bfa:ping':
      return { ok: true };
    case 'bfa:detect':
      return { ok: true, data: { forms: detectForms(document), state: getRunState(document) } };
    case 'bfa:fill':
      return { ok: true, data: fillFormRow(document, message.payload) };
    case 'bfa:submit':
      return { ok: true, data: submitDetectedForm(document, message.payload) };
    case 'bfa:state':
      return { ok: true, data: getRunState(document) };
    default:
      return { ok: false, error: `Unknown message: ${message?.type ?? 'none'}` };
  }
}
