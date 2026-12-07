import { describe, it, expect } from 'vitest';
import { resolveUserRolesPayload, validateReturnToUrl } from './ssoRolesAndRedirect.fp.js';

describe('ssoRolesAndRedirect.fp', () => {
  it('resolves roles array and primaryRole from user role', () => {
    expect(resolveUserRolesPayload('owner')).toEqual({ roles: ['md'], primaryRole: 'md' });
    expect(resolveUserRolesPayload('employee')).toEqual({
      roles: ['employee'],
      primaryRole: 'employee',
    });
    expect(resolveUserRolesPayload('landlord')).toEqual({
      roles: ['landlord'],
      primaryRole: 'landlord',
    });
    expect(resolveUserRolesPayload(undefined)).toEqual({
      roles: ['employee'],
      primaryRole: 'employee',
    });
  });

  it('validates returnTo URLs strictly against whitecaves.com', () => {
    expect(validateReturnToUrl('https://app.whitecaves.com/dashboard', 'production')).toBe(
      'https://app.whitecaves.com/dashboard'
    );
    expect(validateReturnToUrl('https://whitecaves.com/portal', 'production')).toBe(
      'https://whitecaves.com/portal'
    );
    expect(validateReturnToUrl('https://evil.com/phish', 'production')).toBe(
      'https://app.whitecaves.com'
    );
    expect(validateReturnToUrl('javascript:alert(1)', 'production')).toBe(
      'https://app.whitecaves.com'
    );
    expect(validateReturnToUrl('http://localhost:3000/dashboard', 'development')).toBe(
      'http://localhost:3000/dashboard'
    );
    expect(validateReturnToUrl('http://localhost:3000/dashboard', 'production')).toBe(
      'https://app.whitecaves.com'
    );
  });
});
