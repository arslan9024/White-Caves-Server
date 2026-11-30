// @ts-nocheck
export const SERVICES_SEED_PART_4_CHUNK_3 = [
  {
    "code": "WC-SVC-028",
    "name": "Ejari Registration",
    "category": "Legal & Compliance",
    "shortDescription": "Official tenancy registration",
    "description": "Complete Ejari registration service for tenancy contracts",
    "departmentCode": "OPS",
    "targetAudience": [
      "landlords",
      "tenants"
    ],
    "pricing": {
      "type": "fixed",
      "amount": 500
    },
    "workflow": {
      "estimatedDuration": "2 days",
      "stages": [
        {
          "order": 1,
          "name": "Document Collection",
          "duration": "1 day",
          "actions": [
            "Contract copy",
            "ID copies"
          ]
        },
        {
          "order": 2,
          "name": "Registration",
          "duration": "1 day",
          "actions": [
            "RERA submission",
            "Certificate issuance"
          ]
        }
      ]
    },
    "requirements": [
      {
        "name": "Signed Tenancy Contract",
        "mandatory": true
      },
      {
        "name": "Landlord Emirates ID",
        "mandatory": true
      },
      {
        "name": "Tenant Emirates ID",
        "mandatory": true
      }
    ],
    "deliverables": [
      {
        "name": "Ejari Certificate",
        "format": "PDF"
      }
    ],
    "metrics": {
      "totalRequests": 1500,
      "completedRequests": 1490,
      "avgCompletionTime": 1,
      "satisfactionScore": 98,
      "revenue": 750000
    },
    "status": "active"
  }
];
