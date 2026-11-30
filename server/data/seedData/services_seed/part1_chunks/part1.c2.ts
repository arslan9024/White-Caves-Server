// @ts-nocheck
export const SERVICES_SEED_PART_1_CHUNK_2 = [
  {
    "name": "Off-Plan Luxury Projects",
    "code": "LPT-004",
    "category": "Luxury Property Transactions",
    "tier": "premium",
    "description": "Exclusive access to pre-launch developments with early investor pricing",
    "shortDescription": "Pre-launch investment access",
    "icon": "Building2",
    "departmentCode": "SALES",
    "assistantCode": "SOPHIA",
    "workflow": {
      "stages": [
        {
          "order": 1,
          "name": "Project Pipeline",
          "description": "Upcoming project preview",
          "duration": "2-5 days",
          "actions": [
            "Developer briefings",
            "Project comparison",
            "ROI analysis"
          ]
        },
        {
          "order": 2,
          "name": "Early Access",
          "description": "Pre-launch registration",
          "duration": "1-3 days",
          "actions": [
            "Priority registration",
            "Unit selection",
            "Price lock"
          ]
        },
        {
          "order": 3,
          "name": "Payment Planning",
          "description": "Flexible payment structuring",
          "duration": "2-5 days",
          "actions": [
            "Payment plan options",
            "Post-handover plans",
            "Financing coordination"
          ]
        },
        {
          "order": 4,
          "name": "Booking",
          "description": "Reservation completion",
          "duration": "1-2 days",
          "actions": [
            "SPA signing",
            "Initial payment",
            "Registration"
          ]
        },
        {
          "order": 5,
          "name": "Progress Monitoring",
          "description": "Construction updates",
          "duration": "Ongoing",
          "actions": [
            "Site visits",
            "Progress reports",
            "Milestone tracking"
          ]
        }
      ],
      "estimatedDuration": "14-30 days initial, then ongoing",
      "sla": "24 hours response"
    },
    "pricing": {
      "type": "percentage",
      "percentage": 2.5,
      "details": "2-3% (developer paid)"
    },
    "targetAudience": [
      "investors",
      "portfolio_diversifiers",
      "speculative_investors"
    ],
    "metrics": {
      "totalRequests": 312,
      "completedRequests": 245,
      "avgCompletionTime": 28,
      "satisfactionScore": 94,
      "revenue": 18500000
    },
    "order": 4
  },
  {
    "name": "Bulk Portfolio Transactions",
    "code": "LPT-005",
    "category": "Luxury Property Transactions",
    "tier": "corporate",
    "description": "Acquisition/disposal of multiple properties (5+ units) with portfolio optimization",
    "shortDescription": "Multi-property portfolio deals",
    "icon": "Layers",
    "departmentCode": "SALES",
    "assistantCode": "KAIROS",
    "workflow": {
      "stages": [
        {
          "order": 1,
          "name": "Portfolio Analysis",
          "description": "Comprehensive portfolio review",
          "duration": "5-10 days",
          "actions": [
            "Asset inventory",
            "Valuation analysis",
            "Optimization strategy"
          ]
        },
        {
          "order": 2,
          "name": "Deal Structuring",
          "description": "Bulk transaction design",
          "duration": "7-14 days",
          "actions": [
            "Volume discounts",
            "Transaction bundling",
            "Tax efficiency"
          ]
        },
        {
          "order": 3,
          "name": "Institutional Negotiation",
          "description": "Professional negotiations",
          "duration": "14-30 days",
          "actions": [
            "Seller negotiations",
            "Due diligence coordination",
            "Terms finalization"
          ]
        },
        {
          "order": 4,
          "name": "Bulk Transfer",
          "description": "Multi-property transfer",
          "duration": "30-60 days",
          "actions": [
            "Simultaneous transfers",
            "Fund management",
            "Portfolio handover"
          ]
        }
      ],
      "estimatedDuration": "60-120 days",
      "sla": "4 hours response"
    },
    "pricing": {
      "type": "percentage",
      "percentage": 1.25,
      "details": "1-1.5% (volume discount)"
    },
    "targetAudience": [
      "institutional_investors",
      "reits",
      "funds"
    ],
    "metrics": {
      "totalRequests": 18,
      "completedRequests": 12,
      "avgCompletionTime": 95,
      "satisfactionScore": 97,
      "revenue": 48200000
    },
    "order": 5
  },
  {
    "name": "Short-Term Luxury Leasing",
    "code": "PLS-001",
    "category": "Premium Leasing Services",
    "tier": "premium",
    "description": "Premium properties (3-11 months) with full concierge services for executives and productions",
    "shortDescription": "Short-term luxury rentals",
    "icon": "Clock",
    "departmentCode": "OPS",
    "assistantCode": "DAISY",
    "workflow": {
      "stages": [
        {
          "order": 1,
          "name": "Requirements",
          "description": "Short-term needs assessment",
          "duration": "1 day",
          "actions": [
            "Duration confirmation",
            "Amenity requirements",
            "Location preferences"
          ]
        },
        {
          "order": 2,
          "name": "Curated Selection",
          "description": "Property matching",
          "duration": "2-3 days",
          "actions": [
            "Inventory matching",
            "Availability check",
            "Virtual tours"
          ]
        },
        {
          "order": 3,
          "name": "Booking",
          "description": "Reservation and contract",
          "duration": "1-2 days",
          "actions": [
            "Rate confirmation",
            "Contract signing",
            "Deposit payment"
          ]
        },
        {
          "order": 4,
          "name": "Concierge Setup",
          "description": "Property preparation",
          "duration": "1 day",
          "actions": [
            "Deep cleaning",
            "Welcome supplies",
            "Concierge briefing"
          ]
        }
      ],
      "estimatedDuration": "5-7 days",
      "sla": "4 hours response"
    },
    "pricing": {
      "type": "percentage",
      "percentage": 8,
      "details": "8% of rent + setup fee"
    },
    "targetAudience": [
      "executives",
      "seasonal_residents",
      "productions"
    ],
    "metrics": {
      "totalRequests": 245,
      "completedRequests": 218,
      "avgCompletionTime": 5,
      "satisfactionScore": 95,
      "revenue": 4200000
    },
    "order": 6
  }
];
