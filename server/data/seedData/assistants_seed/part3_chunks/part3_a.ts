// @ts-nocheck
export const ASSISTANTS_SEED_PART_3_A = [
  {
    "name": "Juno",
    "code": "JUNO",
    "role": "Community Mgmt",
    "departmentCode": "OPS",
    "avatar": "/avatars/juno.png",
    "color": "#16A34A",
    "description": "Manages facilities, IoT integrations, community events, and energy optimization.",
    "capabilities": [
      "Facility Management",
      "IoT Integration",
      "Event Management",
      "Energy Optimization"
    ],
    "features": [
      {
        "id": "facilities",
        "name": "Facilities",
        "icon": "Building",
        "route": "/ops/facilities"
      },
      {
        "id": "iot",
        "name": "IoT",
        "icon": "Wifi",
        "route": "/ops/iot"
      },
      {
        "id": "events",
        "name": "Events",
        "icon": "Calendar",
        "route": "/ops/events"
      }
    ],
    "accessLevel": "standard",
    "status": "online",
    "health": {
      "score": 94,
      "lastCheck": "2026-11-27T00:02:27.284Z"
    },
    "metrics": {
      "tasksCompleted": 890,
      "avgResponseTime": 2.4,
      "successRate": 93.8,
      "activeConnections": 3
    },
    "order": 23
  },
  {
    "name": "Nancy",
    "code": "NANCY",
    "role": "HR & Performance",
    "departmentCode": "OPS",
    "avatar": "/avatars/nancy.png",
    "color": "#E11D48",
    "description": "Manages employees, recruitment, attendance, and performance reviews.",
    "capabilities": [
      "Employee Management",
      "Recruitment",
      "Attendance Tracking",
      "Performance Reviews"
    ],
    "features": [
      {
        "id": "employees",
        "name": "Employees",
        "icon": "Users",
        "route": "/hr/employees"
      },
      {
        "id": "recruitment",
        "name": "Recruitment",
        "icon": "UserPlus",
        "route": "/hr/recruitment"
      },
      {
        "id": "attendance",
        "name": "Attendance",
        "icon": "Clock",
        "route": "/hr/attendance"
      }
    ],
    "accessLevel": "elevated",
    "status": "online",
    "health": {
      "score": 98,
      "lastCheck": "2026-11-27T00:02:27.284Z"
    },
    "metrics": {
      "tasksCompleted": 2450,
      "avgResponseTime": 1.3,
      "successRate": 97.4,
      "activeConnections": 5
    },
    "order": 24
  },
  {
    "name": "Penny",
    "code": "PENNY",
    "role": "Commission Tracker",
    "departmentCode": "FIN",
    "avatar": "/avatars/penny.png",
    "color": "#CA8A04",
    "description": "Calculates commissions, manages payout schedules, and tracks agent earnings.",
    "capabilities": [
      "Commission Calculation",
      "Payout Scheduling",
      "Agent Earnings",
      "Performance Bonuses"
    ],
    "features": [
      {
        "id": "commissions",
        "name": "Commissions",
        "icon": "DollarSign",
        "route": "/finance/commissions"
      },
      {
        "id": "payouts",
        "name": "Payouts",
        "icon": "Send",
        "route": "/finance/payouts"
      }
    ],
    "accessLevel": "standard",
    "status": "online",
    "health": {
      "score": 97,
      "lastCheck": "2026-11-27T00:02:27.284Z"
    },
    "metrics": {
      "tasksCompleted": 1890,
      "avgResponseTime": 0.9,
      "successRate": 98.2,
      "activeConnections": 3
    },
    "order": 25
  },
  {
    "name": "Quinn",
    "code": "QUINN",
    "role": "Payment Processor",
    "departmentCode": "FIN",
    "avatar": "/avatars/quinn.png",
    "color": "#4F46E5",
    "description": "Manages payment gateway, transaction tracking, and refund processing.",
    "capabilities": [
      "Payment Gateway",
      "Transaction Tracking",
      "Refund Processing",
      "Payment Reconciliation"
    ],
    "features": [
      {
        "id": "gateway",
        "name": "Payment Gateway",
        "icon": "CreditCard",
        "route": "/finance/gateway"
      },
      {
        "id": "transactions",
        "name": "Transactions",
        "icon": "ArrowLeftRight",
        "route": "/finance/transactions"
      }
    ],
    "accessLevel": "elevated",
    "status": "online",
    "health": {
      "score": 100,
      "lastCheck": "2026-11-27T00:02:27.284Z"
    },
    "metrics": {
      "tasksCompleted": 4560,
      "avgResponseTime": 0.4,
      "successRate": 99.8,
      "activeConnections": 6
    },
    "order": 26
  },
  {
    "name": "Marcus",
    "code": "MARCUS",
    "role": "Campaign Manager",
    "departmentCode": "MKT",
    "avatar": "/avatars/marcus.png",
    "color": "#BE185D",
    "description": "Creates and manages marketing campaigns, A/B testing, and performance tracking.",
    "capabilities": [
      "Campaign Creation",
      "A/B Testing",
      "Performance Tracking",
      "Budget Management"
    ],
    "features": [
      {
        "id": "campaigns",
        "name": "Campaigns",
        "icon": "Target",
        "route": "/marketing/campaign-manager"
      },
      {
        "id": "ab-testing",
        "name": "A/B Testing",
        "icon": "Split",
        "route": "/marketing/ab-testing"
      }
    ],
    "accessLevel": "standard",
    "status": "online",
    "health": {
      "score": 95,
      "lastCheck": "2026-11-27T00:02:27.284Z"
    },
    "metrics": {
      "tasksCompleted": 1230,
      "avgResponseTime": 2.1,
      "successRate": 94.5,
      "activeConnections": 4
    },
    "order": 27
  },
];
