// @ts-nocheck
export const SERVICES_SEED_PART_3_CHUNK_3 = [
  {
    "code": "WC-SVC-021",
    "name": "Portfolio Management",
    "category": "Financial Services",
    "shortDescription": "Multi-property portfolio services",
    "description": "Comprehensive portfolio management for investors with multiple properties",
    "departmentCode": "FIN",
    "targetAudience": [
      "investors"
    ],
    "pricing": {
      "type": "percentage",
      "percentage": 1
    },
    "workflow": {
      "estimatedDuration": "Ongoing",
      "stages": [
        {
          "order": 1,
          "name": "Portfolio Assessment",
          "duration": "7 days",
          "actions": [
            "Asset valuation",
            "Performance review"
          ]
        },
        {
          "order": 2,
          "name": "Strategy Development",
          "duration": "5 days",
          "actions": [
            "Optimization plan",
            "Risk assessment"
          ]
        },
        {
          "order": 3,
          "name": "Implementation",
          "duration": "Ongoing",
          "actions": [
            "Buy/Sell recommendations",
            "Rebalancing"
          ]
        },
        {
          "order": 4,
          "name": "Reporting",
          "duration": "Quarterly",
          "actions": [
            "Performance reports",
            "Market updates"
          ]
        }
      ]
    },
    "requirements": [
      {
        "name": "Portfolio Details",
        "mandatory": true
      },
      {
        "name": "Investment Goals",
        "mandatory": true
      }
    ],
    "deliverables": [
      {
        "name": "Portfolio Strategy",
        "format": "PDF"
      },
      {
        "name": "Quarterly Reports",
        "format": "PDF"
      },
      {
        "name": "Tax Documentation",
        "format": "PDF"
      }
    ],
    "metrics": {
      "totalRequests": 35,
      "completedRequests": 34,
      "avgCompletionTime": 0,
      "satisfactionScore": 97,
      "revenue": 850000
    },
    "status": "active"
  }
];
