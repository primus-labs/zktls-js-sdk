import { PrimusZKTLS } from '../src/index.js';

jest.mock('../src/utils.js', () => ({ sendRequest: jest.fn() }));
jest.mock('../src/utils/eventReport', () => ({ eventReport: jest.fn() }));

const request = (requestid: string) =>
  JSON.stringify({ attRequest: { requestid, timeout: 10 } });

describe('mobile attestation concurrency', () => {
  const open = jest.fn();
  const originalWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');

  beforeEach(() => {
    jest.useFakeTimers();
    Object.defineProperty(globalThis, 'window', { configurable: true, value: { open } });
  });

  afterEach(() => {
    jest.useRealTimers();
    open.mockReset();
    if (originalWindow) Object.defineProperty(globalThis, 'window', originalWindow);
    else Reflect.deleteProperty(globalThis, 'window');
  });

  it.each(['android', 'ios'] as const)('rejects overlap and allows retries on %s', async platform => {
    const sdk = new PrimusZKTLS();
    await sdk.init('test', undefined, { platform });
    const first = sdk.startAttestationMobile(request('A'));
    const second = sdk.startAttestationMobile(request('B'));
    const results = Promise.allSettled([first, second]);
    jest.advanceTimersByTime(10);
    const [a, b] = await results;
    expect(b).toMatchObject({ status: 'rejected', reason: { code: '00003' } });
    expect(a).toMatchObject({ status: 'rejected', reason: { code: '01000' } });
    expect(open).toHaveBeenCalledTimes(1);

    const retry = sdk.startAttestationMobile(request('B'));
    expect(open).toHaveBeenLastCalledWith(sdk.GetAttestationMobileUrl(request('B')), '_self');
    jest.advanceTimersByTime(10);
    await expect(retry).rejects.toMatchObject({ code: '01000' });
  });
});
