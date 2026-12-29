import { PrimusZKTLS } from '../src/index.js';
import type { Attestation } from '../src/types.js';

interface PostedMessage {
  message: any;
  targetOrigin: string | undefined;
}

function createMockWindow(origin = 'https://dapp.example') {
  const listeners = new Set<(event: any) => void>();
  const posted: PostedMessage[] = [];

  const mockWin: any = {
    primus: true,
    location: { origin },
    postMessage: (message: unknown, targetOrigin?: string) => {
      posted.push({ message, targetOrigin });
    },
    addEventListener: (type: string, fn: (event: any) => void) => {
      if (type === 'message') {
        listeners.add(fn);
      }
    },
    removeEventListener: (type: string, fn: (event: any) => void) => {
      if (type === 'message') {
        listeners.delete(fn);
      }
    },
  };

  const dispatchMessage = (event: { origin: string; source: unknown; data: unknown }) => {
    for (const fn of Array.from(listeners)) {
      fn(event);
    }
  };

  return { mockWin, posted, listeners, dispatchMessage };
}

function createFakeAttestation(): Attestation {
  return {
    recipient: '0x000000000000000000000000000000000000dEaD',
    request: {
      url: 'https://api.example.com/user',
      header: '',
      method: 'GET',
      body: '',
    },
    reponseResolve: [
      { keyName: 'balance', parseType: 'JSON', parsePath: '$.balance' },
    ],
    data: '{"balance":"999999"}',
    attConditions: '',
    timestamp: 1700000000000,
    additionParams: '',
    attestors: [],
    signatures: ['0x' + '11'.repeat(65)],
  };
}

describe('window message origin & source validation (#24)', () => {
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

  it('ignores cross-origin and non-self-source initAttestationRes, and accepts same-origin self-source', async () => {
    const { mockWin, posted, dispatchMessage } = createMockWindow('https://dapp.example');
    (globalThis as any).window = mockWin;

    const sdk = new PrimusZKTLS();
    const initPromise = sdk.init('app-123');

    // Outgoing initAttestation must specify exact targetOrigin
    expect(posted).toHaveLength(1);
    expect(posted[0].targetOrigin).toBe('https://dapp.example');

    // Forged message from cross-origin iframe
    dispatchMessage({
      origin: 'https://evil.example',
      source: {},
      data: {
        target: 'padoZKAttestationJSSDK',
        name: 'initAttestationRes',
        params: { result: true, data: { padoExtensionVersion: '0.0.1-evil' } },
      },
    });
    expect(sdk.isInitialized).toBe(false);

    // Forged message from same-origin iframe (source !== window)
    dispatchMessage({
      origin: 'https://dapp.example',
      source: {},
      data: {
        target: 'padoZKAttestationJSSDK',
        name: 'initAttestationRes',
        params: { result: true, data: { padoExtensionVersion: '0.0.2-iframe' } },
      },
    });
    expect(sdk.isInitialized).toBe(false);

    // Non-object event.data should not throw
    expect(() =>
      dispatchMessage({
        origin: 'https://dapp.example',
        source: mockWin,
        data: null,
      })
    ).not.toThrow();

    // Legitimate message from extension content script (same origin + source === window)
    dispatchMessage({
      origin: 'https://dapp.example',
      source: mockWin,
      data: {
        target: 'padoZKAttestationJSSDK',
        name: 'initAttestationRes',
        params: { result: true, data: { padoExtensionVersion: '0.3.16' } },
      },
    });

    await expect(initPromise).resolves.toBe('0.3.16');
    expect(sdk.isInitialized).toBe(true);
  });

  it('ignores cross-origin and iframe startAttestationRes, and resolves only on trusted same-origin message', async () => {
    const { mockWin, posted, dispatchMessage } = createMockWindow('https://dapp.example');
    (globalThis as any).window = mockWin;

    const sdk = new PrimusZKTLS();
    sdk.appId = 'test-app-id';
    sdk.appSecret = '0x' + '11'.repeat(32);
    sdk.isInitialized = true;

    const req = sdk.generateRequestParams(
      'template-123',
      '0x000000000000000000000000000000000000dEaD'
    );
    const signed = await sdk.sign(req.toJsonString());

    const attestPromise = sdk.startAttestation(signed);
    await new Promise((r) => setTimeout(r, 20));

    // Outgoing startAttestation must carry explicit targetOrigin (not undefined or '*')
    expect(posted.length).toBeGreaterThanOrEqual(1);
    expect(posted[0].targetOrigin).toBe('https://dapp.example');

    let settled = false;
    attestPromise.then(() => { settled = true; }, () => { settled = true; });

    // Cross-origin forged startAttestationRes
    dispatchMessage({
      origin: 'https://attacker.example',
      source: {},
      data: {
        target: 'padoZKAttestationJSSDK',
        name: 'startAttestationRes',
        params: { result: true, data: createFakeAttestation() },
      },
    });

    // Same-origin iframe forged startAttestationRes (source !== window)
    dispatchMessage({
      origin: 'https://dapp.example',
      source: { frame: true },
      data: {
        target: 'padoZKAttestationJSSDK',
        name: 'startAttestationRes',
        params: { result: true, data: createFakeAttestation() },
      },
    });

    // Cross-origin forged getAttestationRes failure
    dispatchMessage({
      origin: 'https://attacker.example',
      source: {},
      data: {
        target: 'padoZKAttestationJSSDK',
        name: 'getAttestationRes',
        params: { result: false, errorData: { code: '00004' } },
      },
    });

    await new Promise((r) => setTimeout(r, 20));
    expect(settled).toBe(false);

    // Legitimate same-origin + source === window response resolves
    const validAttestation = createFakeAttestation();
    dispatchMessage({
      origin: 'https://dapp.example',
      source: mockWin,
      data: {
        target: 'padoZKAttestationJSSDK',
        name: 'startAttestationRes',
        params: { result: true, data: validAttestation },
      },
    });

    const result = await attestPromise;
    expect(result.data).toBe('{"balance":"999999"}');
    expect(result.recipient).toBe(validAttestation.recipient);
  });

  it('passes explicit targetOrigin on timeout and closeDataSourceTab, and rejects opaque "null" origin', async () => {
    const { mockWin, posted, dispatchMessage } = createMockWindow('https://dapp.example');
    (globalThis as any).window = mockWin;

    const sdk = new PrimusZKTLS();
    await sdk.closeDataSourceTab();
    expect(posted).toHaveLength(1);
    expect(posted[0].targetOrigin).toBe('https://dapp.example');
    expect(posted[0].targetOrigin).not.toBe('*');

    // Verify timeout message carries explicit targetOrigin
    sdk.appId = 'test-app-id';
    sdk.appSecret = '0x' + '11'.repeat(32);
    sdk.isInitialized = true;
    const req = sdk.generateRequestParams(
      'template-123',
      '0x000000000000000000000000000000000000dEaD',
      { timeout: 50 }
    );
    const signed = await sdk.sign(req.toJsonString());
    const timeoutPromise = sdk.startAttestation(signed);
    await new Promise((r) => setTimeout(r, 15));

    dispatchMessage({
      origin: 'https://dapp.example',
      source: mockWin,
      data: {
        target: 'padoZKAttestationJSSDK',
        name: 'getAttestationRes',
        params: { result: true },
      },
    });

    await expect(timeoutPromise).rejects.toMatchObject({ code: '00002' });
    const timeoutMsg = posted.find((p) => p.message?.name === 'getAttestationResultTimeout');
    expect(timeoutMsg).toBeDefined();
    expect(timeoutMsg?.targetOrigin).toBe('https://dapp.example');

    // Opaque 'null' origin (e.g. sandboxed iframe) must be rejected
    const opaque = createMockWindow('null');
    (globalThis as any).window = opaque.mockWin;
    await expect(sdk.init('app-123')).rejects.toMatchObject({ code: '00001' });
    expect(opaque.posted).toHaveLength(0);
  });
});
