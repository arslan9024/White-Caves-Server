export type CampaignRunState = 'RUNNING' | 'PAUSED' | 'DRAINING' | 'STOPPED';

export class CampaignControlRegistry {
  private readonly states = new Map<string, CampaignRunState>();

  getState(campaignId: string): CampaignRunState {
    return this.states.get(campaignId) ?? 'STOPPED';
  }

  pause(campaignId: string): CampaignRunState {
    this.states.set(campaignId, 'PAUSED');
    return 'PAUSED';
  }

  resume(campaignId: string): CampaignRunState {
    this.states.set(campaignId, 'RUNNING');
    return 'RUNNING';
  }

  drain(campaignId: string): CampaignRunState {
    this.states.set(campaignId, 'DRAINING');
    return 'DRAINING';
  }
}
