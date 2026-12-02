-- Applied to the Supabase project (migration "requests_inbox"). Kept here for reference.
-- Messages, corrections, reports and content removal requests sent from the public site.
create table public.requests (
  id          bigint generated always as identity primary key,
  type        text not null check (type in ('correction', 'report', 'takedown', 'contact')),
  status      text not null default 'new' check (status in ('new', 'in_review', 'done')),
  name        text check (char_length(name) <= 120),
  email       text check (char_length(email) <= 254),
  article_id  text check (article_id ~ '^[a-z0-9-]{3,40}$'),
  message     text not null check (char_length(message) between 5 and 4000),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index requests_status_created_idx on public.requests (status, created_at desc);
create index requests_created_idx on public.requests (created_at desc);

alter table public.requests enable row level security;

-- Only confirmed admins can read or handle requests. Nobody inserts directly: see submit_request().
create policy "admins read requests" on public.requests for select to authenticated using (public.is_admin());
create policy "admins update requests" on public.requests for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "admins delete requests" on public.requests for delete to authenticated using (public.is_admin());

-- Public entry point (called by the site's API with the publishable key). Validates input and
-- refuses floods, since the key is public and the RPC could be called without the API's rate limit.
create or replace function public.submit_request(p_type text, p_message text, p_name text default null, p_email text default null, p_article_id text default null)
returns void
language plpgsql
security definer
set search_path to ''
as $$
begin
  if p_type is null or p_type not in ('correction', 'report', 'takedown', 'contact') then
    raise exception 'invalid request type' using errcode = '22023';
  end if;
  p_message := left(btrim(coalesce(p_message, '')), 4000);
  if char_length(p_message) < 5 then
    raise exception 'message too short' using errcode = '22023';
  end if;
  p_email := nullif(left(btrim(coalesce(p_email, '')), 254), '');
  if p_email is not null and p_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'invalid email' using errcode = '22023';
  end if;
  if p_article_id is not null and p_article_id !~ '^[a-z0-9-]{3,40}$' then
    p_article_id := null;
  end if;
  if (select count(*) from public.requests where created_at > now() - interval '10 minutes') >= 60 then
    raise exception 'too many requests, try again later' using errcode = '54000';
  end if;
  insert into public.requests (type, name, email, article_id, message)
  values (p_type, nullif(left(btrim(coalesce(p_name, '')), 120), ''), p_email, p_article_id, p_message);
end;
$$;

revoke all on function public.submit_request(text, text, text, text, text) from public;
grant execute on function public.submit_request(text, text, text, text, text) to anon, authenticated;
