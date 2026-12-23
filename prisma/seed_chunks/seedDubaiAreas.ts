import { PrismaClient } from '@prisma/client';

export interface CountrySeedItem {
  slug: string;
  name: string;
  isoCode: string;
  dialCode: string;
  sortOrder: number;
}

export const COUNTRIES_SEED: readonly CountrySeedItem[] = [
  { slug: 'united-arab-emirates', name: 'United Arab Emirates', isoCode: 'AE', dialCode: '+971', sortOrder: 1 },
  { slug: 'saudi-arabia', name: 'Saudi Arabia', isoCode: 'SA', dialCode: '+966', sortOrder: 2 },
  { slug: 'united-kingdom', name: 'United Kingdom', isoCode: 'GB', dialCode: '+44', sortOrder: 3 },
  { slug: 'india', name: 'India', isoCode: 'IN', dialCode: '+91', sortOrder: 4 },
  { slug: 'russia', name: 'Russia', isoCode: 'RU', dialCode: '+7', sortOrder: 5 },
  { slug: 'united-states', name: 'United States', isoCode: 'US', dialCode: '+1', sortOrder: 6 },
  { slug: 'germany', name: 'Germany', isoCode: 'DE', dialCode: '+49', sortOrder: 7 },
  { slug: 'france', name: 'France', isoCode: 'FR', dialCode: '+33', sortOrder: 8 },
  { slug: 'china', name: 'China', isoCode: 'CN', dialCode: '+86', sortOrder: 9 },
  { slug: 'pakistan', name: 'Pakistan', isoCode: 'PK', dialCode: '+92', sortOrder: 10 },
  { slug: 'egypt', name: 'Egypt', isoCode: 'EG', dialCode: '+20', sortOrder: 11 },
  { slug: 'canada', name: 'Canada', isoCode: 'CA', dialCode: '+1', sortOrder: 12 },
];

export interface EmirateSeedItem {
  slug: string;
  name: string;
  code: string;
  sortOrder: number;
}

export const UAE_EMIRATES_SEED: readonly EmirateSeedItem[] = [
  { slug: 'dubai', name: 'Dubai', code: 'DXB', sortOrder: 1 },
  { slug: 'abu-dhabi', name: 'Abu Dhabi', code: 'AUH', sortOrder: 2 },
  { slug: 'sharjah', name: 'Sharjah', code: 'SHJ', sortOrder: 3 },
  { slug: 'ajman', name: 'Ajman', code: 'AJM', sortOrder: 4 },
  { slug: 'ras-al-khaimah', name: 'Ras Al Khaimah', code: 'RAK', sortOrder: 5 },
  { slug: 'fujairah', name: 'Fujairah', code: 'FJR', sortOrder: 6 },
  { slug: 'umm-al-quwain', name: 'Umm Al Quwain', code: 'UAQ', sortOrder: 7 },
];

export interface DubaiAreaSeedItem {
  slug: string;
  name: string;
  developer: string;
  category: string;
  isPriority: boolean;
  sortOrder: number;
}

export const DUBAI_AREAS_SEED: readonly DubaiAreaSeedItem[] = [
  // White Caves Core Priority Areas
  { slug: 'damac-hills-2', name: 'DAMAC Hills 2', developer: 'DAMAC', category: 'VILLA_COMMUNITY', isPriority: true, sortOrder: 1 },
  { slug: 'damac-hills-1', name: 'DAMAC Hills 1', developer: 'DAMAC', category: 'GOLF_COMMUNITY', isPriority: true, sortOrder: 2 },
  { slug: 'damac-lagoons', name: 'DAMAC Lagoons', developer: 'DAMAC', category: 'WATERFRONT', isPriority: true, sortOrder: 3 },
  { slug: 'the-valley-by-emaar', name: 'The Valley by Emaar', developer: 'Emaar', category: 'VILLA_COMMUNITY', isPriority: true, sortOrder: 4 },

  // Major Emaar Communities
  { slug: 'downtown-dubai', name: 'Downtown Dubai', developer: 'Emaar', category: 'URBAN_HUB', isPriority: false, sortOrder: 10 },
  { slug: 'dubai-hills-estate', name: 'Dubai Hills Estate', developer: 'Emaar', category: 'GOLF_COMMUNITY', isPriority: false, sortOrder: 11 },
  { slug: 'dubai-marina', name: 'Dubai Marina', developer: 'Emaar', category: 'WATERFRONT', isPriority: false, sortOrder: 12 },
  { slug: 'dubai-creek-harbour', name: 'Dubai Creek Harbour', developer: 'Emaar', category: 'WATERFRONT', isPriority: false, sortOrder: 13 },
  { slug: 'emaar-beachfront', name: 'Emaar Beachfront', developer: 'Emaar', category: 'WATERFRONT', isPriority: false, sortOrder: 14 },
  { slug: 'arabian-ranches-1', name: 'Arabian Ranches 1', developer: 'Emaar', category: 'GOLF_COMMUNITY', isPriority: false, sortOrder: 15 },
  { slug: 'arabian-ranches-2', name: 'Arabian Ranches 2', developer: 'Emaar', category: 'VILLA_COMMUNITY', isPriority: false, sortOrder: 16 },
  { slug: 'arabian-ranches-3', name: 'Arabian Ranches 3', developer: 'Emaar', category: 'VILLA_COMMUNITY', isPriority: false, sortOrder: 17 },
  { slug: 'emaar-south', name: 'Emaar South', developer: 'Emaar', category: 'GOLF_COMMUNITY', isPriority: false, sortOrder: 18 },
  { slug: 'rashid-yachts-and-marina', name: 'Rashid Yachts & Marina', developer: 'Emaar', category: 'WATERFRONT', isPriority: false, sortOrder: 19 },
  { slug: 'emirates-hills', name: 'Emirates Hills', developer: 'Emaar', category: 'GOLF_COMMUNITY', isPriority: false, sortOrder: 20 },
  { slug: 'the-meadows', name: 'The Meadows', developer: 'Emaar', category: 'VILLA_COMMUNITY', isPriority: false, sortOrder: 21 },
  { slug: 'the-springs', name: 'The Springs', developer: 'Emaar', category: 'VILLA_COMMUNITY', isPriority: false, sortOrder: 22 },
  { slug: 'the-lakes', name: 'The Lakes', developer: 'Emaar', category: 'VILLA_COMMUNITY', isPriority: false, sortOrder: 23 },
  { slug: 'the-greens', name: 'The Greens', developer: 'Emaar', category: 'URBAN_HUB', isPriority: false, sortOrder: 24 },
  { slug: 'the-views', name: 'The Views', developer: 'Emaar', category: 'URBAN_HUB', isPriority: false, sortOrder: 25 },

  // Major Nakheel Communities
  { slug: 'palm-jumeirah', name: 'Palm Jumeirah', developer: 'Nakheel', category: 'WATERFRONT', isPriority: false, sortOrder: 30 },
  { slug: 'jumeirah-village-circle', name: 'Jumeirah Village Circle (JVC)', developer: 'Nakheel', category: 'URBAN_HUB', isPriority: false, sortOrder: 31 },
  { slug: 'jumeirah-village-triangle', name: 'Jumeirah Village Triangle (JVT)', developer: 'Nakheel', category: 'VILLA_COMMUNITY', isPriority: false, sortOrder: 32 },
  { slug: 'al-furjan', name: 'Al Furjan', developer: 'Nakheel', category: 'VILLA_COMMUNITY', isPriority: false, sortOrder: 33 },
  { slug: 'jumeirah-park', name: 'Jumeirah Park', developer: 'Nakheel', category: 'VILLA_COMMUNITY', isPriority: false, sortOrder: 34 },
  { slug: 'jumeirah-islands', name: 'Jumeirah Islands', developer: 'Nakheel', category: 'WATERFRONT', isPriority: false, sortOrder: 35 },
  { slug: 'dubai-islands', name: 'Dubai Islands', developer: 'Nakheel', category: 'WATERFRONT', isPriority: false, sortOrder: 36 },
  { slug: 'palm-jebel-ali', name: 'Palm Jebel Ali', developer: 'Nakheel', category: 'WATERFRONT', isPriority: false, sortOrder: 37 },
  { slug: 'discovery-gardens', name: 'Discovery Gardens', developer: 'Nakheel', category: 'URBAN_HUB', isPriority: false, sortOrder: 38 },
  { slug: 'international-city', name: 'International City', developer: 'Nakheel', category: 'URBAN_HUB', isPriority: false, sortOrder: 39 },

  // Other Major Dubai Communities & Districts
  { slug: 'business-bay', name: 'Business Bay', developer: 'Dubai Properties', category: 'URBAN_HUB', isPriority: false, sortOrder: 40 },
  { slug: 'jumeirah-beach-residence', name: 'Jumeirah Beach Residence (JBR)', developer: 'Dubai Properties', category: 'WATERFRONT', isPriority: false, sortOrder: 41 },
  { slug: 'jumeirah-lakes-towers', name: 'Jumeirah Lakes Towers (JLT)', developer: 'DMCC', category: 'URBAN_HUB', isPriority: false, sortOrder: 42 },
  { slug: 'mbr-city', name: 'Mohammed Bin Rashid City (MBR City)', developer: 'Meydan', category: 'VILLA_COMMUNITY', isPriority: false, sortOrder: 43 },
  { slug: 'sobha-hartland', name: 'Sobha Hartland', developer: 'Sobha', category: 'WATERFRONT', isPriority: false, sortOrder: 44 },
  { slug: 'tilal-al-ghaf', name: 'Tilal Al Ghaf', developer: 'Majid Al Futtaim', category: 'WATERFRONT', isPriority: false, sortOrder: 45 },
  { slug: 'bluewaters-island', name: 'Bluewaters Island', developer: 'Meraas', category: 'WATERFRONT', isPriority: false, sortOrder: 46 },
  { slug: 'city-walk', name: 'City Walk', developer: 'Meraas', category: 'URBAN_HUB', isPriority: false, sortOrder: 47 },
  { slug: 'difc', name: 'DIFC', developer: 'DIFC', category: 'URBAN_HUB', isPriority: false, sortOrder: 48 },
  { slug: 'town-square', name: 'Town Square', developer: 'Nshama', category: 'VILLA_COMMUNITY', isPriority: false, sortOrder: 49 },
  { slug: 'mudon', name: 'Mudon', developer: 'Dubai Properties', category: 'VILLA_COMMUNITY', isPriority: false, sortOrder: 50 },
  { slug: 'villanova', name: 'Villanova', developer: 'Dubai Properties', category: 'VILLA_COMMUNITY', isPriority: false, sortOrder: 51 },
  { slug: 'serena', name: 'Serena', developer: 'Dubai Properties', category: 'VILLA_COMMUNITY', isPriority: false, sortOrder: 52 },
  { slug: 'arjan', name: 'Arjan', developer: 'Dubai Holding', category: 'URBAN_HUB', isPriority: false, sortOrder: 53 },
  { slug: 'dubai-sports-city', name: 'Dubai Sports City', developer: 'Dubai Sports City', category: 'URBAN_HUB', isPriority: false, sortOrder: 54 },
  { slug: 'motor-city', name: 'Motor City', developer: 'Union Properties', category: 'URBAN_HUB', isPriority: false, sortOrder: 55 },
  { slug: 'dubai-studio-city', name: 'Dubai Studio City', developer: 'TECOM', category: 'URBAN_HUB', isPriority: false, sortOrder: 56 },
  { slug: 'dubai-silicon-oasis', name: 'Dubai Silicon Oasis (DSO)', developer: 'DSOA', category: 'URBAN_HUB', isPriority: false, sortOrder: 57 },
  { slug: 'dubai-investment-park', name: 'Dubai Investment Park (DIP)', developer: 'Dubai Investments', category: 'URBAN_HUB', isPriority: false, sortOrder: 58 },
  { slug: 'al-barari', name: 'Al Barari', developer: 'Al Barari', category: 'VILLA_COMMUNITY', isPriority: false, sortOrder: 59 },
  { slug: 'jumeirah', name: 'Jumeirah (1, 2 & 3)', developer: 'Dubai Municipality', category: 'WATERFRONT', isPriority: false, sortOrder: 60 },
  { slug: 'umm-suqeim', name: 'Umm Suqeim', developer: 'Dubai Municipality', category: 'WATERFRONT', isPriority: false, sortOrder: 61 },
  { slug: 'al-wasl', name: 'Al Wasl', developer: 'Meraas', category: 'URBAN_HUB', isPriority: false, sortOrder: 62 },
  { slug: 'nad-al-sheba', name: 'Nad Al Sheba', developer: 'Meraas', category: 'VILLA_COMMUNITY', isPriority: false, sortOrder: 63 },
];

export async function seedDubaiAreas(prisma: PrismaClient): Promise<number> {
  let uaeCountryId: string | undefined;
  for (const country of COUNTRIES_SEED) {
    const upsertedCountry = await prisma.country.upsert({
      where: { slug: country.slug },
      update: {
        name: country.name,
        isoCode: country.isoCode,
        dialCode: country.dialCode,
        sortOrder: country.sortOrder,
        isActive: true,
      },
      create: {
        slug: country.slug,
        name: country.name,
        isoCode: country.isoCode,
        dialCode: country.dialCode,
        sortOrder: country.sortOrder,
        isActive: true,
      },
    });
    if (country.slug === 'united-arab-emirates') {
      uaeCountryId = upsertedCountry.id;
    }
  }

  let dubaiEmirateId: string | undefined;
  for (const emirate of UAE_EMIRATES_SEED) {
    const upserted = await prisma.emirate.upsert({
      where: { slug: emirate.slug },
      update: {
        name: emirate.name,
        code: emirate.code,
        countryId: uaeCountryId,
        sortOrder: emirate.sortOrder,
        isActive: true,
      },
      create: {
        slug: emirate.slug,
        name: emirate.name,
        code: emirate.code,
        countryId: uaeCountryId,
        sortOrder: emirate.sortOrder,
        isActive: true,
      },
    });
    if (emirate.slug === 'dubai') {
      dubaiEmirateId = upserted.id;
    }
  }

  let count = 0;
  for (const area of DUBAI_AREAS_SEED) {
    await prisma.dubaiArea.upsert({
      where: { slug: area.slug },
      update: {
        name: area.name,
        developer: area.developer,
        category: area.category,
        emirateId: dubaiEmirateId,
        isPriority: area.isPriority,
        sortOrder: area.sortOrder,
        isActive: true,
      },
      create: {
        slug: area.slug,
        name: area.name,
        developer: area.developer,
        category: area.category,
        emirateId: dubaiEmirateId,
        isPriority: area.isPriority,
        sortOrder: area.sortOrder,
        isActive: true,
      },
    });
    count++;
  }
  return count;
}
