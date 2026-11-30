// @ts-nocheck
export const SERVICES_SEED_PART_2_CHUNK_1 = [
  {
    "code": "WC-SVC-008",
    "name": "Legal Conveyancing",
    "category": "Legal & Compliance",
    "shortDescription": "Property legal services and compliance",
    "description": "Full legal conveyancing including contract review, DLD registration, and compliance verification",
    "departmentCode": "LEGAL",
    "targetAudience": [
      "buyers",
      "sellers",
      "landlords",
      "tenants"
    ],
    "pricing": {
      "type": "fixed",
      "amount": 12000
    },
    "workflow": {
      "estimatedDuration": "21 days",
      "stages": [
        {
          "order": 1,
          "name": "Document Review",
          "duration": "3 days",
          "actions": [
            "Contract analysis",
            "Risk assessment"
          ]
        },
        {
          "order": 2,
          "name": "Due Diligence",
          "duration": "5 days",
          "actions": [
            "Title search",
            "Lien verification"
          ]
        },
        {
          "order": 3,
          "name": "Contract Finalization",
          "duration": "5 days",
          "actions": [
            "Amendments",
            "Final draft"
          ]
        },
        {
          "order": 4,
          "name": "DLD Registration",
          "duration": "5 days",
          "actions": [
            "Fee payment",
            "Registration"
          ]
        },
        {
          "order": 5,
          "name": "Completion",
          "duration": "3 days",
          "actions": [
            "Title issuance",
            "File closure"
          ]
        }
      ]
    },
    "requirements": [
      {
        "name": "Signed SPA",
        "mandatory": true
      },
      {
        "name": "Party Identification",
        "mandatory": true
      },
      {
        "name": "Payment Receipts",
        "mandatory": true
      }
    ],
    "deliverables": [
      {
        "name": "Legal Opinion",
        "format": "PDF"
      },
      {
        "name": "Registered Title Deed",
        "format": "Physical"
      },
      {
        "name": "Closing Statement",
        "format": "PDF"
      }
    ],
    "metrics": {
      "totalRequests": 420,
      "completedRequests": 405,
      "avgCompletionTime": 18,
      "satisfactionScore": 97,
      "revenue": 5040000
    },
    "status": "active"
  },
  {
    "code": "WC-SVC-009",
    "name": "Property Marketing",
    "category": "Marketing",
    "shortDescription": "Premium property marketing campaigns",
    "description": "High-end property marketing including photography, virtual tours, and multi-channel campaigns",
    "departmentCode": "MKT",
    "targetAudience": [
      "sellers",
      "landlords",
      "developers"
    ],
    "pricing": {
      "type": "fixed",
      "amount": 8000
    },
    "workflow": {
      "estimatedDuration": "14 days",
      "stages": [
        {
          "order": 1,
          "name": "Photography Session",
          "duration": "2 days",
          "actions": [
            "Professional shoot",
            "Drone footage"
          ]
        },
        {
          "order": 2,
          "name": "Content Creation",
          "duration": "4 days",
          "actions": [
            "Copywriting",
            "Video editing"
          ]
        },
        {
          "order": 3,
          "name": "Virtual Tour",
          "duration": "3 days",
          "actions": [
            "3D scanning",
            "Tour creation"
          ]
        },
        {
          "order": 4,
          "name": "Campaign Launch",
          "duration": "3 days",
          "actions": [
            "Portal listing",
            "Social media"
          ]
        },
        {
          "order": 5,
          "name": "Performance Tracking",
          "duration": "Ongoing",
          "actions": [
            "Analytics",
            "Optimization"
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
        "name": "Marketing Authorization",
        "mandatory": true
      }
    ],
    "deliverables": [
      {
        "name": "Professional Photos",
        "format": "Digital"
      },
      {
        "name": "Virtual Tour Link",
        "format": "URL"
      },
      {
        "name": "Marketing Report",
        "format": "PDF"
      }
    ],
    "metrics": {
      "totalRequests": 350,
      "completedRequests": 340,
      "avgCompletionTime": 12,
      "satisfactionScore": 93,
      "revenue": 2800000
    },
    "status": "active"
  }
];
