const MAX_ROWS = 500;

function detectDelimiter(text) {
  const sample = text.split(/\r?\n/, 1)[0] ?? '';
  const candidates = [',', ';', '\t'];
  return candidates
    .map((delimiter) => ({ delimiter, count: sample.split(delimiter).length }))
    .sort((left, right) => right.count - left.count)[0].delimiter;
}

function uniqueHeaders(headers) {
  const seen = new Map();
  return headers.map((header, index) => {
    const base = String(header || '').trim() || `Column ${index + 1}`;
    const key = base.toLocaleLowerCase();
    const count = (seen.get(key) ?? 0) + 1;
    seen.set(key, count);
    return count === 1 ? base : `${base} (${count})`;
  });
}

export function parseCsv(input, { delimiter, maxRows = MAX_ROWS } = {}) {
  const text = String(input ?? '').replace(/^\uFEFF/, '');
  if (!text.trim()) throw new Error('The CSV is empty.');
  const separator = delimiter ?? detectDelimiter(text);
  const records = [];
  let record = [];
  let field = '';
  let quoted = false;

  for (let index = 0; index <= text.length; index += 1) {
    const character = index === text.length ? '\n' : text[index];
    if (quoted) {
      if (character === '"' && text[index + 1] === '"') {
        field += '"';
        index += 1;
      } else if (character === '"') {
        quoted = false;
      } else {
        field += character;
      }
      continue;
    }
    if (character === '"' && field.trim() === '') {
      quoted = true;
      field = '';
    } else if (character === separator) {
      record.push(field);
      field = '';
    } else if (character === '\n' || character === '\r') {
      if (character === '\r' && text[index + 1] === '\n') index += 1;
      record.push(field);
      if (record.some((cell) => cell.trim() !== '')) records.push(record);
      record = [];
      field = '';
    } else {
      field += character;
    }
  }
  if (quoted) throw new Error('The CSV contains an unclosed quoted value.');
  if (records.length < 2) throw new Error('Add a header row and at least one data row.');

  const headers = uniqueHeaders(records[0]);
  const rows = records.slice(1, maxRows + 1).map((cells) => {
    const row = Array(headers.length).fill('');
    headers.forEach((_, index) => { row[index] = String(cells[index] ?? '').trim(); });
    return row;
  });
  return {
    headers,
    rows,
    delimiter: separator,
    truncated: records.length - 1 > maxRows,
    skippedRows: Math.max(0, records.length - 1 - maxRows),
  };
}

export function serializeReport(log) {
  const escape = (value) => {
    let text = String(value ?? '');
    if (/^[\s\u0000-\u001f]*[=+\-@]/.test(text)) text = `'${text}`;
    return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  };
  const lines = ['Row,Status,Message,Duration ms'];
  for (const entry of log) {
    lines.push([entry.row, entry.status, entry.message, entry.durationMs].map(escape).join(','));
  }
  return `${lines.join('\r\n')}\r\n`;
}
