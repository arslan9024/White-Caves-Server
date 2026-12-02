/**
 * sync-openapi-postman.ts — OpenAPI -> Postman Collection Auto-Sync
 *
 * Reads shared/contracts/openapi.json and writes postman/white-caves-api.collection.json.
 */

import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const openApiPath = path.join(root, 'shared', 'contracts', 'openapi.json');
const postmanOutPath = path.join(root, 'postman', 'white-caves-api.collection.json');

interface OpenApiDoc {
  info?: { title?: string; version?: string };
  paths?: Record<string, Record<string, { summary?: string }>>;
}

export function syncOpenApiToPostman(): number {
  const raw = fs.readFileSync(openApiPath, 'utf8');
  const spec = JSON.parse(raw) as OpenApiDoc;
  const items: Array<{ name: string; request: { method: string; url: string } }> = [];

  for (const [routePath, methods] of Object.entries(spec.paths ?? {})) {
    for (const [method, meta] of Object.entries(methods)) {
      items.push({
        name: meta.summary ?? `${method.toUpperCase()} ${routePath}`,
        request: {
          method: method.toUpperCase(),
          url: `{{baseUrl}}${routePath}`,
        },
      });
    }
  }

  const collection = {
    info: {
      name: spec.info?.title ?? 'White Caves API',
      version: spec.info?.version ?? '1.0.0',
      schema: 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json',
    },
    item: items,
  };

  fs.mkdirSync(path.dirname(postmanOutPath), { recursive: true });
  fs.writeFileSync(postmanOutPath, JSON.stringify(collection, null, 2));
  return items.length;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const count = syncOpenApiToPostman();
  console.log(`Synced ${count} endpoints to ${postmanOutPath}`);
}
