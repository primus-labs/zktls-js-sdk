import { PrimusZKTLS } from '../src/index';

describe('getPlainResponse (local, no network)', () => {
  const id = 'req-1';
  let zkTLS: PrimusZKTLS;

  beforeEach(() => {
    zkTLS = new PrimusZKTLS();
    // Inject the cache shape that the success branch would persist
    (zkTLS as any)._allJsonResponse = {
      [id]: [
        { id: '0', keyName: 'scoreboard', content: '{"events": {"score": 42, "name": "Alice"}}' },
        { id: '1', keyName: 'html', content: '<html><body><h4 id="y">2025</h4></body></html>' },
      ],
    };
    (zkTLS as any)._allResponseResolves = {
      [id]: [
        [{ keyName: 'scoreboard', parseType: 'json', parsePath: '$.events.score' }],
        [{ keyName: 'html', parseType: 'html', parsePath: '//h4[@id="y"]' }],
      ],
    };
  });

  it('getAllJsonResponse returns index ids and keeps legacy keyName', () => {
    const arr = zkTLS.getAllJsonResponse(id)!;
    expect(Array.isArray(arr)).toBe(true);
    expect(arr[0].id).toBe('0');
    expect(arr[1].id).toBe('1');
    expect(arr[0].keyName).toBe('scoreboard');
  });

  it('json default path parses and stringifies non-string values', () => {
    expect(zkTLS.getPlainResponse(id, 0, '$.events.score')).toBe('42');
  });

  it('json default path returns strings as-is (no surrounding quotes)', () => {
    expect(zkTLS.getPlainResponse(id, 0, '$.events.name')).toBe('Alice');
  });

  it('raw:true returns original bytes from the source string', () => {
    expect(zkTLS.getPlainResponse(id, 0, '$.events.name', { raw: true })).toBe('"Alice"');
  });

  it('returns the first matching attribute even when earlier elements lack it', () => {
    (zkTLS as any)._allJsonResponse[id][1].content =
      '<div></div><div data-price="42"></div><div data-price="99"></div>';

    expect(zkTLS.getPlainResponse(id, 1, '//div/@data-price')).toBe('42');
    expect(zkTLS.getPlainResponse(id, 1, '//div/@missing')).toBe('');
  });

  it('keeps an empty first attribute instead of skipping to a later value', () => {
    (zkTLS as any)._allJsonResponse[id][1].content =
      '<div data-price=""></div><div data-price="99"></div>';

    expect(zkTLS.getPlainResponse(id, 1, '//div/@data-price')).toBe('');
  });

  it('html path slices original source via xpath', () => {
    // Element nodes return the original source slice, not textContent
    expect(zkTLS.getPlainResponse(id, 1, '//h4[@id="y"]')).toBe('<h4 id="y">2025</h4>');
  });

  it('html attribute node returns the raw source value', () => {
    expect(zkTLS.getPlainResponse(id, 1, '//h4[@id="y"]/@id')).toBe('y');
  });

  it('trailing ? on path is ignored', () => {
    expect(zkTLS.getPlainResponse(id, 1, '//h4[@id="y"]?')).toBe('<h4 id="y">2025</h4>');
  });

  it('slices nested element and attribute from a realistic html body', () => {
    const html =
      '<html><body><div id="application_config" data-userinfo="a&amp;b"></div>' +
      '<div id="main_content" class="page_content"><table><tr><td>x</td></tr></table></div></body></html>';
    (zkTLS as any)._allJsonResponse[id][1].content = html;

    expect(zkTLS.getPlainResponse(id, 1, '//div[@id="main_content"]')).toBe(
      '<div id="main_content" class="page_content"><table><tr><td>x</td></tr></table></div>'
    );
    expect(zkTLS.getPlainResponse(id, 1, '//div[@id="application_config"]/@data-userinfo')).toBe(
      'a&amp;b'
    );
    expect(zkTLS.getPlainResponse(id, 1, '//div[@id="application_config"]/@data-userinfo?')).toBe(
      'a&amp;b'
    );
  });

  it('missing path / request returns empty string', () => {
    expect(zkTLS.getPlainResponse(id, 0, '$.events.nope')).toBe('');
    expect(zkTLS.getPlainResponse('unknown', 0, '$.events')).toBe('');
  });
});
