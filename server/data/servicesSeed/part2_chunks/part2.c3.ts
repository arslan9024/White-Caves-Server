// @ts-nocheck
export const SERVICES_SEED_PART_2_CHUNK_3 = [
  {
    "code": "WC-SVC-013",
    "name": "Tenant Screening",
    "category": "Property Rentals",
    "shortDescription": "Comprehensive tenant verification",
    "description": "Thorough tenant screening including background checks, employment verification, and reference checks",
    "departmentCode": "OPS",
    "targetAudience": [
      "landlords"
    ],
    "pricing": {
      "type": "fixed",
      "amount": 1500
    },
    "workflow": {
      "estimatedDuration": "3 days",
      "stages": [
        {
          "order": 1,
          "name": "Document Collection",
          "duration": "1 day",
          "actions": [
            "ID collection",
            "Employment docs"
          ]
        },
        {
          "order": 2,
          "name": "Verification",
          "duration": "1 day",
          "actions": [
            "Employment check",
            "Reference calls"
          ]
        },
        {
          "order": 3,
          "name": "Report",
          "duration": "1 day",
          "actions": [
            "Risk assessment",
            "Recommendation"
          ]
        }
      ]
    },
    "requirements": [
      {
        "name": "Applicant Emirates ID",
        "mandatory": true
      },
      {
        "name": "Employment Letter",
        "mandatory": true
      }
    ],
    "deliverables": [
      {
        "name": "Screening Report",
        "format": "PDF"
      },
      {
        "name": "Risk Assessment",
        "format": "PDF"
      }
    ],
    "metrics": {
      "totalRequests": 450,
      "completedRequests": 445,
      "avgCompletionTime": 2,
      "satisfactionScore": 94,
      "revenue": 675000
    },
    "status": "active"
  },
  {
    "code": "WC-SVC-014",
    "name": "KYC & AML Compliance",
    "category": "Legal & Compliance",
    "shortDescription": "Regulatory compliance verification",
    "description": "Complete KYC and AML compliance services as per UAE Central Bank and RERA requirements",
    "departmentCode": "COMP",
    "targetAudience": [
      "buyers",
      "sellers",
      "investors",
      "all"
    ],
    "pricing": {
      "type": "fixed",
      "amount": 5000
    },
    "workflow": {
      "estimatedDuration": "5 days",
      "stages": [
        {
          "order": 1,
          "name": "Document Collection",
          "duration": "1 day",
          "actions": [
            "ID verification",
            "Address proof"
          ]
        },
        {
          "order": 2,
          "name": "Background Screening",
          "duration": "2 days",
          "actions": [
            "PEP check",
            "Sanctions screening"
          ]
        },
        {
          "order": 3,
          "name": "Source of Funds",
          "duration": "1 day",
          "actions": [
            "Fund verification",
            "Bank confirmation"
          ]
        },
        {
          "order": 4,
          "name": "Compliance Report",
          "duration": "1 day",
          "actions": [
            "Risk rating",
            "Clearance issuance"
          ]
        }
      ]
    },
    "requirements": [
      {
        "name": "Emirates ID / Passport",
        "mandatory": true
      },
      {
        "name": "Bank Statements",
        "mandatory": true
      },
      {
        "name": "Source of Funds Declaration",
        "mandatory": true
      }
    ],
    "deliverables": [
      {
        "name": "KYC Report",
        "format": "PDF"
      },
      {
        "name": "AML Clearance",
        "format": "PDF"
      },
      {
        "name": "Risk Rating Certificate",
        "format": "PDF"
      }
    ],
    "metrics": {
      "totalRequests": 380,
      "completedRequests": 375,
      "avgCompletionTime": 4,
      "satisfactionScore": 98,
      "revenue": 1900000
    },
    "status": "active"
  }
];
