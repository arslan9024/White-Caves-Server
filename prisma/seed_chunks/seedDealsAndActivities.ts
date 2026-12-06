/* eslint-disable no-console, @typescript-eslint/no-explicit-any */
import { PrismaClient } from '@prisma/client';

export async function seedDealsAndActivities(prisma: PrismaClient, agents: any[], properties: any[], leads: any[], managingDirector: any) {
  console.log('💰 Creating commissions...');
  const commissions = await Promise.all([
    prisma.commission.create({
      data: {
        amount: 450000,
        percentage: 3,
        status: 'paid',
        type: 'sale',
        notes: 'Arabian Ranches mansion sale commission',
        paidAt: new Date('2026-02-15'),
        agentId: agents[1].id,
        leadId: leads[6].id,
        propertyId: properties[7].id,
      },
    }),
    prisma.commission.create({
      data: {
        amount: 144000,
        percentage: 3,
        status: 'approved',
        type: 'sale',
        notes: 'Dubai Hills townhouse reservation commission',
        agentId: agents[0].id,
        leadId: leads[1].id,
        propertyId: properties[4].id,
      },
    }),
    prisma.commission.create({
      data: {
        amount: 27000,
        percentage: 5,
        status: 'pending',
        type: 'rental',
        notes: 'Marina 1BR leasing commission',
        agentId: agents[3].id,
        propertyId: properties[6].id,
      },
    }),
    prisma.commission.create({
      data: {
        amount: 555000,
        percentage: 3,
        status: 'pending',
        type: 'sale',
        notes: 'Palm penthouse commission (pending sale completion)',
        agentId: agents[0].id,
        leadId: leads[0].id,
        propertyId: properties[0].id,
      },
    }),
    prisma.commission.create({
      data: {
        amount: 16500,
        percentage: 3,
        status: 'paid',
        type: 'sale',
        notes: 'JVC studio sale commission',
        paidAt: new Date('2026-01-20'),
        agentId: agents[3].id,
        propertyId: properties[3].id,
      },
    }),
  ]);

  console.log(`  ✅ ${commissions.length} commissions created`);

  // ─── 5. TRANSACTIONS ───────────────────────────────────────────────────
  console.log('📝 Creating transactions...');
  const transactions = await Promise.all([
    prisma.transaction.create({
      data: {
        type: 'sale',
        status: 'completed',
        amount: 15000000,
        closingDate: new Date('2026-02-10'),
        notes: 'Arabian Ranches mansion — closed successfully',
        propertyId: properties[7].id,
        leadId: leads[6].id,
        agentId: agents[1].id,
      },
    }),
    prisma.transaction.create({
      data: {
        type: 'sale',
        status: 'in_progress',
        amount: 4800000,
        closingDate: new Date('2026-04-15'),
        notes: 'Dubai Hills townhouse — SPA signed, awaiting DLD transfer',
        propertyId: properties[4].id,
        leadId: leads[1].id,
        agentId: agents[0].id,
      },
    }),
    prisma.transaction.create({
      data: {
        type: 'rental',
        status: 'completed',
        amount: 108000,
        closingDate: new Date('2026-01-05'),
        notes: 'Marina 1BR annual lease',
        propertyId: properties[6].id,
        agentId: agents[3].id,
      },
    }),
    prisma.transaction.create({
      data: {
        type: 'sale',
        status: 'pending',
        amount: 18500000,
        notes: 'Palm Jumeirah penthouse — negotiation phase',
        propertyId: properties[0].id,
        leadId: leads[0].id,
        agentId: agents[0].id,
      },
    }),
  ]);

  console.log(`  ✅ ${transactions.length} transactions created`);

  // ─── 6. TENANTS ────────────────────────────────────────────────────────
  console.log('🏢 Creating tenants...');
  const tenants = await Promise.all([
    prisma.tenant.create({
      data: {
        name: 'David Park',
        email: 'tenant@whitecaves.ae',
        phone: '+971508765432',
        nationality: 'South Korean',
        emiratesId: '784-1990-1234567-1',
        status: 'active',
        moveInDate: new Date('2026-01-05'),
        monthlyRent: 9000,
        deposit: 18000,
        notes: 'Quiet tenant, works in DIFC. Pays on time.',
        propertyId: properties[6].id,
      },
    }),
    prisma.tenant.create({
      data: {
        name: 'Anna Kozlova',
        email: 'anna.k@outlook.com',
        phone: '+971507654321',
        nationality: 'Russian',
        status: 'active',
        moveInDate: new Date('2025-09-01'),
        monthlyRent: 5500,
        deposit: 11000,
        notes: 'Student visa. Reviewing lease renewal.',
        propertyId: properties[3].id,
      },
    }),
  ]);

  console.log(`  ✅ ${tenants.length} tenants created`);

  // ─── 7. ACTIVITIES ─────────────────────────────────────────────────────
  console.log('📊 Creating activity log...');
  const activities = await Promise.all([
    prisma.activity.create({
      data: {
        type: 'lead',
        action: 'created',
        description: 'New VIP lead: Sheikh Mohammed Al-Maktoum — Budget AED 50M',
        userId: managingDirector.id,
        leadId: leads[0].id,
      },
    }),
    prisma.activity.create({
      data: {
        type: 'property',
        action: 'created',
        description: 'New listing: Luxury 3BR Penthouse - Palm Jumeirah — AED 18.5M',
        userId: agents[0].id,
      },
    }),
    prisma.activity.create({
      data: {
        type: 'deal',
        action: 'status_changed',
        description: 'Arabian Ranches mansion: in_progress → completed. Amount: AED 15M',
        userId: agents[1].id,
      },
    }),
    prisma.activity.create({
      data: {
        type: 'commission',
        action: 'paid',
        description: 'Commission AED 450,000 paid to Mary Thompson (Arabian Ranches sale)',
        userId: managingDirector.id,
      },
    }),
    prisma.activity.create({
      data: {
        type: 'lead',
        action: 'status_changed',
        description: 'Lead "Alexander Petrov" status: qualified → won',
        userId: agents[1].id,
        leadId: leads[6].id,
        metadata: { oldStatus: 'qualified', newStatus: 'won' },
      },
    }),
    prisma.activity.create({
      data: {
        type: 'lead',
        action: 'call',
        description: 'Phone call with Sarah Williams — discussed Dubai Hills options',
        userId: agents[2].id,
        leadId: leads[1].id,
      },
    }),
    prisma.activity.create({
      data: {
        type: 'client',
        action: 'created',
        description: 'New tenant added: David Park (Dubai Marina)',
        userId: agents[3].id,
      },
    }),
    prisma.activity.create({
      data: {
        type: 'property',
        action: 'status_changed',
        description: 'Property "6BR Mansion - Arabian Ranches": available → sold',
        userId: agents[1].id,
      },
    }),
    prisma.activity.create({
      data: {
        type: 'system',
        action: 'login',
        description: 'Ahmad Al-Rashid logged in',
        userId: managingDirector.id,
      },
    }),
    prisma.activity.create({
      data: {
        type: 'lead',
        action: 'email',
        description: 'Email sent to Li Wei Chen — investment portfolio proposal',
        userId: agents[0].id,
        leadId: leads[2].id,
      },
    }),

    // Phase 2 portal demo data (Activity workaround for payment + maintenance timeline)
    prisma.activity.create({
      data: {
        type: 'client',
        action: 'payment_due',
        description: 'Rent payment due: David Park — AED 9,000 for May 2026',
        userId: managingDirector.id,
        metadata: {
          property: '1BR Apartment - Dubai Marina',
          dueDate: '2026-05-01',
          amount: 9000,
          currency: 'AED',
          status: 'pending',
        },
      },
    }),
    prisma.activity.create({
      data: {
        type: 'client',
        action: 'payment_received',
        description: 'Rent payment received: David Park — AED 9,000 for April 2026',
        userId: managingDirector.id,
        metadata: {
          property: '1BR Apartment - Dubai Marina',
          paidDate: '2026-04-02',
          amount: 9000,
          currency: 'AED',
          status: 'paid',
        },
      },
    }),
    prisma.activity.create({
      data: {
        type: 'client',
        action: 'payment_overdue',
        description: 'Rent payment overdue: Anna Kozlova — AED 5,500 for March 2026',
        userId: managingDirector.id,
        metadata: {
          property: 'Studio Apartment - JVC',
          dueDate: '2026-03-01',
          amount: 5500,
          currency: 'AED',
          status: 'overdue',
        },
      },
    }),
    prisma.activity.create({
      data: {
        type: 'client',
        action: 'maintenance_requested',
        description: 'Maintenance request opened: AC cooling issue in Dubai Marina unit',
        userId: agents[3].id,
        metadata: {
          tenant: 'David Park',
          property: '1BR Apartment - Dubai Marina',
          priority: 'high',
          status: 'open',
        },
      },
    }),
    prisma.activity.create({
      data: {
        type: 'client',
        action: 'maintenance_requested',
        description: 'Maintenance request opened: Bathroom leak in JVC studio',
        userId: agents[3].id,
        metadata: {
          tenant: 'Anna Kozlova',
          property: 'Studio Apartment - JVC',
          priority: 'normal',
          status: 'in_progress',
        },
      },
    }),
  ]);

  console.log(`  ✅ ${activities.length} activities created`);
  return { commissions, transactions, tenants, activities };
}
