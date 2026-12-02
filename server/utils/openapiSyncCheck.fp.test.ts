import { describe, it, expect } from 'vitest';
import { findMissingOpenApiPaths } from './openapiSyncCheck.fp.js';

describe('openapiSyncCheck.fp — OpenAPI Contract Path Coverage', () => {
  it('identifies registered routes missing from openapi.json', () => {
    const missing = findMissingOpenApiPaths(
      ['/api/deals', '/api/healthz'],
      { '/api/deals': { get: {} } },
    );
    expect(missing).toEqual(['/api/healthz']);
  });
});
