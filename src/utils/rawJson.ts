function jsonPathSegments(path: string): Array<string | number> | undefined {
  if (path === '$') return [];
  if (!path.startsWith('$.')) return undefined;
  return path.slice(2).match(/[^.[\]]+|\[(\d+)\]/g)?.map((segment) => {
    const match = segment.match(/^\[(\d+)\]$/);
    return match ? Number(match[1]) : segment;
  });
}

export function getJsonPathValue(value: unknown, path: string): unknown {
  const segments = jsonPathSegments(path);
  if (!segments) return undefined;
  return segments.reduce<unknown>((current, segment) => {
    if (current === null || current === undefined) return undefined;
    return (current as any)[segment as any];
  }, value);
}

export function getRawJsonPathValue(source: string, path: string): string | undefined {
  const segments = jsonPathSegments(path);
  if (!segments) return undefined;
  if (segments.length === 0) return source;

  const skipWhitespace = (offset: number) => {
    while (/\s/.test(source[offset] ?? '')) offset++;
    return offset;
  };
  const scanString = (offset: number) => {
    offset++;
    while (offset < source.length) {
      if (source[offset] === '\\') offset += 2;
      else if (source[offset++] === '"') break;
    }
    return offset;
  };
  const scanValue = (offset: number): number => {
    offset = skipWhitespace(offset);
    if (source[offset] === '"') return scanString(offset);
    if (source[offset] !== '{' && source[offset] !== '[') {
      while (offset < source.length && !',}]'.includes(source[offset])) offset++;
      return offset;
    }
    const stack: string[] = [];
    for (; offset < source.length; offset++) {
      if (source[offset] === '"') offset = scanString(offset) - 1;
      else if (source[offset] === '{') stack.push('}');
      else if (source[offset] === '[') stack.push(']');
      else if (source[offset] === stack[stack.length - 1] && stack.pop() && stack.length === 0) return offset + 1;
    }
    return source.length;
  };

  let start = skipWhitespace(0);
  for (const [position, segment] of segments.entries()) {
    start = skipWhitespace(start);
    if (typeof segment === 'string' && source[start] === '{') {
      let cursor = start + 1;
      let found: { start: number; end: number } | undefined;
      while (cursor < source.length && source[cursor] !== '}') {
        cursor = skipWhitespace(cursor);
        if (source[cursor] === ',') cursor = skipWhitespace(cursor + 1);
        if (source[cursor] !== '"') break;
        const keyEnd = scanString(cursor);
        const key = JSON.parse(source.slice(cursor, keyEnd));
        cursor = skipWhitespace(keyEnd);
        if (source[cursor++] !== ':') break;
        const valueStart = skipWhitespace(cursor);
        const valueEnd = scanValue(valueStart);
        if (key === segment) found = { start: valueStart, end: valueEnd };
        cursor = valueEnd;
      }
      if (!found) return undefined;
      start = found.start;
      if (position === segments.length - 1) return source.slice(found.start, found.end);
    } else if (typeof segment === 'number' && source[start] === '[') {
      let cursor = start + 1;
      for (let i = 0; i <= segment; i++) {
        cursor = skipWhitespace(cursor);
        if (cursor >= source.length || source[cursor] === ']') return undefined;
        const valueStart = cursor;
        const valueEnd = scanValue(valueStart);
        if (i === segment) {
          if (position === segments.length - 1) return source.slice(valueStart, valueEnd);
          start = valueStart;
          break;
        }
        cursor = skipWhitespace(valueEnd);
        if (source[cursor] === ',') cursor++;
      }
    } else {
      return undefined;
    }
  }
  return undefined;
}
