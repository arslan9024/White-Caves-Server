// @ts-nocheck
export const SERVICES_SEED_PART_2_CHUNK_3 = [
  {
    "name": "Development Site Acquisition",
    "code": "IA-003",
    "category": "Investment Advisory",
    "tier": "corporate",
    "description": "Land sourcing, feasibility studies, and developer partnerships",
    "shortDescription": "Development land acquisition",
    "icon": "MapPin",
    "departmentCode": "SALES",
    "assistantCode": "ATLAS",
    "workflow": {
      "stages": [
        {
          "order": 1,
          "name": "Site Search",
          "description": "Land identification",
          "duration": "2-4 weeks",
          "actions": [
            "Location scouting",
            "Zoning analysis",
            "Availability confirmation"
          ]
        },
        {
          "order": 2,
          "name": "Feasibility",
          "description": "Development viability",
          "duration": "2-3 weeks",
          "actions": [
            "Financial modeling",
            "Regulatory review",
            "Risk assessment"
          ]
        },
        {
          "order": 3,
          "name": "Negotiation",
          "description": "Deal structuring",
          "duration": "3-6 weeks",
          "actions": [
            "Price negotiation",
            "Terms finalization",
            "Due diligence"
          ]
        },
        {
          "order": 4,
          "name": "Acquisition",
          "description": "Transaction completion",
          "duration": "4-8 weeks",
          "actions": [
            "Contract execution",
            "Payment management",
            "Transfer"
          ]
        }
      ],
      "estimatedDuration": "3-6 months",
      "sla": "24 hours response"
    },
    "pricing": {
      "type": "percentage",
      "percentage": 2.5,
      "details": "2-3% of land value"
    },
    "targetAudience": [
      "developers",
      "land_bankers"
    ],
    "metrics": {
      "totalRequests": 28,
      "completedRequests": 18,
      "avgCompletionTime": 120,
      "satisfactionScore": 95,
      "revenue": 12500000
    },
    "order": 18
  },
  {
    "name": "REIT & Fund Investment",
    "code": "IA-004",
    "category": "Investment Advisory",
    "tier": "premium",
    "description": "Access to UAE real estate funds and REIT investment opportunities",
    "shortDescription": "REIT and fund access",
    "icon": "PieChart",
    "departmentCode": "FIN",
    "assistantCode": "FELIX",
    "workflow": {
      "stages": [
        {
          "order": 1,
          "name": "Investor Profiling",
          "description": "Suitability assessment",
          "duration": "1-2 days",
          "actions": [
            "Risk assessment",
            "Investment horizon",
            "Liquidity needs"
          ]
        },
        {
          "order": 2,
          "name": "Fund Selection",
          "description": "Investment matching",
          "duration": "3-5 days",
          "actions": [
            "Fund comparison",
            "Performance analysis",
            "Fee review"
          ]
        },
        {
          "order": 3,
          "name": "Investment",
          "description": "Capital deployment",
          "duration": "3-7 days",
          "actions": [
            "Subscription",
            "Documentation",
            "Fund transfer"
          ]
        },
        {
          "order": 4,
          "name": "Monitoring",
          "description": "Performance tracking",
          "duration": "Ongoing",
          "actions": [
            "NAV updates",
            "Distribution tracking",
            "Rebalancing"
          ]
        }
      ],
      "estimatedDuration": "2-3 weeks initial",
      "sla": "24 hours response"
    },
    "pricing": {
      "type": "percentage",
      "percentage": 1,
      "details": "1% AUM annually"
    },
    "targetAudience": [
      "passive_investors",
      "retirement_planners"
    ],
    "metrics": {
      "totalRequests": 124,
      "completedRequests": 112,
      "avgCompletionTime": 15,
      "satisfactionScore": 93,
      "revenue": 2800000
    },
    "order": 19
  },
  {
    "name": "Exit Strategy Planning",
    "code": "IA-005",
    "category": "Investment Advisory",
    "tier": "premium",
    "description": "Optimal timing and method for property disposal to maximize returns",
    "shortDescription": "Exit strategy consulting",
    "icon": "LogOut",
    "departmentCode": "FIN",
    "assistantCode": "FELIX",
    "workflow": {
      "stages": [
        {
          "order": 1,
          "name": "Portfolio Review",
          "description": "Asset assessment",
          "duration": "3-5 days",
          "actions": [
            "Performance analysis",
            "Market timing",
            "Tax implications"
          ]
        },
        {
          "order": 2,
          "name": "Exit Options",
          "description": "Strategy development",
          "duration": "3-5 days",
          "actions": [
            "Sale scenarios",
            "Timing optimization",
            "Buyer targeting"
          ]
        },
        {
          "order": 3,
          "name": "Execution",
          "description": "Exit implementation",
          "duration": "Variable",
          "actions": [
            "Marketing",
            "Negotiation",
            "Transaction management"
          ]
        }
      ],
      "estimatedDuration": "2-4 weeks planning",
      "sla": "24 hours response"
    },
    "pricing": {
      "type": "percentage",
      "percentage": 1,
      "details": "1% of final sale price"
    },
    "targetAudience": [
      "investors_exiting",
      "portfolio_rebalancers"
    ],
    "metrics": {
      "totalRequests": 68,
      "completedRequests": 58,
      "avgCompletionTime": 21,
      "satisfactionScore": 95,
      "revenue": 3400000
    },
    "order": 20
  }
];
