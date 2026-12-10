import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import ipaddr from 'ipaddr.js';
import { Agent } from 'undici';
import { ChatOpenAI } from '@langchain/openai';
import { DEFAULT_OPENAI_MODEL, type AIConfig } from '../ai-config';

export function isPublicAddress(address: string): boolean {
  try {
    return ipaddr.process(address).range() === 'unicast';
  } catch {
    return false;
  }
}
/** Pin the validated public DNS answers for this request. A custom provider cannot
 * reach private services, rebind its DNS, redirect credentials, or change origins. */
export async function createAnalysisProvider(config: AIConfig) {
  const base = new URL(config.baseURL);
  const hostname = base.hostname.replace(/^\[|\]$/g, '');
  let addresses: { address: string; family: number }[];
  try {
    addresses = isIP(hostname)
      ? [{ address: hostname, family: isIP(hostname) }]
      : await lookup(hostname, { all: true, verbatim: true });
  } catch {
    throw new Error('The provider hostname could not be resolved. Check the base URL.');
  }
  if (!addresses.length || addresses.some((result) => !isPublicAddress(result.address)))
    throw new Error(
      'The provider base URL must resolve to a public HTTPS service. Private and local addresses are not supported.',
    );
  const dispatcher = new Agent({
    connect: {
      lookup: (_hostname, options, callback) => {
        const matches = addresses.filter(
          (result) => !options.family || result.family === options.family,
        );
        if (!matches.length) {
          callback(new Error('No compatible public provider address.'), '', 4);
          return;
        }
        if (options.all) callback(null, matches);
        else callback(null, matches[0].address, matches[0].family);
      },
    },
  });
  const scopedFetch: typeof fetch = async (input, init) => {
    const target = new URL(input instanceof Request ? input.url : String(input));
    const prefix = base.pathname.replace(/\/+$/, '') + '/';
    if (target.origin !== base.origin || !target.pathname.startsWith(prefix))
      throw new Error('Provider request left the configured API base URL.');
    return fetch(input, { ...init, redirect: 'error', dispatcher } as RequestInit);
  };
  return { model: createAnalysisModel(config, scopedFetch), close: () => dispatcher.close() };
}

export function createAnalysisModel(config: AIConfig, providerFetch: typeof fetch) {
  return new ChatOpenAI({
    apiKey: config.apiKey,
    model: config.model,
    useResponsesApi: config.useResponsesApi,
    ...(config.useResponsesApi && config.model === DEFAULT_OPENAI_MODEL
      ? { reasoning: { effort: 'low' as const } }
      : {}),
    streamUsage: false,
    maxRetries: 1,
    timeout: 90000,
    configuration: { baseURL: config.baseURL, fetch: providerFetch },
  });
}

export function publicAnalysisError(error: unknown): string {
  const message = error instanceof Error ? error.message : '';
  const status = error && typeof error === 'object' && 'status' in error ? Number(error.status) : 0;
  if (status === 401 || status === 403 || /\b(401|403)\b/.test(message))
    return 'Your provider rejected this API key. Check your key and access permissions.';
  if (status === 429 || /\b429\b/.test(message))
    return 'Your provider is rate limited or out of quota. Check your account balance or try again shortly.';
  if (status === 404 || /\b404\b/.test(message))
    return 'Model or API endpoint not found. Check your provider base URL and exact model name.';
  if (message.startsWith('No evidence-backed relationships'))
    return 'No evidence-backed relationships could be extracted. Try documents with explicit customer needs, capabilities, or partner relationships.';
  if (message.startsWith('These files create too many'))
    return 'These files create too many text chunks. Upload fewer or shorter documents.';
  if (/^(File storage|Document save|Status save|Report save):/.test(message))
    return 'Your analysis could not be saved to the workspace. Please try again.';
  return 'Analysis failed. Check your provider settings and ensure the model supports tool calling and structured output, then try again.';
}
