import { readFile } from 'node:fs/promises';
const projectRef =
  process.env.SUPABASE_PROJECT_REF ||
  (process.env.NEXT_PUBLIC_SUPABASE_URL
    ? new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).hostname.split('.')[0]
    : undefined);
const sql = await readFile(
  new URL(
    '../supabase/migrations/' + (process.argv[2] || '20261210000000_whitespace.sql'),
    import.meta.url,
  ),
  'utf8',
);
if (process.env.DATABASE_URL) {
  const { default: postgres } = await import('postgres');
  const db = postgres(process.env.DATABASE_URL, { ssl: 'require', max: 1 });
  try {
    await db.begin(async (tx) => {
      await tx.unsafe(sql);
    });
    console.log('WhiteSpace database and private storage configured.');
  } finally {
    await db.end();
  }
} else if (process.env.SUPABASE_ACCESS_TOKEN && projectRef) {
  const response = await fetch(
    `https://api.supabase.com/v1/projects/${projectRef}/database/query`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${process.env.SUPABASE_ACCESS_TOKEN}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ query: `begin;\n${sql}\ncommit;` }),
    },
  );
  if (!response.ok) {
    console.error('Database setup failed:', response.status, await response.text());
    process.exit(1);
  }
  console.log('WhiteSpace database and private storage configured.');
} else {
  console.error(
    'Set DATABASE_URL or SUPABASE_ACCESS_TOKEN + SUPABASE_PROJECT_REF in .env. Alternatively, run supabase/migrations/20261210000000_whitespace.sql in the Supabase SQL editor.',
  );
  process.exit(1);
}
