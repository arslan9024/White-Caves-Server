/* eslint-disable no-console, @typescript-eslint/no-explicit-any */
import { PrismaClient } from '@prisma/client';

export async function seedProperties(prisma: PrismaClient) {
  console.log('🏠 Creating properties...');
  const properties = await Promise.all([
    prisma.property.create({
      data: {
        title: 'Luxury 3BR Penthouse - Palm Jumeirah',
        description:
          'Stunning full-floor penthouse with panoramic views of the Arabian Gulf. Private pool, marble finishes, smart home automation.',
        type: 'penthouse',
        status: 'available',
        price: 18500000,
        bedrooms: 3,
        bathrooms: 4,
        sqft: 5200,
        location: 'Palm Jumeirah, Dubai',
        area: 'Palm Jumeirah',
        amenities: ['Private Pool', 'Smart Home', 'Concierge', 'Parking (3)', 'Gym'],
        images: ['/images/palm-penthouse-1.jpg'],
        featured: true,
        agentName: 'Clara Mendez',
        userId: agents[0].id,
      },
    }),
    prisma.property.create({
      data: {
        title: 'Modern 2BR Apartment - Downtown Dubai',
        description:
          'High-floor apartment in Boulevard Point with direct Burj Khalifa views. Full amenities including infinity pool and gym.',
        type: 'apartment',
        status: 'available',
        price: 3200000,
        bedrooms: 2,
        bathrooms: 2,
        sqft: 1450,
        location: 'Downtown Dubai',
        area: 'Downtown',
        amenities: ['Pool', 'Gym', 'Concierge', 'Parking'],
        images: ['/images/downtown-2br-1.jpg'],
        featured: true,
        agentName: 'Sophia Chen',
        userId: agents[2].id,
      },
    }),
    prisma.property.create({
      data: {
        title: '5BR Villa - Emirates Hills',
        description:
          'Prestigious golf-course villa with lake views. Landscaped garden, private cinema, staff quarters, double garage.',
        type: 'villa',
        status: 'available',
        price: 42000000,
        bedrooms: 5,
        bathrooms: 6,
        sqft: 12000,
        location: 'Emirates Hills, Dubai',
        area: 'Emirates Hills',
        amenities: ['Private Garden', 'Cinema Room', 'Staff Quarters', 'Double Garage', 'Pool'],
        images: ['/images/emirates-villa-1.jpg'],
        featured: true,
        agentName: 'Mary Thompson',
        userId: agents[1].id,
      },
    }),
    prisma.property.create({
      data: {
        title: 'Studio Apartment - JVC',
        description: 'Brand new studio in Belgravia Heights. Ideal for investors. High ROI area.',
        type: 'apartment',
        status: 'available',
        price: 550000,
        bedrooms: 0,
        bathrooms: 1,
        sqft: 450,
        location: 'Jumeirah Village Circle',
        area: 'JVC',
        amenities: ['Pool', 'Gym', 'Parking'],
        images: [],
        featured: false,
        agentName: 'Daisy Patel',
        userId: agents[3].id,
      },
    }),
    prisma.property.create({
      data: {
        title: '4BR Townhouse - Dubai Hills',
        description:
          'Corner townhouse with park views. Maid room, large terrace, community pool and clubhouse access.',
        type: 'townhouse',
        status: 'reserved',
        price: 4800000,
        bedrooms: 4,
        bathrooms: 4,
        sqft: 3200,
        location: 'Dubai Hills Estate',
        area: 'Dubai Hills',
        amenities: ['Terrace', 'Maid Room', 'Community Pool', 'Parking (2)'],
        images: ['/images/hills-townhouse-1.jpg'],
        featured: false,
        agentName: 'Clara Mendez',
        userId: agents[0].id,
      },
    }),
    prisma.property.create({
      data: {
        title: 'Commercial Office - Business Bay',
        description:
          'Grade A office space in Prism Tower. Floor-to-ceiling windows, fiber optic, ready to move in.',
        type: 'commercial',
        status: 'available',
        price: 2100000,
        bedrooms: 0,
        bathrooms: 2,
        sqft: 1800,
        location: 'Business Bay, Dubai',
        area: 'Business Bay',
        amenities: ['Fiber Optic', 'Central AC', 'Parking (4)', 'Meeting Rooms'],
        images: [],
        featured: false,
        agentName: 'Sophia Chen',
        userId: agents[2].id,
      },
    }),
    prisma.property.create({
      data: {
        title: '1BR Apartment - Dubai Marina',
        description:
          'Fully furnished 1BR with marina views. Walking distance to JBR beach and The Walk.',
        type: 'apartment',
        status: 'rented',
        price: 1800000,
        bedrooms: 1,
        bathrooms: 1,
        sqft: 850,
        location: 'Dubai Marina',
        area: 'Dubai Marina',
        amenities: ['Pool', 'Gym', 'Beach Access', 'Parking'],
        images: ['/images/marina-1br-1.jpg'],
        featured: false,
        agentName: 'Daisy Patel',
        userId: agents[3].id,
      },
    }),
    prisma.property.create({
      data: {
        title: '6BR Mansion - Arabian Ranches',
        description:
          'Grand mansion on double plot. Cinema, home office, landscaped garden with BBQ area, infinity pool.',
        type: 'villa',
        status: 'sold',
        price: 15000000,
        bedrooms: 6,
        bathrooms: 7,
        sqft: 9500,
        location: 'Arabian Ranches, Dubai',
        area: 'Arabian Ranches',
        amenities: ['Private Pool', 'Cinema', 'BBQ Area', 'Garden', 'Staff Quarters'],
        images: ['/images/ranches-mansion-1.jpg'],
        featured: false,
        agentName: 'Mary Thompson',
        userId: agents[1].id,
      },
    }),
  ]);

  console.log(`  ✅ ${properties.length} properties created`);

  return properties;
}
