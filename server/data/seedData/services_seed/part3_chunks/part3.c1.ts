// @ts-nocheck
export const SERVICES_SEED_PART_3_CHUNK_1 = [
  {
    "name": "UAE PASS Digital Onboarding",
    "code": "LCS-001",
    "category": "Legal & Compliance Services",
    "tier": "basic",
    "description": "Complete digital identity setup and verification via UAE PASS",
    "shortDescription": "UAE PASS verification",
    "icon": "Fingerprint",
    "departmentCode": "COMP",
    "assistantCode": "VERA",
    "workflow": {
      "stages": [
        {
          "order": 1,
          "name": "Pre-requisites",
          "description": "Document preparation",
          "duration": "1 hour",
          "actions": [
            "Emirates ID check",
            "Mobile verification",
            "Document readiness"
          ]
        },
        {
          "order": 2,
          "name": "Registration",
          "description": "UAE PASS setup",
          "duration": "30 min",
          "actions": [
            "App download",
            "Biometric verification",
            "Account creation"
          ]
        },
        {
          "order": 3,
          "name": "Platform Link",
          "description": "White Caves integration",
          "duration": "15 min",
          "actions": [
            "OAuth connection",
            "Profile sync",
            "Verification complete"
          ]
        }
      ],
      "estimatedDuration": "2-4 hours",
      "sla": "1 hour support"
    },
    "pricing": {
      "type": "fixed",
      "amount": 500,
      "currency": "AED",
      "details": "AED 500 one-time"
    },
    "targetAudience": [
      "all_clients"
    ],
    "metrics": {
      "totalRequests": 2450,
      "completedRequests": 2380,
      "avgCompletionTime": 2,
      "satisfactionScore": 97,
      "revenue": 1190000
    },
    "order": 21
  },
  {
    "name": "RERA/DLD Compliance Package",
    "code": "LCS-002",
    "category": "Legal & Compliance Services",
    "tier": "essential",
    "description": "Full transaction compliance including Form F, Ejari, DLD registration",
    "shortDescription": "Full regulatory compliance",
    "icon": "Shield",
    "departmentCode": "COMP",
    "assistantCode": "LAILA",
    "workflow": {
      "stages": [
        {
          "order": 1,
          "name": "Document Collection",
          "description": "Required documents",
          "duration": "1-2 days",
          "actions": [
            "Identity docs",
            "Property docs",
            "Transaction docs"
          ]
        },
        {
          "order": 2,
          "name": "RERA Processing",
          "description": "Form F and compliance",
          "duration": "2-3 days",
          "actions": [
            "Form F preparation",
            "Broker verification",
            "RERA submission"
          ]
        },
        {
          "order": 3,
          "name": "DLD Registration",
          "description": "Transfer registration",
          "duration": "1-2 days",
          "actions": [
            "Transfer application",
            "Fee payment",
            "Title deed"
          ]
        },
        {
          "order": 4,
          "name": "Ejari",
          "description": "Tenancy registration",
          "duration": "1 day",
          "actions": [
            "Ejari submission",
            "Certificate issuance",
            "Completion"
          ]
        }
      ],
      "estimatedDuration": "5-7 days",
      "sla": "4 hours response"
    },
    "pricing": {
      "type": "fixed",
      "amount": 2500,
      "currency": "AED",
      "details": "AED 2,500 per transaction"
    },
    "targetAudience": [
      "all_transaction_parties"
    ],
    "metrics": {
      "totalRequests": 1890,
      "completedRequests": 1845,
      "avgCompletionTime": 5,
      "satisfactionScore": 95,
      "revenue": 4612500
    },
    "order": 22
  },
  {
    "name": "Contract Review & Negotiation",
    "code": "LCS-003",
    "category": "Legal & Compliance Services",
    "tier": "essential",
    "description": "Legal review of sale/purchase agreements, leases, management contracts",
    "shortDescription": "Contract review services",
    "icon": "FileText",
    "departmentCode": "LEGAL",
    "assistantCode": "EVANGELINE",
    "workflow": {
      "stages": [
        {
          "order": 1,
          "name": "Document Receipt",
          "description": "Contract submission",
          "duration": "Same day",
          "actions": [
            "Contract upload",
            "Scope confirmation",
            "Priority setting"
          ]
        },
        {
          "order": 2,
          "name": "Legal Review",
          "description": "Comprehensive analysis",
          "duration": "2-5 days",
          "actions": [
            "Clause analysis",
            "Risk identification",
            "Recommendation drafting"
          ]
        },
        {
          "order": 3,
          "name": "Client Briefing",
          "description": "Review presentation",
          "duration": "1 hour",
          "actions": [
            "Findings presentation",
            "Q&A",
            "Negotiation strategy"
          ]
        },
        {
          "order": 4,
          "name": "Negotiation Support",
          "description": "Amendment assistance",
          "duration": "As needed",
          "actions": [
            "Amendment drafting",
            "Counter-proposal",
            "Final review"
          ]
        }
      ],
      "estimatedDuration": "3-7 days",
      "sla": "24 hours initial response"
    },
    "pricing": {
      "type": "fixed",
      "amount": 2500,
      "currency": "AED",
      "details": "AED 1,500-5,000 per contract"
    },
    "targetAudience": [
      "all_clients"
    ],
    "metrics": {
      "totalRequests": 568,
      "completedRequests": 542,
      "avgCompletionTime": 4,
      "satisfactionScore": 94,
      "revenue": 1420000
    },
    "order": 23
  }
];
