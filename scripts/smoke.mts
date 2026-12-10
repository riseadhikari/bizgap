/** Live integration smoke test. Creates and removes temporary confirmed Supabase
 * users, performs a real OpenAI analysis, and verifies cross-account isolation.
 * Run: node --env-file=.env --import tsx scripts/smoke.mts
 * Requires a Supabase personal access token. Uses OpenAI API credits. */
import { chromium, expect } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';
import { randomUUID } from 'node:crypto';
import assert from 'node:assert/strict';
import { BUSINESS_FIXTURES } from '../tests/fixtures/business';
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
  await page.goto('http://localhost:3000/');
  assert.ok(await page.getByRole('button', { name: 'Sign in', exact: true }).isVisible());
  assert.equal(await page.locator('.sidebar').count(), 0);
  console.log('PASS: landing page is login with no workspace content');
  await page.getByLabel('Email address').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.waitForURL('http://localhost:3000/', { timeout: 30000 });
  console.log('PASS: Supabase password sign-in and SSR session');
  await page.getByRole('heading', { name: 'Create your first workspace.' }).waitFor();
  assert.equal(await page.locator('.sidebar').count(), 0);
  console.log('PASS: first sign-in requires workspace creation');
  await page.getByLabel('Workspace name').fill('Integration smoke workspace');
  await page.getByRole('button', { name: 'Create workspace', exact: true }).click();
  await page.getByRole('heading', { name: 'Add your first business data.' }).waitFor();
  console.log('PASS: authenticated workspace creation');
  await expect(page.getByRole('heading', { name: 'AI connection', exact: true })).toBeVisible();
  await expect(page.getByLabel('API key', { exact: true })).toBeVisible();
  await expect(page.getByLabel('Base URL Optional', { exact: true })).toBeVisible();
  await expect(page.getByLabel('Model', { exact: true })).toBeVisible();
  assert.equal(await page.getByText('A fresh perspective', { exact: false }).count(), 0);
  console.log('PASS: AI key, base URL and model are visible directly in the sidebar');

  if (process.env.ONBOARDING_ONLY === '1') {
    assert.equal(await page.getByText(/demo|sample|northstar/i).count(), 0);
    assert.equal(await page.locator('.stat-card, .opportunity-card, .graph-canvas').count(), 0);
    await page.reload({ waitUntil: 'networkidle' });
    await page.getByRole('heading', { name: 'Add your first business data.' }).waitFor();
    console.log('PASS: existing workspace persists without injecting any data');
    await page.goto('http://localhost:3000/login');
    await page.waitForURL('http://localhost:3000/');
    await page.getByRole('heading', { name: 'Add your first business data.' }).waitFor();
    console.log('PASS: authenticated login route returns to the workspace');
    await page.getByRole('button', { name: 'Add data', exact: true }).click();
    assert.equal(await page.locator('.upload-file-list > div').count(), 0);
    assert.equal(await page.getByLabel('OpenAI API key', { exact: true }).inputValue(), '');
    await page.locator('input[type=file]').setInputFiles([
      {
        name: 'notes.txt',
        mimeType: 'text/plain',
        buffer: Buffer.from('Acme needs reports. Report Engine provides reports to customers.'),
      },
    ]);
    assert.equal(
      await page.getByRole('button', { name: 'Find my business gaps', exact: true }).isDisabled(),
      true,
    );
    const browserTestKey = 'test-key-for-browser-validation-only';
    await page.getByLabel('OpenAI API key', { exact: true }).fill(browserTestKey);
    assert.equal(
      await page.getByRole('button', { name: 'Find my business gaps', exact: true }).isEnabled(),
      true,
    );
    await page.getByLabel('Use an OpenAI-compatible provider').check();
    assert.equal(await page.getByLabel('Model name', { exact: false }).inputValue(), '');
    assert.equal(
      await page.getByRole('button', { name: 'Find my business gaps', exact: true }).isDisabled(),
      true,
    );
    await page.getByLabel('API base URL', { exact: false }).fill('https://compatible.example/v1');
    await page.getByLabel('Model name', { exact: false }).fill('provider-model');
    assert.equal(
      await page.getByRole('button', { name: 'Find my business gaps', exact: true }).isEnabled(),
      true,
    );
    assert.equal(
      await page.getByLabel('Provider API key', { exact: true }).getAttribute('type'),
      'password',
    );
    const keyPersisted = await page.evaluate(
      (key) =>
        [...Object.values(localStorage), ...Object.values(sessionStorage)].some((value) =>
          value.includes(key),
        ),
      browserTestKey,
    );
    assert.equal(keyPersisted, false);
    const projectId = await page.getByLabel('Select workspace').inputValue();
    const validationResults = await page.evaluate(async (projectId) => {
      const form = new FormData();
      form.set('projectId', projectId);
      form.append(
        'files',
        new File(['Acme needs reports. Report Engine provides reports to customers.'], 'notes.txt'),
      );
      const missing = await fetch('/api/analyze', { method: 'POST', body: form });
      const results = [{ status: missing.status, body: await missing.json() }];
      for (const config of [
        { apiKey: 'test-only', baseURL: 'https://compatible.example/v1' },
        { apiKey: 'test-only', baseURL: 'https://127.0.0.1/v1', model: 'private-test' },
      ]) {
        const response = await fetch('/api/ai-connection', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(config),
        });
        results.push({ status: response.status, body: await response.json() });
      }
      return results;
    }, projectId);
    assert.deepEqual(
      validationResults.map((result) => result.status),
      [400, 400, 400],
    );
    assert.match(validationResults[0].body.error, /API key/);
    assert.match(validationResults[1].body.error, /model name/);
    assert.match(validationResults[2].body.error, /public HTTPS/);
    const { count: createdAnalyses } = await admin
      .from('analyses')
      .select('*', { count: 'exact', head: true })
      .eq('user_id', userId);
    assert.equal(createdAnalyses, 0);
    await page.getByLabel('Use an OpenAI-compatible provider').uncheck();
    const saveResponse = page.waitForResponse(
      (response) =>
        response.url().endsWith('/api/ai-connection') && response.request().method() === 'POST',
    );
    await page.getByRole('button', { name: 'Save connection', exact: true }).click();
    const save = await saveResponse;
    assert.equal(save.status(), 200, 'Credential save failed');
    assert.equal((await save.text()).includes(browserTestKey), false);
    await expect(page.getByText('Saved securely', { exact: true })).toBeVisible();
    assert.equal(await page.getByLabel('OpenAI API key', { exact: true }).inputValue(), '');
    const stored = await admin.rpc('read_user_ai_connection', { p_user_id: userId });
    assert.ifError(stored.error);
    assert.equal(stored.data.apiKey, browserTestKey);
    const { data: secretRef } = await admin
      .from('user_ai_connections')
      .select('vault_secret_id')
      .eq('user_id', userId)
      .single();
    assert.ok(secretRef);
    const encryptedCheck = await fetch(
      `https://api.supabase.com/v1/projects/${ref}/database/query`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${process.env.SUPABASE_ACCESS_TOKEN}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          query: `select s.secret <> d.decrypted_secret as encrypted from vault.secrets s join vault.decrypted_secrets d using(id) where s.id = '${secretRef.vault_secret_id}'`,
        }),
      },
    );
    assert.equal((await encryptedCheck.json())[0].encrypted, true);
    console.log('PASS: API key saved as encrypted Vault data and never returned in HTTP responses');
    const owner = createClient(url, publicKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    assert.ifError((await owner.auth.signInWithPassword({ email, password })).error);
    assert.ok(
      (await owner.rpc('read_user_ai_connection', { p_user_id: userId })).error,
      'Owner browser must not decrypt secrets',
    );
    assert.ok(
      (await owner.from('user_ai_connections').select('vault_secret_id').eq('user_id', userId))
        .error,
      'Vault references are not exposed to browser users',
    );
    const {
      data: { user: outsider },
      error: outsiderError,
    } = await admin.auth.admin.createUser({
      email: `outsider-${Date.now()}@whitespace-test.example`,
      password,
      email_confirm: true,
    });
    assert.ifError(outsiderError);
    assert.ok(outsider);
    outsiderId = outsider.id;
    const outside = createClient(url, publicKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    assert.ifError(
      (await outside.auth.signInWithPassword({ email: outsider.email!, password })).error,
    );
    const foreignMetadata = await outside
      .from('user_ai_connections')
      .select('base_url,model')
      .eq('user_id', userId);
    assert.ifError(foreignMetadata.error);
    assert.deepEqual(foreignMetadata.data, []);
    assert.ok((await outside.rpc('read_user_ai_connection', { p_user_id: userId })).error);
    assert.ok((await outside.rpc('delete_user_ai_connection', { p_user_id: userId })).error);
    assert.ok(
      (
        await outside.rpc('save_user_ai_connection', {
          p_user_id: userId,
          p_api_key: 'attacker-key',
          p_base_url: 'https://api.openai.com/v1',
          p_model: 'attacker-model',
        })
      ).error,
    );
    console.log(
      'PASS: browser users cannot decrypt keys, cross-account metadata is isolated, and credential RPCs are server-only',
    );
    await page.reload({ waitUntil: 'networkidle' });
    await page.getByRole('button', { name: 'Add data', exact: true }).click();
    await expect(page.getByText('Saved securely', { exact: true })).toBeVisible();
    assert.equal(await page.getByLabel('OpenAI API key', { exact: true }).inputValue(), '');
    assert.ok(
      (
        await page.getByLabel('OpenAI API key', { exact: true }).getAttribute('placeholder')
      )?.includes('Saved key'),
    );
    await page.getByLabel('Model name', { exact: false }).fill('another-model');
    await page.getByRole('button', { name: 'Save connection', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Save connection', exact: true })).toBeEnabled();
    assert.equal(
      (await admin.rpc('read_user_ai_connection', { p_user_id: userId })).data.apiKey,
      browserTestKey,
    );
    const rotatedKey = 'rotated-test-key-validation-only';
    await page.getByLabel('OpenAI API key', { exact: true }).fill(rotatedKey);
    await page.getByRole('button', { name: 'Save connection', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Save connection', exact: true })).toBeEnabled();
    assert.equal(
      (await admin.rpc('read_user_ai_connection', { p_user_id: userId })).data.apiKey,
      rotatedKey,
    );
    const switchWithoutKey = await page.evaluate(async () => {
      const response = await fetch('/api/ai-connection', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ baseURL: 'https://example.com/v1', model: 'different-model' }),
      });
      return response.status;
    });
    assert.equal(switchWithoutKey, 400, 'Provider change must require a freshly entered key');
    await page.getByRole('button', { name: 'Remove saved key', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Remove saved key', exact: true })).toHaveCount(
      0,
    );
    assert.equal((await admin.rpc('read_user_ai_connection', { p_user_id: userId })).data, null);
    const deletedCheck = await fetch(`https://api.supabase.com/v1/projects/${ref}/database/query`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${process.env.SUPABASE_ACCESS_TOKEN}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        query: `select count(*)::int as count from vault.secrets where id = '${secretRef.vault_secret_id}'`,
      }),
    });
    assert.equal((await deletedCheck.json())[0].count, 0);
    console.log(
      'PASS: saved settings survive refresh, keys can rotate, and deletion erases the encrypted secret',
    );
    await page.getByRole('button', { name: 'Close upload' }).click();
    await page.getByLabel('API key', { exact: true }).fill('sidebar-input-test-key');
    await page.getByRole('button', { name: 'Save AI settings', exact: true }).click();
    await expect(page.locator('.sidebar-ai-status')).toHaveText('Connected');
    assert.equal(
      (await admin.rpc('read_user_ai_connection', { p_user_id: userId })).data.apiKey,
      'sidebar-input-test-key',
    );
    assert.equal(await page.getByLabel('API key', { exact: true }).inputValue(), '');
    await page.screenshot({ path: '/tmp/whitespace-sidebar-ai.png', fullPage: true });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole('button', { name: 'AI setup', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Connect your AI provider.' })).toBeVisible();
    await expect(page.getByLabel('OpenAI API key', { exact: true })).toBeVisible();
    assert.equal(await page.locator('input[type=file]').count(), 0);
    await page.getByRole('button', { name: 'Close AI settings', exact: true }).click();
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.getByRole('button', { name: 'Remove AI connection', exact: true }).click();
    await expect(page.locator('.sidebar-ai-status')).toHaveText('Add your API key to get started');
    console.log(
      'PASS: sidebar saves encrypted settings and mobile AI setup opens without an upload',
    );
    await page.getByRole('button', { name: 'New workspace', exact: true }).click();
    await page.getByLabel('Workspace name').fill('Second private workspace');
    await page.getByRole('button', { name: 'Create workspace', exact: true }).click();
    await page
      .getByRole('heading', { name: 'Create your workspace.' })
      .waitFor({ state: 'hidden' });
    await page.getByRole('heading', { name: 'Add your first business data.' }).waitFor();
    assert.equal(
      await page.locator('.workspace-select strong').innerText(),
      'Second private workspace',
    );
    console.log('PASS: additional workspaces also start empty');
    await page.setViewportSize({ width: 390, height: 844 });
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth > innerWidth),
      false,
    );
    await expect(page.getByRole('button', { name: 'Log out', exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Log out', exact: true }).click();
    await page.getByRole('button', { name: 'Sign in', exact: true }).waitFor();
    assert.equal(await page.locator('.sidebar').count(), 0);
    await page.reload({ waitUntil: 'networkidle' });
    await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeVisible();
    console.log('PASS: mobile logout is visible and clears the session after refresh');
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.getByLabel('Email address').fill(email);
    await page.getByLabel('Password', { exact: true }).fill(password);
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(
      page.getByRole('heading', { name: 'Add your first business data.' }),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: 'Log out', exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Log out', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeVisible();
    console.log('PASS: desktop header logout returns to login');
    assert.deepEqual(errors, [], 'Browser runtime errors');
  } else {
    assert.ok(
      process.env.OPENAI_API_KEY,
      'Full live smoke test needs an OpenAI key supplied through the UI',
    );
    await page.getByRole('button', { name: 'Add data', exact: true }).click();
    await page.getByLabel('OpenAI API key', { exact: true }).fill(process.env.OPENAI_API_KEY);
    await page.locator('input[type=file]').setInputFiles(
      BUSINESS_FIXTURES.map((f) => ({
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
  }
} finally {
  await browser.close();
  const { data: docs } = await admin.from('documents').select('storage_path').eq('user_id', userId);
  if (docs?.length)
    await admin.storage.from('business-data').remove(docs.map((d) => d.storage_path));
  if (outsiderId) await admin.auth.admin.deleteUser(outsiderId);
  await admin.auth.admin.deleteUser(userId);
  console.log('Temporary test accounts and data removed.');
}
