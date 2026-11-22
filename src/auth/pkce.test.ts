import { describe, expect, it } from 'vitest';
import { base64Url, pkceChallenge } from './pkce';

describe('PKCE', () => {
  // RFC 7636 Appendix B test vector.
  it('derives the documented challenge', async () => {
    const verifier = 'dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk';
    expect(await pkceChallenge(verifier)).toBe('E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM');
  });

  it('encodes without URL-unsafe characters or padding', () => {
    expect(base64Url(new Uint8Array([251, 255, 191]))).toBe('-_-_');
  });
});
