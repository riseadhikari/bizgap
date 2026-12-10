import { NextResponse } from 'next/server';
import { serverSupabase } from '@/lib/supabase/server';
import { credentialAdmin } from '@/lib/supabase/admin';
import { parseAIConfig } from '@/lib/ai-config';
import { createAnalysisProvider } from '@/lib/analysis/provider';
const noStore = { 'Cache-Control': 'no-store' };
export async function GET() {
  const supabase = await serverSupabase();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user)
    return NextResponse.json(
      { error: 'Sign in to manage your AI connection.' },
      { status: 401, headers: noStore },
    );
  const { data, error } = await supabase
    .from('user_ai_connections')
    .select('base_url,model,updated_at')
    .eq('user_id', user.id)
    .maybeSingle();
  if (error)
    return NextResponse.json(
      { error: 'Unable to load your AI connection.' },
      { status: 500, headers: noStore },
    );
  return NextResponse.json(
    data ? { hasKey: true, baseURL: data.base_url, model: data.model } : { hasKey: false },
    { headers: noStore },
  );
}
function crossOrigin(request: Request) {
  const origin = request.headers.get('origin');
  return Boolean(origin && origin !== new URL(request.url).origin);
}
export async function POST(request: Request) {
  if (crossOrigin(request))
    return NextResponse.json(
      { error: 'Cross-origin credential changes are not allowed.' },
      { status: 403 },
    );
  const supabase = await serverSupabase();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user)
    return NextResponse.json({ error: 'Sign in to save your AI connection.' }, { status: 401 });
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== 'object')
    return NextResponse.json({ error: 'Invalid AI connection.' }, { status: 400 });
  const { data: existing, error: readError } = await supabase
    .from('user_ai_connections')
    .select('base_url')
    .eq('user_id', user.id)
    .maybeSingle();
  if (readError)
    return NextResponse.json({ error: 'Unable to read your saved connection.' }, { status: 500 });
  const newKey = typeof body.apiKey === 'string' ? body.apiKey.trim() : '';
  let config;
  try {
    config = parseAIConfig({
      apiKey: newKey || (existing ? 'saved-key' : ''),
      baseURL: body.baseURL || '',
      model: body.model || '',
    });
    if (!newKey && existing && config.baseURL !== existing.base_url)
      throw new Error('Enter your API key again when changing the provider base URL.');
    const provider = await createAnalysisProvider(config);
    await provider.close();
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Check your provider settings.' },
      { status: 400 },
    );
  }
  try {
    const { error } = await credentialAdmin().rpc('save_user_ai_connection', {
      p_user_id: user.id,
      p_api_key: newKey || null,
      p_base_url: config.baseURL,
      p_model: config.model,
    });
    if (error) throw new Error('save failed');
  } catch {
    return NextResponse.json(
      { error: 'Your AI connection could not be saved securely. Please try again.' },
      { status: 503 },
    );
  }
  return NextResponse.json(
    { hasKey: true, baseURL: config.baseURL, model: config.model },
    { headers: noStore },
  );
}
export async function DELETE(request: Request) {
  if (crossOrigin(request))
    return NextResponse.json(
      { error: 'Cross-origin credential changes are not allowed.' },
      { status: 403 },
    );
  const supabase = await serverSupabase();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user)
    return NextResponse.json({ error: 'Sign in to remove your AI connection.' }, { status: 401 });
  try {
    const { error } = await credentialAdmin().rpc('delete_user_ai_connection', {
      p_user_id: user.id,
    });
    if (error) throw new Error('delete failed');
  } catch {
    return NextResponse.json(
      { error: 'Unable to remove your saved AI connection.' },
      { status: 503 },
    );
  }
  return NextResponse.json({ hasKey: false }, { headers: noStore });
}
