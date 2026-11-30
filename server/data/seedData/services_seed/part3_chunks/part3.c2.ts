// @ts-nocheck
export const SERVICES_SEED_PART_3_CHUNK_2 = [
  {
    "name": "Title Deed Verification",
    "code": "LCS-004",
    "category": "Legal & Compliance Services",
    "tier": "essential",
    "description": "Comprehensive due diligence on property ownership and encumbrances",
    "shortDescription": "Property ownership verification",
    "icon": "Search",
    "departmentCode": "LEGAL",
    "assistantCode": "LAILA",
    "workflow": {
      "stages": [
        {
          "order": 1,
          "name": "Property Details",
          "description": "Information gathering",
          "duration": "1 hour",
          "actions": [
            "Title deed copy",
            "Property ID",
            "Owner details"
          ]
        },
        {
          "order": 2,
          "name": "DLD Verification",
          "description": "Official records check",
          "duration": "1-2 days",
          "actions": [
            "Ownership verification",
            "Mortgage check",
            "Lien search"
          ]
        },
        {
          "order": 3,
          "name": "Report",
          "description": "Findings documentation",
          "duration": "Same day",
          "actions": [
            "Verification report",
            "Risk assessment",
            "Recommendations"
          ]
        }
      ],
      "estimatedDuration": "2-3 days",
      "sla": "24 hours"
    },
    "pricing": {
      "type": "fixed",
      "amount": 1000,
      "currency": "AED",
      "details": "AED 1,000 per property"
    },
    "targetAudience": [
      "buyers",
      "investors"
    ],
    "metrics": {
      "totalRequests": 1245,
      "completedRequests": 1220,
      "avgCompletionTime": 2,
      "satisfactionScore": 98,
      "revenue": 1220000
    },
    "order": 24
  },
  {
    "name": "Dispute Resolution & Mediation",
    "code": "LCS-005",
    "category": "Legal & Compliance Services",
    "tier": "essential",
    "description": "Resolution of tenant-landlord disputes and contract disagreements",
    "shortDescription": "Dispute resolution services",
    "icon": "Scale",
    "departmentCode": "LEGAL",
    "assistantCode": "EVANGELINE",
    "workflow": {
      "stages": [
        {
          "order": 1,
          "name": "Case Assessment",
          "description": "Dispute evaluation",
          "duration": "1-2 days",
          "actions": [
            "Case review",
            "Evidence gathering",
            "Legal assessment"
          ]
        },
        {
          "order": 2,
          "name": "Mediation",
          "description": "Resolution attempts",
          "duration": "3-7 days",
          "actions": [
            "Party communication",
            "Negotiation facilitation",
            "Settlement drafting"
          ]
        },
        {
          "order": 3,
          "name": "Resolution",
          "description": "Case closure",
          "duration": "Variable",
          "actions": [
            "Agreement signing",
            "Implementation monitoring",
            "Case closure"
          ]
        }
      ],
      "estimatedDuration": "1-4 weeks",
      "sla": "24 hours initial response"
    },
    "pricing": {
      "type": "hourly",
      "rate": 350,
      "currency": "AED",
      "details": "AED 350/hour or fixed fee"
    },
    "targetAudience": [
      "all_clients_in_dispute"
    ],
    "metrics": {
      "totalRequests": 186,
      "completedRequests": 164,
      "avgCompletionTime": 12,
      "satisfactionScore": 89,
      "revenue": 820000
    },
    "order": 25
  },
  {
    "name": "Mortgage Facilitation",
    "code": "FS-001",
    "category": "Financial Services",
    "tier": "essential",
    "description": "Access to preferential mortgage rates from partner banks",
    "shortDescription": "Mortgage broker services",
    "icon": "Landmark",
    "departmentCode": "FIN",
    "assistantCode": "THEODORA",
    "workflow": {
      "stages": [
        {
          "order": 1,
          "name": "Pre-qualification",
          "description": "Eligibility assessment",
          "duration": "1-2 days",
          "actions": [
            "Income verification",
            "Credit check",
            "Eligibility calculation"
          ]
        },
        {
          "order": 2,
          "name": "Bank Matching",
          "description": "Lender selection",
          "duration": "2-3 days",
          "actions": [
            "Rate comparison",
            "Bank shortlisting",
            "Pre-approval applications"
          ]
        },
        {
          "order": 3,
          "name": "Application",
          "description": "Full application",
          "duration": "1-2 weeks",
          "actions": [
            "Documentation",
            "Property valuation",
            "Final approval"
          ]
        },
        {
          "order": 4,
          "name": "Disbursement",
          "description": "Fund release",
          "duration": "1 week",
          "actions": [
            "Offer acceptance",
            "Signing",
            "Fund transfer"
          ]
        }
      ],
      "estimatedDuration": "3-4 weeks",
      "sla": "24 hours response"
    },
    "pricing": {
      "type": "percentage",
      "percentage": 0.75,
      "details": "0.5-1% of loan amount (bank paid)"
    },
    "targetAudience": [
      "buyers_financing"
    ],
    "metrics": {
      "totalRequests": 456,
      "completedRequests": 398,
      "avgCompletionTime": 25,
      "satisfactionScore": 92,
      "revenue": 3800000
    },
    "order": 26
  },
  {
    "name": "Tax Optimization Strategy",
    "code": "FS-002",
    "category": "Financial Services",
    "tier": "premium",
    "description": "UAE tax structuring for international real estate investments",
    "shortDescription": "International tax planning",
    "icon": "Calculator",
    "departmentCode": "FIN",
    "assistantCode": "FELIX",
    "workflow": {
      "stages": [
        {
          "order": 1,
          "name": "Tax Assessment",
          "description": "Current situation review",
          "duration": "3-5 days",
          "actions": [
            "Tax residency review",
            "Investment structure analysis",
            "Exposure assessment"
          ]
        },
        {
          "order": 2,
          "name": "Strategy Development",
          "description": "Optimization plan",
          "duration": "5-7 days",
          "actions": [
            "Structure recommendations",
            "Legal entity setup",
            "Compliance roadmap"
          ]
        },
        {
          "order": 3,
          "name": "Implementation",
          "description": "Structure setup",
          "duration": "2-4 weeks",
          "actions": [
            "Entity formation",
            "Account setup",
            "Reporting systems"
          ]
        }
      ],
      "estimatedDuration": "4-6 weeks",
      "sla": "48 hours response"
    },
    "pricing": {
      "type": "fixed",
      "amount": 25000,
      "currency": "AED",
      "details": "AED 10,000-50,000 setup"
    },
    "targetAudience": [
      "international_investors",
      "cross_border_owners"
    ],
    "metrics": {
      "totalRequests": 68,
      "completedRequests": 58,
      "avgCompletionTime": 35,
      "satisfactionScore": 96,
      "revenue": 1740000
    },
    "order": 27
  }
];
