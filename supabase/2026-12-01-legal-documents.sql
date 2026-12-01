-- Server-backed legal pages: documents, versions, acknowledgements and delivery outbox.
-- Run this migration against the Supabase project shared by the web, mobile and admin apps.

begin;

create table if not exists public.legal_documents (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  title text not null check (length(trim(title)) > 0),
  summary text,
  body text not null default '',
  category text not null default 'other'
    check (category in ('terms', 'privacy', 'cookies', 'cancellation', 'safety', 'other')),
  status text not null default 'draft' check (status in ('draft', 'published', 'archived')),
  version integer not null default 1 check (version > 0),
  effective_at timestamptz not null default now(),
  requires_acknowledgement boolean not null default true,
  is_public boolean not null default true,
  sort_order integer not null default 0,
  notify_users boolean not null default true,
  notify_admins boolean not null default true,
  send_email boolean not null default true,
  send_push boolean not null default true,
  change_note text,
  published_at timestamptz,
  created_by uuid references public.users(id) on delete set null,
  updated_by uuid references public.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.legal_document_versions (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references public.legal_documents(id) on delete cascade,
  version integer not null check (version > 0),
  title text not null,
  summary text,
  body text not null,
  category text not null,
  effective_at timestamptz not null,
  published_at timestamptz,
  published_by uuid references public.users(id) on delete set null,
  change_note text,
  created_at timestamptz not null default now(),
  unique (document_id, version)
);

create table if not exists public.legal_document_acknowledgements (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  document_id uuid not null references public.legal_documents(id) on delete cascade,
  version integer not null check (version > 0),
  source text not null default 'app',
  accepted_at timestamptz not null default now(),
  unique (user_id, document_id, version)
);

create table if not exists public.legal_document_notification_events (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references public.legal_documents(id) on delete cascade,
  version integer not null,
  title text not null,
  slug text not null,
  status text not null default 'pending' check (status in ('pending', 'processing', 'completed', 'failed')),
  recipient_count integer not null default 0,
  email_count integer not null default 0,
  push_count integer not null default 0,
  error text,
  created_at timestamptz not null default now(),
  processed_at timestamptz,
  unique (document_id, version)
);

create table if not exists public.legal_document_notification_outbox (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.legal_document_notification_events(id) on delete cascade,
  user_id uuid not null references public.users(id) on delete cascade,
  channel text not null check (channel in ('email', 'push')),
  status text not null default 'pending' check (status in ('pending', 'processing', 'sent', 'failed')),
  attempts integer not null default 0,
  error text,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  processed_at timestamptz,
  unique (event_id, user_id, channel)
);

create index if not exists idx_legal_documents_public
  on public.legal_documents (status, is_public, sort_order)
  where status = 'published';

create index if not exists idx_legal_versions_document
  on public.legal_document_versions (document_id, version desc);

create index if not exists idx_legal_acknowledgements_user
  on public.legal_document_acknowledgements (user_id, accepted_at desc);

create index if not exists idx_legal_outbox_pending
  on public.legal_document_notification_outbox (status, created_at)
  where status in ('pending', 'processing');

create or replace function public.ck_legal_touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists legal_documents_touch_updated_at on public.legal_documents;
create trigger legal_documents_touch_updated_at
before update on public.legal_documents
for each row execute function public.ck_legal_touch_updated_at();

-- Publishing a changed document always advances its version, even if a caller
-- writes the old version. The version is what every acceptance is keyed on.
create or replace function public.ck_legal_documents_before_update()
returns trigger
language plpgsql
as $$
begin
  if new.status = 'published' and (
    old.status <> 'published'
    or new.title is distinct from old.title
    or new.summary is distinct from old.summary
    or new.body is distinct from old.body
    or new.category is distinct from old.category
    or new.effective_at is distinct from old.effective_at
    or new.requires_acknowledgement is distinct from old.requires_acknowledgement
  ) and new.version <= old.version then
    new.version := old.version + 1;
    new.published_at := now();
  end if;

  if new.status <> 'published' then
    new.published_at := null;
  end if;

  return new;
end;
$$;

drop trigger if exists legal_documents_before_update on public.legal_documents;
create trigger legal_documents_before_update
before update on public.legal_documents
for each row execute function public.ck_legal_documents_before_update();

-- Fans a published version out to in-app notifications, admin notifications,
-- the email/push outbox and an immutable version snapshot. Security definer so
-- the trigger works regardless of the caller's RLS grants.
create or replace function public.ck_legal_document_fanout(p_document_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_doc public.legal_documents%rowtype;
  v_event_id uuid;
  v_deeplink text;
  v_web_url text;
  v_title text;
  v_message text;
begin
  select * into v_doc from public.legal_documents where id = p_document_id;
  if not found or v_doc.status <> 'published' then
    return;
  end if;

  v_deeplink := '/legal/' || v_doc.slug;
  v_web_url := '/legal/' || v_doc.slug;
  v_title := case v_doc.category
    when 'privacy' then 'Privacy Policy updated'
    when 'terms' then 'Terms of Use updated'
    else v_doc.title || ' updated'
  end;
  v_message := 'We updated the ' || v_doc.title || ' (version ' || v_doc.version || '). '
    || coalesce(v_doc.summary, 'Review the latest terms before continuing to use the app.')
    || case when v_doc.requires_acknowledgement
      then ' Please open the document and confirm you agree.'
      else ' You can review it at any time in the app.'
    end;

  insert into public.legal_document_versions (
    document_id, version, title, summary, body, category, effective_at,
    published_at, published_by, change_note
  )
  values (
    v_doc.id, v_doc.version, v_doc.title, v_doc.summary, v_doc.body, v_doc.category,
    v_doc.effective_at, v_doc.published_at, v_doc.updated_by, v_doc.change_note
  )
  on conflict (document_id, version) do nothing;

  insert into public.legal_document_notification_events (
    document_id, version, title, slug
  )
  values (v_doc.id, v_doc.version, v_doc.title, v_doc.slug)
  on conflict (document_id, version) do nothing
  returning id into v_event_id;

  if v_event_id is null then
    select id into v_event_id from public.legal_document_notification_events
    where document_id = v_doc.id and version = v_doc.version;
  end if;

  if v_doc.notify_users then
    insert into public.notifications (
      user_id, title, message, type, channel, related_table, related_id,
      read, entity_type, entity_id, deep_link, deeplink, action_url, metadata
    )
    select
      u.id, v_title, v_message, 'legal', 'in_app', 'legal_documents', v_doc.id,
      false, 'legal_document', v_doc.id, v_deeplink, v_deeplink, v_web_url,
      jsonb_build_object(
        'documentId', v_doc.id,
        'slug', v_doc.slug,
        'version', v_doc.version,
        'category', v_doc.category,
        'requiresAcknowledgement', v_doc.requires_acknowledgement,
        'deeplink', v_deeplink,
        'webUrl', v_web_url,
        'sourceEventId', v_event_id::text
      )
    from public.users u
    where u.status = 'active'
      and not exists (
        select 1 from public.notifications n
        where n.user_id = u.id
          and n.entity_type = 'legal_document'
          and n.entity_id = v_doc.id
          and n.metadata->>'version' = v_doc.version::text
      );

    update public.legal_document_notification_events
    set recipient_count = (
      select count(*) from public.notifications n
      where n.entity_type = 'legal_document'
        and n.entity_id = v_doc.id
        and n.metadata->>'version' = v_doc.version::text
    )
    where id = v_event_id;

    if v_doc.send_email then
      insert into public.legal_document_notification_outbox (event_id, user_id, channel, payload)
      select v_event_id, u.id, 'email', jsonb_build_object(
        'documentId', v_doc.id,
        'slug', v_doc.slug,
        'title', v_doc.title,
        'version', v_doc.version,
        'summary', v_doc.summary,
        'effectiveAt', v_doc.effective_at,
        'requiresAcknowledgement', v_doc.requires_acknowledgement,
        'deeplink', v_deeplink,
        'webUrl', v_web_url
      )
      from public.users u
      where u.status = 'active' and u.email is not null and length(trim(u.email)) > 0
      on conflict (event_id, user_id, channel) do nothing;
    end if;

    if v_doc.send_push then
      insert into public.legal_document_notification_outbox (event_id, user_id, channel, payload)
      select v_event_id, u.id, 'push', jsonb_build_object(
        'title', v_title,
        'body', v_message,
        'deeplink', v_deeplink,
        'documentId', v_doc.id,
        'version', v_doc.version
      )
      from public.users u where u.status = 'active'
      on conflict (event_id, user_id, channel) do nothing;
    end if;
  end if;

  if v_doc.notify_admins then
    insert into public.admin_notifications (
      recipient_user_id, title, body, type, action_url, metadata
    )
    select
      a.user_id,
      'Legal document published: ' || v_doc.title,
      'Version ' || v_doc.version || ' of ' || v_doc.title || ' is now live. '
        || coalesce(v_doc.change_note, v_doc.summary, 'Review the published document in the admin console.'),
      'legal_document',
      '/admin/legal-pages/' || v_doc.id,
      jsonb_build_object(
        'documentId', v_doc.id,
        'slug', v_doc.slug,
        'version', v_doc.version,
        'sourceEventId', v_event_id::text
      )
    from public.admins a
    join public.users u on u.id = a.user_id
    where u.status <> 'deleted'
      and not exists (
        select 1 from public.admin_notifications an
        where an.recipient_user_id = a.user_id
          and an.metadata->>'sourceEventId' = v_event_id::text
      );
  end if;

  perform pg_notify('legal_document_notifications', jsonb_build_object(
    'documentId', v_doc.id,
    'slug', v_doc.slug,
    'version', v_doc.version,
    'eventId', v_event_id
  )::text);
end;
$$;

create or replace function public.ck_legal_documents_after_write()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' and new.status = 'published' then
    perform public.ck_legal_document_fanout(new.id);
  elsif tg_op = 'UPDATE' and new.status = 'published'
    and (old.status <> 'published' or new.version <> old.version) then
    perform public.ck_legal_document_fanout(new.id);
  end if;
  return null;
end;
$$;

drop trigger if exists legal_documents_after_write on public.legal_documents;
create trigger legal_documents_after_write
after insert or update on public.legal_documents
for each row execute function public.ck_legal_documents_after_write();

-- Documents a signed-in user has not accepted yet.
create or replace function public.ck_pending_legal_documents()
returns table (
  id uuid,
  slug text,
  title text,
  summary text,
  category text,
  version integer,
  effective_at timestamptz,
  requires_acknowledgement boolean,
  body text,
  published_at timestamptz
)
language sql
stable
security definer
set search_path = public
as $$
  select d.id, d.slug, d.title, d.summary, d.category, d.version,
         d.effective_at, d.requires_acknowledgement, d.body, d.published_at
  from public.legal_documents d
  where d.status = 'published'
    and d.is_public
    and d.requires_acknowledgement
    and auth.uid() is not null
    and not exists (
      select 1 from public.legal_document_acknowledgements a
      where a.user_id = auth.uid()
        and a.document_id = d.id
        and a.version = d.version
    )
  order by d.effective_at desc, d.sort_order asc
$$;

create or replace function public.ck_acknowledge_legal_document(p_document_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_version integer;
begin
  if auth.uid() is null then
    return false;
  end if;

  select version into v_version from public.legal_documents
  where id = p_document_id and status = 'published' and requires_acknowledgement;

  if v_version is null then
    return false;
  end if;

  insert into public.legal_document_acknowledgements (user_id, document_id, version, source)
  values (auth.uid(), p_document_id, v_version, 'app')
  on conflict (user_id, document_id, version) do nothing;

  return true;
end;
$$;

-- Delivery workers call these so two app instances never send the same row.
create or replace function public.ck_claim_legal_outbox(p_limit integer default 100)
returns setof public.legal_document_notification_outbox
language sql
security definer
set search_path = public
as $$
  update public.legal_document_notification_outbox o
  set status = 'processing', attempts = o.attempts + 1
  where o.id in (
    select id from public.legal_document_notification_outbox
    where status = 'pending'
    order by created_at
    limit greatest(1, least(coalesce(p_limit, 100), 500))
    for update skip locked
  )
  returning o.*;
$$;

create or replace function public.ck_resolve_legal_outbox(p_id uuid, p_sent boolean, p_error text default null)
returns void
language sql
security definer
set search_path = public
as $$
  update public.legal_document_notification_outbox
  set status = case when p_sent then 'sent' when attempts >= 5 then 'failed' else 'pending' end,
      error = p_error,
      processed_at = case when p_sent or attempts >= 5 then now() else null end
  where id = p_id;
$$;

create or replace function public.ck_reset_stale_legal_outbox()
returns integer
language sql
security definer
set search_path = public
as $$
  update public.legal_document_notification_outbox
  set status = 'pending'
  where status = 'processing' and created_at < now() - interval '15 minutes';
  select count(*)::integer from public.legal_document_notification_outbox
  where status = 'pending';
$$;

alter table public.legal_documents enable row level security;
alter table public.legal_document_versions enable row level security;
alter table public.legal_document_acknowledgements enable row level security;
alter table public.legal_document_notification_events enable row level security;
alter table public.legal_document_notification_outbox enable row level security;

drop policy if exists "Public can read published legal documents" on public.legal_documents;
create policy "Public can read published legal documents" on public.legal_documents
for select to anon, authenticated
using (status = 'published' and is_public);

drop policy if exists "Admins can read all legal documents" on public.legal_documents;
create policy "Admins can read all legal documents" on public.legal_documents
for select to authenticated
using (
  exists (select 1 from public.admins a where a.user_id = auth.uid()
    and a.admin_level in ('super', 'ops', 'finance'))
  or exists (select 1 from public.users u where u.id = auth.uid() and u.role = 'super_admin')
);

drop policy if exists "Admins can write legal documents" on public.legal_documents;
create policy "Admins can write legal documents" on public.legal_documents
for all to authenticated
using (
  exists (select 1 from public.admins a where a.user_id = auth.uid()
    and a.admin_level in ('super', 'ops', 'finance'))
  or exists (select 1 from public.users u where u.id = auth.uid() and u.role = 'super_admin')
)
with check (
  exists (select 1 from public.admins a where a.user_id = auth.uid()
    and a.admin_level in ('super', 'ops', 'finance'))
  or exists (select 1 from public.users u where u.id = auth.uid() and u.role = 'super_admin')
);

drop policy if exists "Public can read published legal versions" on public.legal_document_versions;
create policy "Public can read published legal versions" on public.legal_document_versions
for select to anon, authenticated
using (
  exists (select 1 from public.legal_documents d
    where d.id = document_id and d.status = 'published' and d.is_public)
);

drop policy if exists "Admins can read legal versions" on public.legal_document_versions;
create policy "Admins can read legal versions" on public.legal_document_versions
for select to authenticated
using (
  exists (select 1 from public.admins a where a.user_id = auth.uid()
    and a.admin_level in ('super', 'ops', 'finance'))
);

drop policy if exists "Users can read own legal acknowledgements" on public.legal_document_acknowledgements;
create policy "Users can read own legal acknowledgements" on public.legal_document_acknowledgements
for select to authenticated using (user_id = auth.uid());

drop policy if exists "Users can acknowledge legal documents" on public.legal_document_acknowledgements;
create policy "Users can acknowledge legal documents" on public.legal_document_acknowledgements
for insert to authenticated with check (user_id = auth.uid());

drop policy if exists "Admins can read legal notification events" on public.legal_document_notification_events;
create policy "Admins can read legal notification events" on public.legal_document_notification_events
for select to authenticated
using (
  exists (select 1 from public.admins a where a.user_id = auth.uid()
    and a.admin_level in ('super', 'ops', 'finance'))
);

drop policy if exists "Admins can read legal outbox" on public.legal_document_notification_outbox;
create policy "Admins can read legal outbox" on public.legal_document_notification_outbox
for select to authenticated
using (
  exists (select 1 from public.admins a where a.user_id = auth.uid()
    and a.admin_level in ('super', 'ops', 'finance'))
);

grant select on public.legal_documents, public.legal_document_versions to anon, authenticated;
grant select, insert on public.legal_document_acknowledgements to authenticated;
grant select on public.legal_document_notification_events, public.legal_document_notification_outbox to authenticated;
grant all on public.legal_documents, public.legal_document_versions,
  public.legal_document_acknowledgements, public.legal_document_notification_events,
  public.legal_document_notification_outbox to service_role;
grant execute on function public.ck_pending_legal_documents() to authenticated;
grant execute on function public.ck_acknowledge_legal_document(uuid) to authenticated;
grant execute on function public.ck_claim_legal_outbox(integer) to service_role;
grant execute on function public.ck_resolve_legal_outbox(uuid, boolean, text) to service_role;
grant execute on function public.ck_reset_stale_legal_outbox() to service_role;

commit;
