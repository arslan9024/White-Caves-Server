// @ts-nocheck
export const SERVICES_SEED_PART_1_CHUNK_1 = [
  {
    "code": "WC-SVC-001",
    "name": "Luxury Property Concierge",
    "category": "Property Sales",
    "shortDescription": "White-glove service for properties valued over AED 10M",
    "description": "Exclusive end-to-end service for ultra-high-net-worth clients with properties over AED 10 million",
    "departmentCode": "SALES",
    "targetAudience": [
      "investors",
      "buyers"
    ],
    "pricing": {
      "type": "percentage",
      "percentage": 2,
      "amount": 50000
    },
    "workflow": {
      "estimatedDuration": "120 days",
      "stages": [
        {
          "order": 1,
          "name": "Client Onboarding",
          "duration": "3 days",
          "actions": [
            "Initial meeting",
            "Requirements capture"
          ]
        },
        {
          "order": 2,
          "name": "Requirements Analysis",
          "duration": "5 days",
          "actions": [
            "Property profiling",
            "Budget analysis"
          ]
        },
        {
          "order": 3,
          "name": "Property Shortlist",
          "duration": "14 days",
          "actions": [
            "Market search",
            "Shortlist creation"
          ]
        },
        {
          "order": 4,
          "name": "Private Viewings",
          "duration": "21 days",
          "actions": [
            "Schedule viewings",
            "Property tours"
          ]
        },
        {
          "order": 5,
          "name": "Negotiation",
          "duration": "14 days",
          "actions": [
            "Price negotiation",
            "Terms discussion"
          ]
        },
        {
          "order": 6,
          "name": "Due Diligence",
          "duration": "30 days",
          "actions": [
            "Legal review",
            "Title verification"
          ]
        },
        {
          "order": 7,
          "name": "Contract Execution",
          "duration": "7 days",
          "actions": [
            "SPA signing",
            "Payment coordination"
          ]
        },
        {
          "order": 8,
          "name": "Handover",
          "duration": "14 days",
          "actions": [
            "Keys handover",
            "Documentation"
          ]
        }
      ]
    },
    "requirements": [
      {
        "name": "Emirates ID",
        "mandatory": true
      },
      {
        "name": "Passport",
        "mandatory": true
      },
      {
        "name": "Proof of Funds",
        "mandatory": true
      },
      {
        "name": "Source of Wealth Declaration",
        "mandatory": false
      }
    ],
    "deliverables": [
      {
        "name": "Property Title Deed",
        "format": "Physical/PDF"
      },
      {
        "name": "Completion Certificate",
        "format": "PDF"
      },
      {
        "name": "Handover Documentation",
        "format": "Physical/PDF"
      }
    ],
    "metrics": {
      "totalRequests": 45,
      "completedRequests": 38,
      "avgCompletionTime": 95,
      "satisfactionScore": 98,
      "revenue": 4500000
    },
    "status": "active"
  },
  {
    "code": "WC-SVC-002",
    "name": "Off-Plan Investment Advisory",
    "category": "Property Sales",
    "shortDescription": "Expert guidance for off-plan property investments",
    "description": "Comprehensive advisory service for investors looking to purchase off-plan properties with payment plan optimization",
    "departmentCode": "SALES",
    "targetAudience": [
      "investors",
      "buyers"
    ],
    "pricing": {
      "type": "fixed",
      "amount": 25000
    },
    "workflow": {
      "estimatedDuration": "45 days",
      "stages": [
        {
          "order": 1,
          "name": "Investment Profiling",
          "duration": "2 days",
          "actions": [
            "Risk assessment",
            "Goals analysis"
          ]
        },
        {
          "order": 2,
          "name": "Market Analysis",
          "duration": "5 days",
          "actions": [
            "Trend research",
            "ROI projections"
          ]
        },
        {
          "order": 3,
          "name": "Project Selection",
          "duration": "7 days",
          "actions": [
            "Developer research",
            "Project comparison"
          ]
        },
        {
          "order": 4,
          "name": "Developer Due Diligence",
          "duration": "10 days",
          "actions": [
            "Track record review",
            "Financial check"
          ]
        },
        {
          "order": 5,
          "name": "Payment Plan Negotiation",
          "duration": "7 days",
          "actions": [
            "Terms negotiation",
            "Discount negotiation"
          ]
        },
        {
          "order": 6,
          "name": "Booking & SPA",
          "duration": "14 days",
          "actions": [
            "Booking form",
            "SPA signing"
          ]
        }
      ]
    },
    "requirements": [
      {
        "name": "Emirates ID or Passport",
        "mandatory": true
      },
      {
        "name": "Investment Budget Confirmation",
        "mandatory": true
      }
    ],
    "deliverables": [
      {
        "name": "Investment Report",
        "format": "PDF"
      },
      {
        "name": "SPA Copy",
        "format": "PDF"
      },
      {
        "name": "Payment Schedule",
        "format": "PDF"
      }
    ],
    "metrics": {
      "totalRequests": 180,
      "completedRequests": 165,
      "avgCompletionTime": 42,
      "satisfactionScore": 94,
      "revenue": 4125000
    },
    "status": "active"
  }
];
