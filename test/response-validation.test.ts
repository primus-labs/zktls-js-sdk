import { PrimusZKTLS } from '../src/index.js';
import { ZkAttestationError } from '../src/error.js';

function createMockWindow() {
  const listeners = new Set<(event: any) => void>();
  const mockWin: any = {
    primus: true,
    location: { origin: 'https://dapp.example' },
    postMessage: () => {},
    addEventListener: (type: string, fn: (event: any) => void) => {
      if (type === 'message') listeners.add(fn);
    },
    removeEventListener: (type: string, fn: (event: any) => void) => {
      if (type === 'message') listeners.delete(fn);
    },
  };
  const dispatch = (data: unknown) => {
    for (const fn of Array.from(listeners)) {
      fn({ origin: 'https://dapp.example', source: mockWin, data });
    }
  };
  return { mockWin, listeners, dispatch };
}

describe('extension attestation response validation (#29)', () => {
  const originalWindow = (globalThis as any).window;
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    globalThis.fetch = (async () => ({
      ok: true,
      status: 200,
      statusText: 'OK',
      json: async () => ({ rc: 0, result: { remainingQuota: 100 } }),
      text: async () => JSON.stringify({ rc: 0, result: { remainingQuota: 100 } }),
    })) as any;
  });

  afterEach(() => {
    (globalThis as any).window = originalWindow;
    globalThis.fetch = originalFetch;
  });

  async function setupAndStart(allJsonResponseFlag: 'true' | 'false' = 'false') {
    const { mockWin, listeners, dispatch } = createMockWindow();
    (globalThis as any).window = mockWin;

    const sdk = new PrimusZKTLS();
    sdk.appId = 'app-test';
    sdk.appSecret = '0x' + '11'.repeat(32);
    sdk.isInitialized = true;

    const req = sdk.generateRequestParams(
      'tpl-1',
      '0x000000000000000000000000000000000000dEaD',
      { allJsonResponseFlag }
    );
    const requestid = req.requestid!;
    const signed = await sdk.sign(req.toJsonString());
    const promise = sdk.startAttestation(signed);
    await new Promise((r) => setTimeout(r, 15));
    return { sdk, requestid, promise, listeners, dispatch };
  }

  it('rejects cleanly when startAttestationRes has null or non-object data and cleans up state', async () => {
    for (const badData of [null, undefined, 'invalid', 42, []]) {
      const { sdk, promise, listeners, dispatch } = await setupAndStart();
      dispatch({
        target: 'padoZKAttestationJSSDK',
        name: 'startAttestationRes',
        params: { result: true, data: badData },
      });

      await expect(promise).rejects.toBeInstanceOf(ZkAttestationError);
      expect(listeners.size).toBe(0);
      expect((sdk as any)._attestLoading).toBe(false);
    }
  });

  it('rejects when reponseResolve is missing or not an array without storing partial extendedData/privateData', async () => {
    const { sdk, requestid, promise, listeners, dispatch } = await setupAndStart();

    dispatch({
      target: 'padoZKAttestationJSSDK',
      name: 'startAttestationRes',
      params: {
        result: true,
        data: {
          extendedData: { partial: true },
          privateData: JSON.stringify({ secret: 'should-not-be-stored' }),
          reponseResolve: 'not-an-array',
        },
      },
    });

    await expect(promise).rejects.toBeInstanceOf(ZkAttestationError);
    expect(listeners.size).toBe(0);
    expect((sdk as any)._attestLoading).toBe(false);
    expect(sdk.getExtendedData(requestid)).toBeUndefined();
    expect(sdk.getPrivateData(requestid)).toBeUndefined();
  });

  it('rejects when allJsonResponseFlag is true and allJsonResponse is not an array without storing partial state', async () => {
    const { sdk, requestid, promise, listeners, dispatch } = await setupAndStart('true');

    dispatch({
      target: 'padoZKAttestationJSSDK',
      name: 'startAttestationRes',
      params: {
        result: true,
        data: {
          extendedData: { partial: true },
          privateData: JSON.stringify({ secret: 'should-not-be-stored' }),
          reponseResolve: [{ keyName: 'k1', parseType: 'JSON', parsePath: '$.k1' }],
          allJsonResponse: null,
        },
      },
    });

    await expect(promise).rejects.toBeInstanceOf(ZkAttestationError);
    expect(listeners.size).toBe(0);
    expect((sdk as any)._attestLoading).toBe(false);
    expect(sdk.getExtendedData(requestid)).toBeUndefined();
    expect(sdk.getPrivateData(requestid)).toBeUndefined();
    expect(sdk.getAllJsonResponse(requestid)).toBeUndefined();
  });

  it('handles malformed params, null event.data, and missing errorData without uncaught exceptions', async () => {
    const { sdk, promise, listeners, dispatch } = await setupAndStart();

    // Non-object event.data is safely ignored
    expect(() => dispatch(null)).not.toThrow();
    expect(() => dispatch('raw-string')).not.toThrow();

    // Missing errorData on result: false rejects cleanly instead of throwing TypeError
    dispatch({
      target: 'padoZKAttestationJSSDK',
      name: 'startAttestationRes',
      params: { result: false },
    });

    await expect(promise).rejects.toBeInstanceOf(ZkAttestationError);
    expect(listeners.size).toBe(0);
    expect((sdk as any)._attestLoading).toBe(false);

    // Malformed params on getAttestationRes also settles cleanly
    const run2 = await setupAndStart();
    run2.dispatch({
      target: 'padoZKAttestationJSSDK',
      name: 'getAttestationRes',
      params: null,
    });
    await expect(run2.promise).rejects.toBeInstanceOf(ZkAttestationError);
    expect(run2.listeners.size).toBe(0);
    expect((run2.sdk as any)._attestLoading).toBe(false);
  });

  it('allows a subsequent valid attestation after a malformed response', async () => {
    const { sdk, promise, dispatch } = await setupAndStart();
    dispatch({
      target: 'padoZKAttestationJSSDK',
      name: 'startAttestationRes',
      params: { result: true, data: null },
    });
    await expect(promise).rejects.toBeInstanceOf(ZkAttestationError);

    // Next startAttestation must NOT fail with 00003 (in progress)
    const req2 = sdk.generateRequestParams('tpl-1', '0x000000000000000000000000000000000000dEaD');
    const signed2 = await sdk.sign(req2.toJsonString());
    const p2 = sdk.startAttestation(signed2);
    await new Promise((r) => setTimeout(r, 15));

    dispatch({
      target: 'padoZKAttestationJSSDK',
      name: 'startAttestationRes',
      params: {
        result: true,
        data: {
          recipient: '0x000000000000000000000000000000000000dEaD',
          request: { url: 'https://example.com', header: '', method: 'GET', body: '' },
          reponseResolve: [{ keyName: 'ok', parseType: 'JSON', parsePath: '$.ok' }],
          data: '{"ok":true}',
          attConditions: '',
          timestamp: 1700000000000,
          additionParams: '',
          attestors: [],
          signatures: ['0x' + '11'.repeat(65)],
        },
      },
    });

    const att = await p2;
    expect(att.data).toBe('{"ok":true}');
  });
});
