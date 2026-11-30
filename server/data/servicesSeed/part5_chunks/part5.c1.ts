// @ts-nocheck
export const SERVICES_SEED_PART_5_CHUNK_1 = [
  {
    "code": "WC-SVC-029",
    "name": "Property Photography",
    "category": "Marketing",
    "shortDescription": "Professional property photography",
    "description": "High-quality professional photography and videography for property listings",
    "departmentCode": "MKT",
    "targetAudience": [
      "sellers",
      "landlords"
    ],
    "pricing": {
      "type": "fixed",
      "amount": 2500
    },
    "workflow": {
      "estimatedDuration": "3 days",
      "stages": [
        {
          "order": 1,
          "name": "Scheduling",
          "duration": "1 day",
          "actions": [
            "Appointment booking",
            "Preparation tips"
          ]
        },
        {
          "order": 2,
          "name": "Photo Shoot",
          "duration": "1 day",
          "actions": [
            "Interior photos",
            "Exterior photos",
            "Drone shots"
          ]
        },
        {
          "order": 3,
          "name": "Post-processing",
          "duration": "1 day",
          "actions": [
            "Editing",
            "Delivery"
          ]
        }
      ]
    },
    "requirements": [
      {
        "name": "Property Access",
        "mandatory": true
      },
      {
        "name": "Prepared Property",
        "mandatory": false
      }
    ],
    "deliverables": [
      {
        "name": "HD Photos (20+)",
        "format": "Digital"
      },
      {
        "name": "Drone Footage",
        "format": "Video"
      },
      {
        "name": "Floor Plan",
        "format": "PDF"
      }
    ],
    "metrics": {
      "totalRequests": 480,
      "completedRequests": 475,
      "avgCompletionTime": 2,
      "satisfactionScore": 95,
      "revenue": 1200000
    },
    "status": "active"
  },
  {
    "code": "WC-SVC-030",
    "name": "Virtual Tour Creation",
    "category": "Marketing",
    "shortDescription": "3D virtual property tours",
    "description": "Immersive 3D virtual tours using Matterport technology",
    "departmentCode": "MKT",
    "targetAudience": [
      "sellers",
      "landlords",
      "developers"
    ],
    "pricing": {
      "type": "fixed",
      "amount": 4000
    },
    "workflow": {
      "estimatedDuration": "5 days",
      "stages": [
        {
          "order": 1,
          "name": "3D Scanning",
          "duration": "1 day",
          "actions": [
            "Property scan",
            "Data capture"
          ]
        },
        {
          "order": 2,
          "name": "Processing",
          "duration": "2 days",
          "actions": [
            "Cloud processing",
            "Model creation"
          ]
        },
        {
          "order": 3,
          "name": "Enhancement",
          "duration": "2 days",
          "actions": [
            "Hotspots",
            "Information tags",
            "Branding"
          ]
        }
      ]
    },
    "requirements": [
      {
        "name": "Property Access",
        "mandatory": true
      },
      {
        "name": "Staged Property",
        "mandatory": false
      }
    ],
    "deliverables": [
      {
        "name": "Matterport Tour Link",
        "format": "URL"
      },
      {
        "name": "Embedded Player",
        "format": "HTML"
      },
      {
        "name": "Floor Plan",
        "format": "PDF"
      }
    ],
    "metrics": {
      "totalRequests": 180,
      "completedRequests": 175,
      "avgCompletionTime": 4,
      "satisfactionScore": 97,
      "revenue": 720000
    },
    "status": "active"
  },
  {
    "code": "WC-SVC-031",
    "name": "Social Media Marketing",
    "category": "Marketing",
    "shortDescription": "Property social media campaigns",
    "description": "Targeted social media marketing campaigns for property promotion",
    "departmentCode": "MKT",
    "targetAudience": [
      "sellers",
      "landlords",
      "developers"
    ],
    "pricing": {
      "type": "fixed",
      "amount": 6000
    },
    "workflow": {
      "estimatedDuration": "30 days",
      "stages": [
        {
          "order": 1,
          "name": "Strategy",
          "duration": "3 days",
          "actions": [
            "Target audience",
            "Content plan"
          ]
        },
        {
          "order": 2,
          "name": "Content Creation",
          "duration": "5 days",
          "actions": [
            "Graphics",
            "Video content"
          ]
        },
        {
          "order": 3,
          "name": "Campaign Launch",
          "duration": "7 days",
          "actions": [
            "Ads setup",
            "Initial optimization"
          ]
        },
        {
          "order": 4,
          "name": "Optimization",
          "duration": "15 days",
          "actions": [
            "A/B testing",
            "Performance tracking"
          ]
        }
      ]
    },
    "requirements": [
      {
        "name": "Property Photos",
        "mandatory": true
      },
      {
        "name": "Marketing Budget",
        "mandatory": true
      }
    ],
    "deliverables": [
      {
        "name": "Campaign Report",
        "format": "PDF"
      },
      {
        "name": "Lead Report",
        "format": "Excel"
      }
    ],
    "metrics": {
      "totalRequests": 120,
      "completedRequests": 115,
      "avgCompletionTime": 28,
      "satisfactionScore": 88,
      "revenue": 720000
    },
    "status": "active"
  }
];
