// @ts-nocheck
export const SERVICES_SEED_PART_1_CHUNK_4 = [
  {
    "name": "Serviced Apartment Placement",
    "code": "PLS-005",
    "category": "Premium Leasing Services",
    "tier": "essential",
    "description": "Luxury serviced apartments with hotel amenities for short-term stays",
    "shortDescription": "Serviced apartment booking",
    "icon": "Hotel",
    "departmentCode": "OPS",
    "assistantCode": "DAISY",
    "workflow": {
      "stages": [
        {
          "order": 1,
          "name": "Search",
          "description": "Availability check",
          "duration": "Same day",
          "actions": [
            "Date confirmation",
            "Location matching",
            "Amenity requirements"
          ]
        },
        {
          "order": 2,
          "name": "Selection",
          "description": "Property comparison",
          "duration": "1-2 days",
          "actions": [
            "Options presentation",
            "Virtual tours",
            "Rate comparison"
          ]
        },
        {
          "order": 3,
          "name": "Booking",
          "description": "Reservation",
          "duration": "Same day",
          "actions": [
            "Rate lock",
            "Payment processing",
            "Confirmation"
          ]
        }
      ],
      "estimatedDuration": "1-3 days",
      "sla": "2 hours response"
    },
    "pricing": {
      "type": "percentage",
      "percentage": 10,
      "details": "10% of stay value"
    },
    "targetAudience": [
      "business_travelers",
      "medical_tourism"
    ],
    "metrics": {
      "totalRequests": 312,
      "completedRequests": 298,
      "avgCompletionTime": 1.5,
      "satisfactionScore": 93,
      "revenue": 1250000
    },
    "order": 10
  }
];
