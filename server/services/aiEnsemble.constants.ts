/**
 * AI Ensemble Provider Constants (AEG-042 / TURING-SSOT-021)
 */

export const AI_ENSEMBLE_PROVIDERS = {
  groq: {
    name: 'Groq',
    baseUrl: 'https://api.groq.com/openai/v1',
    model: 'llama-3.1-70b-versatile',
    envKey: 'GROQ_API_KEY',
    priority: 1,
    maxTokens: 8192,
    description: 'Ultra-fast inference with Llama 3.1',
  },
  google: {
    name: 'Google AI',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    model: 'gemini-2.0-flash',
    envKey: 'GOOGLE_AI_KEY',
    priority: 2,
    maxTokens: 8192,
    description: 'Gemini 2.0 Flash - 1M tokens/day free',
  },
  openrouter: {
    name: 'OpenRouter',
    baseUrl: 'https://openrouter.ai/api/v1',
    model: 'meta-llama/llama-3.1-8b-instruct:free',
    envKey: 'OPENROUTER_API_KEY',
    priority: 3,
    maxTokens: 4096,
    description: '200+ models with free tier',
  },
  huggingface: {
    name: 'HuggingFace',
    baseUrl: 'https://router.huggingface.co/v1',
    model: 'meta-llama/Llama-3.1-8B-Instruct',
    envKey: 'HF_TOKEN',
    priority: 4,
    maxTokens: 4096,
    description: 'Open source models',
  },
} as const;
