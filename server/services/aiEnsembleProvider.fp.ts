// aiEnsembleProvider.fp.ts — Pure HTTP provider call helper for AIEnsembleService (12-Way AEG-042)

export async function callAiEnsembleProvider(
  providerId: string,
  provider: Record<string, any>,
  messages: any,
  options: Record<string, any> = {},
) {
  const { maxTokens = provider.maxTokens, temperature = 0.7 } = options;

  try {
    const response = await fetch(`${provider.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${provider.apiKey}`,
        'Content-Type': 'application/json',
        ...(providerId === 'openrouter' && {
          'HTTP-Referer': 'https://whitecaves.realestate',
          'X-Title': 'White Caves Real Estate',
        }),
      },
      body: JSON.stringify({
        model: provider.model,
        messages,
        max_tokens: maxTokens,
        temperature,
      }),
      signal: AbortSignal.timeout(60000),
    });

    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const apiError: any = new Error(data.error?.message || `HTTP ${response.status}`);
      apiError.responseData = data;
      throw apiError;
    }

    provider.successCount++;
    return {
      success: true,
      provider: provider.name,
      model: provider.model,
      content: data.choices[0].message.content,
      usage: data.usage || {},
    };
  } catch (error: any) {
    provider.failureCount++;
    provider.lastError = error.message;
    console.error(`❌ ${provider.name} error:`, error.responseData || error.message);
    return {
      success: false,
      provider: provider.name,
      error: error.message,
    };
  }
}
