import { getRawJsonPathValue } from '../src/utils/rawJson';
import { createHash } from 'crypto';

describe('Raw JSONPath regression', () => {
  const cases: Array<[string, string, string | undefined]> = [
    ['{"data":{"data":123}}', '$.data.data', '123'],
    ['{"a":{"b":{"a":42}}}', '$.a.b.a', '42'],
    ['[[42]]', '$.[0][0]', '42'],
    ['{"a":[[42]]}', '$.a[0][0]', '42'],
    ['{"a":{"b":123}}', '$.a.b', '123'],
    ['{"a":[10]}', '$.a[5]', undefined],
    ['{"a":[]}', '$.a[0]', undefined],
    ['{"a":[10,20]}', '$.a[1]', '20'],
    ['{"a":{"a":{"a":42}}}', '$.a.a.a', '42'],
    ['{"a":{"b":"hello"}}', '$.a.b', '"hello"'],
    ['{"a":null}', '$.a', 'null'],
    ['{"a":false}', '$.a', 'false']
  ];

  const hash = (value: string) =>
    createHash('sha256').update(value).digest('hex');

  test.each(cases)('%s at %s', (source, path, expected) => {
    const actual = getRawJsonPathValue(source, path);
    expect(actual).toBe(expected);

    if (expected !== undefined) {
      expect(hash(actual!)).toBe(hash(expected));
    }
  });
});
