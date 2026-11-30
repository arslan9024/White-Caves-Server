// @ts-nocheck
export const SERVICES_SEED_PART_4_CHUNK_1 = [
  {
    "code": "WC-SVC-022",
    "name": "Developer Project Sales",
    "category": "Property Sales",
    "shortDescription": "Off-plan project sales",
    "description": "Exclusive sales representation for developer off-plan projects",
    "departmentCode": "SALES",
    "targetAudience": [
      "developers",
      "investors",
      "buyers"
    ],
    "pricing": {
      "type": "percentage",
      "percentage": 3
    },
    "workflow": {
      "estimatedDuration": "Project duration",
      "stages": [
        {
          "order": 1,
          "name": "Project Onboarding",
          "duration": "14 days",
          "actions": [
            "Training",
            "Marketing materials"
          ]
        },
        {
          "order": 2,
          "name": "Lead Generation",
          "duration": "Ongoing",
          "actions": [
            "Marketing",
            "Roadshows"
          ]
        },
        {
          "order": 3,
          "name": "Sales",
          "duration": "Ongoing",
          "actions": [
            "Presentations",
            "Bookings"
          ]
        },
        {
          "order": 4,
          "name": "After-sales",
          "duration": "Ongoing",
          "actions": [
            "Progress updates",
            "Handover coordination"
          ]
        }
      ]
    },
    "requirements": [
      {
        "name": "Exclusive Agreement",
        "mandatory": true
      },
      {
        "name": "Marketing Materials",
        "mandatory": true
      }
    ],
    "deliverables": [
      {
        "name": "Sales Reports",
        "format": "PDF"
      },
      {
        "name": "Marketing Analytics",
        "format": "PDF"
      }
    ],
    "metrics": {
      "totalRequests": 8,
      "completedRequests": 6,
      "avgCompletionTime": 0,
      "satisfactionScore": 94,
      "revenue": 12000000
    },
    "status": "active"
  },
  {
    "code": "WC-SVC-023",
    "name": "Property Insurance",
    "category": "Financial Services",
    "shortDescription": "Property insurance advisory",
    "description": "Insurance advisory and procurement for property owners and tenants",
    "departmentCode": "FIN",
    "targetAudience": [
      "landlords",
      "tenants",
      "buyers"
    ],
    "pricing": {
      "type": "percentage",
      "percentage": 5
    },
    "workflow": {
      "estimatedDuration": "7 days",
      "stages": [
        {
          "order": 1,
          "name": "Needs Assessment",
          "duration": "1 day",
          "actions": [
            "Coverage requirements",
            "Risk profile"
          ]
        },
        {
          "order": 2,
          "name": "Quote Comparison",
          "duration": "3 days",
          "actions": [
            "Multiple quotes",
            "Coverage analysis"
          ]
        },
        {
          "order": 3,
          "name": "Policy Procurement",
          "duration": "3 days",
          "actions": [
            "Documentation",
            "Payment",
            "Policy issuance"
          ]
        }
      ]
    },
    "requirements": [
      {
        "name": "Property Details",
        "mandatory": true
      },
      {
        "name": "Owner/Tenant ID",
        "mandatory": true
      }
    ],
    "deliverables": [
      {
        "name": "Insurance Policy",
        "format": "PDF"
      },
      {
        "name": "Coverage Summary",
        "format": "PDF"
      }
    ],
    "metrics": {
      "totalRequests": 320,
      "completedRequests": 310,
      "avgCompletionTime": 5,
      "satisfactionScore": 92,
      "revenue": 320000
    },
    "status": "active"
  },
  {
    "code": "WC-SVC-024",
    "name": "Will & Succession Planning",
    "category": "Legal & Compliance",
    "shortDescription": "Property inheritance services",
    "description": "DIFC Wills and succession planning for property owners",
    "departmentCode": "LEGAL",
    "targetAudience": [
      "landlords",
      "investors",
      "buyers"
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
          "name": "Consultation",
          "duration": "2 days",
          "actions": [
            "Asset review",
            "Beneficiary discussion"
          ]
        },
        {
          "order": 2,
          "name": "Will Drafting",
          "duration": "7 days",
          "actions": [
            "Legal drafting",
            "Review"
          ]
        },
        {
          "order": 3,
          "name": "DIFC Registration",
          "duration": "14 days",
          "actions": [
            "Submission",
            "Witnessing"
          ]
        },
        {
          "order": 4,
          "name": "Completion",
          "duration": "7 days",
          "actions": [
            "Registration confirmation",
            "Secure storage"
          ]
        }
      ]
    },
    "requirements": [
      {
        "name": "Property Title Deeds",
        "mandatory": true
      },
      {
        "name": "Passport",
        "mandatory": true
      },
      {
        "name": "Beneficiary Details",
        "mandatory": true
      }
    ],
    "deliverables": [
      {
        "name": "Registered Will",
        "format": "Physical"
      },
      {
        "name": "Registration Certificate",
        "format": "PDF"
      }
    ],
    "metrics": {
      "totalRequests": 75,
      "completedRequests": 72,
      "avgCompletionTime": 25,
      "satisfactionScore": 99,
      "revenue": 1125000
    },
    "status": "active"
  }
];
