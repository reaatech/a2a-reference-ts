import { createServer } from 'node:http';
import {
  base64url,
  exportJWK,
  exportSPKI,
  FlattenedSign,
  type GenerateKeyPairResult,
  generateKeyPair,
  type CryptoKey as JoseCryptoKey,
} from 'jose';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  type AgentCardSignature,
  AgentCardSignatureError,
  AgentCardSignatureSchema,
  canonicalizeAgentCard,
  verifyAgentCardSignature,
  verifyAgentCardSignatures,
} from './signature.js';

const card: Record<string, unknown> = {
  name: 'Calculator Agent',
  version: '1.0.0',
  url: 'https://example.com/agent',
};

let rsa: GenerateKeyPairResult;
let rsaOther: GenerateKeyPairResult;
let ec: GenerateKeyPairResult;
let ed: GenerateKeyPairResult;
let rsaPublicPem: string;

beforeAll(async () => {
  rsa = await generateKeyPair('RS256');
  rsaOther = await generateKeyPair('RS256');
  ec = await generateKeyPair('ES256');
  ed = await generateKeyPair('EdDSA');
  rsaPublicPem = await exportSPKI(rsa.publicKey);
});

async function sign(
  target: Record<string, unknown>,
  privateKey: JoseCryptoKey,
  alg: string,
  headerExtra: Record<string, unknown> = {},
): Promise<AgentCardSignature> {
  const payload = new TextEncoder().encode(canonicalizeAgentCard(target));
  const jws = await new FlattenedSign(payload)
    .setProtectedHeader({ alg, typ: 'JOSE', ...headerExtra })
    .sign(privateKey);
  return { protected: jws.protected ?? '', signature: jws.signature };
}

function protectedHeader(header: Record<string, unknown>): string {
  return base64url.encode(new TextEncoder().encode(JSON.stringify(header)));
}

describe('canonicalizeAgentCard', () => {
  it('excludes the signatures field and sorts keys lexicographically', () => {
    const result = canonicalizeAgentCard({
      b: 1,
      a: 2,
      signatures: [{ protected: 'x', signature: 'y' }],
    });
    expect(result).toBe('{"a":2,"b":1}');
  });

  it('omits undefined properties and recurses', () => {
    const result = canonicalizeAgentCard({ a: { z: 1, y: undefined, x: [3, 2] }, m: undefined });
    expect(result).toBe('{"a":{"x":[3,2],"z":1}}');
  });

  it.each([Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY])(
    'rejects the non-finite number %s',
    (value) => {
      expect(() => canonicalizeAgentCard({ value })).toThrow(
        'Cannot canonicalize non-finite number',
      );
    },
  );

  it('rejects values that JSON cannot serialize', () => {
    expect(() => canonicalizeAgentCard({ value: 1n })).toThrow(
      'Value of type bigint is not JSON-serializable',
    );
  });
});

describe('verifyAgentCardSignature', () => {
  it('verifies a valid RS256 signature with a PEM public key', async () => {
    const sig = await sign(card, rsa.privateKey, 'RS256', { kid: 'key-1' });
    expect(await verifyAgentCardSignature(card, sig, { key: rsaPublicPem })).toBe(true);
  });

  it('verifies a valid ES256 signature with a CryptoKey', async () => {
    const sig = await sign(card, ec.privateKey, 'ES256');
    expect(await verifyAgentCardSignature(card, sig, { key: ec.publicKey })).toBe(true);
  });

  it('verifies a valid EdDSA (Ed25519) signature', async () => {
    const sig = await sign(card, ed.privateKey, 'EdDSA');
    expect(await verifyAgentCardSignature(card, sig, { key: ed.publicKey })).toBe(true);
  });

  it('returns false when the card has been tampered with', async () => {
    const sig = await sign(card, rsa.privateKey, 'RS256');
    const tampered = { ...card, url: 'https://evil.example.com' };
    expect(await verifyAgentCardSignature(tampered, sig, { key: rsa.publicKey })).toBe(false);
  });

  it('returns false when verified with the wrong key', async () => {
    const sig = await sign(card, rsa.privateKey, 'RS256');
    expect(await verifyAgentCardSignature(card, sig, { key: rsaOther.publicKey })).toBe(false);
  });

  it('throws on a malformed protected header', async () => {
    await expect(
      verifyAgentCardSignature(
        card,
        { protected: '@@@not-base64-json', signature: 'AAAA' },
        { key: rsa.publicKey },
      ),
    ).rejects.toThrow('Invalid JWS protected header');
  });

  it('throws when the protected header JSON is not an object', async () => {
    const encodedNull = base64url.encode(new TextEncoder().encode('null'));
    await expect(
      verifyAgentCardSignature(
        card,
        { protected: encodedNull, signature: 'AAAA' },
        { key: rsa.publicKey },
      ),
    ).rejects.toThrow('Invalid JWS protected header');
  });

  it('throws for an unsupported algorithm', async () => {
    const sig = { protected: protectedHeader({ alg: 'FOO' }), signature: 'AAAA' };
    await expect(verifyAgentCardSignature(card, sig, { key: rsaPublicPem })).rejects.toThrow(
      'Unsupported or missing signature algorithm',
    );
  });

  it('throws when no key is available and remote keys are not allowed', async () => {
    const sig = await sign(card, rsa.privateKey, 'RS256', {
      jku: 'https://example.com/jwks.json',
    });
    await expect(verifyAgentCardSignature(card, sig)).rejects.toThrow(
      'No verification key available',
    );
  });

  it('fetches the protected header JWKS when remote keys are explicitly enabled', async () => {
    const jwk = await exportJWK(rsa.publicKey);
    Object.assign(jwk, { alg: 'RS256', kid: 'remote-key', use: 'sig' });
    let requestedPath: string | undefined;
    const server = createServer((request, response) => {
      requestedPath = request.url;
      response.writeHead(200, { 'Content-Type': 'application/json' });
      response.end(JSON.stringify({ keys: [jwk] }));
    });
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject);
      server.listen(0, '127.0.0.1', resolve);
    });

    try {
      const address = server.address();
      if (address === null || typeof address === 'string') {
        throw new Error('Expected the JWKS server to listen on a TCP port');
      }
      const sig = await sign(card, rsa.privateKey, 'RS256', {
        jku: `http://127.0.0.1:${address.port}/jwks.json`,
        kid: 'remote-key',
      });

      expect(await verifyAgentCardSignature(card, sig, { allowRemoteKeys: true })).toBe(true);
      expect(requestedPath).toBe('/jwks.json');
    } finally {
      await new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
      });
    }
  });

  it('wraps malformed JWS signatures as signature verification errors', async () => {
    const sig = await sign(card, rsa.privateKey, 'RS256');
    sig.signature = 'not*base64url';
    const verification = verifyAgentCardSignature(card, sig, { key: rsa.publicKey });

    await expect(verification).rejects.toBeInstanceOf(AgentCardSignatureError);
    await expect(verification).rejects.toThrow('Signature verification error:');
  });
});

describe('verifyAgentCardSignatures', () => {
  it('returns valid for multiple valid signatures', async () => {
    const a = await sign(card, rsa.privateKey, 'RS256');
    const b = await sign(card, rsa.privateKey, 'RS256', { kid: 'key-2' });
    const result = await verifyAgentCardSignatures(card, [a, b], { key: rsa.publicKey });
    expect(result.valid).toBe(true);
    expect(result.errors).toHaveLength(0);
  });

  it('collects errors from invalid signatures, indexed', async () => {
    const valid = await sign(card, rsa.privateKey, 'RS256');
    const invalid = await sign(card, rsaOther.privateKey, 'RS256');
    const result = await verifyAgentCardSignatures(card, [valid, invalid], { key: rsa.publicKey });
    expect(result.valid).toBe(false);
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0].message).toContain('Signature 1 is invalid');
    expect(result.errors[0].signatureIndex).toBe(1);
  });

  it('captures thrown structural errors with the right index', async () => {
    const ok = await sign(card, rsa.privateKey, 'RS256');
    const bad = { protected: protectedHeader({ alg: 'FOO' }), signature: 'AAAA' };
    const result = await verifyAgentCardSignatures(card, [ok, bad], { key: rsa.publicKey });
    expect(result.valid).toBe(false);
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0].signatureIndex).toBe(1);
    expect(result.errors[0].message).toContain('Unsupported or missing signature algorithm');
  });

  it('indexes unexpected key resolution failures', async () => {
    const sig = await sign(card, rsa.privateKey, 'RS256');
    const result = await verifyAgentCardSignatures(card, [sig], { key: 'not a PEM public key' });

    expect(result.valid).toBe(false);
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0].signatureIndex).toBe(0);
    expect(result.errors[0].message).toContain('Signature 0 verification failed:');
  });
});

describe('AgentCardSignatureSchema', () => {
  it('validates a JWS signature object', () => {
    expect(() =>
      AgentCardSignatureSchema.parse({
        protected: 'eyJ...',
        signature: 'abc',
        header: { kid: 'k' },
      }),
    ).not.toThrow();
  });

  it('validates without the optional unprotected header', () => {
    expect(() =>
      AgentCardSignatureSchema.parse({ protected: 'eyJ...', signature: 'abc' }),
    ).not.toThrow();
  });

  it('rejects a signature missing required fields', () => {
    expect(() => AgentCardSignatureSchema.parse({ protected: 'eyJ...' })).toThrow();
    expect(() => AgentCardSignatureSchema.parse({})).toThrow();
  });
});
