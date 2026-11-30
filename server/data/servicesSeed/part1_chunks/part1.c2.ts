// @ts-nocheck
export const SERVICES_SEED_PART_1_CHUNK_2 = [
  {
    "code": "WC-SVC-003",
    "name": "Secondary Market Sale",
    "category": "Property Sales",
    "shortDescription": "Professional resale property services",
    "description": "Full-service secondary market sale with valuation, marketing, and transaction management",
    "departmentCode": "SALES",
    "targetAudience": [
      "sellers",
      "landlords"
    ],
    "pricing": {
      "type": "percentage",
      "percentage": 2
    },
    "workflow": {
      "estimatedDuration": "90 days",
      "stages": [
        {
          "order": 1,
          "name": "Property Valuation",
          "duration": "3 days",
          "actions": [
            "Market comparison",
            "Expert assessment"
          ]
        },
        {
          "order": 2,
          "name": "Photography & Staging",
          "duration": "5 days",
          "actions": [
            "Professional photos",
            "Virtual tours"
          ]
        },
        {
          "order": 3,
          "name": "Portal Listing",
          "duration": "2 days",
          "actions": [
            "Multi-portal listing",
            "Marketing launch"
          ]
        },
        {
          "order": 4,
          "name": "Buyer Viewings",
          "duration": "30 days",
          "actions": [
            "Viewing coordination",
            "Feedback collection"
          ]
        },
        {
          "order": 5,
          "name": "Offer Negotiation",
          "duration": "14 days",
          "actions": [
            "Offer management",
            "Counter-offers"
          ]
        },
        {
          "order": 6,
          "name": "Contract & NOC",
          "duration": "21 days",
          "actions": [
            "SPA drafting",
            "NOC application"
          ]
        },
        {
          "order": 7,
          "name": "Transfer",
          "duration": "14 days",
          "actions": [
            "DLD transfer",
            "Payment coordination"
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
        "name": "NOC from Developer",
        "mandatory": true
      }
    ],
    "deliverables": [
      {
        "name": "Buyer SPA",
        "format": "PDF"
      },
      {
        "name": "Transfer Documentation",
        "format": "Physical"
      },
      {
        "name": "Payment Confirmation",
        "format": "PDF"
      }
    ],
    "metrics": {
      "totalRequests": 320,
      "completedRequests": 285,
      "avgCompletionTime": 78,
      "satisfactionScore": 92,
      "revenue": 9600000
    },
    "status": "active"
  },
  {
    "code": "WC-SVC-004",
    "name": "Property Acquisition",
    "category": "Property Sales",
    "shortDescription": "Buyer representation and property search",
    "description": "Dedicated buyer representation service including property search, due diligence, and purchase support",
    "departmentCode": "SALES",
    "targetAudience": [
      "buyers",
      "investors"
    ],
    "pricing": {
      "type": "percentage",
      "percentage": 1
    },
    "workflow": {
      "estimatedDuration": "60 days",
      "stages": [
        {
          "order": 1,
          "name": "Requirement Analysis",
          "duration": "3 days",
          "actions": [
            "Needs assessment",
            "Budget planning"
          ]
        },
        {
          "order": 2,
          "name": "Property Search",
          "duration": "14 days",
          "actions": [
            "Market search",
            "Property matching"
          ]
        },
        {
          "order": 3,
          "name": "Shortlist Review",
          "duration": "7 days",
          "actions": [
            "Comparative analysis",
            "Recommendation"
          ]
        },
        {
          "order": 4,
          "name": "Viewings",
          "duration": "14 days",
          "actions": [
            "Property tours",
            "Expert guidance"
          ]
        },
        {
          "order": 5,
          "name": "Negotiation Support",
          "duration": "7 days",
          "actions": [
            "Offer preparation",
            "Price negotiation"
          ]
        },
        {
          "order": 6,
          "name": "Transaction Coordination",
          "duration": "14 days",
          "actions": [
            "Documentation",
            "Transfer support"
          ]
        }
      ]
    },
    "requirements": [
      {
        "name": "Emirates ID or Passport",
        "mandatory": true
      },
      {
        "name": "Budget Confirmation",
        "mandatory": true
      }
    ],
    "deliverables": [
      {
        "name": "Property Shortlist Report",
        "format": "PDF"
      },
      {
        "name": "Purchase Documentation",
        "format": "Physical/PDF"
      }
    ],
    "metrics": {
      "totalRequests": 450,
      "completedRequests": 398,
      "avgCompletionTime": 52,
      "satisfactionScore": 95,
      "revenue": 6750000
    },
    "status": "active"
  }
];
