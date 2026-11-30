// @ts-nocheck
export const SERVICES_SEED_PART_3_CHUNK_3 = [
  {
    "name": "Currency Exchange & Transfer",
    "code": "FS-003",
    "category": "Financial Services",
    "tier": "essential",
    "description": "Competitive FX rates for international property payments",
    "shortDescription": "FX and transfers",
    "icon": "DollarSign",
    "departmentCode": "FIN",
    "assistantCode": "QUINN",
    "workflow": {
      "stages": [
        {
          "order": 1,
          "name": "Rate Quote",
          "description": "FX rate provision",
          "duration": "Real-time",
          "actions": [
            "Rate check",
            "Comparison",
            "Rate lock"
          ]
        },
        {
          "order": 2,
          "name": "Transfer Setup",
          "description": "Transaction preparation",
          "duration": "1-2 hours",
          "actions": [
            "Beneficiary setup",
            "Compliance check",
            "Transfer initiation"
          ]
        },
        {
          "order": 3,
          "name": "Execution",
          "description": "Fund transfer",
          "duration": "1-3 days",
          "actions": [
            "Fund transfer",
            "Confirmation",
            "Receipt"
          ]
        }
      ],
      "estimatedDuration": "1-3 days",
      "sla": "1 hour for quotes"
    },
    "pricing": {
      "type": "spread",
      "percentage": 0.3,
      "details": "0.1-0.5% above interbank rate"
    },
    "targetAudience": [
      "overseas_buyers",
      "overseas_sellers"
    ],
    "metrics": {
      "totalRequests": 892,
      "completedRequests": 875,
      "avgCompletionTime": 1.5,
      "satisfactionScore": 94,
      "revenue": 2680000
    },
    "order": 28
  },
  {
    "name": "Insurance Portfolio",
    "code": "FS-004",
    "category": "Financial Services",
    "tier": "essential",
    "description": "Property, liability, and rental income insurance packages",
    "shortDescription": "Property insurance",
    "icon": "ShieldCheck",
    "departmentCode": "FIN",
    "assistantCode": "THEODORA",
    "workflow": {
      "stages": [
        {
          "order": 1,
          "name": "Risk Assessment",
          "description": "Insurance needs analysis",
          "duration": "1-2 days",
          "actions": [
            "Property valuation",
            "Risk profiling",
            "Coverage needs"
          ]
        },
        {
          "order": 2,
          "name": "Quote Comparison",
          "description": "Insurer matching",
          "duration": "2-3 days",
          "actions": [
            "Multi-insurer quotes",
            "Coverage comparison",
            "Premium analysis"
          ]
        },
        {
          "order": 3,
          "name": "Policy Binding",
          "description": "Insurance activation",
          "duration": "1-2 days",
          "actions": [
            "Policy selection",
            "Documentation",
            "Premium payment"
          ]
        }
      ],
      "estimatedDuration": "5-7 days",
      "sla": "24 hours response"
    },
    "pricing": {
      "type": "commission",
      "percentage": 17.5,
      "details": "15-20% of premium"
    },
    "targetAudience": [
      "property_owners",
      "landlords"
    ],
    "metrics": {
      "totalRequests": 568,
      "completedRequests": 524,
      "avgCompletionTime": 5,
      "satisfactionScore": 91,
      "revenue": 1420000
    },
    "order": 29
  },
  {
    "name": "Escrow Services Management",
    "code": "FS-005",
    "category": "Financial Services",
    "tier": "essential",
    "description": "Secure transaction holding with interest-bearing accounts",
    "shortDescription": "Escrow management",
    "icon": "Lock",
    "departmentCode": "FIN",
    "assistantCode": "QUINN",
    "workflow": {
      "stages": [
        {
          "order": 1,
          "name": "Escrow Setup",
          "description": "Account creation",
          "duration": "1-2 days",
          "actions": [
            "Account opening",
            "Terms agreement",
            "Milestone definition"
          ]
        },
        {
          "order": 2,
          "name": "Fund Receipt",
          "description": "Deposit management",
          "duration": "As per transaction",
          "actions": [
            "Deposit verification",
            "Holding confirmation",
            "Interest accrual"
          ]
        },
        {
          "order": 3,
          "name": "Release",
          "description": "Fund disbursement",
          "duration": "1-2 days",
          "actions": [
            "Milestone verification",
            "Approval collection",
            "Fund release"
          ]
        }
      ],
      "estimatedDuration": "Transaction dependent",
      "sla": "4 hours for release requests"
    },
    "pricing": {
      "type": "percentage",
      "percentage": 0.25,
      "details": "0.25% of escrow amount"
    },
    "targetAudience": [
      "off_plan_buyers",
      "distant_sellers"
    ],
    "metrics": {
      "totalRequests": 245,
      "completedRequests": 232,
      "avgCompletionTime": 45,
      "satisfactionScore": 97,
      "revenue": 980000
    },
    "order": 30
  }
];
