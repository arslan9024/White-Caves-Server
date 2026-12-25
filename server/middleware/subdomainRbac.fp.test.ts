import { describe, expect, it } from 'vitest';
import {
  evaluateSubdomainRbac,
  extractSubdomainFromHeaders,
} from './subdomainRbac.fp';

describe('subdomainRbac.fp', () => {
  it('extracts subdomain from X-Portal-Subdomain or Origin/Host', () => {
    expect(extractSubdomainFromHeaders('captain', 'https://md.whitecaves.com')).toBe('captain');
    expect(extractSubdomainFromHeaders(undefined, 'https://hunter.whitecaves.com')).toBe('hunter');
    expect(extractSubdomainFromHeaders(undefined, 'md.whitecaves.com:5173')).toBe('md');
    expect(extractSubdomainFromHeaders(undefined, 'localhost:5000')).toBe('employee');
  });

  it('enforces role, branch, cross-actor mutation, and AEG-043-P masking', () => {
    const mdOk = evaluateSubdomainRbac({
      subdomain: 'md',
      jwtRole: 'MANAGING_DIRECTOR',
      branch: 'aicc-sanctum',
    });
    expect(mdOk.allowed).toBe(true);
    expect(mdOk.maskAeg043P).toBe(false);

    const hunterMasked = evaluateSubdomainRbac({
      subdomain: 'hunter',
      jwtRole: 'hunter',
      branch: 'white-caves-hq',
      fourKeyUnlocked: false,
    });
    expect(hunterMasked.allowed).toBe(true);
    expect(hunterMasked.maskAeg043P).toBe(true);

    const hunterCrossMutation = evaluateSubdomainRbac({
      subdomain: 'hunter',
      jwtRole: 'hunter',
      targetActorId: 'other-actor',
      selfActorId: 'hunter-grant',
      isMutation: true,
    });
    expect(hunterCrossMutation.allowed).toBe(false);
    expect(hunterCrossMutation.statusCode).toBe(403);

    const employeeBranchBlock = evaluateSubdomainRbac({
      subdomain: 'employee',
      jwtRole: 'employee',
      branch: 'aicc-sanctum',
    });
    expect(employeeBranchBlock.allowed).toBe(false);
    expect(employeeBranchBlock.statusCode).toBe(403);
  });
});
