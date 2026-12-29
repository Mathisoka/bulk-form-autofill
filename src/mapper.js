import { normalizeKey } from './form-engine.js';

const GROUPS = {
  name: ['name', 'fullname', 'customername', 'contactname', 'nom', 'nomcomplet'],
  email: ['email', 'emailaddress', 'mail', 'courriel', 'adresseemail'],
  phone: ['phone', 'telephone', 'phonenumber', 'mobile', 'tel'],
  company: ['company', 'companyname', 'organization', 'organisation', 'business', 'societe', 'entreprise'],
  country: ['country', 'countryname', 'pays', 'nation'],
  plan: ['plan', 'subscription', 'subscriptionplan', 'tier', 'package', 'abonnement', 'offre'],
  active: ['active', 'enabled', 'isactive', 'subscribed', 'actif', 'activecustomer'],
  notes: ['notes', 'note', 'comments', 'comment', 'message', 'description', 'remarques'],
  city: ['city', 'town', 'ville'],
  address: ['address', 'streetaddress', 'adresse'],
};

const FIELD_GROUPS = {
  email: 'email', tel: 'phone', date: 'date', number: 'number', url: 'url',
};

function groupsFor(value) {
  const normalized = normalizeKey(value);
  return Object.entries(GROUPS)
    .filter(([, aliases]) => aliases.some((alias) => normalized === alias || normalized.includes(alias)))
    .map(([group]) => group);
}

function similarity(header, field) {
  const headerKey = normalizeKey(header);
  const candidates = [field.label, field.name, field.placeholder].filter(Boolean);
  let best = 0;
  for (const candidate of candidates) {
    const fieldKey = normalizeKey(candidate);
    if (!fieldKey) continue;
    if (headerKey === fieldKey) best = Math.max(best, 100);
    else if (headerKey.includes(fieldKey) || fieldKey.includes(headerKey)) best = Math.max(best, 68);
    const sharedGroups = groupsFor(headerKey).filter((group) => groupsFor(fieldKey).includes(group));
    if (sharedGroups.length) best = Math.max(best, 88);
  }
  const expectedGroup = FIELD_GROUPS[field.type];
  if (expectedGroup && groupsFor(headerKey).includes(expectedGroup)) best = Math.max(best, 82);
  return best;
}

export function suggestMapping(headers, fields) {
  const candidates = [];
  fields.forEach((field) => {
    headers.forEach((header, headerIndex) => {
      const score = similarity(header, field);
      if (score >= 60) candidates.push({ fieldKey: field.key, headerIndex, score });
    });
  });
  candidates.sort((left, right) => right.score - left.score);

  const mapping = Object.fromEntries(fields.map((field) => [field.key, -1]));
  const usedFields = new Set();
  const usedHeaders = new Set();
  for (const candidate of candidates) {
    if (usedFields.has(candidate.fieldKey) || usedHeaders.has(candidate.headerIndex)) continue;
    mapping[candidate.fieldKey] = candidate.headerIndex;
    usedFields.add(candidate.fieldKey);
    usedHeaders.add(candidate.headerIndex);
  }
  return mapping;
}

export function valuesForRow(mapping, row) {
  return Object.fromEntries(
    Object.entries(mapping)
      .filter(([, headerIndex]) => Number.isInteger(headerIndex) && headerIndex >= 0)
      .map(([fieldKey, headerIndex]) => [fieldKey, row[headerIndex] ?? '']),
  );
}
