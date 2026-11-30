// @ts-nocheck
export const ASSISTANTS_SEED_PART_2_CHUNK_1 = [
  {
    "name": "Maven",
    "code": "MAVEN",
    "role": "Investment Advisor",
    "departmentCode": "FIN",
    "avatar": "/avatars/maven.png",
    "color": "#A855F7",
    "description": "Provides investment portfolio analysis, yield calculations, and tax planning guidance.",
    "capabilities": [
      "Portfolio Analysis",
      "Yield Calculation",
      "Tax Planning",
      "Investment Advice"
    ],
    "features": [
      {
        "id": "portfolio",
        "name": "Portfolio",
        "icon": "PieChart",
        "route": "/finance/portfolio"
      },
      {
        "id": "yields",
        "name": "Yields",
        "icon": "TrendingUp",
        "route": "/finance/yields"
      }
    ],
    "accessLevel": "elevated",
    "status": "online",
    "health": {
      "score": 97,
      "lastCheck": "2026-11-27T00:02:27.282Z"
    },
    "metrics": {
      "tasksCompleted": 1560,
      "avgResponseTime": 2.3,
      "successRate": 96.8,
      "activeConnections": 2
    },
    "order": 12
  },
  {
    "name": "Olivia",
    "code": "OLIVIA",
    "role": "Research Lead",
    "departmentCode": "MKT",
    "avatar": "/avatars/olivia.png",
    "color": "#EC4899",
    "description": "Leads marketing campaigns, social media automation, and market intelligence gathering.",
    "capabilities": [
      "Campaign Management",
      "Social Media",
      "Marketing Automation",
      "Market Intelligence"
    ],
    "features": [
      {
        "id": "campaigns",
        "name": "Campaigns",
        "icon": "Megaphone",
        "route": "/marketing/campaigns"
      },
      {
        "id": "social",
        "name": "Social Media",
        "icon": "Share2",
        "route": "/marketing/social"
      },
      {
        "id": "automation",
        "name": "Automation",
        "icon": "Zap",
        "route": "/marketing/automation"
      }
    ],
    "accessLevel": "standard",
    "status": "online",
    "health": {
      "score": 98,
      "lastCheck": "2026-11-27T00:02:27.282Z"
    },
    "metrics": {
      "tasksCompleted": 3450,
      "avgResponseTime": 1.8,
      "successRate": 97.2,
      "activeConnections": 5
    },
    "order": 13
  },
  {
    "name": "Laila",
    "code": "LAILA",
    "role": "Brand Manager",
    "departmentCode": "COMP",
    "avatar": "/avatars/laila.png",
    "color": "#6366F1",
    "description": "Handles KYC verification, AML monitoring, contract review, and audit trail management.",
    "capabilities": [
      "KYC Verification",
      "AML Monitoring",
      "Contract Review",
      "Audit Trail"
    ],
    "features": [
      {
        "id": "kyc",
        "name": "KYC",
        "icon": "UserCheck",
        "route": "/compliance/kyc"
      },
      {
        "id": "aml",
        "name": "AML",
        "icon": "Shield",
        "route": "/compliance/aml"
      },
      {
        "id": "contracts",
        "name": "Contracts",
        "icon": "FileText",
        "route": "/compliance/contracts"
      }
    ],
    "accessLevel": "elevated",
    "status": "online",
    "health": {
      "score": 100,
      "lastCheck": "2026-11-27T00:02:27.282Z"
    },
    "metrics": {
      "tasksCompleted": 2180,
      "avgResponseTime": 1.2,
      "successRate": 99.5,
      "activeConnections": 3
    },
    "order": 14
  },
  {
    "name": "Henry",
    "code": "HENRY",
    "role": "Compliance Officer",
    "departmentCode": "TECH",
    "avatar": "/avatars/henry.png",
    "color": "#0EA5E9",
    "description": "Manages event logging, audit trails, timeline analytics, and compliance reporting.",
    "capabilities": [
      "Event Logging",
      "Audit Trail",
      "Timeline Analytics",
      "Compliance Reporting"
    ],
    "features": [
      {
        "id": "events",
        "name": "Events",
        "icon": "Activity",
        "route": "/tech/events"
      },
      {
        "id": "audit",
        "name": "Audit Log",
        "icon": "FileSearch",
        "route": "/tech/audit"
      },
      {
        "id": "timeline",
        "name": "Timeline",
        "icon": "Clock",
        "route": "/tech/timeline"
      }
    ],
    "accessLevel": "elevated",
    "status": "online",
    "health": {
      "score": 99,
      "lastCheck": "2026-11-27T00:02:27.282Z"
    },
    "metrics": {
      "tasksCompleted": 15600,
      "avgResponseTime": 0.2,
      "successRate": 99.9,
      "activeConnections": 12
    },
    "order": 15
  },
  {
    "name": "Aurora",
    "code": "AURORA",
    "role": "CTO Intelligence",
    "departmentCode": "TECH",
    "avatar": "/avatars/aurora.png",
    "color": "#7C3AED",
    "description": "Oversees system health, deployments, documentation, and AI governance.",
    "capabilities": [
      "System Monitoring",
      "Deployment Management",
      "Documentation",
      "AI Governance"
    ],
    "features": [
      {
        "id": "systems",
        "name": "Systems Health",
        "icon": "Server",
        "route": "/tech/systems"
      },
      {
        "id": "deployments",
        "name": "Deployments",
        "icon": "Rocket",
        "route": "/tech/deployments"
      },
      {
        "id": "docs",
        "name": "Documentation",
        "icon": "Book",
        "route": "/tech/docs"
      }
    ],
    "accessLevel": "executive",
    "status": "online",
    "health": {
      "score": 100,
      "lastCheck": "2026-11-27T00:02:27.282Z"
    },
    "metrics": {
      "tasksCompleted": 2890,
      "avgResponseTime": 0.5,
      "successRate": 99.7,
      "activeConnections": 6
    },
    "order": 16
  },
  {
    "name": "Hazel",
    "code": "HAZEL",
    "role": "Frontend UX",
    "departmentCode": "TECH",
    "avatar": "/avatars/hazel.png",
    "color": "#84CC16",
    "description": "Manages UI components, design system, accessibility, and theme customization.",
    "capabilities": [
      "UI Components",
      "Design System",
      "Accessibility",
      "Theme Management"
    ],
    "features": [
      {
        "id": "components",
        "name": "Components",
        "icon": "Layers",
        "route": "/tech/components"
      },
      {
        "id": "design",
        "name": "Design System",
        "icon": "Palette",
        "route": "/tech/design"
      }
    ],
    "accessLevel": "standard",
    "status": "online",
    "health": {
      "score": 96,
      "lastCheck": "2026-11-27T00:02:27.283Z"
    },
    "metrics": {
      "tasksCompleted": 1420,
      "avgResponseTime": 1.6,
      "successRate": 95.4,
      "activeConnections": 3
    },
    "order": 17
  }
];
