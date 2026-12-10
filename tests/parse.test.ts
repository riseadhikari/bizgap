import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseFile, MAX_FILE_BYTES } from '../src/lib/analysis/parse';

test('CSV preserves quoted business fields and records header context', async () => {
  const file = new File(
    ['customer,need,notes\n"Acme, Inc.",reporting,"Needs weekly reports, not dashboards"'],
    'customers.csv',
  );
  const doc = await parseFile(file);
  assert.ok(doc.text.includes('customer: Acme, Inc.'));
  assert.ok(doc.text.includes('need: reporting'));
  assert.ok(doc.text.includes('Needs weekly reports, not dashboards'));
  assert.equal(doc.name, 'customers.csv');
});
test('JSON remains structured and invalid JSON is rejected', async () => {
  const data = { customer: 'Acme', need: 'automated reporting', active: true };
  const doc = await parseFile(new File([JSON.stringify(data)], 'inventory.json'));
  assert.deepEqual(JSON.parse(doc.text), data);
  await assert.rejects(parseFile(new File(['{"broken":'], 'broken.json')), /invalid JSON/);
});
test('rejects unsupported formats, empty sources and oversized uploads before analysis', async () => {
  await assert.rejects(
    parseFile(new File(['Business content long enough to be parsed'], 'payload.exe')),
    /use CSV/,
  );
  await assert.rejects(parseFile(new File([''], 'empty.txt')), /between 1 byte/);
  await assert.rejects(parseFile(new File(['Too short'], 'short.txt')), /too little readable text/);
  await assert.rejects(
    parseFile(new File([new Uint8Array(MAX_FILE_BYTES + 1)], 'large.txt')),
    /5 MB/,
  );
});
test('plain documents preserve original quotes and remove null characters', async () => {
  const text = 'Acme needs automated reports. Report Engine provides automated reports.';
  const doc = await parseFile(new File([`  ${text}\u0000  `], 'notes.md'));
  assert.equal(doc.text, text);
  assert.ok(doc.id);
});
