import type { Node } from 'jsonc-parser';
import { formatJsonDocument } from '../json-formatter/json-workspace';
import { parse, properties } from '../json-tools/json-transforms';

export function jsonToCsv(source: string): string {
  return buildCsv(source).text;
}

export function buildCsv(source: string): { text: string; preview: string[][]; rowCount: number; columnCount: number } {
  const document = parse(source);
  const root = document.root;
  const rows = root.type === 'array' ? root.children ?? [] : [root];
  if (!rows.length || rows.some(row => row.type !== 'object')) {
    throw new Error('Enter a JSON object or a non-empty array of objects.');
  }
  const records = rows.map(properties);
  const columns = [...new Set(records.flatMap(row => [...row.keys()]))];
  if (!columns.length) throw new Error('Add at least one property to create a CSV column.');
  if (rows.length * columns.length > 500_000) throw new Error('The CSV would exceed 500,000 cells. Split the input into smaller batches.');
  const protect = (value: string) => /^(?:[\t\r\n]|\s*[=+\-@＝＋－＠])/.test(value) ? "'" + value : value;
  const csv = (value: string) => '"' + value.replace(/"/g, '""') + '"';
  function cell(node?: Node): string {
    if (!node || node.type === 'null') return '';
    if (node.type === 'string') return protect(String(node.value));
    return formatJsonDocument({ ...document, root: node }, '');
  }
  const header = columns.map(protect);
  const preview = [header.slice(0, 12)];
  const lines = [header.map(csv).join(',')];
  for (const record of records) {
    const row = columns.map(key => cell(record.get(key)));
    if (preview.length <= 10) preview.push(row.slice(0, 12));
    lines.push(row.map(csv).join(','));
  }
  return { text: lines.join('\r\n'), preview, rowCount: records.length, columnCount: columns.length };
}
