import { PrimusZKTLS } from '../src/index.js';
import { redactSensitiveData } from '../src/utils/logger.js';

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
  return { mockWin, dispatch };
}

describe('SDK console logging redaction (#28)', () => {
  const originalWindow = (globalThis as any).window;
  const originalFetch = globalThis.fetch;
  const originalLog = console.log;
  const originalWarn = console.warn;
  const originalError = console.error;
  const originalTime = console.time;
  const originalTimeEnd = console.timeEnd;

  let logCalls: unknown[][];
  let warnCalls: unknown[][];
  let errorCalls: unknown[][];
  let timeCalls: string[];

  beforeEach(() => {
    logCalls = [];
    warnCalls = [];
    errorCalls = [];
    timeCalls = [];
    console.log = (...args: unknown[]) => { logCalls.push(args); };
    console.warn = (...args: unknown[]) => { warnCalls.push(args); };
    console.error = (...args: unknown[]) => { errorCalls.push(args); };
    console.time = (label?: string) => { timeCalls.push(String(label)); };
    console.timeEnd = (label?: string) => { timeCalls.push(String(label)); };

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
    console.log = originalLog;
    console.warn = originalWarn;
    console.error = originalError;
    console.time = originalTime;
    console.timeEnd = originalTimeEnd;
  });

  const sensitivePayload = {
    recipient: '0x000000000000000000000000000000000000dEaD',
    request: {
      url: 'https://bank.example/api/me',
      header: '{"Authorization":"Bearer SUPER_SECRET_TOKEN","Cookie":"sid=SECRET_COOKIE"}',
      method: 'GET',
      body: 'SECRET_BODY',
    },
    reponseResolve: [{ keyName: 'balance', parseType: 'JSON', parsePath: '$.balance' }],
    data: '{"balance":"TOP_SECRET_BALANCE"}',
    attConditions: '',
    timestamp: 1700000000000,
    additionParams: '',
    attestors: [],
    signatures: ['0x' + 'ab'.repeat(65)],
    privateData: JSON.stringify({ ssn: 'SECRET_SSN_1234', ssn_plain: 'SECRET_PLAIN' }),
    extendedData: { email: 'SECRET_EMAIL@example.com' },
    allJsonResponse: ['{"raw":"SECRET_RAW_JSON"}'],
  };

  it('emits zero console logs by default during init and startAttestation', async () => {
    const { mockWin, dispatch } = createMockWindow();
    (globalThis as any).window = mockWin;

    const sdk = new PrimusZKTLS();
    sdk.appId = 'app-test';
    sdk.appSecret = '0x' + '11'.repeat(32);
    sdk.isInitialized = true;

    const req = sdk.generateRequestParams(
      'tpl-1',
      '0x000000000000000000000000000000000000dEaD',
      { allJsonResponseFlag: 'true' }
    );
    const signed = await sdk.sign(req.toJsonString());
    const p = sdk.startAttestation(signed);
    await new Promise((r) => setTimeout(r, 15));

    dispatch({
      target: 'padoZKAttestationJSSDK',
      name: 'startAttestationRes',
      params: { result: true, data: sensitivePayload },
    });

    const att = await p;
    expect(att.data).toBe('{"balance":"TOP_SECRET_BALANCE"}');
    expect(logCalls).toHaveLength(0);
    expect(warnCalls).toHaveLength(0);
    expect(errorCalls).toHaveLength(0);
    expect(timeCalls).toHaveLength(0);
  });

  it('redacts all sensitive fields when debug mode is explicitly enabled', async () => {
    const { mockWin, dispatch } = createMockWindow();
    (globalThis as any).window = mockWin;

    const sdk = new PrimusZKTLS();
    await sdk.init('app-test', '0x' + '11'.repeat(32), { debug: true });

    const req = sdk.generateRequestParams(
      'tpl-1',
      '0x000000000000000000000000000000000000dEaD',
      { allJsonResponseFlag: 'true' }
    );
    const signed = await sdk.sign(req.toJsonString());
    const p = sdk.startAttestation(signed);
    await new Promise((r) => setTimeout(r, 15));

    dispatch({
      target: 'padoZKAttestationJSSDK',
      name: 'startAttestationRes',
      params: { result: true, data: sensitivePayload },
    });

    await p;
    expect(logCalls.length).toBeGreaterThan(0);

    const serialized = JSON.stringify(logCalls);
    for (const secret of [
      'SUPER_SECRET_TOKEN',
      'SECRET_COOKIE',
      'SECRET_BODY',
      'TOP_SECRET_BALANCE',
      'SECRET_SSN_1234',
      'SECRET_PLAIN',
      'SECRET_EMAIL@example.com',
      'SECRET_RAW_JSON',
      '0x' + 'ab'.repeat(65),
    ]) {
      expect(serialized).not.toContain(secret);
    }
    expect(serialized).toContain('[REDACTED]');
  });

  it('redacts nested credentials and handles circular references and Error objects safely', () => {
    const circular: any = {
      status: 'ok',
      authorization: 'Bearer xyz',
      nested: {
        cookie: 'session=abc',
        privateData: 'secret',
        safeField: 'visible',
      },
    };
    circular.self = circular;

    const redacted = redactSensitiveData(circular) as any;
    expect(redacted.status).toBe('ok');
    expect(redacted.authorization).toBe('[REDACTED]');
    expect(redacted.nested.cookie).toBe('[REDACTED]');
    expect(redacted.nested.privateData).toBe('[REDACTED]');
    expect(redacted.nested.safeField).toBe('visible');
    expect(redacted.self).toBe('[Circular]');

    const errRedacted = redactSensitiveData(new Error('network failure')) as any;
    expect(errRedacted).toEqual({ name: 'Error', message: 'network failure' });
  });
});
