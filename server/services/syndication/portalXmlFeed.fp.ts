/**
 * portalXmlFeed.fp.ts — Pure FP module (AEG-046)
 *
 * Portal XML Syndication Feed generator.
 * Exports active, Trakheesi-verified, privacy-sanitized DAMAC Hills 2 listings
 * for Property Finder, Bayut, Dubizzle, and Skyloov.
 *
 * AEG-043-P: Auto-excludes doorNumber, plotNumber, sdNumber, municipalityNo,
 * dewaPremiseNo, and owner contacts from syndicated XML.
 */

import { evaluateTrakheesiPermit, maskListingId } from '../compliance/trakheesiGate.fp.js';

export type ListingForFeed = {
  id: string;
  trakheesiPermit: string;
  trakheesiExpiresAt: string;
  status: 'AVAILABLE' | 'LEASED' | 'RESERVED';
  community: string;
  subcommunity: string;
  propertyType: string;
  bedrooms: number;
  bathrooms: number;
  areaSqft: number;
  annualRentAed: number;
  titleEn: string;
  descriptionEn: string;
  titleAr?: string;
  descriptionAr?: string;
  mainPhotoUrl: string;
  photoUrls: string[];
  agentName: string;
  agentPhone: string;
  agentEmail: string;
  branchName: string;
  reraPermitNo: string;
};

/**
 * Check if a listing is eligible for syndication:
 * - Must be AVAILABLE
 * - Trakheesi permit must not have expired
 */
export function isEligibleForFeed(
  listing: ListingForFeed,
  asOf?: Date,
): boolean {
  if (listing.status !== 'AVAILABLE') return false;
  const gate = evaluateTrakheesiPermit(
    {
      id: listing.id,
      title: listing.titleEn,
      trakheesiPermitNo: listing.trakheesiPermit,
      trakheesiExpiryDate: listing.trakheesiExpiresAt,
    },
    asOf ?? new Date(),
  );
  return gate.allowed;
}

/**
 * Escape XML special characters in a string value.
 */
function xmlEscape(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function tag(name: string, value: string | number): string {
  return `    <${name}>${xmlEscape(String(value))}</${name}>`;
}

function cdataTag(name: string, value: string): string {
  return `    <${name}><![CDATA[${value}]]></${name}>`;
}

/**
 * Build a single <property> XML node from an eligible listing.
 * Private fields (door, plot, sd, municipality, dewa, owner contacts)
 * are intentionally excluded per AEG-043-P.
 */
function buildPropertyNode(listing: ListingForFeed): string {
  const photos = listing.photoUrls
    .map((url: any) => `      <url>${xmlEscape(url)}</url>`)
    .join('\n');

  return `  <property>
${tag('reference-number', listing.id)}
${tag('trakheesi-permit', listing.trakheesiPermit)}
${tag('rera-permit', listing.reraPermitNo)}
${tag('offering-type', 'RR')}
${tag('category', 'Residential')}
${tag('property-type', listing.propertyType)}
${cdataTag('title-en', listing.titleEn)}
${listing.titleAr ? cdataTag('title-ar', listing.titleAr) : ''}
${cdataTag('description-en', listing.descriptionEn)}
${listing.descriptionAr ? cdataTag('description-ar', listing.descriptionAr) : ''}
${tag('price', listing.annualRentAed)}
${tag('price-period', 'Yearly')}
${tag('currency', 'AED')}
${tag('bedroom', listing.bedrooms)}
${tag('bathroom', listing.bathrooms)}
${tag('area', listing.areaSqft)}
${tag('area-unit', 'sqft')}
${tag('community', listing.community)}
${tag('sub-community', listing.subcommunity)}
${tag('agent-name', listing.agentName)}
${tag('agent-phone', listing.agentPhone)}
${tag('agent-email', listing.agentEmail)}
${tag('branch', listing.branchName)}
    <photo>
      <url>${xmlEscape(listing.mainPhotoUrl)}</url>
${photos}
    </photo>
  </property>`;
}

/**
 * Generate a full XML feed from a list of listings.
 * Automatically filters ineligible (leased / expired permit) listings.
 */
export function generatePortalXmlFeed(
  listings: ListingForFeed[],
  asOf?: Date,
): string {
  const excludedIds: string[] = [];
  const eligible = listings.filter((l) => {
    const ok = isEligibleForFeed(l, asOf);
    if (!ok) excludedIds.push(maskListingId(l.id));
    return ok;
  });
  if (excludedIds.length > 0) {
    console.warn(`[TrakheesiGate] Excluded ${excludedIds.length} listing(s) from portal XML: ${excludedIds.join(', ')}`);
  }
  const propertyNodes = eligible.map(buildPropertyNode).join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<list last-update="${(asOf ?? new Date()).toISOString()}" version="2.0">
${propertyNodes}
</list>`;
}
