import { valuesForRow } from './mapper.js';

export const DEFAULT_RUN_OPTIONS = {
  submitRecords: false,
  stopOnError: true,
  delayMs: 400,
  settleMs: 300,
  timeoutMs: 15000,
};

const sleep = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));

function changedState(before, after) {
  return before.url !== after.url
    || before.formHash !== after.formHash
    || before.bodyHash !== after.bodyHash;
}

async function retryFill(client, tabId, payload, options, shouldCancel) {
  const deadline = Date.now() + options.timeoutMs;
  let lastError;
  while (Date.now() < deadline) {
    if (shouldCancel()) return null;
    try {
      return await client.fill(tabId, payload);
    } catch (error) {
      lastError = error;
      await (options.sleep ?? sleep)(250);
    }
  }
  throw lastError ?? new Error('The form did not become available in time.');
}

async function waitForSubmission(client, tabId, before, options, shouldCancel) {
  const deadline = Date.now() + options.timeoutMs;
  const delay = options.sleep ?? sleep;
  while (Date.now() < deadline) {
    if (shouldCancel()) return false;
    await delay(250);
    try {
      const current = await client.state(tabId);
      if (changedState(before, current)) {
        await delay(options.settleMs);
        return true;
      }
    } catch {
      // Navigation can temporarily make the source tab unavailable.
    }
  }
  throw new Error('No page change was detected after the submit click. The row was not retried, to avoid a duplicate submission.');
}

export async function runBatch({
  tabId,
  formId,
  rows,
  mapping,
  options: suppliedOptions = {},
  client,
  onUpdate = async () => {},
  shouldCancel = () => false,
}) {
  const options = { ...DEFAULT_RUN_OPTIONS, ...suppliedOptions };
  const log = [];
  let cancelled = false;
  let stoppedOnError = false;

  const emit = async (status = 'running') => {
    await onUpdate({ log: [...log], currentRow: log.length, status });
  };

  for (let index = 0; index < rows.length; index += 1) {
    if (shouldCancel()) { cancelled = true; break; }
    const started = Date.now();
    let entry;
    try {
      const payload = {
        formId,
        values: valuesForRow(mapping, rows[index]),
        highlight: true,
      };
      const filled = await retryFill(client, tabId, payload, options, shouldCancel);
      if (!filled) { cancelled = true; break; }
      if (filled.errors?.length) {
        entry = {
          row: index + 1,
          status: 'error',
          message: filled.errors.map((error) => error.message).join(' '),
          durationMs: Date.now() - started,
        };
      } else if (options.submitRecords) {
        const before = await client.state(tabId);
        const submission = await client.submit(tabId, { formId });
        if (!submission.submitted) throw new Error(submission.error || 'The form could not be submitted.');
        const changed = await waitForSubmission(client, tabId, before, options, shouldCancel);
        if (!changed) cancelled = true;
        entry = {
          row: index + 1,
          status: 'submitted',
          message: changed
            ? 'Submit clicked and a page change was detected.'
            : 'Submit clicked; the run was stopped before page-change detection.',
          durationMs: Date.now() - started,
        };
      } else {
        entry = {
          row: index + 1,
          status: 'filled',
          message: 'Fields filled without submitting.',
          durationMs: Date.now() - started,
        };
      }
    } catch (error) {
      entry = {
        row: index + 1,
        status: 'error',
        message: error instanceof Error ? error.message : String(error),
        durationMs: Date.now() - started,
      };
    }

    log.push(entry);
    await emit();
    if (entry.status === 'error' && options.stopOnError) {
      stoppedOnError = true;
      break;
    }
    if (cancelled) break;
    if (index < rows.length - 1) await (options.sleep ?? sleep)(options.delayMs);
  }

  const status = cancelled ? 'cancelled' : 'done';
  const result = {
    log,
    status,
    cancelled,
    stoppedOnError,
    processed: log.length,
    submitted: log.filter((entry) => entry.status === 'submitted').length,
    filled: log.filter((entry) => entry.status === 'filled').length,
    failed: log.filter((entry) => entry.status === 'error').length,
  };
  await onUpdate(result);
  return result;
}
