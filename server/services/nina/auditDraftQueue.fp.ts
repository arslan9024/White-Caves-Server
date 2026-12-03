export interface NinaDraftQueueItem {
  recipientPhone: string;
  cluster: string;
  suggestedReply: string;
  autoSend: false;
  status: 'PENDING_APPROVAL';
}

export function buildDraftQueueFromUnanswered(
  unansweredReplies: Array<{ phone: string; cluster?: string; lastInboundText?: string }>,
): NinaDraftQueueItem[] {
  return unansweredReplies.map((item: any) => ({
    recipientPhone: item.phone,
    cluster: item.cluster || 'DAMAC Hills 2',
    suggestedReply: `Thank you for your reply regarding ${item.cluster || 'DAMAC Hills 2'}. Would you like to schedule a quick call?`,
    autoSend: false,
    status: 'PENDING_APPROVAL',
  }));
}
