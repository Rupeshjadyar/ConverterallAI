import type { Node } from 'jsonc-parser';
import { parse, properties } from '../json-tools/json-transforms';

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
