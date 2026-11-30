// @ts-nocheck
export const SERVICES_SEED_PART_2_CHUNK_2 = [
  {
    "code": "WC-SVC-010",
    "name": "Property Valuation",
    "category": "Client Services",
    "shortDescription": "Professional property valuation",
    "description": "RERA-certified property valuation for sale, mortgage, or insurance purposes",
    "departmentCode": "OPS",
    "targetAudience": [
      "sellers",
      "landlords",
      "buyers",
      "investors"
    ],
    "pricing": {
      "type": "fixed",
      "amount": 3500
    },
    "workflow": {
      "estimatedDuration": "5 days",
      "stages": [
        {
          "order": 1,
          "name": "Site Inspection",
          "duration": "1 day",
          "actions": [
            "Property visit",
            "Measurement"
          ]
        },
        {
          "order": 2,
          "name": "Market Analysis",
          "duration": "2 days",
          "actions": [
            "Comparable sales",
            "Market trends"
          ]
        },
        {
          "order": 3,
          "name": "Report Preparation",
          "duration": "2 days",
          "actions": [
            "Valuation calculation",
            "Report writing"
          ]
        }
      ]
    },
    "requirements": [
      {
        "name": "Title Deed",
        "mandatory": true
      },
      {
        "name": "Property Access",
        "mandatory": true
      }
    ],
    "deliverables": [
      {
        "name": "Valuation Report",
        "format": "PDF"
      },
      {
        "name": "RERA Certificate",
        "format": "PDF"
      }
    ],
    "metrics": {
      "totalRequests": 680,
      "completedRequests": 670,
      "avgCompletionTime": 4,
      "satisfactionScore": 96,
      "revenue": 2380000
    },
    "status": "active"
  },
  {
    "code": "WC-SVC-011",
    "name": "Golden Visa Assistance",
    "category": "Client Services",
    "shortDescription": "UAE Golden Visa property investment route",
    "description": "Complete assistance for obtaining UAE Golden Visa through property investment of AED 2M+",
    "departmentCode": "SALES",
    "targetAudience": [
      "investors",
      "buyers"
    ],
    "pricing": {
      "type": "fixed",
      "amount": 20000
    },
    "workflow": {
      "estimatedDuration": "45 days",
      "stages": [
        {
          "order": 1,
          "name": "Eligibility Assessment",
          "duration": "2 days",
          "actions": [
            "Investment review",
            "Criteria check"
          ]
        },
        {
          "order": 2,
          "name": "Document Preparation",
          "duration": "7 days",
          "actions": [
            "Document collection",
            "Translation"
          ]
        },
        {
          "order": 3,
          "name": "Application Submission",
          "duration": "3 days",
          "actions": [
            "Online application",
            "Fee payment"
          ]
        },
        {
          "order": 4,
          "name": "ICP Processing",
          "duration": "21 days",
          "actions": [
            "Government review",
            "Approval wait"
          ]
        },
        {
          "order": 5,
          "name": "Visa Stamping",
          "duration": "7 days",
          "actions": [
            "Medical test",
            "Emirates ID"
          ]
        }
      ]
    },
    "requirements": [
      {
        "name": "Property Title Deed (2M+)",
        "mandatory": true
      },
      {
        "name": "Passport",
        "mandatory": true
      },
      {
        "name": "Photos",
        "mandatory": true
      }
    ],
    "deliverables": [
      {
        "name": "Golden Visa",
        "format": "Physical"
      },
      {
        "name": "Emirates ID",
        "format": "Physical"
      },
      {
        "name": "Process Completion Report",
        "format": "PDF"
      }
    ],
    "metrics": {
      "totalRequests": 95,
      "completedRequests": 88,
      "avgCompletionTime": 40,
      "satisfactionScore": 99,
      "revenue": 1900000
    },
    "status": "active"
  },
  {
    "code": "WC-SVC-012",
    "name": "Snagging & Handover",
    "category": "Property Management",
    "shortDescription": "New property inspection services",
    "description": "Professional snagging inspection and handover coordination for new properties",
    "departmentCode": "OPS",
    "targetAudience": [
      "buyers",
      "investors"
    ],
    "pricing": {
      "type": "fixed",
      "amount": 2500
    },
    "workflow": {
      "estimatedDuration": "7 days",
      "stages": [
        {
          "order": 1,
          "name": "Pre-Inspection",
          "duration": "1 day",
          "actions": [
            "Schedule coordination",
            "Checklist prep"
          ]
        },
        {
          "order": 2,
          "name": "Snagging Inspection",
          "duration": "1 day",
          "actions": [
            "Full inspection",
            "Issue logging"
          ]
        },
        {
          "order": 3,
          "name": "Report Generation",
          "duration": "2 days",
          "actions": [
            "Photo documentation",
            "Report creation"
          ]
        },
        {
          "order": 4,
          "name": "Developer Follow-up",
          "duration": "3 days",
          "actions": [
            "Issue submission",
            "Resolution tracking"
          ]
        }
      ]
    },
    "requirements": [
      {
        "name": "Handover Appointment",
        "mandatory": true
      },
      {
        "name": "Property Access",
        "mandatory": true
      }
    ],
    "deliverables": [
      {
        "name": "Snagging Report",
        "format": "PDF"
      },
      {
        "name": "Photo Documentation",
        "format": "Digital"
      },
      {
        "name": "Resolution Tracker",
        "format": "PDF"
      }
    ],
    "metrics": {
      "totalRequests": 220,
      "completedRequests": 215,
      "avgCompletionTime": 5,
      "satisfactionScore": 95,
      "revenue": 550000
    },
    "status": "active"
  }
];
