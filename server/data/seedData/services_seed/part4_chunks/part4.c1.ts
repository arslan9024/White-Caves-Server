// @ts-nocheck
export const SERVICES_SEED_PART_4_CHUNK_1 = [
  {
    "name": "Interior Design & Staging",
    "code": "VAS-001",
    "category": "Value-Added Services",
    "tier": "essential",
    "description": "Luxury interior design for sales enhancement or personalization",
    "shortDescription": "Interior design and staging",
    "icon": "Palette",
    "departmentCode": "MKT",
    "assistantCode": "STELLA",
    "workflow": {
      "stages": [
        {
          "order": 1,
          "name": "Consultation",
          "description": "Design brief",
          "duration": "1-2 days",
          "actions": [
            "Style assessment",
            "Budget setting",
            "Scope definition"
          ]
        },
        {
          "order": 2,
          "name": "Design",
          "description": "Concept development",
          "duration": "5-10 days",
          "actions": [
            "Concept creation",
            "3D renders",
            "Material selection"
          ]
        },
        {
          "order": 3,
          "name": "Execution",
          "description": "Implementation",
          "duration": "2-8 weeks",
          "actions": [
            "Procurement",
            "Installation",
            "Styling"
          ]
        }
      ],
      "estimatedDuration": "3-10 weeks",
      "sla": "48 hours response"
    },
    "pricing": {
      "type": "percentage",
      "percentage": 15,
      "details": "10-20% of project cost"
    },
    "targetAudience": [
      "sellers",
      "new_owners",
      "landlords"
    ],
    "metrics": {
      "totalRequests": 186,
      "completedRequests": 168,
      "avgCompletionTime": 42,
      "satisfactionScore": 95,
      "revenue": 2800000
    },
    "order": 31
  },
  {
    "name": "Property Marketing Premium",
    "code": "VAS-002",
    "category": "Value-Added Services",
    "tier": "essential",
    "description": "Professional photography, drone videography, 3D virtual tours",
    "shortDescription": "Premium property marketing",
    "icon": "Camera",
    "departmentCode": "MKT",
    "assistantCode": "OLIVIA",
    "workflow": {
      "stages": [
        {
          "order": 1,
          "name": "Scheduling",
          "description": "Shoot planning",
          "duration": "1-2 days",
          "actions": [
            "Date scheduling",
            "Property prep",
            "Shot list"
          ]
        },
        {
          "order": 2,
          "name": "Production",
          "description": "Content creation",
          "duration": "1 day",
          "actions": [
            "Photography",
            "Drone footage",
            "Virtual tour capture"
          ]
        },
        {
          "order": 3,
          "name": "Post-production",
          "description": "Editing and delivery",
          "duration": "3-5 days",
          "actions": [
            "Photo editing",
            "Video editing",
            "Tour processing"
          ]
        },
        {
          "order": 4,
          "name": "Distribution",
          "description": "Multi-platform publishing",
          "duration": "1-2 days",
          "actions": [
            "Portal upload",
            "Social posting",
            "Analytics setup"
          ]
        }
      ],
      "estimatedDuration": "7-10 days",
      "sla": "24 hours response"
    },
    "pricing": {
      "type": "fixed",
      "amount": 8000,
      "currency": "AED",
      "details": "AED 3,000-15,000 package"
    },
    "targetAudience": [
      "sellers",
      "landlords"
    ],
    "metrics": {
      "totalRequests": 785,
      "completedRequests": 742,
      "avgCompletionTime": 8,
      "satisfactionScore": 94,
      "revenue": 5936000
    },
    "order": 32
  },
  {
    "name": "Relocation & Settling-In",
    "code": "VAS-003",
    "category": "Value-Added Services",
    "tier": "essential",
    "description": "Visa processing, school placements, utility connections, cultural orientation",
    "shortDescription": "Relocation assistance",
    "icon": "Plane",
    "departmentCode": "OPS",
    "assistantCode": "JUNO",
    "workflow": {
      "stages": [
        {
          "order": 1,
          "name": "Needs Assessment",
          "description": "Relocation requirements",
          "duration": "1-2 days",
          "actions": [
            "Family profiling",
            "Service selection",
            "Timeline planning"
          ]
        },
        {
          "order": 2,
          "name": "Visa & Documentation",
          "description": "Legal requirements",
          "duration": "2-4 weeks",
          "actions": [
            "Visa processing",
            "Emirates ID",
            "License conversions"
          ]
        },
        {
          "order": 3,
          "name": "Setup Services",
          "description": "Daily life setup",
          "duration": "1-2 weeks",
          "actions": [
            "Utilities",
            "Banking",
            "School enrollment"
          ]
        },
        {
          "order": 4,
          "name": "Orientation",
          "description": "Cultural integration",
          "duration": "1-3 days",
          "actions": [
            "City orientation",
            "Cultural briefing",
            "Local tips"
          ]
        }
      ],
      "estimatedDuration": "4-8 weeks",
      "sla": "24 hours response"
    },
    "pricing": {
      "type": "fixed",
      "amount": 15000,
      "currency": "AED",
      "details": "AED 7,500-25,000 per family"
    },
    "targetAudience": [
      "new_residents",
      "corporate_transferees"
    ],
    "metrics": {
      "totalRequests": 124,
      "completedRequests": 112,
      "avgCompletionTime": 35,
      "satisfactionScore": 96,
      "revenue": 1680000
    },
    "order": 33
  }
];
