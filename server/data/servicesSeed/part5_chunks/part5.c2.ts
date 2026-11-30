// @ts-nocheck
export const SERVICES_SEED_PART_5_CHUNK_2 = [
  {
    "code": "WC-SVC-032",
    "name": "Move-in/Move-out Inspection",
    "category": "Property Management",
    "shortDescription": "Property condition reports",
    "description": "Detailed property inspection reports for move-in and move-out",
    "departmentCode": "OPS",
    "targetAudience": [
      "landlords",
      "tenants"
    ],
    "pricing": {
      "type": "fixed",
      "amount": 800
    },
    "workflow": {
      "estimatedDuration": "2 days",
      "stages": [
        {
          "order": 1,
          "name": "Inspection",
          "duration": "1 day",
          "actions": [
            "Full property check",
            "Photo documentation"
          ]
        },
        {
          "order": 2,
          "name": "Report",
          "duration": "1 day",
          "actions": [
            "Condition report",
            "Recommendations"
          ]
        }
      ]
    },
    "requirements": [
      {
        "name": "Property Access",
        "mandatory": true
      },
      {
        "name": "Both Parties Present",
        "mandatory": false
      }
    ],
    "deliverables": [
      {
        "name": "Inspection Report",
        "format": "PDF"
      },
      {
        "name": "Photo Documentation",
        "format": "Digital"
      }
    ],
    "metrics": {
      "totalRequests": 650,
      "completedRequests": 645,
      "avgCompletionTime": 1,
      "satisfactionScore": 94,
      "revenue": 520000
    },
    "status": "active"
  },
  {
    "code": "WC-SVC-033",
    "name": "Lease Renewal",
    "category": "Property Rentals",
    "shortDescription": "Tenancy renewal services",
    "description": "Complete lease renewal service including negotiation and Ejari update",
    "departmentCode": "OPS",
    "targetAudience": [
      "landlords",
      "tenants"
    ],
    "pricing": {
      "type": "fixed",
      "amount": 1500
    },
    "workflow": {
      "estimatedDuration": "14 days",
      "stages": [
        {
          "order": 1,
          "name": "Renewal Notice",
          "duration": "3 days",
          "actions": [
            "Tenant communication",
            "Terms proposal"
          ]
        },
        {
          "order": 2,
          "name": "Negotiation",
          "duration": "7 days",
          "actions": [
            "Rent discussion",
            "Terms finalization"
          ]
        },
        {
          "order": 3,
          "name": "Documentation",
          "duration": "4 days",
          "actions": [
            "Addendum signing",
            "Ejari update"
          ]
        }
      ]
    },
    "requirements": [
      {
        "name": "Current Tenancy Contract",
        "mandatory": true
      },
      {
        "name": "Renewal Intent",
        "mandatory": true
      }
    ],
    "deliverables": [
      {
        "name": "Renewal Addendum",
        "format": "PDF"
      },
      {
        "name": "Updated Ejari",
        "format": "PDF"
      }
    ],
    "metrics": {
      "totalRequests": 420,
      "completedRequests": 410,
      "avgCompletionTime": 10,
      "satisfactionScore": 93,
      "revenue": 630000
    },
    "status": "active"
  },
  {
    "code": "WC-SVC-034",
    "name": "Eviction Support",
    "category": "Legal & Compliance",
    "shortDescription": "Legal eviction assistance",
    "description": "Legal support for property eviction cases through RERA and RDC",
    "departmentCode": "LEGAL",
    "targetAudience": [
      "landlords"
    ],
    "pricing": {
      "type": "fixed",
      "amount": 8000
    },
    "workflow": {
      "estimatedDuration": "90 days",
      "stages": [
        {
          "order": 1,
          "name": "Case Assessment",
          "duration": "5 days",
          "actions": [
            "Legal review",
            "Evidence collection"
          ]
        },
        {
          "order": 2,
          "name": "Notice Period",
          "duration": "30 days",
          "actions": [
            "Legal notice",
            "Documentation"
          ]
        },
        {
          "order": 3,
          "name": "RDC Filing",
          "duration": "14 days",
          "actions": [
            "Case filing",
            "Hearing scheduling"
          ]
        },
        {
          "order": 4,
          "name": "Resolution",
          "duration": "41 days",
          "actions": [
            "Court proceedings",
            "Execution"
          ]
        }
      ]
    },
    "requirements": [
      {
        "name": "Tenancy Contract",
        "mandatory": true
      },
      {
        "name": "Evidence of Breach",
        "mandatory": true
      }
    ],
    "deliverables": [
      {
        "name": "Legal Opinion",
        "format": "PDF"
      },
      {
        "name": "Court Order",
        "format": "Physical"
      },
      {
        "name": "Eviction Execution",
        "format": "Physical"
      }
    ],
    "metrics": {
      "totalRequests": 25,
      "completedRequests": 20,
      "avgCompletionTime": 75,
      "satisfactionScore": 82,
      "revenue": 200000
    },
    "status": "active"
  }
];
