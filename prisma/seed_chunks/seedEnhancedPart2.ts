import { PrismaClient } from '@prisma/client';

export interface EnhancedPart2Params {
  fakeTxns: any[];
  fakeComms: any[];
  fakeConversations: any[];
  fakeActivities: any[];
  dbAgents: { id: string }[];
  resolveAgentId: (id: string) => string;
  resolvePropertyId: (id: string) => string | undefined;
  resolveLeadId: (id: string) => string | undefined;
  log: (emoji: string, msg: string) => void;
}

export async function seedEnhancedTransactionsAndActivity(prisma: PrismaClient, params: EnhancedPart2Params) {
  const { fakeTxns, fakeComms, fakeConversations, fakeActivities, dbAgents, resolveAgentId, resolvePropertyId, resolveLeadId, log } = params;
  // ─── 5. TRANSACTIONS ─────────────────────────────────────

  log('📝', `Creating ${fakeTxns.length} transactions...`);
  const dbTransactions: { id: string; fakeId: string }[] = [];

  for (const ft of fakeTxns) {
    const agentId = resolveAgentId(ft.agentId);
    const propertyId = resolvePropertyId(ft.propertyId);
    const leadId = resolveLeadId(ft.leadId);

    const txn = await prisma.transaction.create({
      data: {
        type: ft.type,
        status: ft.status,
        amount: ft.amount,
        closingDate: ft.timeline.closingDate ? new Date(ft.timeline.closingDate) : null,
        notes: ft.notes,
        documents: ft.documents,
        agentId,
        propertyId: propertyId || null,
        leadId: leadId || null,
      },
    });
    dbTransactions.push({ id: txn.id, fakeId: ft.id });
  }
  log('  ✅', `${dbTransactions.length} transactions created`);

  // ─── 6. COMMISSIONS ───────────────────────────────────────

  log('💰', `Creating ${fakeComms.length} commissions...`);
  let commCount = 0;

  for (const fc of fakeComms) {
    const agentId = resolveAgentId(fc.agentId);
    const propertyId = resolvePropertyId(fc.propertyId);
    const leadId = resolveLeadId(fc.leadId);

    await prisma.commission.create({
      data: {
        amount: fc.amount,
        percentage: fc.percentage,
        type: fc.type,
        status: fc.status,
        notes: fc.notes,
        paidAt: fc.paidAt ? new Date(fc.paidAt) : null,
        agentId,
        propertyId: propertyId || null,
        leadId: leadId || null,
      },
    });
    commCount++;
  }
  log('  ✅', `${commCount} commissions created`);

  // ─── 7. CONVERSATIONS (Nadia WhatsApp) ────────────────────

  log('💬', `Creating ${fakeConversations.length} conversations with messages...`);
  let msgCount = 0;

  for (const fc of fakeConversations) {
    const conv = await prisma.nadiaConversation.create({
      data: {
        wabaId: `waba_${fc.id}`,
        customerPhone: fc.customerPhone.replace(/\s/g, ''),
        agentPhone: null,
        intent: fc.messages[0]?.intent?.toLowerCase() || null,
        leadScore: fc.leadScore,
        status: fc.status === 'ACTIVE' ? 'active' : fc.status === 'CLOSED' ? 'closed' : fc.status === 'SPAM' ? 'closed' : 'active',
        routedAt: new Date(fc.createdAt),
        closedAt: fc.closedAt ? new Date(fc.closedAt) : null,
        closedReason: fc.status === 'CLOSED' ? 'resolved' : fc.status === 'SPAM' ? 'spam' : null,
      },
    });

    // Create messages for this conversation
    for (const fm of fc.messages) {
      await prisma.nadiaMessage.create({
        data: {
          conversationId: conv.id,
          waMessageId: `wa_${fm.id}`,
          direction: fm.sender === 'CUSTOMER' ? 'inbound' : 'outbound',
          body: fm.content,
          messageType: fm.messageType,
          status: fm.status,
          timestamp: new Date(fm.timestamp),
        },
      });
      msgCount++;
    }
  }
  log('  ✅', `${fakeConversations.length} conversations, ${msgCount} messages created`);

  // ─── 8. ACTIVITIES ────────────────────────────────────────

  log('📊', `Creating ${fakeActivities.length} activities...`);

  // Map activity type to Prisma-compatible type/action
  const activityTypeMap: Record<string, { type: string; action: string }> = {
    deal_closed: { type: 'deal', action: 'status_changed' },
    lead_created: { type: 'lead', action: 'created' },
    stage_change: { type: 'lead', action: 'status_changed' },
    client_created: { type: 'client', action: 'created' },
    deal_cancelled: { type: 'deal', action: 'status_changed' },
    property_added: { type: 'property', action: 'created' },
    agent_added: { type: 'agent', action: 'created' },
    alert: { type: 'system', action: 'alert' },
    call: { type: 'lead', action: 'call' },
    email: { type: 'lead', action: 'email' },
    whatsapp: { type: 'lead', action: 'whatsapp' },
    visit: { type: 'property', action: 'visit' },
    note: { type: 'lead', action: 'note_added' },
  };

  for (const fa of fakeActivities) {
    const mapping = activityTypeMap[fa.type] || { type: 'system', action: 'unknown' };
    const agentIdx = Math.abs(fa.id) % dbAgents.length;

    await prisma.activity.create({
      data: {
        type: mapping.type,
        action: mapping.action,
        description: fa.description,
        userId: dbAgents[agentIdx].id,
        metadata: { icon: fa.icon, originalType: fa.type },
      },
    });
  }
  log('  ✅', `${fakeActivities.length} activities created`);
  return { dbTransactions, commCount, msgCount };
}
