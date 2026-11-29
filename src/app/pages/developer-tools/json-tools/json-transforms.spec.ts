import { diffJson } from '../json-diff/json-diff';
import { jsonToCsv } from '../json-to-csv/json-to-csv';
import { jsonToTypeScript } from '../json-to-typescript/json-to-typescript';

describe('JSON developer tools', () => {
  it('ignores key order and compares array positions and precise numbers', () => {
    expect(diffJson('{"a":1,"b":2}', '{"b":2,"a":1}')).toBe('No differences found.');
    const { changes } = JSON.parse(diffJson('{"a/b":[9007199254740993],"gone":true}', '{"a/b":[9007199254740994,0]}'));
    expect(changes).toEqual([
      { type: 'changed', path: '/a~1b/0', before: '9007199254740993', after: '9007199254740994' },
      { type: 'added', path: '/a~1b/1', after: '0' },
      { type: 'removed', path: '/gone', before: 'true' },
    ]);
  });

  it('exports heterogeneous records, nested JSON, and safe spreadsheet text', () => {
    expect(jsonToCsv('[{"id":9007199254740993,"formula":"=1+1"},{"data":{"quote":"a,b"},"formula":null}]')).toBe(
      '"id","formula","data"\r\n"9007199254740993","\'=1+1",""\r\n"","","{""quote"":""a,b""}"',
    );
    expect(() => jsonToCsv('[1,2]')).toThrow(/array of objects/);
  });

  it('infers optional fields, unions and empty arrays', () => {
    const output = jsonToTypeScript('[{"id":1,"tags":[]},{"id":"one","active":true}]');
    expect(output).toContain('export type Root = Array<');
    expect(output).toContain('"id": number | string;');
    expect(output).toContain('"active"?: boolean;');
    expect(output).toContain('"tags"?: Array<unknown>;');
  });

  it('reports invalid JSON and duplicate keys', () => {
    expect(() => diffJson('{}', '{')).toThrow(/After JSON.*Line/);
    expect(() => jsonToCsv('{"a":1,"a":2}')).toThrow(/duplicate keys/);
  });

  it('processes 10,000 lines without losing records', () => {
    const rows = Array.from({ length: 9998 }, (_, id) => '{"id":' + id + '}');
    const source = '[\n' + rows.join(',\n') + '\n]';
    expect(diffJson(source, source)).toBe('No differences found.');
    expect(jsonToCsv(source).split('\r\n')).toHaveLength(9999);
    expect(jsonToTypeScript(source)).toContain('"id": number;');
  });
});
