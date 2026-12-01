// @ts-nocheck
export const services_sales_leasing = {
  sales: [
    {
      id: 'svc-1',
      name: 'Off-Plan Purchase',
      category: 'sales',
      description: 'Purchase new development properties directly from developers with flexible payment plans',
      icon: '🏗️',
      status: 'active',
      avgDuration: '30-60 days',
      avgValue: 'AED 2.5M',
      monthlyVolume: 45,
      workflow: ['research', 'selection', 'booking', 'payment_plan', 'handover'],
      assistants: ['sophia', 'atlas'],
      stages: [
        { id: 'research', name: 'Research', icon: '🔍', duration: '3-5 days', actions: ['Market analysis', 'Developer review', 'Project comparison'] },
        { id: 'selection', name: 'Selection', icon: '🏗️', duration: '5-7 days', actions: ['Unit selection', 'Floor plan review', 'Price negotiation'] },
        { id: 'booking', name: 'Booking', icon: '📝', duration: '1-2 days', actions: ['Reservation form', 'Initial deposit', 'Document collection'] },
        { id: 'payment_plan', name: 'Payment Plan', icon: '💳', duration: '1-3 days', actions: ['Plan selection', 'Payment schedule', 'Contract signing'] },
        { id: 'handover', name: 'Handover', icon: '🔑', duration: 'At completion', actions: ['Inspection', 'Snagging', 'Key collection'] }
      ]
    },
    {
      id: 'svc-2',
      name: 'Secondary Market Sale',
      category: 'sales',
      description: 'Buy or sell existing properties in the secondary market',
      icon: '🏠',
      status: 'active',
      avgDuration: '45-90 days',
      avgValue: 'AED 3.2M',
      monthlyVolume: 32,
      workflow: ['valuation', 'listing', 'marketing', 'viewing', 'negotiation', 'closing'],
      assistants: ['sophia', 'clara'],
      stages: [
        { id: 'valuation', name: 'Valuation', icon: '📊', duration: '2-3 days', actions: ['Property inspection', 'Market comparison', 'Price recommendation'] },
        { id: 'listing', name: 'Listing', icon: '📋', duration: '1-2 days', actions: ['Photo shoot', 'Description writing', 'Portal upload'] },
        { id: 'marketing', name: 'Marketing', icon: '📣', duration: 'Ongoing', actions: ['Portal featuring', 'Social media', 'Email campaigns'] },
        { id: 'viewing', name: 'Viewing', icon: '👁️', duration: 'Per request', actions: ['Schedule viewing', 'Property tour', 'Feedback collection'] },
        { id: 'negotiation', name: 'Negotiation', icon: '🤝', duration: '3-7 days', actions: ['Offer presentation', 'Counter offers', 'Terms agreement'] },
        { id: 'closing', name: 'Closing', icon: '✅', duration: '7-14 days', actions: ['Contract signing', 'DLD transfer', 'Payment processing'] }
      ]
    },
    {
      id: 'svc-3',
      name: 'Property Selling',
      category: 'sales',
      description: 'Full-service property selling with maximum value optimization',
      icon: '📈',
      status: 'active',
      avgDuration: '60-120 days',
      avgValue: 'AED 4.1M',
      monthlyVolume: 28,
      workflow: ['valuation', 'documentation', 'marketing', 'buyer_match', 'negotiation', 'transfer'],
      assistants: ['sophia', 'olivia'],
      stages: [
        { id: 'valuation', name: 'Valuation', icon: '💰', duration: '2-3 days', actions: ['Expert assessment', 'Market analysis', 'Pricing strategy'] },
        { id: 'documentation', name: 'Documentation', icon: '📁', duration: '3-5 days', actions: ['Title deed', 'NOC collection', 'Legal clearance'] },
        { id: 'marketing', name: 'Marketing', icon: '📣', duration: 'Ongoing', actions: ['Professional photos', 'Virtual tour', 'Premium listing'] },
        { id: 'buyer_match', name: 'Buyer Match', icon: '🎯', duration: 'Ongoing', actions: ['Lead qualification', 'Buyer screening', 'Interest matching'] },
        { id: 'negotiation', name: 'Negotiation', icon: '🤝', duration: '5-10 days', actions: ['Offer review', 'Price negotiation', 'Terms finalization'] },
        { id: 'transfer', name: 'Transfer', icon: '🔑', duration: '7-14 days', actions: ['DLD appointment', 'Fund transfer', 'Handover'] }
      ]
    },
    {
      id: 'svc-4',
      name: 'Luxury Property Sales',
      category: 'sales',
      description: 'White-glove service for ultra-luxury properties above AED 10M',
      icon: '👑',
      status: 'active',
      avgDuration: '90-180 days',
      avgValue: 'AED 18M',
      monthlyVolume: 8,
      workflow: ['vip_intro', 'private_viewing', 'custom_terms', 'white_glove_closing'],
      assistants: ['kairos', 'sophia'],
      stages: [
        { id: 'vip_intro', name: 'VIP Introduction', icon: '🎩', duration: '1-3 days', actions: ['Personal consultation', 'Lifestyle assessment', 'Portfolio presentation'] },
        { id: 'private_viewing', name: 'Private Viewing', icon: '🏰', duration: 'By appointment', actions: ['Exclusive access', 'Champagne tour', 'Privacy guaranteed'] },
        { id: 'custom_terms', name: 'Custom Terms', icon: '📜', duration: '7-14 days', actions: ['Bespoke negotiation', 'Special conditions', 'Legal customization'] },
        { id: 'white_glove_closing', name: 'White Glove Closing', icon: '🤵', duration: '14-30 days', actions: ['Concierge service', 'Full coordination', 'VIP handover'] }
      ]
    },
    {
      id: 'svc-5',
      name: 'Investment Advisory',
      category: 'sales',
      description: 'Strategic property investment guidance and portfolio management',
      icon: '📊',
      status: 'active',
      avgDuration: 'Ongoing',
      avgValue: 'AED 5M+',
      monthlyVolume: 15,
      workflow: ['consultation', 'portfolio_analysis', 'roi_modeling', 'recommendation'],
      assistants: ['maven', 'cipher'],
      stages: [
        { id: 'consultation', name: 'Consultation', icon: '💼', duration: '1-2 hours', actions: ['Goals assessment', 'Risk profiling', 'Budget planning'] },
        { id: 'portfolio_analysis', name: 'Portfolio Analysis', icon: '📈', duration: '3-5 days', actions: ['Current holdings', 'Performance review', 'Gap analysis'] },
        { id: 'roi_modeling', name: 'ROI Modeling', icon: '🧮', duration: '2-3 days', actions: ['Yield projections', 'Capital appreciation', 'Scenario analysis'] },
        { id: 'recommendation', name: 'Recommendation', icon: '💡', duration: '1-2 days', actions: ['Property shortlist', 'Investment memo', 'Action plan'] }
      ]
    },
    {
      id: 'svc-6',
      name: 'Developer Partnership',
      category: 'sales',
      description: 'Establish exclusive inventory partnerships with premier developers',
      icon: '🤝',
      status: 'active',
      avgDuration: '30-60 days',
      avgValue: 'Commission based',
      monthlyVolume: 3,
      workflow: ['contact', 'negotiation', 'agreement', 'inventory_access', 'commission_setup'],
      assistants: ['atlas', 'zoe'],
      stages: [
        { id: 'contact', name: 'Contact', icon: '📞', duration: '1-2 weeks', actions: ['Developer outreach', 'Initial meeting', 'Proposal presentation'] },
        { id: 'negotiation', name: 'Negotiation', icon: '🤝', duration: '2-4 weeks', actions: ['Terms discussion', 'Commission rates', 'Exclusivity terms'] },
        { id: 'agreement', name: 'Agreement', icon: '📝', duration: '1 week', actions: ['Contract drafting', 'Legal review', 'Signing'] },
        { id: 'inventory_access', name: 'Inventory Access', icon: '🗄️', duration: '3-5 days', actions: ['System integration', 'Unit allocation', 'Training'] },
        { id: 'commission_setup', name: 'Commission Setup', icon: '💰', duration: '1-2 days', actions: ['Rate configuration', 'Payment terms', 'Reporting setup'] }
      ]
    },
    {
      id: 'svc-7',
      name: 'Property Valuation',
      category: 'sales',
      description: 'Professional property valuation and market analysis',
      icon: '🔍',
      status: 'active',
      avgDuration: '3-5 days',
      avgValue: 'Service fee',
      monthlyVolume: 85,
      workflow: ['inspection', 'market_analysis', 'comparable_study', 'report'],
      assistants: ['cipher', 'mary'],
      stages: [
        { id: 'inspection', name: 'Inspection', icon: '🏠', duration: '1-2 hours', actions: ['Physical assessment', 'Condition rating', 'Photo documentation'] },
        { id: 'market_analysis', name: 'Market Analysis', icon: '📊', duration: '1-2 days', actions: ['Area trends', 'Price movements', 'Demand analysis'] },
        { id: 'comparable_study', name: 'Comparable Study', icon: '⚖️', duration: '1 day', actions: ['Similar properties', 'Recent sales', 'Price adjustments'] },
        { id: 'report', name: 'Report', icon: '📄', duration: '1 day', actions: ['Valuation report', 'Price recommendation', 'Market insights'] }
      ]
    },
    {
      id: 'svc-8',
      name: 'Buyer Consultation',
      category: 'sales',
      description: 'Personalized buyer guidance and property matching',
      icon: '🎯',
      status: 'active',
      avgDuration: '1-2 weeks',
      avgValue: 'Included',
      monthlyVolume: 120,
      workflow: ['needs_analysis', 'budget_planning', 'property_matching', 'shortlist'],
      assistants: ['clara', 'sophia'],
      stages: [
        { id: 'needs_analysis', name: 'Needs Analysis', icon: '📝', duration: '30-60 min', actions: ['Requirements gathering', 'Lifestyle assessment', 'Priority ranking'] },
        { id: 'budget_planning', name: 'Budget Planning', icon: '💵', duration: '1-2 hours', actions: ['Financial review', 'Mortgage options', 'Total cost analysis'] },
        { id: 'property_matching', name: 'Property Matching', icon: '🔎', duration: '2-5 days', actions: ['Database search', 'Criteria matching', 'Option filtering'] },
        { id: 'shortlist', name: 'Shortlist', icon: '📋', duration: '1 day', actions: ['Top recommendations', 'Comparison matrix', 'Viewing schedule'] }
      ]
    }
  ],
  leasing: [
    {
      id: 'svc-9',
      name: 'Residential Rental',
      category: 'leasing',
      description: 'End-to-end residential leasing with Ejari registration',
      icon: '🏠',
      status: 'active',
      avgDuration: '7-14 days',
      avgValue: 'AED 85K/year',
      monthlyVolume: 95,
      workflow: ['inquiry', 'viewing', 'application', 'approval', 'contract', 'ejari', 'handover'],
      assistants: ['daisy', 'vesta'],
      stages: [
        { id: 'inquiry', name: 'Inquiry', icon: '📞', duration: 'Same day', actions: ['Requirements gathering', 'Budget confirmation', 'Availability check'] },
        { id: 'viewing', name: 'Viewing', icon: '👁️', duration: '1-3 days', actions: ['Schedule viewing', 'Property tour', 'Q&A session'] },
        { id: 'application', name: 'Application', icon: '📝', duration: '1 day', actions: ['Application form', 'Document submission', 'Initial checks'] },
        { id: 'approval', name: 'Approval', icon: '✅', duration: '2-3 days', actions: ['Background check', 'Reference verification', 'Landlord approval'] },
        { id: 'contract', name: 'Contract', icon: '📄', duration: '1-2 days', actions: ['Contract drafting', 'Terms review', 'Signing'] },
        { id: 'ejari', name: 'Ejari', icon: '🏛️', duration: '1-2 days', actions: ['DLD submission', 'Registration', 'Certificate issuance'] },
        { id: 'handover', name: 'Handover', icon: '🔑', duration: '1 day', actions: ['Inventory check', 'Key handover', 'Welcome pack'] }
      ]
    },
    {
      id: 'svc-10',
      name: 'Commercial Leasing',
      category: 'leasing',
      description: 'Office, retail, and warehouse leasing for businesses',
      icon: '🏢',
      status: 'active',
      avgDuration: '30-60 days',
      avgValue: 'AED 250K/year',
      monthlyVolume: 18,
      workflow: ['requirements', 'site_visit', 'negotiation', 'fitout', 'lease_signing'],
      assistants: ['daisy', 'laila'],
      stages: [
        { id: 'requirements', name: 'Requirements', icon: '📋', duration: '1-2 days', actions: ['Space needs', 'Location preferences', 'Budget range'] },
        { id: 'site_visit', name: 'Site Visit', icon: '🏢', duration: '3-7 days', actions: ['Property tours', 'Space assessment', 'Infrastructure check'] },
        { id: 'negotiation', name: 'Negotiation', icon: '🤝', duration: '1-2 weeks', actions: ['Rent negotiation', 'Term discussion', 'Incentives'] },
        { id: 'fitout', name: 'Fit-out', icon: '🔨', duration: '2-8 weeks', actions: ['Design approval', 'Construction', 'Handover preparation'] },
        { id: 'lease_signing', name: 'Lease Signing', icon: '✍️', duration: '3-5 days', actions: ['Contract finalization', 'Legal review', 'Execution'] }
      ]
    },
    {
      id: 'svc-11',
      name: 'Tenant Screening',
      category: 'leasing',
      description: 'Comprehensive background and credit verification',
      icon: '🔍',
      status: 'active',
      avgDuration: '2-3 days',
      avgValue: 'Service fee',
      monthlyVolume: 110,
      workflow: ['application', 'background_check', 'income_verify', 'credit_check', 'report'],
      assistants: ['laila', 'daisy'],
      stages: [
        { id: 'application', name: 'Application', icon: '📝', duration: 'Day 1', actions: ['Form submission', 'Document collection', 'Initial review'] },
        { id: 'background_check', name: 'Background Check', icon: '🔎', duration: '1 day', actions: ['Identity verification', 'Reference check', 'History review'] },
        { id: 'income_verify', name: 'Income Verification', icon: '💰', duration: '1 day', actions: ['Employment confirmation', 'Salary verification', 'Bank statements'] },
        { id: 'credit_check', name: 'Credit Check', icon: '📊', duration: '1 day', actions: ['Credit score', 'Payment history', 'Liability review'] },
        { id: 'report', name: 'Report', icon: '📄', duration: 'Day 3', actions: ['Risk assessment', 'Recommendation', 'Landlord report'] }
      ]
    },
    {
      id: 'svc-12',
      name: 'Lease Renewal',
      category: 'leasing',
      description: 'Hassle-free lease renewal with Ejari update',
      icon: '🔄',
      status: 'active',
      avgDuration: '5-10 days',
      avgValue: 'Existing rent',
      monthlyVolume: 42,
      workflow: ['reminder', 'negotiation', 'new_terms', 'signing', 'ejari_update'],
      assistants: ['daisy', 'nina'],
      stages: [
        { id: 'reminder', name: 'Reminder', icon: '🔔', duration: '90 days before', actions: ['Expiry notification', 'Renewal intent', 'Initial discussion'] },
        { id: 'negotiation', name: 'Negotiation', icon: '🤝', duration: '1-2 weeks', actions: ['Rent review', 'Term discussion', 'Condition updates'] },
        { id: 'new_terms', name: 'New Terms', icon: '📝', duration: '2-3 days', actions: ['Term finalization', 'Contract update', 'Approval'] },
        { id: 'signing', name: 'Signing', icon: '✍️', duration: '1 day', actions: ['Contract signing', 'Payment processing', 'Documentation'] },
        { id: 'ejari_update', name: 'Ejari Update', icon: '🏛️', duration: '1-2 days', actions: ['DLD update', 'New certificate', 'Record update'] }
      ]
    },
    {
      id: 'svc-13',
      name: 'Ejari Registration',
      category: 'leasing',
      description: 'Official tenancy contract registration with Dubai Land Department',
      icon: '🏛️',
      status: 'active',
      avgDuration: '1-2 days',
      avgValue: 'AED 220',
      monthlyVolume: 135,
      workflow: ['document_collection', 'dld_portal', 'submission', 'certificate'],
      assistants: ['laila', 'daisy'],
      stages: [
        { id: 'document_collection', name: 'Document Collection', icon: '📁', duration: '1-2 hours', actions: ['Passport copies', 'Visa pages', 'Title deed', 'Contract'] },
        { id: 'dld_portal', name: 'DLD Portal', icon: '💻', duration: '30 min', actions: ['Data entry', 'Document upload', 'Fee payment'] },
        { id: 'submission', name: 'Submission', icon: '📤', duration: '15 min', actions: ['Application submit', 'Confirmation receipt', 'Tracking number'] },
        { id: 'certificate', name: 'Certificate', icon: '📜', duration: '24-48 hours', actions: ['Certificate issuance', 'PDF download', 'Tenant notification'] }
      ]
    },
    {
      id: 'svc-14',
      name: 'Key Handover',
      category: 'leasing',
      description: 'Professional property handover with inventory documentation',
      icon: '🔑',
      status: 'active',
      avgDuration: '2-4 hours',
      avgValue: 'Included',
      monthlyVolume: 85,
      workflow: ['inspection', 'inventory_check', 'keys_transfer', 'welcome_pack'],
      assistants: ['vesta', 'daisy'],
      stages: [
        { id: 'inspection', name: 'Inspection', icon: '🔍', duration: '1 hour', actions: ['Condition check', 'Photo documentation', 'Meter readings'] },
        { id: 'inventory_check', name: 'Inventory Check', icon: '📋', duration: '30 min', actions: ['Furniture list', 'Appliance check', 'Accessory count'] },
        { id: 'keys_transfer', name: 'Keys Transfer', icon: '🔑', duration: '15 min', actions: ['Key handover', 'Access cards', 'Parking fobs'] },
        { id: 'welcome_pack', name: 'Welcome Pack', icon: '🎁', duration: '15 min', actions: ['Building info', 'Emergency contacts', 'Area guide'] }
      ]
    },
    {
      id: 'svc-15',
      name: 'Rent Collection',
      category: 'leasing',
      description: 'Automated rent collection and landlord payouts',
      icon: '💰',
      status: 'active',
      avgDuration: 'Monthly cycle',
      avgValue: 'Portfolio based',
      monthlyVolume: 450,
      workflow: ['invoice', 'reminder', 'collection', 'receipt', 'landlord_payout'],
      assistants: ['theodora', 'daisy'],
      stages: [
        { id: 'invoice', name: 'Invoice', icon: '📧', duration: '7 days before', actions: ['Invoice generation', 'Email dispatch', 'Payment link'] },
        { id: 'reminder', name: 'Reminder', icon: '🔔', duration: '3 days before', actions: ['WhatsApp reminder', 'SMS alert', 'App notification'] },
        { id: 'collection', name: 'Collection', icon: '💳', duration: 'Due date', actions: ['Card payment', 'Bank transfer', 'Cheque deposit'] },
        { id: 'receipt', name: 'Receipt', icon: '🧾', duration: 'Immediate', actions: ['Receipt generation', 'Confirmation email', 'Record update'] },
        { id: 'landlord_payout', name: 'Landlord Payout', icon: '💸', duration: '3-5 days', actions: ['Commission deduction', 'Transfer initiation', 'Statement'] }
      ]
    }
  ],
};
