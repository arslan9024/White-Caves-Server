/**
 * tuiServerChat.service.ts — OOP HTTP + Agent Chat Client for `npm run tui`.
 * Connects to http://localhost:5000 for fleet health, agent catalog, and multi-agent chat.
 * AEG-042 (<350 lines) | AEG-046 (OOP Service)
 */

import axios, { type AxiosInstance } from 'axios';
import type { AgentChatResponse, RegisteredAgentProfile } from '../../server/services/ai/agentCommandRouter.service.js';

export interface FleetHealthSnapshot {
  readonly online: boolean;
  readonly masterStatus: string;
  readonly masterMaskedPhone: string;
  readonly readySims: number;
  readonly totalSims: number;
}

export class TuiServerChatService {
  public readonly baseUrl: string;
  private readonly http: AxiosInstance;

  constructor(port = 5000) {
    this.baseUrl = process.env.SERVER_URL ?? `http://localhost:${port}`;
    this.http = axios.create({
      baseURL: this.baseUrl,
      timeout: 6000,
      validateStatus: () => true,
    });
  }

  async fetchFleetHealth(): Promise<FleetHealthSnapshot> {
    try {
      const res = await this.http.get('/api/whatsapp/fleet/health');
      if (res.status >= 200 && res.status < 300 && res.data?.data) {
        const data = res.data.data as {
          summary?: { ready?: number; total?: number };
          masterAccount?: { status?: string; maskedPhone?: string } | null;
        };
        return {
          online: true,
          masterStatus: data.masterAccount?.status ?? 'DISCONNECTED',
          masterMaskedPhone: data.masterAccount?.maskedPhone ?? '***0056',
          readySims: data.summary?.ready ?? 0,
          totalSims: data.summary?.total ?? 0,
        };
      }
      return { online: true, masterStatus: 'UNKNOWN', masterMaskedPhone: '***0056', readySims: 0, totalSims: 0 };
    } catch {
      return { online: false, masterStatus: 'OFFLINE', masterMaskedPhone: '***0056', readySims: 0, totalSims: 0 };
    }
  }

  async fetchAgents(): Promise<readonly RegisteredAgentProfile[]> {
    try {
      const res = await this.http.get('/api/aegis/agents');
      if (res.status === 200 && Array.isArray(res.data?.agents)) {
        return res.data.agents as RegisteredAgentProfile[];
      }
      return [];
    } catch {
      return [];
    }
  }

  async sendAgentChat(
    agentSlug: string,
    message: string,
    confirmed = false,
  ): Promise<AgentChatResponse | null> {
    try {
      const res = await this.http.post('/api/aegis/chat', { agentSlug, message, confirmed });
      if (res.status >= 200 && res.status < 300) {
        return res.data as AgentChatResponse;
      }
      return null;
    } catch {
      return null;
    }
  }

  async callApi(method: string, path: string, body?: unknown): Promise<{ status: number; data: unknown }> {
    const upper = method.toUpperCase();
    const res = await this.http.request({
      method: upper,
      url: path.startsWith('/') ? path : `/${path}`,
      data: body,
    });
    return { status: res.status, data: res.data };
  }
}
