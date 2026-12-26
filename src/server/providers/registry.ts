import type { ModelCatalogItem, ProviderId } from '../../shared/types.ts';
import { GeminiProvider } from './gemini.ts';
import { OpenRouterProvider } from './openrouter.ts';
import type { AIModelProvider } from './types.ts';

const geminiProvider = new GeminiProvider();
const openRouterProvider = new OpenRouterProvider();

export function getProvider(providerId: ProviderId = 'gemini'): AIModelProvider {
  if (providerId === 'openrouter') {
    return openRouterProvider;
  }
  return geminiProvider;
}

export function getModelCatalog(): ModelCatalogItem[] {
  return [...geminiProvider.listModels(), ...openRouterProvider.listModels()];
}
