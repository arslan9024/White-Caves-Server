export interface EmployeeSeedRecord {
  employeeId: string;
  name: string;
  email: string;
  departmentCode: string;
  jobTitle: string;
  level: string;
  reportsTo: string | null;
  responsibilities: string[];
  contact: { phone: string; extension: string };
  employment: { type: string; status: string; hireDate: Date; costCenter: string };
  aiAssistant?: string;
  salary: { grade: string; currency: string };
  photo: string;
  order: number;
}

export const EMPLOYEES_SEED: EmployeeSeedRecord[] = [
  {
    employeeId: 'WC-EMP-001',
    name: 'Arslan Malik',
    email: 'arslan@whitecaves.ae',
    departmentCode: 'EXEC',
    jobTitle: 'CEO & Founder',
    level: 'C-Suite',
    reportsTo: null,
    responsibilities: ['Define company vision', 'Strategic decision making', 'Investor relations', 'Executive oversight'],
    contact: { phone: '+971501112233', extension: '101' },
    employment: { type: 'full-time', status: 'active', hireDate: new Date('2020-01-01'), costCenter: 'CC-EXEC-01' },
    aiAssistant: 'ZOE',
    salary: { grade: 'E1', currency: 'AED' },
    photo: '/avatars/arslan.jpg',
    order: 1
  },
  {
    employeeId: 'WC-EMP-002',
    name: 'Fatima Al Hashimi',
    email: 'fatima@whitecaves.ae',
    departmentCode: 'EXEC',
    jobTitle: 'Chief Operations Officer',
    level: 'C-Suite',
    reportsTo: 'WC-EMP-001',
    responsibilities: ['Operational excellence', 'Process optimization', 'Resource allocation', 'Team coordination'],
    contact: { phone: '+971502223344', extension: '102' },
    employment: { type: 'full-time', status: 'active', hireDate: new Date('2020-03-15'), costCenter: 'CC-EXEC-02' },
    aiAssistant: 'ZOE',
    salary: { grade: 'E2', currency: 'AED' },
    photo: '/avatars/fatima.jpg',
    order: 2
  },
  {
    employeeId: 'WC-EMP-003',
    name: 'Ahmed Al Maktoum',
    email: 'ahmed@whitecaves.ae',
    departmentCode: 'EXEC',
    jobTitle: 'Chief Financial Officer',
    level: 'C-Suite',
    reportsTo: 'WC-EMP-001',
    responsibilities: ['Financial strategy', 'Budget oversight', 'Investment planning', 'Regulatory compliance'],
    contact: { phone: '+971503334455', extension: '103' },
    employment: { type: 'full-time', status: 'active', hireDate: new Date('2020-02-01'), costCenter: 'CC-EXEC-03' },
    aiAssistant: 'THEODORA',
    salary: { grade: 'E2', currency: 'AED' },
    photo: '/avatars/ahmed.jpg',
    order: 3
  },
  {
    employeeId: 'WC-EMP-004',
    name: 'Mariam Al Suwaidi',
    email: 'mariam@whitecaves.ae',
    departmentCode: 'EXEC',
    jobTitle: 'Chief Technology Officer',
    level: 'C-Suite',
    reportsTo: 'WC-EMP-001',
    responsibilities: ['Technology strategy', 'AI governance', 'Platform development', 'System security'],
    contact: { phone: '+971504445566', extension: '104' },
    employment: { type: 'full-time', status: 'active', hireDate: new Date('2020-04-01'), costCenter: 'CC-EXEC-04' },
    aiAssistant: 'AURORA',
    salary: { grade: 'E2', currency: 'AED' },
    photo: '/avatars/mariam.jpg',
    order: 4
  },
  {
    employeeId: 'WC-EMP-005',
    name: 'Omar Siddiqui',
    email: 'omar@whitecaves.ae',
    departmentCode: 'OPS',
    jobTitle: 'Director of Operations',
    level: 'Director',
    reportsTo: 'WC-EMP-002',
    responsibilities: ['Property management', 'Inventory oversight', 'Vendor management', 'Operations KPIs'],
    contact: { phone: '+971505556677', extension: '201' },
    employment: { type: 'full-time', status: 'active', hireDate: new Date('2020-06-01'), costCenter: 'CC-OPS-01' },
    aiAssistant: 'MARY',
    salary: { grade: 'D1', currency: 'AED' },
    photo: '/avatars/omar.jpg',
    order: 5
  },
  {
    employeeId: 'WC-EMP-006',
    name: 'Sara Al Ketbi',
    email: 'sara@whitecaves.ae',
    departmentCode: 'OPS',
    jobTitle: 'Senior Property Manager',
    level: 'Senior',
    reportsTo: 'WC-EMP-005',
    responsibilities: ['Property listings', 'Owner relations', 'Lease management', 'Tenant coordination'],
    contact: { phone: '+971506667788', extension: '202' },
    employment: { type: 'full-time', status: 'active', hireDate: new Date('2021-01-15'), costCenter: 'CC-OPS-02' },
    aiAssistant: 'DAISY',
    salary: { grade: 'S1', currency: 'AED' },
    photo: '/avatars/sara.jpg',
    order: 6
  },
  {
    employeeId: 'WC-EMP-007',
    name: 'Khalid Al Mansoori',
    email: 'khalid@whitecaves.ae',
    departmentCode: 'COMM',
    jobTitle: 'Director of Communications',
    level: 'Director',
    reportsTo: 'WC-EMP-002',
    responsibilities: ['Customer support', 'WhatsApp operations', 'Chatbot management', 'Communication strategy'],
    contact: { phone: '+971507778899', extension: '301' },
    employment: { type: 'full-time', status: 'active', hireDate: new Date('2021-03-01'), costCenter: 'CC-COMM-01' },
    aiAssistant: 'LINDA',
    salary: { grade: 'D1', currency: 'AED' },
    photo: '/avatars/khalid.jpg',
    order: 7
  },
  {
    employeeId: 'WC-EMP-008',
    name: 'Rashid Al Futtaim',
    email: 'rashid@whitecaves.ae',
    departmentCode: 'SALES',
    jobTitle: 'Director of Sales',
    level: 'Director',
    reportsTo: 'WC-EMP-001',
    responsibilities: ['Sales strategy', 'Revenue targets', 'Team leadership', 'Client relationships'],
    contact: { phone: '+971508889900', extension: '401' },
    employment: { type: 'full-time', status: 'active', hireDate: new Date('2020-05-01'), costCenter: 'CC-SALES-01' },
    aiAssistant: 'SOPHIA',
    salary: { grade: 'D1', currency: 'AED' },
    photo: '/avatars/rashid.jpg',
    order: 8
  },
  {
    employeeId: 'WC-EMP-009',
    name: 'Hana Al Zaabi',
    email: 'hana@whitecaves.ae',
    departmentCode: 'FIN',
    jobTitle: 'Director of Finance',
    level: 'Director',
    reportsTo: 'WC-EMP-003',
    responsibilities: ['Accounting', 'Invoice management', 'Payment processing', 'Financial reporting'],
    contact: { phone: '+971509990011', extension: '501' },
    employment: { type: 'full-time', status: 'active', hireDate: new Date('2020-07-01'), costCenter: 'CC-FIN-01' },
    aiAssistant: 'THEODORA',
    salary: { grade: 'D1', currency: 'AED' },
    photo: '/avatars/hana.jpg',
    order: 9
  },
  {
    employeeId: 'WC-EMP-010',
    name: 'Layla Al Suwaidi',
    email: 'layla@whitecaves.ae',
    departmentCode: 'MKT',
    jobTitle: 'Director of Marketing',
    level: 'Director',
    reportsTo: 'WC-EMP-001',
    responsibilities: ['Brand management', 'Marketing campaigns', 'Portal listings', 'Content strategy'],
    contact: { phone: '+971510001122', extension: '601' },
    employment: { type: 'full-time', status: 'active', hireDate: new Date('2021-02-01'), costCenter: 'CC-MKT-01' },
    aiAssistant: 'OLIVIA',
    salary: { grade: 'D1', currency: 'AED' },
    photo: '/avatars/layla.jpg',
    order: 10
  }
];

const departmentStaff = {
  OPS: [
    { name: 'Mohammad Al Thani', title: 'Property Coordinator', level: 'Mid' },
    { name: 'Aisha Al Ameri', title: 'Lease Administrator', level: 'Mid' },
    { name: 'Yusuf Ibrahim', title: 'Maintenance Coordinator', level: 'Mid' },
    { name: 'Noura Al Shamsi', title: 'Property Inspector', level: 'Mid' },
    { name: 'Hassan Al Qasimi', title: 'Data Entry Specialist', level: 'Junior' },
    { name: 'Maryam Al Khoori', title: 'Inventory Analyst', level: 'Mid' },
    { name: 'Ali Al Mazrouei', title: 'Facility Coordinator', level: 'Mid' },
    { name: 'Fatima Al Dhaheri', title: 'Tenant Relations', level: 'Mid' },
    { name: 'Abdullah Al Nuaimi', title: 'Property Photographer', level: 'Junior' },
    { name: 'Shamsa Al Falasi', title: 'Operations Assistant', level: 'Junior' },
    { name: 'Saeed Al Muhairi', title: 'Quality Inspector', level: 'Mid' },
    { name: 'Reem Al Kaabi', title: 'Listing Coordinator', level: 'Mid' }
  ],
  SALES: [
    { name: 'Mohammed Al Habtoor', title: 'Senior Sales Agent', level: 'Senior' },
    { name: 'Salma Al Rostamani', title: 'Senior Sales Agent', level: 'Senior' },
    { name: 'Hamad Al Ghurair', title: 'Sales Agent', level: 'Mid' },
    { name: 'Dana Al Banna', title: 'Sales Agent', level: 'Mid' },
    { name: 'Faisal Al Tayer', title: 'Sales Agent', level: 'Mid' },
    { name: 'Lubna Al Serkal', title: 'Sales Agent', level: 'Mid' },
    { name: 'Waleed Al Mheiri', title: 'Junior Sales Agent', level: 'Junior' },
    { name: 'Hessa Al Jaber', title: 'Junior Sales Agent', level: 'Junior' },
    { name: 'Nasser Al Shamlan', title: 'Lead Specialist', level: 'Mid' },
    { name: 'Maitha Al Qubaisi', title: 'Lead Specialist', level: 'Mid' },
    { name: 'Tariq Al Hameli', title: 'VIP Relationship Manager', level: 'Senior' },
    { name: 'Asma Al Sulaimi', title: 'Sales Coordinator', level: 'Junior' },
    { name: 'Rashid Al Maktoum Jr', title: 'Sales Analyst', level: 'Mid' },
    { name: 'Shaikha Al Nahyan', title: 'Sales Support', level: 'Junior' },
    { name: 'Sultan Al Qasimi', title: 'Off-Plan Specialist', level: 'Senior' }
  ],
  COMM: [
    { name: 'Amna Al Zaabi', title: 'WhatsApp Agent Lead', level: 'Senior' },
    { name: 'Mansoor Al Ketbi', title: 'WhatsApp Agent', level: 'Mid' },
    { name: 'Fatima Al Bloushi', title: 'WhatsApp Agent', level: 'Mid' },
    { name: 'Zayed Al Falasi', title: 'WhatsApp Agent', level: 'Mid' },
    { name: 'Mariam Al Ahbabi', title: 'Customer Support Lead', level: 'Senior' },
    { name: 'Khaled Al Suwaidi', title: 'Customer Support', level: 'Mid' },
    { name: 'Nouf Al Mehairi', title: 'Customer Support', level: 'Mid' },
    { name: 'Ahmed Al Darmaki', title: 'Chatbot Specialist', level: 'Mid' },
    { name: 'Salama Al Mansoori', title: 'Communications Coordinator', level: 'Mid' },
    { name: 'Rashed Al Mualla', title: 'Social Media Manager', level: 'Mid' }
  ],
  FIN: [
    { name: 'Moza Al Shamsi', title: 'Senior Accountant', level: 'Senior' },
    { name: 'Abdulrahman Al Qamzi', title: 'Accounts Payable', level: 'Mid' },
    { name: 'Alia Al Mazrouei', title: 'Accounts Receivable', level: 'Mid' },
    { name: 'Hamdan Al Kaabi', title: 'Financial Analyst', level: 'Mid' },
    { name: 'Shamsa Al Nuaimi', title: 'Commission Processor', level: 'Mid' },
    { name: 'Saif Al Falahi', title: 'Payment Coordinator', level: 'Mid' },
    { name: 'Rawdha Al Merri', title: 'Invoice Specialist', level: 'Mid' },
    { name: 'Majed Al Sulaiti', title: 'Escrow Manager', level: 'Senior' },
    { name: 'Latifa Al Hashemi', title: 'Treasury Assistant', level: 'Junior' },
    { name: 'Omar Al Balooshi', title: 'Financial Controller', level: 'Senior' }
  ],
  MKT: [
    { name: 'Sheikha Al Maktoum', title: 'Senior Marketing Manager', level: 'Senior' },
    { name: 'Jassim Al Zarooni', title: 'Digital Marketing Lead', level: 'Senior' },
    { name: 'Mouza Al Marri', title: 'Content Creator', level: 'Mid' },
    { name: 'Hamza Al Neyadi', title: 'Graphic Designer', level: 'Mid' },
    { name: 'Sara Al Blooshi', title: 'Social Media Specialist', level: 'Mid' },
    { name: 'Rashid Al Dhaheri', title: 'SEO Specialist', level: 'Mid' },
    { name: 'Alanoud Al Kaabi', title: 'Portal Manager', level: 'Mid' },
    { name: 'Nawaf Al Ghandi', title: 'Campaign Analyst', level: 'Mid' },
    { name: 'Hind Al Shamsi', title: 'Brand Coordinator', level: 'Junior' },
    { name: 'Fahad Al Sulaiti', title: 'Video Producer', level: 'Mid' }
  ],
  COMP: [
    { name: 'Nadia Ibrahim', title: 'Director of Compliance', level: 'Director' },
    { name: 'Salem Al Qasimi', title: 'Senior Compliance Officer', level: 'Senior' },
    { name: 'Afra Al Shamsi', title: 'KYC Analyst', level: 'Mid' },
    { name: 'Thani Al Mazrouei', title: 'AML Specialist', level: 'Mid' },
    { name: 'Muna Al Zaabi', title: 'Document Verification', level: 'Mid' },
    { name: 'Ibrahim Al Ketbi', title: 'Audit Coordinator', level: 'Mid' },
    { name: 'Amira Al Bloushi', title: 'RERA Compliance', level: 'Mid' },
    { name: 'Fares Al Suwaidi', title: 'Risk Analyst', level: 'Mid' }
  ],
  TECH: [
    { name: 'Tariq Al Qasimi', title: 'Director of Technology', level: 'Director' },
    { name: 'Saeed Al Hashimi', title: 'Senior Developer', level: 'Senior' },
    { name: 'Noora Al Mansoori', title: 'Full Stack Developer', level: 'Mid' },
    { name: 'Khalifa Al Dhaheri', title: 'Backend Developer', level: 'Mid' },
    { name: 'Mahra Al Mehairi', title: 'Frontend Developer', level: 'Mid' },
    { name: 'Rashid Al Nuaimi', title: 'DevOps Engineer', level: 'Mid' },
    { name: 'Hessa Al Falasi', title: 'QA Engineer', level: 'Mid' },
    { name: 'Sultan Al Kaabi', title: 'AI/ML Engineer', level: 'Senior' },
    { name: 'Shamma Al Qubaisi', title: 'Database Admin', level: 'Mid' },
    { name: 'Humaid Al Shamsi', title: 'Security Engineer', level: 'Mid' },
    { name: 'Mariam Al Rostamani', title: 'Systems Analyst', level: 'Mid' },
    { name: 'Ahmed Al Tayer', title: 'IT Support Lead', level: 'Senior' }
  ],
  INTEL: [
    { name: 'Yusuf Al Ghurair', title: 'Director of Intelligence', level: 'Director' },
    { name: 'Fatma Al Serkal', title: 'Senior Market Analyst', level: 'Senior' },
    { name: 'Hamad Al Mheiri', title: 'Data Scientist', level: 'Mid' },
    { name: 'Dana Al Hameli', title: 'Research Analyst', level: 'Mid' },
    { name: 'Nasser Al Jaber', title: 'Off-Plan Analyst', level: 'Mid' },
    { name: 'Maitha Al Sulaimi', title: 'Market Intelligence', level: 'Mid' },
    { name: 'Waleed Al Nahyan', title: 'Competitor Analyst', level: 'Mid' },
    { name: 'Asma Al Maktoum', title: 'Business Intelligence', level: 'Mid' }
  ],
  LEGAL: [
    { name: 'Aisha Al Ketbi', title: 'Director of Legal', level: 'Director' },
    { name: 'Majid Al Rostamani', title: 'Senior Legal Counsel', level: 'Senior' },
    { name: 'Hana Al Ghurair', title: 'Contract Specialist', level: 'Mid' },
    { name: 'Salem Al Serkal', title: 'Legal Analyst', level: 'Mid' },
    { name: 'Maryam Al Mheiri', title: 'Paralegal', level: 'Mid' },
    { name: 'Rashid Al Hameli', title: 'Ejari Coordinator', level: 'Mid' },
    { name: 'Fatima Al Jaber', title: 'Document Processor', level: 'Junior' },
    { name: 'Abdullah Al Sulaimi', title: 'Legal Assistant', level: 'Junior' }
  ]
};

let empCounter = 11;
Object.entries(departmentStaff).forEach(([deptCode, staff]: any) => {
  staff.forEach((person: any) => {
    EMPLOYEES_SEED.push({
      employeeId: `WC-EMP-${String(empCounter).padStart(3, '0')}`,
      name: person.name,
      email: `${person.name.toLowerCase().replace(/\s+/g, '.').replace(/'/g, '')}@whitecaves.ae`,
      departmentCode: deptCode,
      jobTitle: person.title,
      level: person.level,
      reportsTo: EMPLOYEES_SEED.find((e: any) => e.departmentCode === deptCode && e.level === 'Director')?.employeeId || null,
      responsibilities: [`${person.title} responsibilities`],
      contact: { phone: `+9715${String(Math.floor(Math.random() * 90000000) + 10000000)}`, extension: String(empCounter + 100) },
      employment: { type: 'full-time', status: 'active', hireDate: new Date(2021, Math.floor(Math.random() * 12), Math.floor(Math.random() * 28) + 1), costCenter: `CC-${deptCode}-${String(empCounter).padStart(2, '0')}` },
      salary: { grade: person.level === 'Senior' ? 'S1' : person.level === 'Mid' ? 'M1' : 'J1', currency: 'AED' },
      photo: `/avatars/default.jpg`,
      order: empCounter
    });
    empCounter++;
  });
});

export default EMPLOYEES_SEED;
