// @ts-nocheck
export const SERVICES_SEED_PART_4_CHUNK_2 = [
  {
    "code": "WC-SVC-025",
    "name": "Dispute Resolution",
    "category": "Legal & Compliance",
    "shortDescription": "Property dispute mediation",
    "description": "Mediation and dispute resolution services for landlord-tenant and buyer-seller conflicts",
    "departmentCode": "LEGAL",
    "targetAudience": [
      "landlords",
      "tenants",
      "buyers",
      "sellers"
    ],
    "pricing": {
      "type": "hourly",
      "amount": 1000
    },
    "workflow": {
      "estimatedDuration": "Variable",
      "stages": [
        {
          "order": 1,
          "name": "Case Assessment",
          "duration": "2 days",
          "actions": [
            "Document review",
            "Claim analysis"
          ]
        },
        {
          "order": 2,
          "name": "Mediation",
          "duration": "Variable",
          "actions": [
            "Negotiation",
            "Settlement attempts"
          ]
        },
        {
          "order": 3,
          "name": "Resolution",
          "duration": "Variable",
          "actions": [
            "Agreement drafting",
            "Execution"
          ]
        }
      ]
    },
    "requirements": [
      {
        "name": "Dispute Details",
        "mandatory": true
      },
      {
        "name": "Supporting Documents",
        "mandatory": true
      }
    ],
    "deliverables": [
      {
        "name": "Resolution Agreement",
        "format": "PDF"
      },
      {
        "name": "Case Summary",
        "format": "PDF"
      }
    ],
    "metrics": {
      "totalRequests": 45,
      "completedRequests": 38,
      "avgCompletionTime": 30,
      "satisfactionScore": 85,
      "revenue": 380000
    },
    "status": "active"
  },
  {
    "code": "WC-SVC-026",
    "name": "Market Intelligence Reports",
    "category": "Client Services",
    "shortDescription": "Custom market research",
    "description": "Tailored market intelligence reports for investors and developers",
    "departmentCode": "INTEL",
    "targetAudience": [
      "investors",
      "developers"
    ],
    "pricing": {
      "type": "fixed",
      "amount": 25000
    },
    "workflow": {
      "estimatedDuration": "21 days",
      "stages": [
        {
          "order": 1,
          "name": "Brief Definition",
          "duration": "2 days",
          "actions": [
            "Scope definition",
            "Data requirements"
          ]
        },
        {
          "order": 2,
          "name": "Data Collection",
          "duration": "7 days",
          "actions": [
            "Primary research",
            "Secondary research"
          ]
        },
        {
          "order": 3,
          "name": "Analysis",
          "duration": "7 days",
          "actions": [
            "Data analysis",
            "Trend identification"
          ]
        },
        {
          "order": 4,
          "name": "Report Delivery",
          "duration": "5 days",
          "actions": [
            "Report writing",
            "Presentation"
          ]
        }
      ]
    },
    "requirements": [
      {
        "name": "Research Brief",
        "mandatory": true
      },
      {
        "name": "Geographic Scope",
        "mandatory": true
      }
    ],
    "deliverables": [
      {
        "name": "Market Intelligence Report",
        "format": "PDF"
      },
      {
        "name": "Data Dashboard Access",
        "format": "Digital"
      },
      {
        "name": "Executive Presentation",
        "format": "PPT"
      }
    ],
    "metrics": {
      "totalRequests": 28,
      "completedRequests": 26,
      "avgCompletionTime": 18,
      "satisfactionScore": 96,
      "revenue": 700000
    },
    "status": "active"
  },
  {
    "code": "WC-SVC-027",
    "name": "Rent Collection",
    "category": "Property Management",
    "shortDescription": "Automated rent collection",
    "description": "Systematic rent collection and payment tracking for property owners",
    "departmentCode": "FIN",
    "targetAudience": [
      "landlords"
    ],
    "pricing": {
      "type": "percentage",
      "percentage": 3
    },
    "workflow": {
      "estimatedDuration": "Ongoing",
      "stages": [
        {
          "order": 1,
          "name": "Setup",
          "duration": "3 days",
          "actions": [
            "Payment schedule",
            "Tenant onboarding"
          ]
        },
        {
          "order": 2,
          "name": "Collection",
          "duration": "Monthly",
          "actions": [
            "Reminders",
            "Payment processing"
          ]
        },
        {
          "order": 3,
          "name": "Reporting",
          "duration": "Monthly",
          "actions": [
            "Statement generation",
            "Disbursement"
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
        "name": "Bank Details",
        "mandatory": true
      }
    ],
    "deliverables": [
      {
        "name": "Monthly Statement",
        "format": "PDF"
      },
      {
        "name": "Annual Summary",
        "format": "PDF"
      }
    ],
    "metrics": {
      "totalRequests": 280,
      "completedRequests": 275,
      "avgCompletionTime": 0,
      "satisfactionScore": 94,
      "revenue": 504000
    },
    "status": "active"
  }
];
