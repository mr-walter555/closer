import Anthropic from '@anthropic-ai/sdk';
import { config } from '../config.js';

/** The Anthropic SDK pointed at the configured provider (Anthropic or DeepSeek's compatible endpoint). */
export function createAIClient() {
  if (!config.ai.apiKey) return null;
  return new Anthropic({
    apiKey: config.ai.apiKey,
    timeout: 60_000, // per request; the SDK default is 10 minutes
    ...(config.ai.baseURL ? { baseURL: config.ai.baseURL } : {}),
  });
}

/** Name of the env var the configured provider expects. */
export function aiKeyName() {
  return config.ai.provider === 'deepseek' ? 'DEEPSEEK_API_KEY' : 'ANTHROPIC_API_KEY';
}
