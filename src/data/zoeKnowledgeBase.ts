// @ts-nocheck
export * from './zoeKnowledgeBase_chunks/companyAndDepts.js';
export * from './zoeKnowledgeBase_chunks/servicesList.js';

export const SERVICE_FLOWS = {
  FLOW_RESIDENTIAL_SALES: {
    id: 'FLOW_RESIDENTIAL_SALES',
    name: 'Residential Sales Journey',
    steps: [
      { step: 1, title: 'Initial Client Consultation', description: 'Understanding client needs, budget, and preferences', duration: '1-2 hours', responsible: 'Sales Agent' },
      { step: 2, title: 'Needs Assessment & Budget Finalization', description: 'Detailed requirement gathering and financial qualification', duration: '1-3 days', responsible: 'Sales Agent' },
      { step: 3, title: 'Property Shortlisting & Viewing', description: 'Curating properties and scheduling virtual/physical viewings', duration: '1-2 weeks', responsible: 'Sales Agent' },
      { step: 4, title: 'Offer Submission & Price Negotiation', description: 'Preparing and submitting offers, negotiating terms', duration: '2-5 days', responsible: 'Sales Agent + Team Lead' },
      { step: 5, title: 'MOU Signing', description: 'Memorandum of Understanding preparation and signing', duration: '1-2 days', responsible: 'Legal Team' },
      { step: 6, title: 'Due Diligence & Title Deed Verification', description: 'Property verification and legal checks', duration: '3-7 days', responsible: 'Legal Team' },
      { step: 7, title: 'Sales Agreement Preparation & Signing', description: 'Final contract preparation and execution', duration: '2-3 days', responsible: 'Legal Team' },
      { step: 8, title: 'DLD Transaction Processing', description: 'Transfer at Dubai Land Department', duration: '1-2 days', responsible: 'Operations Team' },
      { step: 9, title: 'Key Handover & Post-Sale Service', description: 'Property handover and aftercare initiation', duration: '1 day', responsible: 'Sales Agent' }
    ]
  },
  FLOW_PROPERTY_MANAGEMENT: {
    id: 'FLOW_PROPERTY_MANAGEMENT',
    name: 'Property Management Journey',
    steps: [
      { step: 1, title: 'Owner Onboarding & Agreement Signing', description: 'Initial meeting, service explanation, contract signing', duration: '1-2 days', responsible: 'Client Relations' },
      { step: 2, title: 'Property Valuation & Rental Assessment', description: 'Market analysis and rental price determination', duration: '2-3 days', responsible: 'Valuation Team' },
      { step: 3, title: 'Marketing & Tenant Screening', description: 'Property listing and qualified tenant search', duration: '1-4 weeks', responsible: 'Marketing + Tenant Management' },
      { step: 4, title: 'Lease Agreement & Ejari Registration', description: 'Contract preparation and official registration', duration: '2-3 days', responsible: 'Legal Team' },
      { step: 5, title: 'Security Deposit Collection & Handover', description: 'Deposit handling and property handover to tenant', duration: '1 day', responsible: 'Operations' },
      { step: 6, title: 'Monthly Rent Collection & Owner Disbursement', description: 'Ongoing rent collection and payment to owner', duration: 'Monthly', responsible: 'Finance Team' },
      { step: 7, title: 'Maintenance Request Management', description: 'Handling and coordinating all maintenance issues', duration: 'Ongoing', responsible: 'Operations' },
      { step: 8, title: 'Quarterly Property Inspection', description: 'Regular property condition assessments', duration: 'Quarterly', responsible: 'Operations' },
      { step: 9, title: 'Annual Contract Renewal/Exit Process', description: 'Lease renewal negotiations or move-out handling', duration: '2-4 weeks', responsible: 'Client Relations' }
    ]
  },
  FLOW_INVESTMENT_CONSULTATION: {
    id: 'FLOW_INVESTMENT_CONSULTATION',
    name: 'Investment Consultation Journey',
    steps: [
      { step: 1, title: 'Investor Profile & Risk Assessment', description: 'Understanding investment goals and risk tolerance', duration: '1-2 meetings', responsible: 'Executive Team' },
      { step: 2, title: 'Market Opportunity Analysis', description: 'Deep dive into current market conditions and opportunities', duration: '1 week', responsible: 'Research Team' },
      { step: 3, title: 'Portfolio Strategy Development', description: 'Creating customized investment strategy', duration: '1-2 weeks', responsible: 'Executive Team' },
      { step: 4, title: 'Property Sourcing & Financial Modeling', description: 'Identifying properties and projecting returns', duration: '2-4 weeks', responsible: 'Sales + Finance' },
      { step: 5, title: 'Legal & Regulatory Compliance Check', description: 'Ensuring all legal requirements are met', duration: '1 week', responsible: 'Legal Team' },
      { step: 6, title: 'Transaction Execution Support', description: 'Facilitating property acquisition', duration: '2-4 weeks', responsible: 'Sales Team' },
      { step: 7, title: 'Post-Investment Performance Monitoring', description: 'Ongoing portfolio tracking and reporting', duration: 'Ongoing', responsible: 'Client Relations' }
    ]
  }
};

export const getServicesByDepartment = (departmentId) => {
  return SERVICES.filter(s => s.responsibleDepartment === departmentId);
};

export const getServicesByCategory = (category) => {
  return SERVICES.filter(s => s.category === category);
};

export const getDepartmentByService = (serviceId) => {
  const service = SERVICES.find(s => s.id === serviceId);
  if (service) {
    return DEPARTMENTS[service.responsibleDepartment];
  }
  return null;
};

export const searchKnowledgeBase = (query) => {
  const lowerQuery = query.toLowerCase();
  const results = {
    departments: [],
    services: [],
    flows: [],
    contacts: []
  };

  Object.values(DEPARTMENTS).forEach(dept => {
    const searchText = `${dept.name} ${dept.purpose} ${dept.headName} ${dept.head}`.toLowerCase();
    if (searchText.includes(lowerQuery)) {
      results.departments.push(dept);
    }
  });

  SERVICES.forEach(service => {
    const searchText = `${service.name} ${service.description} ${service.category}`.toLowerCase();
    if (searchText.includes(lowerQuery)) {
      results.services.push(service);
    }
  });

  Object.values(SERVICE_FLOWS).forEach(flow => {
    const searchText = `${flow.name} ${flow.steps.map(s => s.title).join(' ')}`.toLowerCase();
    if (searchText.includes(lowerQuery)) {
      results.flows.push(flow);
    }
  });

  return results;
};

export default {
  COMPANY_INFO,
  DEPARTMENTS,
  SERVICES,
  SERVICE_FLOWS,
  getServicesByDepartment,
  getServicesByCategory,
  getDepartmentByService,
  searchKnowledgeBase
};

