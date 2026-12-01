/**
 * DAMAC Hills 2 Knowledge Base & Master Community Specs
 * Strongly-typed property & community reference for Linda AI Bot.
 */

export interface CommunityCoordinates {
  latitude: number;
  longitude: number;
}

export interface CommunityProject {
  name: string;
  alternateName: string;
  location: {
    emirate: string;
    area: string;
    coordinates: CommunityCoordinates;
    nearbyLandmarks: string[];
  };
  developer: {
    name: string;
    founded: number;
    headquarters: string;
    website: string;
  };
  projectStatus: string;
  launchYear: number;
  handoverYear: number;
  projectType: string[];
  totalUnits: number;
  totalArea: string;
}

export interface DamacHills2AccurateData {
  project: CommunityProject;
  clusters: any;
  propertyTypes: any;
  pricing: any;
  amenities: any;
  transportation: any;
  schools: any;
  medicalFacilities: any;
  shoppingMalls: any;
  recreation: any;
  dining: any;
  security: any;
  utilities: any;
  services: any;
  ownership: any;
  management: any;
  statistics: any;
  connectivity: any;
  investmentPotential: any;
  documentationRequired: any;
  datasources: any;
}

import { damac_part1 } from './damacHills2_chunks/damac_part1.js';
import { damac_part2 } from './damacHills2_chunks/damac_part2.js';
import { damac_part3 } from './damacHills2_chunks/damac_part3.js';

export const DAMAC_HILLS_2_ACCURATE: DamacHills2AccurateData = {
  project: damac_part1.project,
  clusters: {
    ...damac_part1.clusters,
    clustersList: [
      ...(damac_part1.clusters?.clustersList || []),
      ...(damac_part2.clusters_part2 || []),
    ],
  },
  propertyTypes: damac_part2.propertyTypes,
  pricing: damac_part2.pricing,
  ...damac_part3,
} as const;

// --- Helper Functions ---
export const getCommunityOverview = () => DAMAC_HILLS_2_ACCURATE.project;
export const getClustersList = () => DAMAC_HILLS_2_ACCURATE.clusters?.clustersList || [];
export const getAmenities = () => DAMAC_HILLS_2_ACCURATE.amenities;
export const getPricingOverview = () => DAMAC_HILLS_2_ACCURATE.pricing;

export default DAMAC_HILLS_2_ACCURATE;

