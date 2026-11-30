// @ts-nocheck
export const SERVICES_SEED_PART_1_CHUNK_3 = [
  {
    "name": "Long-Term Premium Rentals",
    "code": "PLS-002",
    "category": "Premium Leasing Services",
    "tier": "essential",
    "description": "1-3 year leases with comprehensive property management and tenant support",
    "shortDescription": "Premium long-term leasing",
    "icon": "Key",
    "departmentCode": "OPS",
    "assistantCode": "DAISY",
    "workflow": {
      "stages": [
        {
          "order": 1,
          "name": "Inquiry",
          "description": "Requirements gathering",
          "duration": "Same day",
          "actions": [
            "Requirements",
            "Budget",
            "Timeline"
          ]
        },
        {
          "order": 2,
          "name": "Viewings",
          "description": "Property tours",
          "duration": "3-7 days",
          "actions": [
            "Scheduled tours",
            "Neighborhood orientation",
            "Q&A"
          ]
        },
        {
          "order": 3,
          "name": "Application",
          "description": "Tenant vetting",
          "duration": "2-3 days",
          "actions": [
            "Background check",
            "References",
            "Income verification"
          ]
        },
        {
          "order": 4,
          "name": "Lease Signing",
          "description": "Contract execution",
          "duration": "1-2 days",
          "actions": [
            "Lease drafting",
            "Review",
            "Signing"
          ]
        },
        {
          "order": 5,
          "name": "Ejari & Handover",
          "description": "Registration and move-in",
          "duration": "2-3 days",
          "actions": [
            "DLD registration",
            "Inventory",
            "Key handover"
          ]
        }
      ],
      "estimatedDuration": "10-20 days",
      "sla": "4 hours response"
    },
    "pricing": {
      "type": "percentage",
      "percentage": 5,
      "details": "5% of annual rent (landlord paid)"
    },
    "targetAudience": [
      "expat_families",
      "corporate_assignees"
    ],
    "metrics": {
      "totalRequests": 856,
      "completedRequests": 742,
      "avgCompletionTime": 12,
      "satisfactionScore": 92,
      "revenue": 5800000
    },
    "order": 7
  },
  {
    "name": "Corporate Housing Solutions",
    "code": "PLS-003",
    "category": "Premium Leasing Services",
    "tier": "corporate",
    "description": "Tailored housing packages for corporate relocations (5+ employees)",
    "shortDescription": "Corporate relocation housing",
    "icon": "Building",
    "departmentCode": "OPS",
    "assistantCode": "DAISY",
    "workflow": {
      "stages": [
        {
          "order": 1,
          "name": "Corporate Assessment",
          "description": "Company needs analysis",
          "duration": "2-3 days",
          "actions": [
            "Employee count",
            "Budget allocation",
            "Location requirements"
          ]
        },
        {
          "order": 2,
          "name": "Portfolio Proposal",
          "description": "Housing options",
          "duration": "3-5 days",
          "actions": [
            "Inventory matching",
            "Rate negotiation",
            "Bulk pricing"
          ]
        },
        {
          "order": 3,
          "name": "Master Agreement",
          "description": "Corporate contract",
          "duration": "3-7 days",
          "actions": [
            "Terms negotiation",
            "Legal review",
            "Contract signing"
          ]
        },
        {
          "order": 4,
          "name": "Implementation",
          "description": "Housing rollout",
          "duration": "Ongoing",
          "actions": [
            "Individual placements",
            "Move coordination",
            "Ongoing support"
          ]
        }
      ],
      "estimatedDuration": "14-30 days setup",
      "sla": "2 hours response"
    },
    "pricing": {
      "type": "percentage",
      "percentage": 6,
      "details": "6% + corporate account fee"
    },
    "targetAudience": [
      "multinationals",
      "government_entities"
    ],
    "metrics": {
      "totalRequests": 48,
      "completedRequests": 42,
      "avgCompletionTime": 25,
      "satisfactionScore": 96,
      "revenue": 3500000
    },
    "order": 8
  },
  {
    "name": "Vacation Home Management",
    "code": "PLS-004",
    "category": "Premium Leasing Services",
    "tier": "premium",
    "description": "Turnkey management of luxury vacation properties with rental optimization",
    "shortDescription": "Vacation rental management",
    "icon": "Sun",
    "departmentCode": "OPS",
    "assistantCode": "SENTINEL",
    "workflow": {
      "stages": [
        {
          "order": 1,
          "name": "Property Assessment",
          "description": "Vacation potential evaluation",
          "duration": "2-3 days",
          "actions": [
            "Property inspection",
            "Market analysis",
            "Rate optimization"
          ]
        },
        {
          "order": 2,
          "name": "Platform Setup",
          "description": "Multi-platform listing",
          "duration": "5-7 days",
          "actions": [
            "Photography",
            "Listing creation",
            "Calendar sync"
          ]
        },
        {
          "order": 3,
          "name": "Ongoing Management",
          "description": "Full-service operation",
          "duration": "Continuous",
          "actions": [
            "Guest communication",
            "Check-in/out",
            "Cleaning coordination"
          ]
        }
      ],
      "estimatedDuration": "Ongoing service",
      "sla": "1 hour for urgent issues"
    },
    "pricing": {
      "type": "percentage",
      "percentage": 25,
      "details": "20-30% of rental income"
    },
    "targetAudience": [
      "absentee_owners",
      "international_investors"
    ],
    "metrics": {
      "totalRequests": 124,
      "completedRequests": 112,
      "avgCompletionTime": 7,
      "satisfactionScore": 91,
      "revenue": 2800000
    },
    "order": 9
  }
];
