/** Live integration smoke test. Creates and removes temporary confirmed Supabase
 * users, performs a real OpenAI analysis, and verifies cross-account isolation.
 * Run: node --env-file=.env --import tsx scripts/smoke.mts
 * Requires a Supabase personal access token. Uses OpenAI API credits. */
import { chromium } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';
import { randomUUID } from 'node:crypto';
import assert from 'node:assert/strict';
import { DEMO_FILES } from '../src/lib/demo';
const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const publicKey =
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
const ref = new URL(url).hostname.split('.')[0];
const keysResponse = await fetch(`https://api.supabase.com/v1/projects/${ref}/api-keys`, {
  headers: { Authorization: `Bearer ${process.env.SUPABASE_ACCESS_TOKEN}` },
});
assert.ok(keysResponse.ok, 'Could not retrieve test administration credentials');
const keys = (await keysResponse.json()) as { name: string; api_key: string }[];
const service = keys.find((k) => k.name === 'service_role')?.api_key;
assert.ok(service, 'No service_role key for temporary test user provisioning');
const admin = createClient(url, service, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const password = `WhiteSpace-${randomUUID()}!`;
const email = `smoke-${Date.now()}@whitespace-test.example`;
const {
  data: { user },
  error: userError,
} = await admin.auth.admin.createUser({ email, password, email_confirm: true });
assert.ifError(userError);
assert.ok(user);
const browser = await chromium.launch();
let outsiderId: string | undefined;
let analysisId: string | undefined;
let userId = user.id;
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('http://localhost:3000/login');
  await page.getByLabel('Email address').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.waitForURL('http://localhost:3000/', { timeout: 30000 });
  console.log('PASS: Supabase password sign-in and SSR session');
  await page.getByRole('button', { name: 'Add data', exact: true }).click();
  await page.getByLabel('Workspace name').fill('Integration smoke workspace');
  await page.getByRole('button', { name: 'Create workspace', exact: true }).click();
  await page.getByRole('status').filter({ hasText: 'Workspace created' }).waitFor();
  console.log('PASS: authenticated workspace creation');
  await page.getByRole('button', { name: 'Add data', exact: true }).click();
  await page
    .locator('input[type=file]')
    .setInputFiles(
      DEMO_FILES.map((f) => ({
        name: f.name,
        mimeType: 'text/markdown',
        buffer: Buffer.from(f.text),
      })),
    );
  const streamPromise = page.waitForResponse(
    (r) => r.url().endsWith('/api/analyze') && r.request().method() === 'POST',
    { timeout: 30000 },
  );
  await page.getByRole('button', { name: 'Find my business gaps', exact: true }).click();
  const response = await streamPromise;
  if (response.status() !== 200)
    throw new Error(`Analysis request failed (${response.status()}): ${await response.text()}`);
  console.log('Real OpenAI analysis running...');
  await response.finished();
  const events = (await response.text())
    .trim()
    .split('\n')
    .map((l) => JSON.parse(l));
  for (const e of events.filter((e) => e.stage !== 'heartbeat')) console.log(e.stage, e.message);
  const completed = events.find((e) => e.analysis);
  assert.ok(completed, events.find((e) => e.error)?.error || 'No completed analysis');
  const analysis = completed.analysis;
  analysisId = analysis.id;
  assert.ok(analysis.graph.nodes.length >= 4, 'Too few extracted entities');
  assert.ok(analysis.graph.edges.length >= 3, 'Too few verified relationships');
  assert.ok(analysis.triangles.length > 0, 'No open triangles');
  assert.ok(analysis.gaps.length > 0, 'No grounded gap report');
  for (const edge of analysis.graph.edges)
    for (const e of edge.evidence)
      assert.ok(
        analysis.sources.some((s: any) => s.id === e.documentId && s.text.includes(e.quote)),
        'Unverified edge citation',
      );
  for (const gap of analysis.gaps)
    for (const e of gap.evidence)
      assert.ok(
        analysis.sources.some((s: any) => s.id === e.documentId && s.text.includes(e.quote)),
        'Unverified report citation',
      );
  console.log(
    `PASS: ${analysis.graph.nodes.length} entities, ${analysis.graph.edges.length} relationships, ${analysis.triangles.length} open triangles, ${analysis.gaps.length} grounded gaps`,
  );
  await page
    .getByRole('heading', { name: 'What does your business know?' })
    .waitFor({ state: 'hidden', timeout: 20000 });
  await page.screenshot({ path: '/tmp/whitespace-live-analysis.png', fullPage: true });
  await page.reload({ waitUntil: 'networkidle' });
  await page
    .getByText('Integration smoke workspace ·', { exact: false })
    .first()
    .waitFor({ timeout: 20000 });
  console.log('PASS: analysis persisted and restored after refresh');
  const { data: stored } = await admin
    .from('analyses')
    .select('status,result')
    .eq('id', analysis.id)
    .single();
  assert.equal(stored?.status, 'complete');
  const { count: nodeCount } = await admin
    .from('graph_nodes')
    .select('*', { count: 'exact', head: true })
    .eq('analysis_id', analysis.id);
  assert.equal(nodeCount, analysis.graph.nodes.length);
  const { count: gapCount } = await admin
    .from('gaps')
    .select('*', { count: 'exact', head: true })
    .eq('analysis_id', analysis.id);
  assert.equal(gapCount, analysis.gaps.length);
  console.log('PASS: graph, edges and reports persisted atomically');
  const {
    data: { user: outsider },
    error: outsideError,
  } = await admin.auth.admin.createUser({
    email: `outsider-${Date.now()}@whitespace-test.example`,
    password,
    email_confirm: true,
  });
  assert.ifError(outsideError);
  assert.ok(outsider);
  outsiderId = outsider.id;
  const outside = createClient(url, publicKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  assert.ifError(
    (await outside.auth.signInWithPassword({ email: outsider.email!, password })).error,
  );
  const { data: leaked, error: readError } = await outside
    .from('analyses')
    .select('*')
    .eq('id', analysis.id);
  assert.ifError(readError);
  assert.deepEqual(leaked, []);
  const { error: storageError } = await outside.storage
    .from('business-data')
    .download(analysis.sources[0].storagePath);
  assert.ok(storageError, 'Cross-account storage read should fail');
  const { error: rpcError } = await outside.rpc('save_analysis', {
    p_analysis_id: analysis.id,
    p_result: analysis,
  });
  assert.ok(rpcError, 'Cross-account graph save should fail');
  console.log('PASS: RLS, private storage and save RPC deny another account');
  assert.deepEqual(errors, [], 'Browser runtime errors');
  console.log('PASS: no browser runtime errors');
} finally {
  await browser.close();
  const { data: docs } = await admin.from('documents').select('storage_path').eq('user_id', userId);
  if (docs?.length)
    await admin.storage.from('business-data').remove(docs.map((d) => d.storage_path));
  if (outsiderId) await admin.auth.admin.deleteUser(outsiderId);
  await admin.auth.admin.deleteUser(userId);
  console.log('Temporary test accounts and data removed.');
}
