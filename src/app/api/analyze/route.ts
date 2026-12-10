import { NextResponse } from 'next/server';
import { credentialAdmin } from '@/lib/supabase/admin';
import { serverSupabase } from '@/lib/supabase/server';
import { parseFile, MAX_TOTAL_CHARS, MAX_FILE_BYTES } from '@/lib/analysis/parse';
import { parseAIConfig } from '@/lib/ai-config';
import { createAnalysisProvider, publicAnalysisError } from '@/lib/analysis/provider';
import { runAnalysis } from '@/lib/analysis/pipeline';
import type { ProgressEvent } from '@/lib/types';
export const runtime = 'nodejs';
export const maxDuration = 300;
export async function POST(request: Request) {
  const supabase = await serverSupabase();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user)
    return NextResponse.json({ error: 'Sign in before analyzing business data.' }, { status: 401 });
  if (Number(request.headers.get('content-length') || 0) > MAX_FILE_BYTES * 6 + 10000)
    return NextResponse.json(
      { error: 'Upload at most 6 files, each under 5 MB.' },
      { status: 413 },
    );
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json({ error: 'Invalid upload.' }, { status: 400 });
  }
  let aiConfig;
  try {
    const { data, error } = await credentialAdmin().rpc('read_user_ai_connection', {
      p_user_id: user.id,
    });
    if (error) throw new Error('Unable to access your saved AI connection.');
    if (!data)
      return NextResponse.json(
        { error: 'Save your API key and AI connection before running an analysis.' },
        { status: 400 },
      );
    aiConfig = parseAIConfig(data);
  } catch {
    return NextResponse.json(
      {
        error:
          'Unable to access your saved AI connection. Check that secure credential storage is configured.',
      },
      { status: 503 },
    );
  }
  const files = form.getAll('files').filter((v): v is File => v instanceof File);
  const projectId = String(form.get('projectId') || '');
  if (!files.length || files.length > 6)
    return NextResponse.json({ error: 'Choose between 1 and 6 files.' }, { status: 400 });
  const { data: project } = await supabase
    .from('projects')
    .select('id,name')
    .eq('id', projectId)
    .eq('user_id', user.id)
    .single();
  if (!project) return NextResponse.json({ error: 'Workspace not found.' }, { status: 404 });
  // Prevent accidental repeated expensive requests per workspace.
  const { data: running } = await supabase
    .from('analyses')
    .select('id')
    .eq('project_id', projectId)
    .in('status', ['queued', 'extracting', 'finding', 'reasoning'])
    .gte('created_at', new Date(Date.now() - 6 * 60 * 1000).toISOString())
    .limit(1);
  if (running?.length)
    return NextResponse.json(
      { error: 'An analysis is already running in this workspace. Please wait a few minutes.' },
      { status: 409 },
    );
  let sources;
  try {
    sources = await Promise.all(files.map(parseFile));
    if (sources.reduce((n, s) => n + s.text.length, 0) > MAX_TOTAL_CHARS)
      throw new Error(
        'Upload up to 60,000 characters of extracted text per analysis. Split larger datasets into separate analyses.',
      );
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Unable to read these files.' },
      { status: 400 },
    );
  }
  let provider;
  try {
    provider = await createAnalysisProvider(aiConfig);
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Unable to connect to your provider.' },
      { status: 400 },
    );
  }
  const id = crypto.randomUUID();
  const title = String(
    form.get('title') ||
      `${project.name} · ${new Date().toLocaleDateString('en-CA', { timeZone: 'America/Toronto' })}`,
  ).slice(0, 160);
  const { error: insertError } = await supabase
    .from('analyses')
    .insert({ id, project_id: projectId, user_id: user.id, title });
  if (insertError) {
    await provider.close();
    return NextResponse.json(
      { error: `Database setup required: ${insertError.message}` },
      { status: 500 },
    );
  }
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      let connected = true;
      const send = (event: ProgressEvent) => {
        if (connected)
          try {
            controller.enqueue(encoder.encode(JSON.stringify(event) + '\n'));
          } catch {
            connected = false;
          }
      };
      const heartbeat = setInterval(
        () => send({ stage: 'heartbeat', message: 'Analysis is running', progress: -1 }),
        10000,
      );
      const uploaded: string[] = [];
      try {
        send({
          stage: 'uploading',
          message: 'Saving your private business documents',
          progress: 5,
        });
        for (let i = 0; i < files.length; i++) {
          const safeName = sources[i].name.replace(/[^a-zA-Z0-9._-]/g, '_');
          const path = `${user.id}/${id}/${sources[i].id}-${safeName}`;
          const { error } = await supabase.storage
            .from('business-data')
            .upload(path, files[i], { contentType: files[i].type || 'application/octet-stream' });
          if (error) throw new Error(`File storage: ${error.message}`);
          uploaded.push(path);
          sources[i].storagePath = path;
        }
        const { error: docError } = await supabase.from('documents').insert(
          sources.map((s) => ({
            id: s.id,
            analysis_id: id,
            user_id: user.id,
            name: s.name,
            storage_path: s.storagePath,
            content: s.text,
            size: s.size,
          })),
        );
        if (docError) throw new Error(`Document save: ${docError.message}`);
        const analysis = await runAnalysis(
          { id, projectId, title, sources },
          async (event) => {
            const { error } = await supabase
              .from('analyses')
              .update({ status: event.stage, progress: event.progress })
              .eq('id', id);
            if (error) throw new Error(`Status save: ${error.message}`);
            send(event);
          },
          provider.model,
          aiConfig.model,
        );
        send({
          stage: 'saving',
          message: 'Saving your graph and opportunity report',
          progress: 95,
        });
        const { error: saveError } = await supabase.rpc('save_analysis', {
          p_analysis_id: id,
          p_result: analysis,
        });
        if (saveError) throw new Error(`Report save: ${saveError.message}`);
        send({
          stage: 'complete',
          message: `Found ${analysis.gaps.length} evidence-backed opportunities`,
          progress: 100,
          analysis,
        });
      } catch (error) {
        const message = publicAnalysisError(error);
        console.error('Analysis failed', { analysisId: id, message });
        await supabase.from('analyses').update({ status: 'failed', error: message }).eq('id', id);
        // Keep document rows for diagnosis and retries; uploads are private and referenced.
        send({ stage: 'failed', message, progress: 0, error: message });
      } finally {
        clearInterval(heartbeat);
        await provider.close();
        if (connected)
          try {
            controller.close();
          } catch {
            /* Client disconnected. */
          }
      }
    },
  });
  return new Response(stream, {
    headers: {
      'Content-Type': 'application/x-ndjson',
      'Cache-Control': 'no-cache, no-transform',
      'X-Accel-Buffering': 'no',
    },
  });
}
