import type { EnterpriseReport } from '../../types';

export const receivablesPaymentsReports_CHUNK_3: EnterpriseReport[] = [
  {
    id: '3.14.R28',
    key: 'credit-note-details',
    name: 'Credit Note Details',
    categoryKey: 'payments-received',
    categoryName: 'Payments Received',
    createdBy: 'System Generated',
    lastVisited: '16 Aug 2026 11:20 AM',
    schedule: 'Monthly',
    description:
      'Register of all issued tax credit notes with reverse VAT 5% adjustments, cancellation reasons, and approval trail.',
    uaeRelevance:
      'Mandatory UAE FTA VAT compliance record for cancelled deals or adjusted commissions.',
    columns: [
      'Credit Note #',
      'Date',
      'Original Invoice #',
      'Customer Name',
      'Reason',
      'Credit Amount (AED)',
      'VAT Reversal (AED)',
    ],
    mockSummary: { 'Total Credit Notes (YTD)': '4 Notes', 'Total Reversed VAT': 'AED 8,250' },
    sampleRows: [
      {
        'Credit Note #': 'WC-CN-2026-004',
        Date: '14 Jul 2026',
        'Original Invoice #': 'WC-INV-2026-071',
        'Customer Name': 'Skyline Investments',
        Reason: 'Buyer cooling-off cancellation Form F',
        'Credit Amount (AED)': '165,000',
        'VAT Reversal (AED)': '8,250',
      },
    ],
    tags: ['Credit Notes', 'VAT Reversal', 'FTA'],
  },
  {
    id: '3.14.R29',
    key: 'refund-history',
    name: 'Refund History',
    categoryKey: 'payments-received',
    categoryName: 'Payments Received',
    createdBy: 'System Generated',
    lastVisited: '11 Aug 2026 03:45 PM',
    schedule: 'On-Demand',
    description:
      'Security deposit refunds, unearned retainer payouts, and investor reservation fee refunds.',
    uaeRelevance:
      'Enforces strict RERA-compliant escrow deposit returns and tenant vacating sign-offs.',
    columns: [
      'Refund Ref',
      'Refund Date',
      'Recipient',
      'Unit Ref',
      'Original Deposit (AED)',
      'Deductions (AED)',
      'Refunded Net (AED)',
    ],
    mockSummary: { 'Total Refunds (MTD)': 'AED 45,000', 'Deposit Retention Rate': '8.2%' },
    sampleRows: [
      {
        'Refund Ref': 'REF-2026-018',
        'Refund Date': '08 Aug 2026',
        Recipient: 'Alexander Petrov',
        'Unit Ref': 'Marina Gate #1802',
        'Original Deposit (AED)': '20,000',
        'Deductions (AED)': '2,500 (Deep Clean & Paint)',
        'Refunded Net (AED)': '17,500',
      },
    ],
    tags: ['Refunds', 'Deposits', 'Ejari'],
  },
  {
    id: '3.14.R30',
    key: 'recurring-invoice-details',
    name: 'Recurring Invoice Details',
    categoryKey: 'recurring-invoices',
    categoryName: 'Recurring Invoices',
    createdBy: 'System Generated',
    lastVisited: '22 Aug 2026 08:30 AM',
    schedule: 'Weekly',
    description:
      'Automated recurring billing schedules for property management retainers, VIP advisory fees, and corporate tenant leases.',
    uaeRelevance:
      'Ensures predictable Monthly Recurring Revenue (MRR) without manual invoicing delays.',
    columns: [
      'Profile Name',
      'Customer / Landlord',
      'Frequency',
      'Next Run Date',
      'Recurring Amount (AED)',
      'Auto-Charge',
      'Status',
    ],
    mockSummary: { 'Active Recurring Profiles': '28 Profiles', 'MRR Value': 'AED 184,000/Month' },
    sampleRows: [
      {
        'Profile Name': 'Al Mansoori Luxury Portfolio Mgmt',
        'Customer / Landlord': 'Al Mansoori Holdings',
        Frequency: 'Monthly',
        'Next Run Date': '01 Sep 2026',
        'Recurring Amount (AED)': '45,000',
        'Auto-Charge': 'Direct Debit (Wio)',
        Status: 'Active',
      },
      {
        'Profile Name': 'Palm Villa Annual Maintenance Retainer',
        'Customer / Landlord': 'Vance Real Estate',
        Frequency: 'Quarterly',
        'Next Run Date': '01 Oct 2026',
        'Recurring Amount (AED)': '24,000',
        'Auto-Charge': 'Credit Card (Stripe)',
        Status: 'Active',
      },
    ],
    tags: ['Recurring', 'MRR', 'Retainers'],
  }
];
