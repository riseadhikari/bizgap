-- WhiteSpace: private workspaces, evidence graphs, atomic report persistence.
create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  name text not null check (char_length(name) between 1 and 120),
  created_at timestamptz not null default now()
);
create table if not exists public.analyses (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  title text not null,
  status text not null default 'queued' check (status in ('queued','extracting','finding','reasoning','complete','failed')),
  progress integer not null default 0 check (progress between 0 and 100),
  error text,
  result jsonb,
  created_at timestamptz not null default now()
);
create table if not exists public.documents (
  id uuid primary key,
  analysis_id uuid not null references public.analyses(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  name text not null,
  storage_path text not null,
  content text not null,
  size integer not null,
  created_at timestamptz not null default now()
);
create table if not exists public.graph_nodes (
  analysis_id uuid not null references public.analyses(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  node_id text not null,
  label text not null,
  type text not null,
  primary key (analysis_id, node_id)
);
create table if not exists public.graph_edges (
  analysis_id uuid not null references public.analyses(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  edge_id text not null,
  source text not null,
  target text not null,
  relation text not null,
  evidence jsonb not null default '[]'::jsonb,
  primary key (analysis_id, edge_id),
  foreign key (analysis_id, source) references public.graph_nodes(analysis_id, node_id) on delete cascade,
  foreign key (analysis_id, target) references public.graph_nodes(analysis_id, node_id) on delete cascade
);
create table if not exists public.gaps (
  analysis_id uuid not null references public.analyses(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  gap_id text not null,
  data jsonb not null,
  primary key (analysis_id, gap_id)
);
create index if not exists projects_owner on public.projects(user_id);
create index if not exists analyses_project on public.analyses(project_id, created_at desc);
create index if not exists analyses_owner on public.analyses(user_id);
create index if not exists documents_owner on public.documents(user_id);
create index if not exists graph_nodes_owner on public.graph_nodes(user_id);
create index if not exists graph_edges_owner on public.graph_edges(user_id);
create index if not exists gaps_owner on public.gaps(user_id);

alter table public.projects enable row level security;
alter table public.analyses enable row level security;
alter table public.documents enable row level security;
alter table public.graph_nodes enable row level security;
alter table public.graph_edges enable row level security;
alter table public.gaps enable row level security;

create policy "Own projects" on public.projects for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "Own analyses" on public.analyses for all to authenticated
 using (user_id = (select auth.uid()))
 with check (user_id = (select auth.uid()) and exists (select 1 from public.projects p where p.id = project_id and p.user_id = (select auth.uid())));
create policy "Own documents" on public.documents for all to authenticated
 using (user_id = (select auth.uid()))
 with check (user_id = (select auth.uid()) and exists (select 1 from public.analyses a where a.id = analysis_id and a.user_id = (select auth.uid())));
create policy "Own nodes" on public.graph_nodes for all to authenticated
 using (user_id = (select auth.uid()))
 with check (user_id = (select auth.uid()) and exists (select 1 from public.analyses a where a.id = analysis_id and a.user_id = (select auth.uid())));
create policy "Own edges" on public.graph_edges for all to authenticated
 using (user_id = (select auth.uid()))
 with check (user_id = (select auth.uid()) and exists (select 1 from public.analyses a where a.id = analysis_id and a.user_id = (select auth.uid())));
create policy "Own gaps" on public.gaps for all to authenticated
 using (user_id = (select auth.uid()))
 with check (user_id = (select auth.uid()) and exists (select 1 from public.analyses a where a.id = analysis_id and a.user_id = (select auth.uid())));

grant select, insert, update, delete on public.projects, public.analyses, public.documents, public.graph_nodes, public.graph_edges, public.gaps to authenticated;

insert into storage.buckets (id, name, public, file_size_limit) values ('business-data', 'business-data', false, 5242880) on conflict (id) do nothing;
create policy "Upload own business files" on storage.objects for insert to authenticated with check (bucket_id = 'business-data' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "Read own business files" on storage.objects for select to authenticated using (bucket_id = 'business-data' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "Delete own business files" on storage.objects for delete to authenticated using (bucket_id = 'business-data' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- Runs as the caller, under all row-level policies. Entire save rolls back on failure.
create or replace function public.save_analysis(p_analysis_id uuid, p_result jsonb)
returns void language plpgsql security invoker set search_path = public as $$
begin
  if not exists (select 1 from public.analyses where id = p_analysis_id and user_id = auth.uid()) then
    raise exception 'Analysis not found';
  end if;
  delete from public.graph_edges where analysis_id = p_analysis_id;
  delete from public.graph_nodes where analysis_id = p_analysis_id;
  delete from public.gaps where analysis_id = p_analysis_id;
  insert into public.graph_nodes (analysis_id, node_id, label, type)
    select p_analysis_id, n->>'id', n->>'label', n->>'type' from jsonb_array_elements(p_result->'graph'->'nodes') n;
  insert into public.graph_edges (analysis_id, edge_id, source, target, relation, evidence)
    select p_analysis_id, e->>'id', e->>'source', e->>'target', e->>'relation', e->'evidence' from jsonb_array_elements(p_result->'graph'->'edges') e;
  insert into public.gaps (analysis_id, gap_id, data)
    select p_analysis_id, g->>'id', g from jsonb_array_elements(p_result->'gaps') g;
  update public.analyses set result = p_result, status = 'complete', progress = 100, error = null where id = p_analysis_id;
end;
$$;
revoke all on function public.save_analysis(uuid, jsonb) from public, anon;
grant execute on function public.save_analysis(uuid, jsonb) to authenticated;

do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'analyses' and schemaname = 'public') then
    alter publication supabase_realtime add table public.analyses;
  end if;
end $$;
