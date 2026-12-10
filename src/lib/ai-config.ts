import { z } from 'zod';
export const DEFAULT_OPENAI_MODEL = 'gpt-6.1-sol';
export const DEFAULT_OPENAI_BASE_URL = 'https://api.openai.com/v1';
const inputSchema = z.object({
  apiKey: z
    .string()
    .trim()
    .min(1, 'Enter your API key to run an analysis.')
    .max(4096, 'API key is too long.')
    .refine((value) => !/[\r\n\s]/.test(value), 'API key cannot contain whitespace.'),
  baseURL: z.string().trim().max(2048, 'Base URL is too long.').default(''),
  model: z.string().trim().max(200, 'Model name is too long.').default(''),
});
export type AIConfig = { apiKey: string; baseURL: string; model: string; useResponsesApi: boolean };
export function parseAIConfig(input: unknown): AIConfig {
  const parsed = inputSchema.safeParse(input);
  if (!parsed.success) throw new Error(parsed.error.issues[0].message);
  const { apiKey, baseURL, model } = parsed.data;
  if (baseURL && !model) throw new Error('Enter a model name when using a custom base URL.');
  let url: URL;
  try {
    url = new URL(baseURL || DEFAULT_OPENAI_BASE_URL);
  } catch {
    throw new Error('Enter a valid HTTPS API base URL.');
  }
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash)
    throw new Error(
      'Use an HTTPS base URL without embedded credentials, query parameters, or fragments.',
    );
  if (/\/(chat\/completions|responses)\/?$/.test(url.pathname))
    throw new Error(
      'Use the API base URL (usually ending in /v1), without /chat/completions or /responses.',
    );
  return {
    apiKey,
    baseURL: url.href.replace(/\/+$/, ''),
    model: model || DEFAULT_OPENAI_MODEL,
    useResponsesApi: url.origin === 'https://api.openai.com',
  };
}

export type SavedAIConnection =
  { hasKey: false } | { hasKey: true; baseURL: string; model: string };
