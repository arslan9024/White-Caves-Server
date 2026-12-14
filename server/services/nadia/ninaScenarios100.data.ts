// server/services/nadia/ninaScenarios100.data.ts (< 350 lines | AEG-042 & AEG-057)
export type NinaScenarioCategory =
  | 'RENT_LANDLORD'
  | 'RENT_TENANT'
  | 'SALE_SELLER'
  | 'SALE_BUYER';

export interface NinaScenarioItem {
  readonly id: number;
  readonly category: NinaScenarioCategory;
  readonly situation: string;
  readonly question: string;
  readonly answer: string;
}

export const NINA_SEPARATED_OPENERS = Object.freeze({
  greetingOnly: 'Hello! Hope you are having a great day.',
  rentAvailabilityInquiry:
    'I wanted to check if your property in DAMAC Hills 2 is currently available for rent.',
  saleAvailabilityInquiry:
    'I wanted to check if your property in DAMAC Hills 2 is currently available for sale.',
});

const RENT_LANDLORD_TOPICS: readonly [string, string, string][] = [
  ['Vacant now', 'Is the unit vacant and ready for immediate move-in?', 'Yes, we can arrange viewings right away and target a 1-2 cheque tenant.'],
  ['Tenanted', 'When does the current Ejari expire?', 'We can pre-market 60 days prior and coordinate viewing windows with the tenant.'],
  ['1 cheque preference', 'Do you accept 1 or 2 cheques?', '1 cheque is preferred; 2-4 cheques can be considered for strong profiles.'],
  ['Furnished', 'Is it furnished or unfurnished?', 'We list both; furnished units command a premium for corporate tenants.'],
  ['Chiller free', 'Is chiller included in the rent?', 'We clarify DEWA and chiller terms upfront so tenants have zero surprises.'],
  ['Security deposit', 'What deposit is required?', 'Standard 5% unfurnished or 10% furnished refundable security deposit.'],
  ['Agency fee', 'What is the standard leasing fee?', '5% of annual rent paid by the tenant; landlord listing is zero-fee.'],
  ['Maintenance cap', 'How is minor maintenance handled?', 'Standard AED 500-1000 minor maintenance cap for tenant, major by landlord.'],
  ['Pets allowed', 'Are pets permitted?', 'We note pet policy clearly to match qualified pet-friendly tenants.'],
  ['Keys / access', 'Where are the keys held for viewings?', 'We can hold keys or coordinate access with 24h notice.'],
  ['Title deed ready', 'Is the Title Deed / Oqood ready for Ejari?', 'Yes, Ejari registration requires Title Deed and landlord Emirates ID/passport.'],
  ['DEWA active', 'Is DEWA currently connected?', 'Active DEWA helps during viewings; tenant transfers it upon Ejari.'],
  ['Price flexibility', 'Is the asking rent negotiable?', 'We present market comps and only bring serious offers near your target.'],
  ['Short-term vs annual', 'Do you prefer annual Ejari or holiday home?', 'Annual Ejari gives steady 1-4 cheque income with lower turnover.'],
  ['Paint / deep clean', 'Will the unit be repainted before handover?', 'Fresh paint and deep cleaning significantly speed up lease signing.'],
  ['Parking bays', 'How many covered parking spaces are included?', 'We highlight exact covered parking count in the listing.'],
  ['Cluster location', 'Which cluster in DAMAC Hills 2 is it in?', 'We share only the cluster name publicly, keeping unit/plot private.'],
  ['Viewing hours', 'What times work best for viewings?', 'We schedule qualified prospects during 10 AM - 7 PM GST.'],
  ['Corporate tenant', 'Are you open to corporate company leases?', 'Corporate leases often offer 1-cheque stability and long renewals.'],
  ['Renewal notice', 'Did the previous tenant give 90-day notice?', 'We verify notice dates to ensure smooth legal handover.'],
  ['Service charges', 'Are service charges up to date?', 'Up-to-date service charges ensure smooth community access passes.'],
  ['Appliances included', 'Are kitchen appliances included?', 'Built-in appliances are documented in the handover inventory list.'],
  ['Garden / landscaping', 'Is the garden landscaped?', 'Landscaped townhouses lease 30% faster in DAMAC Hills 2.'],
  ['Maid room', 'Does the layout include a maid room?', '3BR+M and 4BR layouts are in high demand for families.'],
  ['Exclusive listing', 'Would you like priority marketing?', 'We can feature your property to our active pre-qualified tenant pool.'],
];

const RENT_TENANT_TOPICS: readonly [string, string, string][] = [
  ['Budget check', 'What is your annual rent budget in AED?', 'We match options within your exact budget and cheque preference.'],
  ['Move-in date', 'When are you planning to move in?', 'Knowing your target date helps us prioritize vacant-now units.'],
  ['Bedroom count', 'Are you looking for a 3BR, 4BR, or apartment?', 'We have townhouses and apartments across multiple DH2 clusters.'],
  ['Cheque count', 'How many cheques do you prefer?', 'Most landlords accept 1-4 cheques; some offer 6 cheques.'],
  ['Family vs sharing', 'Is this for a family?', 'DAMAC Hills 2 is a family community with parks, pools, and Water Town.'],
  ['Pet friendly', 'Do you have any pets?', 'We filter pet-friendly landlords so you have no issues at move-in.'],
  ['Furnished preference', 'Do you need furnished or unfurnished?', 'We can show both furnished and unfurnished options in one tour.'],
  ['Commute / access', 'Do you commute via Al Qudra or Emirates Road?', 'DH2 has direct access to E611 and Al Qudra Road (D63).'],
  ['Viewing availability', 'When are you available for a viewing?', 'We can book a back-to-back cluster tour tomorrow between 10 AM and 6 PM.'],
  ['Emirates ID ready', 'Do you have your Emirates ID and cheque book ready?', 'Having EID and cheques ready lets us lock the unit immediately.'],
  ['Deposit terms', 'How much is the security deposit?', '5% unfurnished or 10% furnished, refundable at end of tenancy.'],
  ['Ejari fee', 'Who pays for Ejari registration?', 'Standard Ejari registration is around AED 220 via Dubai REST/typing center.'],
  ['DEWA deposit', 'What is the DEWA security deposit?', 'AED 2,000 for apartments and AED 4,000 for villas/townhouses.'],
  ['Community amenities', 'Are Water Town and sports facilities included?', 'Yes, residents enjoy pools, gyms, Malibu Beach, and parks.'],
  ['School proximity', 'Are there nurseries or schools nearby?', 'Yes, nurseries in DH2 and schools within 15-20 mins on Al Qudra.'],
  ['Maid room need', 'Do you require a maid room?', 'We can filter specifically for 3BR+Maid or 4BR+Maid layouts.'],
  ['Single row vs back-to-back', 'Do you prefer single-row privacy?', 'Single-row units offer extra privacy and open views.'],
  ['Corner unit', 'Are you interested in a corner plot?', 'Corner units provide larger L-shaped gardens for families.'],
  ['Current lease expiry', 'When does your current Ejari end?', 'We align your handover date to avoid paying double rent.'],
  ['Offer submission', 'Would you like to submit an offer today?', 'A written offer with cheque copy secures priority with the landlord.'],
  ['Maintenance responsibility', 'Who covers AC and plumbing?', 'Landlord covers major MEP; tenant covers minor wear-and-tear.'],
  ['Renewal cap', 'How are rent increases regulated?', 'All renewals follow the official RERA Rental Index calculator.'],
  ['Parking needs', 'How many cars do you have?', 'Townhouses include 2 covered parking bays.'],
  ['Shortlist tour', 'Can we tour 3 units in one visit?', 'Yes, we group 3 matching units in 45 minutes.'],
  ['Direct WhatsApp updates', 'Would you like instant alerts for new listings?', 'I can send you verified new listings before they hit portals.'],
];

const SALE_SELLER_TOPICS: readonly [string, string, string][] = [
  ['Asking price', 'What is your target net selling price in AED?', 'We benchmark against recent DLD transactions in your exact cluster.'],
  ['Mortgage status', 'Is the property mortgaged or cash-free?', 'We handle both cash-free and mortgaged liability-letter transfers.'],
  ['Title Deed vs Oqood', 'Is the Title Deed issued?', 'Title Deed properties qualify for both cash and mortgage buyers.'],
  ['Occupancy', 'Is it vacant on transfer or tenanted?', 'Vacant-on-transfer units command strong end-user buyer premiums.'],
  ['Tenanted notice', 'Has a 12-month notarized eviction notice been served?', 'We verify notice dates so buyers know exact possession timelines.'],
  ['DLD 4% fee', 'Who pays the 4% DLD transfer fee?', 'Standard market practice is buyer pays 4% DLD, unless negotiated.'],
  ['NOC process', 'How long does the developer NOC take?', 'DAMAC NOC typically takes 3-5 working days once service charges are cleared.'],
  ['Service charge clearance', 'Are all DAMAC service charges paid?', 'Cleared service charges are required before NOC issuance.'],
  ['Form A', 'Are you open to signing RERA Form A for marketing?', 'Form A is required by DLD to legally advertise your property.'],
  ['Viewing coordination', 'When can qualified buyers view?', 'We pre-qualify buyers (cash/pre-approved) before booking viewings.'],
  ['Cash vs mortgage buyer', 'Are you open to mortgage buyers?', 'Pre-approved mortgage buyers expand your pool by 60%.'],
  ['Valuation', 'Would you like a free DLD-backed market valuation?', 'We provide recent cluster transfer prices to position your unit competitively.'],
  ['Upgrades', 'Have you done any garden or interior upgrades?', 'Upgrades are highlighted to justify above-average pricing.'],
  ['Plot size', 'What is the plot and BUA size?', 'Larger plots in corner/single-row positions attract premium offers.'],
  ['Power of Attorney', 'Are you in Dubai or selling via POA?', 'We coordinate seamlessly with Dubai-attested POAs and Trustee offices.'],
  ['Trustee transfer', 'Which DLD Trustee office is used?', 'Transfers are completed at any authorized DLD Real Estate Trustee.'],
  ['Deposit cheque', 'What booking deposit is standard?', '10% security deposit cheque held by the agency upon Form F signing.'],
  ['Timeline to sell', 'How soon are you looking to close?', 'Cash deals close in 7-14 days; mortgage deals in 30-45 days.'],
  ['Multiple offers', 'How do you handle competing offers?', 'We present all written offers transparently for your decision.'],
  ['Privacy', 'Will my unit number be kept private?', 'Yes, we never publish unit/plot numbers or owner contacts publicly.'],
  ['Distress vs market', 'Are you aiming for a quick cash exit or top market price?', 'We tailor the buyer outreach strategy to your exact timeline.'],
  ['Payment plan remaining', 'Is there any post-handover payment plan?', 'Remaining developer installments can be transferred to the buyer.'],
  ['Keys availability', 'Can we arrange same-day buyer tours?', 'Easy access significantly increases Form F conversion rates.'],
  ['Exclusive mandate', 'Would you like dedicated buyer-pool blasting?', 'We match your property directly to active DH2 buyers.'],
  ['Next step', 'Can we schedule a quick 10-minute valuation call?', 'I can share today’s comparable sales and buyer demand.'],
];

const SALE_BUYER_TOPICS: readonly [string, string, string][] = [
  ['Cash or mortgage', 'Are you buying with cash or a mortgage?', 'Cash buyers can close in 7-14 days; we also assist with bank pre-approval.'],
  ['Budget range', 'What is your target purchase budget in AED?', 'We have options from AED 1.2M townhouses to luxury villas.'],
  ['End-user vs investor', 'Is this for living or rental investment?', 'DH2 offers 6-8% gross rental yields and strong capital appreciation.'],
  ['Bedroom preference', 'Are you looking for 3BR, 4BR, or 5BR?', 'We match layouts to your family size or ROI target.'],
  ['Vacant vs tenanted', 'Do you need vacant on transfer?', 'We filter vacant-on-transfer units for immediate move-in.'],
  ['Pre-approval', 'Do you already have a bank pre-approval?', 'Pre-approval strengthens your Form F offer with sellers.'],
  ['DLD fees', 'What are the total closing costs?', 'Budget ~4% DLD fee + ~AED 4,200 Trustee fee + 2% agency fee.'],
  ['Golden Visa', 'Does a AED 2M+ purchase qualify for Golden Visa?', 'Yes, properties valued at AED 2M+ qualify for the 10-year UAE Golden Visa.'],
  ['Single row', 'Do you prefer single-row or park-facing?', 'We prioritize single-row and park-facing inventory in your tour.'],
  ['Cluster preference', 'Any preferred cluster in DAMAC Hills 2?', 'We cover Vardon, Albizia, Juniper, Pacifika, Victoria, and more.'],
  ['Viewing schedule', 'When can we tour your top 3 matches?', 'We can arrange a 1-hour guided tour tomorrow.'],
  ['ROI estimate', 'What is the expected annual rent?', 'We share verified Ejari rental comps for your exact layout.'],
  ['Service charges', 'What are the annual service charges?', 'Typically AED 3-4 per sq ft; we provide exact figures per cluster.'],
  ['Handover timeline', 'Are you looking for ready or off-plan?', 'Ready units generate immediate rent or move-in; off-plan offers payment plans.'],
  ['Form F (MOU)', 'How does the booking process work?', 'We sign RERA Form F with a 10% deposit cheque, then apply for NOC.'],
  ['Deposit protection', 'Is the 10% deposit cheque cashed?', 'No, it is held safely in trust until transfer at the DLD Trustee.'],
  ['Snagging', 'Can we do a property inspection before transfer?', 'Yes, we arrange a full snagging check prior to handover.'],
  ['Mortgage valuation', 'How long does bank valuation take?', 'Usually 3-5 working days after Form F signing.'],
  ['Non-resident buyer', 'Can non-residents buy in DAMAC Hills 2?', 'Yes, DH2 is 100% freehold for all nationalities.'],
  ['Company purchase', 'Can I buy under a Dubai company/LLC?', 'Yes, freehold transfers to UAE LLCs and DIFC/ADGM foundations are supported.'],
  ['Resale liquidity', 'How liquid is DAMAC Hills 2?', 'DH2 is one of Dubai’s highest-volume townhouse transaction communities.'],
  ['Amenities', 'What lifestyle amenities are completed?', 'Malibu Beach, Wave Pool, Paintball, Sports Town, and Carrefour are operational.'],
  ['Negotiation', 'Is there room to negotiate on asking price?', 'We negotiate directly with motivated sellers using DLD comps.'],
  ['Shortlist', 'Shall I send 3 verified listings with floorplans?', 'I can share curated options right here on WhatsApp.'],
  ['Offer readiness', 'Would you like to place an offer on your favorite unit?', 'A signed offer lets us lock the price before another buyer steps in.'],
];

function buildCategory(
  category: NinaScenarioCategory,
  startId: number,
  rows: readonly [string, string, string][]
): NinaScenarioItem[] {
  return rows.map(([situation, question, answer], idx) => ({
    id: startId + idx,
    category,
    situation,
    question,
    answer,
  }));
}

export const NINA_100_SCENARIOS: readonly NinaScenarioItem[] = Object.freeze([
  ...buildCategory('RENT_LANDLORD', 1, RENT_LANDLORD_TOPICS),
  ...buildCategory('RENT_TENANT', 26, RENT_TENANT_TOPICS),
  ...buildCategory('SALE_SELLER', 51, SALE_SELLER_TOPICS),
  ...buildCategory('SALE_BUYER', 76, SALE_BUYER_TOPICS),
]);
