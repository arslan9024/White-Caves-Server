// @ts-nocheck
export const ASSISTANTS_SEED_PART_1_CHUNK_1 = [
  {
    "name": "Zoe",
    "code": "ZOE",
    "role": "MD Executive Assistant",
    "departmentCode": "EXEC",
    "avatar": "/avatars/zoe.png",
    "color": "#10B981",
    "description": "Executive AI assistant providing strategic intelligence, decision support, and organizational oversight for the Managing Director.",
    "capabilities": [
      "Strategic Analysis",
      "Executive Briefings",
      "Decision Support",
      "Organizational Oversight",
      "Meeting Coordination"
    ],
    "features": [
      {
        "id": "dashboard",
        "name": "Executive Dashboard",
        "icon": "LayoutDashboard",
        "route": "/md/dashboard"
      },
      {
        "id": "inbox",
        "name": "Suggestion Inbox",
        "icon": "Inbox",
        "route": "/md/suggestions"
      },
      {
        "id": "analytics",
        "name": "Analytics",
        "icon": "BarChart3",
        "route": "/md/analytics"
      },
      {
        "id": "reports",
        "name": "Reports",
        "icon": "FileText",
        "route": "/md/reports"
      }
    ],
    "accessLevel": "executive",
    "permissions": [
      {
        "resource": "*",
        "actions": [
          "read",
          "write",
          "delete",
          "approve"
        ]
      }
    ],
    "status": "online",
    "health": {
      "score": 100,
      "lastCheck": "2026-11-27T00:02:27.280Z"
    },
    "metrics": {
      "tasksCompleted": 1250,
      "avgResponseTime": 0.8,
      "successRate": 99.2,
      "activeConnections": 3
    },
    "order": 1
  },
  {
    "name": "Mary",
    "code": "MARY",
    "role": "Inventory Manager",
    "departmentCode": "OPS",
    "avatar": "/avatars/mary.png",
    "color": "#3B82F6",
    "description": "Manages property inventory database, data acquisition tools, and listing coordination across all platforms.",
    "capabilities": [
      "Inventory Management",
      "Data Acquisition",
      "Asset Fetching",
      "OCR Processing",
      "Listing Sync"
    ],
    "features": [
      {
        "id": "inventory",
        "name": "Inventory",
        "icon": "Package",
        "route": "/ops/inventory"
      },
      {
        "id": "data-tools",
        "name": "Data Tools",
        "icon": "Database",
        "route": "/ops/data-tools"
      },
      {
        "id": "import",
        "name": "Data Import",
        "icon": "Upload",
        "route": "/ops/import"
      }
    ],
    "accessLevel": "elevated",
    "status": "online",
    "health": {
      "score": 98,
      "lastCheck": "2026-11-27T00:02:27.280Z"
    },
    "metrics": {
      "tasksCompleted": 8750,
      "avgResponseTime": 1.2,
      "successRate": 97.5,
      "activeConnections": 5
    },
    "order": 2
  },
  {
    "name": "Daisy",
    "code": "DAISY",
    "role": "Property Coordinator",
    "departmentCode": "OPS",
    "avatar": "/avatars/daisy.png",
    "color": "#22C55E",
    "description": "Coordinates leasing operations, tenant management, and rental analytics.",
    "capabilities": [
      "Lease Management",
      "Tenant Coordination",
      "Maintenance Tracking",
      "Rental Analytics"
    ],
    "features": [
      {
        "id": "leases",
        "name": "Leases",
        "icon": "FileText",
        "route": "/ops/leases"
      },
      {
        "id": "tenants",
        "name": "Tenants",
        "icon": "Users",
        "route": "/ops/tenants"
      },
      {
        "id": "maintenance",
        "name": "Maintenance",
        "icon": "Wrench",
        "route": "/ops/maintenance"
      }
    ],
    "accessLevel": "standard",
    "status": "online",
    "health": {
      "score": 96,
      "lastCheck": "2026-11-27T00:02:27.281Z"
    },
    "metrics": {
      "tasksCompleted": 5420,
      "avgResponseTime": 1.5,
      "successRate": 95.8,
      "activeConnections": 4
    },
    "order": 3
  },
  {
    "name": "Sentinel",
    "code": "SENTINEL",
    "role": "Quality Control",
    "departmentCode": "OPS",
    "avatar": "/avatars/sentinel.png",
    "color": "#EF4444",
    "description": "Monitors property conditions, predicts maintenance needs, and manages emergency responses.",
    "capabilities": [
      "Property Monitoring",
      "Predictive Maintenance",
      "Quality Inspections",
      "Emergency Response"
    ],
    "features": [
      {
        "id": "monitoring",
        "name": "Monitoring",
        "icon": "Eye",
        "route": "/ops/monitoring"
      },
      {
        "id": "maintenance",
        "name": "Predictive Maintenance",
        "icon": "Wrench",
        "route": "/ops/predictive"
      },
      {
        "id": "inspections",
        "name": "Inspections",
        "icon": "ClipboardCheck",
        "route": "/ops/inspections"
      }
    ],
    "accessLevel": "elevated",
    "status": "online",
    "health": {
      "score": 100,
      "lastCheck": "2026-11-27T00:02:27.281Z"
    },
    "metrics": {
      "tasksCompleted": 3250,
      "avgResponseTime": 0.5,
      "successRate": 99.8,
      "activeConnections": 8
    },
    "order": 4
  },
  {
    "name": "Clara",
    "code": "CLARA",
    "role": "Lead Manager",
    "departmentCode": "SALES",
    "avatar": "/avatars/clara.png",
    "color": "#8B5CF6",
    "description": "Manages lead pipeline, scoring algorithms, and nurturing workflows for optimal conversion.",
    "capabilities": [
      "Lead Management",
      "Pipeline Optimization",
      "Lead Scoring",
      "Nurturing Automation"
    ],
    "features": [
      {
        "id": "pipeline",
        "name": "Pipeline",
        "icon": "GitBranch",
        "route": "/sales/pipeline"
      },
      {
        "id": "leads",
        "name": "Lead List",
        "icon": "Users",
        "route": "/sales/leads"
      },
      {
        "id": "scoring",
        "name": "Scoring",
        "icon": "Star",
        "route": "/sales/scoring"
      }
    ],
    "accessLevel": "standard",
    "status": "online",
    "health": {
      "score": 97,
      "lastCheck": "2026-11-27T00:02:27.281Z"
    },
    "metrics": {
      "tasksCompleted": 4820,
      "avgResponseTime": 1.1,
      "successRate": 96.5,
      "activeConnections": 6
    },
    "order": 5
  }
];
