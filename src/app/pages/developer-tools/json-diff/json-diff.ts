import type { Node } from 'jsonc-parser';
import type { JsonDocument } from '../json-formatter/json-workspace';
import { parse, properties } from '../json-tools/json-transforms';

const pointer = (key: string) => '/' + key.replace(/~/g, '~0').replace(/\//g, '~1');

export function diffJson(before: string, after: string): string {
  let left: JsonDocument;
  try { left = parse(before); }
  catch (error) { throw new Error('Before JSON. ' + (error as Error).message); }
  let right: JsonDocument;
  try { right = parse(after); }
  catch (error) { throw new Error('After JSON. ' + (error as Error).message); }
  const changes: { type: string; path: string; before?: string; after?: string }[] = [];
  const excerpt = (source: string, node: Node) =>
    source.slice(node.offset, node.offset + Math.min(node.length, 160)) + (node.length > 160 ? '…' : '');
  function compare(a: Node | undefined, b: Node | undefined, path: string): void {
    if (changes.length > 2000) return;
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
  return JSON.stringify({ changes: changes.slice(0, 2000), limitReached: changes.length > 2000 }, null, 2);
}
