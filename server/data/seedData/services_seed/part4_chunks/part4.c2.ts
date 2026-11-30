// @ts-nocheck
export const SERVICES_SEED_PART_4_CHUNK_2 = [
  {
    "name": "Lifestyle Concierge",
    "code": "VAS-004",
    "category": "Value-Added Services",
    "tier": "ultra",
    "description": "Restaurant reservations, event tickets, club memberships, yacht charters",
    "shortDescription": "Lifestyle management",
    "icon": "Sparkles",
    "departmentCode": "OPS",
    "assistantCode": "JUNO",
    "workflow": {
      "stages": [
        {
          "order": 1,
          "name": "Preference Profiling",
          "description": "Lifestyle assessment",
          "duration": "1 day",
          "actions": [
            "Interest mapping",
            "Preference documentation",
            "Contact list"
          ]
        },
        {
          "order": 2,
          "name": "Service Activation",
          "description": "Concierge setup",
          "duration": "1 day",
          "actions": [
            "Team assignment",
            "Priority protocols",
            "Communication setup"
          ]
        },
        {
          "order": 3,
          "name": "Ongoing Service",
          "description": "Request fulfillment",
          "duration": "Continuous",
          "actions": [
            "Request handling",
            "Proactive suggestions",
            "Quality assurance"
          ]
        }
      ],
      "estimatedDuration": "Ongoing service",
      "sla": "1 hour response"
    },
    "pricing": {
      "type": "subscription",
      "monthly": 1500,
      "details": "AED 1,500/month retainer"
    },
    "targetAudience": [
      "vip_clients",
      "tenants"
    ],
    "metrics": {
      "totalRequests": 86,
      "completedRequests": 86,
      "avgCompletionTime": 0.5,
      "satisfactionScore": 98,
      "revenue": 1548000
    },
    "order": 34
  },
  {
    "name": "AI-Powered Market Alerts",
    "code": "VAS-005",
    "category": "Value-Added Services",
    "tier": "basic",
    "description": "Personalized property alerts based on AI learning of preferences",
    "shortDescription": "Smart property alerts",
    "icon": "Bell",
    "departmentCode": "TECH",
    "assistantCode": "MARY",
    "workflow": {
      "stages": [
        {
          "order": 1,
          "name": "Preference Setup",
          "description": "Alert configuration",
          "duration": "30 min",
          "actions": [
            "Property criteria",
            "Budget range",
            "Location preferences"
          ]
        },
        {
          "order": 2,
          "name": "AI Learning",
          "description": "Preference refinement",
          "duration": "Ongoing",
          "actions": [
            "Interaction tracking",
            "Preference updates",
            "Algorithm tuning"
          ]
        },
        {
          "order": 3,
          "name": "Alert Delivery",
          "description": "Match notifications",
          "duration": "Real-time",
          "actions": [
            "Match identification",
            "Alert dispatch",
            "Feedback collection"
          ]
        }
      ],
      "estimatedDuration": "Ongoing service",
      "sla": "Real-time alerts"
    },
    "pricing": {
      "type": "subscription",
      "monthly": 500,
      "details": "AED 500/month"
    },
    "targetAudience": [
      "all_registered_clients"
    ],
    "metrics": {
      "totalRequests": 1245,
      "completedRequests": 1245,
      "avgCompletionTime": 0.1,
      "satisfactionScore": 89,
      "revenue": 622500
    },
    "order": 35
  },
  {
    "name": "White Caves AI Platform Access",
    "code": "TS-001",
    "category": "Technology Services",
    "tier": "ultra",
    "description": "Premium access to all 32 AI assistants for personal use",
    "shortDescription": "Full AI platform access",
    "icon": "Bot",
    "departmentCode": "TECH",
    "assistantCode": "AURORA",
    "workflow": {
      "stages": [
        {
          "order": 1,
          "name": "Subscription",
          "description": "Account activation",
          "duration": "1 day",
          "actions": [
            "Account upgrade",
            "Access provisioning",
            "Training session"
          ]
        },
        {
          "order": 2,
          "name": "Onboarding",
          "description": "Platform training",
          "duration": "2-3 hours",
          "actions": [
            "Feature walkthrough",
            "Use case examples",
            "Support setup"
          ]
        },
        {
          "order": 3,
          "name": "Active Use",
          "description": "Ongoing access",
          "duration": "Continuous",
          "actions": [
            "AI assistant usage",
            "Feature updates",
            "Premium support"
          ]
        }
      ],
      "estimatedDuration": "Annual subscription",
      "sla": "30 minutes response"
    },
    "pricing": {
      "type": "subscription",
      "annual": 10000,
      "details": "AED 10,000/year"
    },
    "targetAudience": [
      "uhnwi_clients",
      "corporate_accounts"
    ],
    "metrics": {
      "totalRequests": 48,
      "completedRequests": 48,
      "avgCompletionTime": 1,
      "satisfactionScore": 97,
      "revenue": 480000
    },
    "order": 36
  },
  {
    "name": "Digital Portfolio Dashboard",
    "code": "TS-002",
    "category": "Technology Services",
    "tier": "premium",
    "description": "Real-time dashboard of property portfolio performance",
    "shortDescription": "Portfolio analytics dashboard",
    "icon": "LayoutDashboard",
    "departmentCode": "TECH",
    "assistantCode": "AURORA",
    "workflow": {
      "stages": [
        {
          "order": 1,
          "name": "Data Integration",
          "description": "Property data sync",
          "duration": "2-3 days",
          "actions": [
            "Property linking",
            "Data import",
            "Metric configuration"
          ]
        },
        {
          "order": 2,
          "name": "Dashboard Setup",
          "description": "Customization",
          "duration": "1-2 days",
          "actions": [
            "Layout selection",
            "KPI configuration",
            "Alert setup"
          ]
        },
        {
          "order": 3,
          "name": "Go Live",
          "description": "Dashboard activation",
          "duration": "1 day",
          "actions": [
            "User training",
            "Access provisioning",
            "Support handoff"
          ]
        }
      ],
      "estimatedDuration": "1 week setup",
      "sla": "4 hours for issues"
    },
    "pricing": {
      "type": "subscription",
      "monthly": 2500,
      "details": "AED 2,500/month"
    },
    "targetAudience": [
      "portfolio_owners"
    ],
    "metrics": {
      "totalRequests": 86,
      "completedRequests": 82,
      "avgCompletionTime": 5,
      "satisfactionScore": 94,
      "revenue": 2580000
    },
    "order": 37
  }
];
