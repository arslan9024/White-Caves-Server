// @ts-nocheck
export const SERVICES_SEED_PART_3_CHUNK_1 = [
  {
    "code": "WC-SVC-015",
    "name": "Rental Yield Analysis",
    "category": "Financial Services",
    "shortDescription": "Investment return calculations",
    "description": "Detailed rental yield and investment return analysis for property investment decisions",
    "departmentCode": "FIN",
    "targetAudience": [
      "investors",
      "landlords"
    ],
    "pricing": {
      "type": "fixed",
      "amount": 4000
    },
    "workflow": {
      "estimatedDuration": "5 days",
      "stages": [
        {
          "order": 1,
          "name": "Property Assessment",
          "duration": "1 day",
          "actions": [
            "Property details",
            "Location analysis"
          ]
        },
        {
          "order": 2,
          "name": "Market Research",
          "duration": "2 days",
          "actions": [
            "Rental comparisons",
            "Occupancy rates"
          ]
        },
        {
          "order": 3,
          "name": "Financial Modeling",
          "duration": "1 day",
          "actions": [
            "Yield calculation",
            "ROI projections"
          ]
        },
        {
          "order": 4,
          "name": "Report Delivery",
          "duration": "1 day",
          "actions": [
            "Report preparation",
            "Presentation"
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
        "name": "Purchase Price / Value",
        "mandatory": true
      }
    ],
    "deliverables": [
      {
        "name": "Yield Analysis Report",
        "format": "PDF"
      },
      {
        "name": "Investment Recommendation",
        "format": "PDF"
      }
    ],
    "metrics": {
      "totalRequests": 240,
      "completedRequests": 235,
      "avgCompletionTime": 4,
      "satisfactionScore": 93,
      "revenue": 960000
    },
    "status": "active"
  },
  {
    "code": "WC-SVC-016",
    "name": "Maintenance Coordination",
    "category": "Property Management",
    "shortDescription": "Property maintenance services",
    "description": "Complete maintenance coordination including contractor management and quality assurance",
    "departmentCode": "OPS",
    "targetAudience": [
      "landlords",
      "tenants"
    ],
    "pricing": {
      "type": "percentage",
      "percentage": 10
    },
    "workflow": {
      "estimatedDuration": "As needed",
      "stages": [
        {
          "order": 1,
          "name": "Request Logging",
          "duration": "1 hour",
          "actions": [
            "Issue recording",
            "Prioritization"
          ]
        },
        {
          "order": 2,
          "name": "Contractor Dispatch",
          "duration": "24 hours",
          "actions": [
            "Vendor selection",
            "Scheduling"
          ]
        },
        {
          "order": 3,
          "name": "Work Execution",
          "duration": "Variable",
          "actions": [
            "Supervision",
            "Quality check"
          ]
        },
        {
          "order": 4,
          "name": "Completion",
          "duration": "1 day",
          "actions": [
            "Final inspection",
            "Invoice processing"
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
        "name": "Issue Description",
        "mandatory": true
      }
    ],
    "deliverables": [
      {
        "name": "Work Completion Report",
        "format": "PDF"
      },
      {
        "name": "Invoice",
        "format": "PDF"
      }
    ],
    "metrics": {
      "totalRequests": 1200,
      "completedRequests": 1150,
      "avgCompletionTime": 3,
      "satisfactionScore": 91,
      "revenue": 360000
    },
    "status": "active"
  },
  {
    "code": "WC-SVC-017",
    "name": "Interior Design Consultation",
    "category": "Client Services",
    "shortDescription": "Property interior design services",
    "description": "Professional interior design consultation for property staging or renovation",
    "departmentCode": "MKT",
    "targetAudience": [
      "buyers",
      "landlords",
      "sellers"
    ],
    "pricing": {
      "type": "fixed",
      "amount": 10000
    },
    "workflow": {
      "estimatedDuration": "21 days",
      "stages": [
        {
          "order": 1,
          "name": "Initial Consultation",
          "duration": "2 days",
          "actions": [
            "Style assessment",
            "Budget planning"
          ]
        },
        {
          "order": 2,
          "name": "Concept Development",
          "duration": "5 days",
          "actions": [
            "Mood boards",
            "3D visualization"
          ]
        },
        {
          "order": 3,
          "name": "Sourcing",
          "duration": "7 days",
          "actions": [
            "Furniture selection",
            "Vendor coordination"
          ]
        },
        {
          "order": 4,
          "name": "Implementation",
          "duration": "7 days",
          "actions": [
            "Installation",
            "Styling"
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
        "name": "Design Brief",
        "mandatory": true
      }
    ],
    "deliverables": [
      {
        "name": "Design Concept",
        "format": "PDF"
      },
      {
        "name": "3D Renders",
        "format": "Digital"
      },
      {
        "name": "Shopping List",
        "format": "PDF"
      }
    ],
    "metrics": {
      "totalRequests": 85,
      "completedRequests": 80,
      "avgCompletionTime": 18,
      "satisfactionScore": 96,
      "revenue": 850000
    },
    "status": "active"
  }
];
