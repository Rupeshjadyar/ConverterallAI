import type { Node } from 'jsonc-parser';
import { formatJsonDocument } from '../json-formatter/json-workspace';
import { parse, properties } from '../json-tools/json-transforms';

export function jsonToCsv(source: string): string {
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
  const csv = (value: string, protectText: boolean) => {
    const safe = protectText && /^(?:[\t\r\n]|\s*[=+\-@＝＋－＠])/.test(value) ? "'" + value : value;
    return '"' + safe.replace(/"/g, '""') + '"';
  };
  function cell(node?: Node): string {
    if (!node || node.type === 'null') return '""';
    if (node.type === 'string') return csv(String(node.value), true);
    return csv(formatJsonDocument({ ...document, root: node }, ''), false);
  }
  return [columns.map(key => csv(key, true)).join(','), ...records.map(row => columns.map(key => cell(row.get(key))).join(','))].join('\r\n');
}
