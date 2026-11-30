// @ts-nocheck
export const SERVICES_SEED_PART_1_CHUNK_4 = [
  {
    "code": "WC-SVC-007",
    "name": "Mortgage Advisory",
    "category": "Financial Services",
    "shortDescription": "Expert mortgage and financing solutions",
    "description": "Comprehensive mortgage advisory including bank liaison, documentation, and approval tracking",
    "departmentCode": "FIN",
    "targetAudience": [
      "buyers",
      "investors"
    ],
    "pricing": {
      "type": "fixed",
      "amount": 15000
    },
    "workflow": {
      "estimatedDuration": "30 days",
      "stages": [
        {
          "order": 1,
          "name": "Financial Assessment",
          "duration": "2 days",
          "actions": [
            "Income review",
            "Eligibility check"
          ]
        },
        {
          "order": 2,
          "name": "Bank Selection",
          "duration": "3 days",
          "actions": [
            "Rate comparison",
            "Bank shortlist"
          ]
        },
        {
          "order": 3,
          "name": "Application",
          "duration": "5 days",
          "actions": [
            "Documentation",
            "Submission"
          ]
        },
        {
          "order": 4,
          "name": "Approval Process",
          "duration": "15 days",
          "actions": [
            "Bank processing",
            "Valuation"
          ]
        },
        {
          "order": 5,
          "name": "Disbursement",
          "duration": "5 days",
          "actions": [
            "Final approval",
            "Fund transfer"
          ]
        }
      ]
    },
    "requirements": [
      {
        "name": "Salary Certificate",
        "mandatory": true
      },
      {
        "name": "Bank Statements (6 months)",
        "mandatory": true
      },
      {
        "name": "Emirates ID",
        "mandatory": true
      }
    ],
    "deliverables": [
      {
        "name": "Pre-approval Letter",
        "format": "PDF"
      },
      {
        "name": "Final Offer Letter",
        "format": "PDF"
      },
      {
        "name": "Mortgage Documents",
        "format": "Physical"
      }
    ],
    "metrics": {
      "totalRequests": 280,
      "completedRequests": 245,
      "avgCompletionTime": 28,
      "satisfactionScore": 91,
      "revenue": 4200000
    },
    "status": "active"
  }
];
