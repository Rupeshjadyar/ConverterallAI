import type { Node } from 'jsonc-parser';
import { jsonPosition, JsonSourceError, parseJsonDocument } from '../json-formatter/json-workspace';

export function parse(source: string) {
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

export const properties = (node: Node) => new Map((node.children ?? []).map(property => {
  const [name, value] = property.children!;
  return [String(name.value), value] as const;
}));
