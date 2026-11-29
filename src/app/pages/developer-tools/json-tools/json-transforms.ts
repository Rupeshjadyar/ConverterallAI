import type { Node } from 'jsonc-parser';
import { formatJsonDocument, jsonPosition, JsonSourceError, parseJsonDocument, type JsonDocument } from '../json-formatter/json-workspace';

export type JsonTool = 'diff' | 'csv' | 'typescript';

function parse(source: string) {
  try {
    const document = parseJsonDocument(source);
    if (document.duplicateKeys) throw new JsonSourceError('Remove duplicate keys before running this tool.');
    return document;
  } catch (error) {
    if (!(error instanceof JsonSourceError) || error.offset === undefined) throw error;
    const { line, column } = jsonPosition(source, error.offset);
    throw new Error('Line ' + line + ', column ' + column + '. ' + error.message);
  }
}

const properties = (node: Node) => new Map((node.children ?? []).map(property => {
  const [name, value] = property.children!;
  return [String(name.value), value] as const;
}));
const pointer = (key: string) => '/' + key.replace(/~/g, '~0').replace(/\//g, '~1');

export function diffJson(before: string, after: string): string {
  const left = parse(before);
  let right: JsonDocument;
  try { right = parse(after); }
  catch (error) { throw new Error('After JSON. ' + (error as Error).message); }
  const changes: { type: string; path: string; before?: string; after?: string }[] = [];
  const excerpt = (source: string, node: Node) =>
    source.slice(node.offset, node.offset + Math.min(node.length, 160)) + (node.length > 160 ? '…' : '');
  function compare(a: Node | undefined, b: Node | undefined, path: string): void {
    if (changes.length >= 2000) return;
    if (a && b && a.type === b.type) {
      if (a.type === 'object') {
        const old = properties(a);
        const next = properties(b);
        for (const key of new Set([...old.keys(), ...next.keys()])) {
          compare(old.get(key), next.get(key), path + pointer(key));
        }
        return;
      }
      if (a.type === 'array') {
        const old = a.children ?? [];
        const next = b.children ?? [];
        for (let i = 0; i < Math.max(old.length, next.length); i++) {
          compare(old[i], next[i], path + '/' + i);
        }
        return;
      }
      if (a.type === 'number'
        ? left.source.slice(a.offset, a.offset + a.length) === right.source.slice(b.offset, b.offset + b.length)
        : a.value === b.value) return;
    }
    changes.push({
      type: !a ? 'added' : !b ? 'removed' : 'changed',
      path,
      before: a && excerpt(left.source, a),
      after: b && excerpt(right.source, b),
    });
  }
  compare(left.root, right.root, '');
  if (!changes.length) return 'No differences found.';
  return JSON.stringify({ changes, limitReached: changes.length === 2000 }, null, 2);
}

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

export function jsonToTypeScript(source: string): string {
  const root = parse(source).root;
  let budget = 250_000;
  function infer(nodes: Node[], depth: number): string {
    budget -= nodes.length;
    if (budget < 0 || depth > 100) return 'unknown';
    const groups = new Map<Node['type'], Node[]>();
    for (const node of nodes) {
      const group = groups.get(node.type);
      if (group) group.push(node);
      else groups.set(node.type, [node]);
    }
    const types: string[] = [];
    for (const [type, group] of groups) {
      if (type === 'array') {
        const elements = group.flatMap(node => node.children ?? []);
        types.push('Array<' + (elements.length ? infer(elements, depth + 1) : 'unknown') + '>');
      } else if (type === 'object') {
        const fields = new Map<string, Node[]>();
        for (const node of group) for (const [key, value] of properties(node)) {
          if (!fields.has(key)) fields.set(key, []);
          fields.get(key)!.push(value);
        }
        const indent = '  '.repeat(depth);
        const lines = [...fields].map(([key, values]) =>
          indent + '  ' + JSON.stringify(key) + (values.length < group.length ? '?' : '') + ': ' + infer(values, depth + 1) + ';');
        types.push(lines.length ? '{\n' + lines.join('\n') + '\n' + indent + '}' : 'Record<string, unknown>');
      } else {
        types.push(type);
      }
    }
    return types.join(' | ');
  }
  const result = infer([root], 0);
  return (root.type === 'object' && result.startsWith('{') ? 'export interface Root ' + result : 'export type Root = ' + result + ';') + '\n';
}
