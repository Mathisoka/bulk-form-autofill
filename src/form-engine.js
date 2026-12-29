const TEXT_TYPES = new Set(['text', 'email', 'tel', 'number', 'date', 'url', 'search']);
const SKIPPED_TYPES = new Set([
  'hidden', 'submit', 'button', 'reset', 'image', 'file', 'password', 'color', 'range',
]);

export function cleanText(value) {
  return String(value ?? '').replace(/[\u00a0\u202f]/g, ' ').replace(/\s+/g, ' ').trim();
}

export function normalizeKey(value) {
  return cleanText(value)
    .toLocaleLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '');
}

function humanize(value) {
  const text = cleanText(String(value ?? '').replace(/[_-]+/g, ' '));
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : '';
}

function isHidden(element, checkLayout = false) {
  for (let current = element; current?.nodeType === 1; current = current.parentElement) {
    if (current.hidden || current.getAttribute('aria-hidden') === 'true') return true;
    if (current.style && (current.style.display === 'none' || current.style.visibility === 'hidden')) return true;
  }
  // Layout checks are expensive in batch loops; only forms need this final check.
  if (checkLayout && element.ownerDocument.defaultView && !element.getClientRects().length) return true;
  return false;
}

function labelFor(element, document) {
  const aria = cleanText(element.getAttribute('aria-label'));
  if (aria) return aria;
  const labelledBy = element.getAttribute('aria-labelledby');
  if (labelledBy) {
    const label = labelledBy
      .split(/\s+/)
      .map((id) => cleanText(document.getElementById(id)?.textContent))
      .filter(Boolean)
      .join(' ');
    if (label) return label;
  }
  if (element.id) {
    const explicit = Array.from(document.querySelectorAll('label')).find(
      (label) => label.htmlFor === element.id,
    );
    if (explicit) return cleanText(explicit.textContent);
  }
  const wrapping = element.closest('label');
  if (wrapping) return cleanText(wrapping.textContent);
  const parent = element.parentElement;
  const siblingLabel = parent?.previousElementSibling?.matches('label')
    ? parent.previousElementSibling
    : parent?.querySelector('label');
  if (siblingLabel) return cleanText(siblingLabel.textContent);
  return cleanText(element.getAttribute('placeholder')) || humanize(element.name || element.id) || 'Unnamed field';
}

function optionLabel(element, document) {
  return labelFor(element, document);
}

function controlType(element) {
  if (element.tagName === 'TEXTAREA') return 'textarea';
  if (element.tagName === 'SELECT') return element.multiple ? 'select-multiple' : 'select';
  const type = (element.getAttribute('type') || 'text').toLocaleLowerCase();
  if (type === 'checkbox' || type === 'radio') return type;
  return TEXT_TYPES.has(type) ? type : 'unsupported';
}

function formLabel(form, index) {
  const aria = cleanText(form.getAttribute('aria-label'));
  if (aria) return aria;
  const legend = cleanText(form.querySelector('legend')?.textContent);
  if (legend) return legend;
  const heading = form.querySelector('h1, h2, h3, h4');
  if (heading) return cleanText(heading.textContent);
  return humanize(form.getAttribute('name') || form.id) || `Form ${index + 1}`;
}

function submitControl(form) {
  return Array.from(form.querySelectorAll('button, input')).find((control) => {
    if (control.disabled || isHidden(control)) return false;
    if (control.tagName === 'BUTTON') return (control.getAttribute('type') || 'submit') === 'submit';
    return ['submit', 'image'].includes((control.getAttribute('type') || '').toLocaleLowerCase());
  }) ?? null;
}

function detectFormEntries(document) {
  return Array.from(document.forms).map((form, formIndex) => {
    const formId = `form-${formIndex}`;
    const fields = [];
    const radioGroups = new Set();
    const controls = Array.from(form.querySelectorAll('input, textarea, select'));

    for (const control of controls) {
      const type = controlType(control);
      if (control.disabled || control.readOnly || isHidden(control)) continue;
      if (control.tagName === 'INPUT') {
        const inputType = (control.getAttribute('type') || 'text').toLocaleLowerCase();
        if (SKIPPED_TYPES.has(inputType)) continue;
      }
      if (type === 'unsupported' || type === 'select-multiple') continue;

      if (type === 'radio') {
        const groupName = control.name || control.id || `radio-${fields.length}`;
        if (radioGroups.has(groupName)) continue;
        radioGroups.add(groupName);
        const group = controls.filter(
          (candidate) => controlType(candidate) === 'radio'
            && (candidate.name || candidate.id) === (control.name || control.id)
            && !candidate.disabled
            && !isHidden(candidate),
        );
        const key = `${formId}-field-${fields.length}`;
        const fieldset = control.closest('fieldset');
        fields.push({
          descriptor: {
            key,
            label: cleanText(fieldset?.querySelector('legend')?.textContent) || optionLabel(control, document),
            name: control.name || '',
            type,
            required: group.some((radio) => radio.required),
            options: group.map((radio) => ({ value: radio.value, label: optionLabel(radio, document) })),
          },
          elements: group,
        });
        continue;
      }

      const key = `${formId}-field-${fields.length}`;
      const descriptor = {
        key,
        label: labelFor(control, document),
        name: control.name || '',
        type,
        required: Boolean(control.required),
        placeholder: control.getAttribute('placeholder') || '',
      };
      if (control.tagName === 'SELECT') {
        descriptor.options = Array.from(control.options).map((option) => ({
          value: option.value,
          label: cleanText(option.textContent),
        }));
      }
      if (type === 'checkbox') descriptor.value = control.value;
      fields.push({ descriptor, elements: [control] });
    }

    return {
      form,
      descriptor: {
        id: formId,
        label: formLabel(form, formIndex),
        fields: fields.map((field) => field.descriptor),
        hasSubmit: Boolean(submitControl(form)) || typeof form.requestSubmit === 'function',
      },
      fields,
    };
  }).filter((entry) => entry.fields.length > 0 && !isHidden(entry.form, true));
}

export function detectForms(document) {
  return detectFormEntries(document).map((entry) => entry.descriptor);
}

function locateForm(document, formId) {
  const entry = detectFormEntries(document).find((candidate) => candidate.descriptor.id === formId);
  if (!entry) throw new Error('The selected form is no longer available on this page.');
  return entry;
}

export function parseBoolean(value) {
  const normalized = normalizeKey(value);
  if (['yes', 'true', '1', 'on', 'checked', 'y', 'oui'].includes(normalized)) return true;
  if (['no', 'false', '0', 'off', 'unchecked', 'n', 'non', ''].includes(normalized)) return false;
  return null;
}

function matchOption(options, rawValue) {
  const raw = cleanText(rawValue);
  const normalized = normalizeKey(raw);
  return options.find((option) => option.value === raw)
    ?? options.find((option) => normalizeKey(option.label) === normalized)
    ?? options.find((option) => normalizeKey(option.value) === normalized)
    ?? null;
}

function prepareValue(field, rawValue) {
  const { descriptor, elements } = field;
  if (rawValue === undefined) {
    if (descriptor.required) return { error: `${descriptor.label} must be mapped.` };
    return { skip: true };
  }
  const raw = String(rawValue ?? '');
  if (descriptor.required && !cleanText(raw) && descriptor.type !== 'checkbox') {
    return { error: `${descriptor.label} is required.` };
  }
  if (!cleanText(raw) && descriptor.type !== 'checkbox') return { skip: true };

  if (descriptor.type === 'select' || descriptor.type === 'radio') {
    const matched = matchOption(descriptor.options ?? [], raw);
    if (!matched) return { error: `${descriptor.label}: no option matches the supplied value.` };
    return { option: matched };
  }
  if (descriptor.type === 'checkbox') {
    const checked = parseBoolean(raw);
    if (checked === null) return { error: `${descriptor.label}: expected a yes/no value.` };
    if (descriptor.required && !checked) return { error: `${descriptor.label} must be checked.` };
    return { checked };
  }
  return { text: raw };
}

function dispatch(element, eventName) {
  element.dispatchEvent(new Event(eventName, { bubbles: true }));
}

function highlight(element) {
  const previous = element.style.outline;
  element.style.outline = '3px solid #7c3aed';
  setTimeout(() => { element.style.outline = previous; }, 900);
}

function applyValue(field, prepared, shouldHighlight) {
  const { descriptor, elements } = field;
  if (descriptor.type === 'radio') {
    const radio = elements.find((element) => element.value === prepared.option.value);
    if (!radio) throw new Error(`${descriptor.label}: the matching radio input disappeared.`);
    if (!radio.checked) radio.click();
    if (shouldHighlight) highlight(radio);
    return;
  }

  const element = elements[0];
  if (descriptor.type === 'checkbox') {
    if (element.checked !== prepared.checked) element.click();
  } else if (descriptor.type === 'select') {
    element.value = prepared.option.value;
    dispatch(element, 'input');
    dispatch(element, 'change');
  } else {
    const prototype = Object.getPrototypeOf(element);
    const setter = Object.getOwnPropertyDescriptor(prototype, 'value')?.set;
    if (setter) setter.call(element, prepared.text);
    else element.value = prepared.text;
    dispatch(element, 'input');
    dispatch(element, 'change');
  }
  if (shouldHighlight) highlight(element);
}

export function fillFormRow(document, { formId, values = {}, highlight: shouldHighlight = true } = {}) {
  const entry = locateForm(document, formId);
  const prepared = [];
  const errors = [];

  for (const field of entry.fields) {
    const raw = values[field.descriptor.key];
    try {
      const result = prepareValue(field, raw);
      if (result.error) errors.push({ field: field.descriptor.label, message: result.error });
      else if (!result.skip) prepared.push({ field, value: result });
    } catch (error) {
      errors.push({ field: field.descriptor.label, message: error.message });
    }
  }

  if (errors.length) return { filled: [], errors, state: getRunState(document) };
  for (const item of prepared) applyValue(item.field, item.value, shouldHighlight);
  return {
    filled: prepared.map((item) => item.field.descriptor.key),
    errors: [],
    state: getRunState(document),
  };
}

export function submitDetectedForm(document, { formId } = {}) {
  const { form } = locateForm(document, formId);
  if (typeof form.checkValidity === 'function' && !form.checkValidity()) {
    return { submitted: false, error: 'The form has invalid or missing required fields.' };
  }
  const control = submitControl(form);
  if (control) control.click();
  else if (typeof form.requestSubmit === 'function') form.requestSubmit();
  else return { submitted: false, error: 'No safe submit control was found.' };
  return { submitted: true };
}

function hashText(value) {
  let hash = 2166136261;
  const text = String(value ?? '');
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16);
}

export function getRunState(document) {
  const values = [];
  for (const entry of detectFormEntries(document)) {
    for (const field of entry.fields) {
      const element = field.elements[0];
      values.push(field.descriptor.type === 'radio'
        ? field.elements.find((radio) => radio.checked)?.value ?? ''
        : field.descriptor.type === 'checkbox'
          ? String(element.checked)
          : element.value);
    }
  }
  const bodyText = cleanText(document.body?.innerText || document.body?.textContent).slice(0, 8000);
  return {
    url: document.location?.href ?? document.baseURI,
    formHash: hashText(values.join('\u0001')),
    bodyHash: hashText(bodyText),
  };
}
