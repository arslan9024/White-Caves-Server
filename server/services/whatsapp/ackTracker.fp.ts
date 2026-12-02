export type WhatsAppAckState = 'SENT' | 'DELIVERED' | 'READ';

const ACK_RANK: Record<WhatsAppAckState, number> = {
  SENT: 1,
  DELIVERED: 2,
  READ: 3,
};

export function advanceAckState(
  current: WhatsAppAckState | undefined,
  incoming: WhatsAppAckState,
): WhatsAppAckState {
  if (!current) return incoming;
  return ACK_RANK[incoming] > ACK_RANK[current] ? incoming : current;
}
