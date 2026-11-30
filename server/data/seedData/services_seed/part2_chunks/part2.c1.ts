// @ts-nocheck
export const SERVICES_SEED_PART_2_CHUNK_1 = [
  {
    "name": "Full-Service Property Management",
    "code": "PPM-001",
    "category": "Property & Portfolio Management",
    "tier": "essential",
    "description": "End-to-end management: tenant sourcing, rent collection, maintenance, compliance",
    "shortDescription": "Complete property management",
    "icon": "Settings",
    "departmentCode": "OPS",
    "assistantCode": "SENTINEL",
    "workflow": {
      "stages": [
        {
          "order": 1,
          "name": "Onboarding",
          "description": "Property setup",
          "duration": "3-5 days",
          "actions": [
            "Property inspection",
            "Documentation",
            "System setup"
          ]
        },
        {
          "order": 2,
          "name": "Tenant Management",
          "description": "Ongoing tenant relations",
          "duration": "Continuous",
          "actions": [
            "Communication",
            "Issue resolution",
            "Lease renewals"
          ]
        },
        {
          "order": 3,
          "name": "Financial Management",
          "description": "Rent and expenses",
          "duration": "Monthly",
          "actions": [
            "Rent collection",
            "Expense tracking",
            "Owner reporting"
          ]
        },
        {
          "order": 4,
          "name": "Maintenance",
          "description": "Property upkeep",
          "duration": "As needed",
          "actions": [
            "Issue logging",
            "Vendor coordination",
            "Quality control"
          ]
        }
      ],
      "estimatedDuration": "Ongoing service",
      "sla": "4 hours for urgent issues"
    },
    "pricing": {
      "type": "percentage",
      "percentage": 6,
      "details": "4-8% of monthly rent"
    },
    "targetAudience": [
      "absentee_landlords",
      "international_investors"
    ],
    "metrics": {
      "totalRequests": 456,
      "completedRequests": 423,
      "avgCompletionTime": 5,
      "satisfactionScore": 91,
      "revenue": 4200000
    },
    "order": 11
  },
  {
    "name": "Luxury Concierge Services",
    "code": "PPM-002",
    "category": "Property & Portfolio Management",
    "tier": "ultra",
    "description": "24/7 concierge, housekeeping, personal shopping, event planning",
    "shortDescription": "24/7 luxury concierge",
    "icon": "Bell",
    "departmentCode": "OPS",
    "assistantCode": "JUNO",
    "workflow": {
      "stages": [
        {
          "order": 1,
          "name": "Client Profiling",
          "description": "Lifestyle assessment",
          "duration": "1-2 days",
          "actions": [
            "Preference gathering",
            "Service selection",
            "Schedule setup"
          ]
        },
        {
          "order": 2,
          "name": "Service Activation",
          "description": "Concierge team assignment",
          "duration": "1 day",
          "actions": [
            "Team briefing",
            "Contact setup",
            "Emergency protocols"
          ]
        },
        {
          "order": 3,
          "name": "Ongoing Support",
          "description": "24/7 availability",
          "duration": "Continuous",
          "actions": [
            "Request fulfillment",
            "Proactive service",
            "Quality assurance"
          ]
        }
      ],
      "estimatedDuration": "Ongoing service",
      "sla": "15 minutes response"
    },
    "pricing": {
      "type": "subscription",
      "monthly": 5000,
      "details": "AED 2,500-10,000/month"
    },
    "targetAudience": [
      "uhnwi_residents",
      "vip_tenants"
    ],
    "metrics": {
      "totalRequests": 89,
      "completedRequests": 89,
      "avgCompletionTime": 0.5,
      "satisfactionScore": 98,
      "revenue": 3200000
    },
    "order": 12
  },
  {
    "name": "Portfolio Performance Optimization",
    "code": "PPM-003",
    "category": "Property & Portfolio Management",
    "tier": "premium",
    "description": "AI-driven analysis of rental yields, occupancy rates, value appreciation",
    "shortDescription": "Portfolio analytics and optimization",
    "icon": "TrendingUp",
    "departmentCode": "INTEL",
    "assistantCode": "CIPHER",
    "workflow": {
      "stages": [
        {
          "order": 1,
          "name": "Portfolio Audit",
          "description": "Comprehensive review",
          "duration": "5-7 days",
          "actions": [
            "Asset inventory",
            "Performance analysis",
            "Market comparison"
          ]
        },
        {
          "order": 2,
          "name": "Strategy Development",
          "description": "Optimization plan",
          "duration": "3-5 days",
          "actions": [
            "Yield optimization",
            "Rebalancing recommendations",
            "Exit strategies"
          ]
        },
        {
          "order": 3,
          "name": "Implementation",
          "description": "Action execution",
          "duration": "Ongoing",
          "actions": [
            "Action items",
            "Progress tracking",
            "Quarterly reviews"
          ]
        }
      ],
      "estimatedDuration": "Initial 2 weeks, then quarterly",
      "sla": "24 hours response"
    },
    "pricing": {
      "type": "percentage",
      "percentage": 1,
      "details": "1% of portfolio value annually"
    },
    "targetAudience": [
      "portfolio_owners",
      "hnwi"
    ],
    "metrics": {
      "totalRequests": 68,
      "completedRequests": 62,
      "avgCompletionTime": 14,
      "satisfactionScore": 95,
      "revenue": 4800000
    },
    "order": 13
  }
];
