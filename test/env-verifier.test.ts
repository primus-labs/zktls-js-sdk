import { PrimusZKTLS } from '../src/index.js';
import { PADOADDRESSMAP } from '../src/config/constants.js';
import { encodeAttestation } from '../src/utils.js';
import type { Attestation } from '../src/types.js';
import { ethers } from 'ethers';

function createSignedAttestation(signingKey: ethers.utils.SigningKey): Attestation {
  const att: Attestation = {
    recipient: '0x7ab44DE0156925fe0c24482a2cDe48C465e47573',
    request: {
      url: 'https://api.example.com/profile',
      header: '',
      method: 'GET',
      body: '',
    },
    reponseResolve: [
      { keyName: 'username', parseType: 'JSON', parsePath: '$.username' },
    ],
    data: '{"username":"alice"}',
    attConditions: '[]',
    timestamp: 1700000000000,
    additionParams: '',
    attestors: [],
    signatures: [],
  };
  const digest = encodeAttestation(att);
  att.signatures = [ethers.utils.joinSignature(signingKey.signDigest(digest))];
  return att;
}

describe('verifier address resolution across SDK environment switches (#30)', () => {
  const appSecret = '0x' + '11'.repeat(32);

  it('defaults to production verifier address', () => {
    const sdk = new PrimusZKTLS();
    expect((sdk as any)._padoAddress).toBe(PADOADDRESSMAP.production);

    // Real ECDSA signature from a non-production key must fail verification
    const randomKey = new ethers.utils.SigningKey('0x' + '22'.repeat(32));
    const att = createSignedAttestation(randomKey);
    expect(sdk.verifyAttestation(att)).toBe(false);
  });

  it('selects development verifier for development and test environments', async () => {
    const sdk = new PrimusZKTLS();

    await sdk.init('app-1', appSecret, { env: 'development' });
    expect((sdk as any)._padoAddress).toBe(PADOADDRESSMAP.development);

    await sdk.init('app-1', appSecret, { env: 'test' });
    expect((sdk as any)._padoAddress).toBe(PADOADDRESSMAP.test);
    expect(PADOADDRESSMAP.test).toBe(PADOADDRESSMAP.development);
  });

  it('resets verifier address when switching development -> production and production -> development', async () => {
    const sdk = new PrimusZKTLS();

    // Start in development
    await sdk.init('app-1', appSecret, { env: 'development' });
    expect((sdk as any)._padoAddress).toBe(PADOADDRESSMAP.development);

    // Switch same instance to production — must reset _padoAddress
    await sdk.init('app-1', appSecret, { env: 'production' });
    expect((sdk as any)._padoAddress).toBe(PADOADDRESSMAP.production);

    // Switch back to development
    await sdk.init('app-1', appSecret, { env: 'development' });
    expect((sdk as any)._padoAddress).toBe(PADOADDRESSMAP.development);

    // Switch test -> production
    await sdk.init('app-1', appSecret, { env: 'test' });
    expect((sdk as any)._padoAddress).toBe(PADOADDRESSMAP.test);
    await sdk.init('app-1', appSecret, { env: 'production' });
    expect((sdk as any)._padoAddress).toBe(PADOADDRESSMAP.production);
  });

  it('preserves active environment verifier when re-initializing without options.env', async () => {
    const sdk = new PrimusZKTLS();

    await sdk.init('app-1', appSecret, { env: 'development' });
    await sdk.init('app-2', appSecret);
    expect((sdk as any)._padoAddress).toBe(PADOADDRESSMAP.development);

    await sdk.init('app-2', appSecret, { env: 'production' });
    await sdk.init('app-3', appSecret);
    expect((sdk as any)._padoAddress).toBe(PADOADDRESSMAP.production);
  });
});
