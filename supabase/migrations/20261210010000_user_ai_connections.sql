-- API keys are encrypted by Supabase Vault. Public metadata contains only a
-- reference; decrypt/save/delete RPCs are executable by the server role alone.
create extension if not exists supabase_vault with schema vault;
create table if not exists public.user_ai_connections (
  user_id uuid primary key references auth.users(id) on delete cascade,
  vault_secret_id uuid not null unique,
  base_url text not null,
  model text not null,
  updated_at timestamptz not null default now()
);
alter table public.user_ai_connections enable row level security;
revoke all on public.user_ai_connections from public, anon, authenticated;
grant select (user_id, base_url, model, updated_at) on public.user_ai_connections to authenticated;
grant all on public.user_ai_connections to service_role;
drop policy if exists "Read own AI connection metadata" on public.user_ai_connections;
create policy "Read own AI connection metadata" on public.user_ai_connections for select to authenticated using (user_id = (select auth.uid()));

-- Do not grant browser roles access to the encrypted table or decrypted view.
revoke all on schema vault from public, anon, authenticated;
revoke all on all tables in schema vault from public, anon, authenticated;

create or replace function public.save_user_ai_connection(p_user_id uuid, p_api_key text, p_base_url text, p_model text)
returns void language plpgsql security definer set search_path = '' as $$
declare secret_id uuid;
begin
  if p_user_id is null or p_base_url is null or p_model is null or char_length(p_base_url) > 2048 or char_length(p_model) not between 1 and 200 then
    raise exception 'Invalid AI connection';
  end if;
  select vault_secret_id into secret_id from public.user_ai_connections where user_id = p_user_id for update;
  if secret_id is null then
    if p_api_key is null or char_length(p_api_key) not between 1 and 4096 then raise exception 'API key required'; end if;
    select vault.create_secret(p_api_key, 'whitespace-ai-' || p_user_id::text, 'User-owned AI provider credential') into secret_id;
    insert into public.user_ai_connections (user_id, vault_secret_id, base_url, model) values (p_user_id, secret_id, p_base_url, p_model);
  else
    if p_api_key is not null and p_api_key <> '' then
      if char_length(p_api_key) > 4096 then raise exception 'Invalid API key'; end if;
      perform vault.update_secret(secret_id, p_api_key);
    end if;
    update public.user_ai_connections set base_url = p_base_url, model = p_model, updated_at = now() where user_id = p_user_id;
  end if;
end;
$$;

create or replace function public.read_user_ai_connection(p_user_id uuid)
returns jsonb language sql security definer set search_path = '' as $$
  select jsonb_build_object('apiKey', s.decrypted_secret, 'baseURL', c.base_url, 'model', c.model)
  from public.user_ai_connections c join vault.decrypted_secrets s on s.id = c.vault_secret_id
  where c.user_id = p_user_id;
$$;

-- Deleting metadata also erases the encrypted key, including on account deletion.
create or replace function public.erase_user_ai_secret()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  delete from vault.secrets where id = old.vault_secret_id;
  return old;
end;
$$;
drop trigger if exists erase_ai_secret on public.user_ai_connections;
create trigger erase_ai_secret after delete on public.user_ai_connections for each row execute function public.erase_user_ai_secret();

create or replace function public.delete_user_ai_connection(p_user_id uuid)
returns void language sql security definer set search_path = '' as $$
  delete from public.user_ai_connections where user_id = p_user_id;
$$;

revoke all on function public.save_user_ai_connection(uuid,text,text,text) from public, anon, authenticated;
revoke all on function public.read_user_ai_connection(uuid) from public, anon, authenticated;
revoke all on function public.delete_user_ai_connection(uuid) from public, anon, authenticated;
revoke all on function public.erase_user_ai_secret() from public, anon, authenticated;
grant execute on function public.save_user_ai_connection(uuid,text,text,text) to service_role;
grant execute on function public.read_user_ai_connection(uuid) to service_role;
grant execute on function public.delete_user_ai_connection(uuid) to service_role;
