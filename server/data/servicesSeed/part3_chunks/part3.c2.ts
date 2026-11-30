// @ts-nocheck
export const SERVICES_SEED_PART_3_CHUNK_2 = [
  {
    "code": "WC-SVC-018",
    "name": "Relocation Assistance",
    "category": "Client Services",
    "shortDescription": "Complete relocation services",
    "description": "End-to-end relocation assistance including moving, utility setup, and area orientation",
    "departmentCode": "OPS",
    "targetAudience": [
      "buyers",
      "tenants"
    ],
    "pricing": {
      "type": "fixed",
      "amount": 5000
    },
    "workflow": {
      "estimatedDuration": "14 days",
      "stages": [
        {
          "order": 1,
          "name": "Planning",
          "duration": "2 days",
          "actions": [
            "Moving assessment",
            "Schedule planning"
          ]
        },
        {
          "order": 2,
          "name": "Utility Setup",
          "duration": "5 days",
          "actions": [
            "DEWA",
            "Internet",
            "Cooling"
          ]
        },
        {
          "order": 3,
          "name": "Moving Day",
          "duration": "1 day",
          "actions": [
            "Coordination",
            "Supervision"
          ]
        },
        {
          "order": 4,
          "name": "Area Orientation",
          "duration": "2 days",
          "actions": [
            "Neighborhood tour",
            "Essential services"
          ]
        }
      ]
    },
    "requirements": [
      {
        "name": "Tenancy Contract / Title Deed",
        "mandatory": true
      },
      {
        "name": "Emirates ID",
        "mandatory": true
      }
    ],
    "deliverables": [
      {
        "name": "Utility Confirmation",
        "format": "PDF"
      },
      {
        "name": "Area Guide",
        "format": "PDF"
      },
      {
        "name": "Welcome Pack",
        "format": "Physical"
      }
    ],
    "metrics": {
      "totalRequests": 180,
      "completedRequests": 175,
      "avgCompletionTime": 12,
      "satisfactionScore": 94,
      "revenue": 900000
    },
    "status": "active"
  },
  {
    "code": "WC-SVC-019",
    "name": "Holiday Home Management",
    "category": "Property Rentals",
    "shortDescription": "Short-term rental management",
    "description": "Complete holiday home management including DTCM licensing, guest management, and revenue optimization",
    "departmentCode": "OPS",
    "targetAudience": [
      "landlords",
      "investors"
    ],
    "pricing": {
      "type": "percentage",
      "percentage": 20
    },
    "workflow": {
      "estimatedDuration": "Ongoing",
      "stages": [
        {
          "order": 1,
          "name": "DTCM Licensing",
          "duration": "14 days",
          "actions": [
            "Application",
            "Approval"
          ]
        },
        {
          "order": 2,
          "name": "Platform Setup",
          "duration": "7 days",
          "actions": [
            "Airbnb",
            "Booking.com",
            "Photos"
          ]
        },
        {
          "order": 3,
          "name": "Operations",
          "duration": "Ongoing",
          "actions": [
            "Guest management",
            "Cleaning",
            "Maintenance"
          ]
        },
        {
          "order": 4,
          "name": "Reporting",
          "duration": "Monthly",
          "actions": [
            "Revenue report",
            "Performance analysis"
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
        "name": "Owner Emirates ID",
        "mandatory": true
      },
      {
        "name": "Furnished Property",
        "mandatory": true
      }
    ],
    "deliverables": [
      {
        "name": "DTCM License",
        "format": "Physical"
      },
      {
        "name": "Monthly Revenue Report",
        "format": "PDF"
      },
      {
        "name": "Guest Reviews Summary",
        "format": "PDF"
      }
    ],
    "metrics": {
      "totalRequests": 65,
      "completedRequests": 62,
      "avgCompletionTime": 0,
      "satisfactionScore": 92,
      "revenue": 780000
    },
    "status": "active"
  },
  {
    "code": "WC-SVC-020",
    "name": "Commercial Leasing",
    "category": "Property Rentals",
    "shortDescription": "Commercial property leasing services",
    "description": "Professional commercial property leasing including office, retail, and warehouse spaces",
    "departmentCode": "SALES",
    "targetAudience": [
      "landlords",
      "tenants",
      "investors"
    ],
    "pricing": {
      "type": "percentage",
      "percentage": 5
    },
    "workflow": {
      "estimatedDuration": "30 days",
      "stages": [
        {
          "order": 1,
          "name": "Requirements Analysis",
          "duration": "3 days",
          "actions": [
            "Space needs",
            "Budget assessment"
          ]
        },
        {
          "order": 2,
          "name": "Property Search",
          "duration": "7 days",
          "actions": [
            "Market search",
            "Shortlisting"
          ]
        },
        {
          "order": 3,
          "name": "Viewings & Negotiation",
          "duration": "10 days",
          "actions": [
            "Site visits",
            "Terms negotiation"
          ]
        },
        {
          "order": 4,
          "name": "Contract & Handover",
          "duration": "10 days",
          "actions": [
            "Legal review",
            "Contract signing",
            "Fit-out"
          ]
        }
      ]
    },
    "requirements": [
      {
        "name": "Trade License",
        "mandatory": true
      },
      {
        "name": "Company Emirates ID",
        "mandatory": true
      }
    ],
    "deliverables": [
      {
        "name": "Commercial Lease Agreement",
        "format": "Physical"
      },
      {
        "name": "Ejari Certificate",
        "format": "PDF"
      }
    ],
    "metrics": {
      "totalRequests": 140,
      "completedRequests": 125,
      "avgCompletionTime": 25,
      "satisfactionScore": 90,
      "revenue": 1750000
    },
    "status": "active"
  }
];
