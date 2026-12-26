export const DEFAULT_OLLAMA_HOST = 'http://localhost:11434';
export const DEFAULT_OLLAMA_MODEL = 'llama3.1:8b-instant';

export const CRAWLER_USER_AGENT =
  'WhiteCavesResearchBot/1.0 (+https://whitecaves.ae; Dubai RERA brokerage research)';
export const SCHEMA_ORG_CONTEXT = 'https://schema.org';
export const SCHEMA_ORG_IN_STOCK = 'https://schema.org/InStock';
export const crawlerWhatsappCtaUrl = (phone: string, text: string): string =>
  `https://wa.me/${phone}?text=${text}`;
export const crawlerDh2RentUrl = (clusterSlug: string): string =>
  `https://whitecaves.ae/rent/damac-hills-2/${clusterSlug}`;
