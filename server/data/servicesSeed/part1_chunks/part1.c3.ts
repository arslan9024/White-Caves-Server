// @ts-nocheck
export const SERVICES_SEED_PART_1_CHUNK_3 = [
  {
    "code": "WC-SVC-005",
    "name": "Annual Lease Management",
    "category": "Property Rentals",
    "shortDescription": "Complete tenancy contract services",
    "description": "End-to-end annual lease management including Ejari registration, payment collection, and renewal handling",
    "departmentCode": "OPS",
    "targetAudience": [
      "landlords",
      "tenants"
    ],
    "pricing": {
      "type": "percentage",
      "percentage": 5
    },
    "workflow": {
      "estimatedDuration": "14 days",
      "stages": [
        {
          "order": 1,
          "name": "Tenant Screening",
          "duration": "3 days",
          "actions": [
            "Background check",
            "References"
          ]
        },
        {
          "order": 2,
          "name": "Document Collection",
          "duration": "2 days",
          "actions": [
            "ID copies",
            "Employment letter"
          ]
        },
        {
          "order": 3,
          "name": "Contract Drafting",
          "duration": "1 day",
          "actions": [
            "Terms finalization",
            "Contract prep"
          ]
        },
        {
          "order": 4,
          "name": "Signing",
          "duration": "1 day",
          "actions": [
            "Contract signing",
            "Cheque collection"
          ]
        },
        {
          "order": 5,
          "name": "Ejari Registration",
          "duration": "2 days",
          "actions": [
            "RERA registration",
            "Ejari certificate"
          ]
        },
        {
          "order": 6,
          "name": "Key Handover",
          "duration": "1 day",
          "actions": [
            "Move-in inspection",
            "Keys handover"
          ]
        }
      ]
    },
    "requirements": [
      {
        "name": "Tenant Emirates ID",
        "mandatory": true
      },
      {
        "name": "Employment Contract",
        "mandatory": true
      },
      {
        "name": "Landlord Emirates ID",
        "mandatory": true
      }
    ],
    "deliverables": [
      {
        "name": "Ejari Certificate",
        "format": "PDF"
      },
      {
        "name": "Tenancy Contract",
        "format": "Physical/PDF"
      },
      {
        "name": "Move-in Report",
        "format": "PDF"
      }
    ],
    "metrics": {
      "totalRequests": 850,
      "completedRequests": 820,
      "avgCompletionTime": 10,
      "satisfactionScore": 96,
      "revenue": 2125000
    },
    "status": "active"
  },
  {
    "code": "WC-SVC-006",
    "name": "Property Management",
    "category": "Property Management",
    "shortDescription": "Full property management services",
    "description": "Comprehensive property management including maintenance, tenant relations, and financial management",
    "departmentCode": "OPS",
    "targetAudience": [
      "landlords",
      "investors"
    ],
    "pricing": {
      "type": "percentage",
      "percentage": 8
    },
    "workflow": {
      "estimatedDuration": "Ongoing",
      "stages": [
        {
          "order": 1,
          "name": "Property Onboarding",
          "duration": "5 days",
          "actions": [
            "Inspection",
            "Documentation"
          ]
        },
        {
          "order": 2,
          "name": "Tenant Management",
          "duration": "Ongoing",
          "actions": [
            "Rent collection",
            "Communication"
          ]
        },
        {
          "order": 3,
          "name": "Maintenance Coordination",
          "duration": "As needed",
          "actions": [
            "Repairs",
            "Inspections"
          ]
        },
        {
          "order": 4,
          "name": "Financial Reporting",
          "duration": "Monthly",
          "actions": [
            "Statements",
            "Disbursements"
          ]
        }
      ]
    },
    "requirements": [
      {
        "name": "Property Title Deed",
        "mandatory": true
      },
      {
        "name": "Owner POA (if applicable)",
        "mandatory": false
      }
    ],
    "deliverables": [
      {
        "name": "Monthly Statements",
        "format": "PDF"
      },
      {
        "name": "Annual Property Report",
        "format": "PDF"
      }
    ],
    "metrics": {
      "totalRequests": 120,
      "completedRequests": 118,
      "avgCompletionTime": 0,
      "satisfactionScore": 94,
      "revenue": 1440000
    },
    "status": "active"
  }
];
