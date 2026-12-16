import fs from 'node:fs';
import path from 'node:path';
import axios, { AxiosInstance } from 'axios';

export interface TuiApiResponse {
  ok: boolean;
  status: number;
  data: unknown;
  offline?: boolean;
  error?: string;
}

/**
 * Resolves the canonical server port from ports.manifest.json.
 */
export function resolveServerPortFromManifest(manifestPath?: string): number {
  const target = manifestPath ?? path.resolve(process.cwd(), 'ports.manifest.json');
  const raw = fs.readFileSync(target, 'utf8');
  const parsed = JSON.parse(raw) as { ports?: { server?: number; apiPort?: number } };
  const port = parsed.ports?.server ?? parsed.ports?.apiPort;
  if (!port || typeof port !== 'number') {
    throw new Error(`Invalid ports.manifest.json at ${target}: missing ports.server`);
  }
  return port;
}

export class TuiApiClientService {
  public readonly port: number;
  public readonly baseUrl: string;
  private readonly http: AxiosInstance;

  constructor(port?: number) {
    this.port = port ?? resolveServerPortFromManifest();
    this.baseUrl = `http://localhost:${this.port}`;
    this.http = axios.create({
      baseURL: this.baseUrl,
      timeout: 5000,
      validateStatus: () => true,
    });
  }

  async checkOnline(): Promise<boolean> {
    const res = await this.request('GET', '/api/aegis/health');
    return !res.offline;
  }

  async request(method: 'GET' | 'POST', endpointPath: string, body?: unknown): Promise<TuiApiResponse> {
    try {
      const response =
        method === 'POST'
          ? await this.http.post(endpointPath, body ?? {})
          : await this.http.get(endpointPath);
      return {
        ok: response.status >= 200 && response.status < 300,
        status: response.status,
        data: response.data,
      };
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code;
      const isOffline = code === 'ECONNREFUSED' || code === 'ECONNRESET' || code === 'ETIMEDOUT';
      return {
        ok: false,
        status: 0,
        data: null,
        offline: isOffline,
        error: err instanceof Error ? err.message : 'Request failed',
      };
    }
  }
}
