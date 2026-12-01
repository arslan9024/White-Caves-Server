export interface FormIDraft {
  dealId: string;
  agentD2Name: string;
  splitPercent: 50;
  approvedByAuthorizedUser: boolean;
  sentAt?: string;
}

export function approveAndSendFormI(draft: FormIDraft, authorized: boolean): FormIDraft {
  if (!authorized) {
    throw new Error('AEG-043: Explicit authorized approval required before sending Form I.');
  }
  return {
    ...draft,
    approvedByAuthorizedUser: true,
    sentAt: new Date().toISOString(),
  };
}
