alter table public.member_listings
  add column listing_id uuid not null default gen_random_uuid() unique;

create function public.boba_chat_directory()
returns table (display_name text, topics text, interests text, listing_id uuid, own_listing boolean)
language sql stable security definer set search_path = ''
as $$
  select l.display_name, l.topics, l.interests,
    case when auth.uid() is not null then l.listing_id end,
    coalesce(l.member_id = auth.uid(), false)
  from public.member_listings l
  order by lower(l.display_name), l.listing_id
  limit 100;
$$;

create table coffee_private.chat_requests (
  id uuid primary key default gen_random_uuid(),
  requester uuid not null references public.profiles(id) on delete cascade,
  recipient uuid not null references public.profiles(id) on delete cascade,
  recipient_alias text not null,
  state text not null default 'pending' check (state in ('pending', 'accepted', 'closed')),
  created_at timestamptz not null default now(),
  check (requester <> recipient)
);

alter table coffee_private.chat_requests enable row level security;

create unique index chat_requests_pair
  on coffee_private.chat_requests (least(requester, recipient), greatest(requester, recipient));
create index chat_requests_by_requester on coffee_private.chat_requests (requester, created_at);
create index chat_requests_by_recipient on coffee_private.chat_requests (recipient, state);

create function public.boba_request_chat(target_listing uuid)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  viewer uuid := auth.uid();
  target uuid;
  target_name text;
  existing coffee_private.chat_requests%rowtype;
begin
  if viewer is null or not exists (select from public.profiles where id = viewer) then
    raise exception 'Save a profile before requesting a chat.' using errcode = '42501';
  end if;

  select member_id, display_name into target, target_name
    from public.member_listings where listing_id = target_listing;
  if target is null or viewer = target then
    raise exception 'This listing is unavailable.' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(viewer::text, 0));
  select * into existing from coffee_private.chat_requests
    where least(requester, recipient) = least(viewer, target)
      and greatest(requester, recipient) = greatest(viewer, target);
  if found then
    if existing.state = 'pending' and existing.recipient = viewer then return 'incoming'; end if;
    return existing.state;
  end if;

  if (select count(*) from coffee_private.chat_requests
    where requester = viewer and created_at > now() - interval '24 hours') >= 5 then
    raise exception 'You can send up to five chat requests per day.' using errcode = '22023';
  end if;

  insert into coffee_private.chat_requests (requester, recipient, recipient_alias)
    values (viewer, target, target_name)
    on conflict do nothing;
  if not found then return 'incoming'; end if;
  return 'pending';
end;
$$;

create function public.boba_chat_requests()
returns table (id uuid, person_id uuid, name text, incoming boolean, state text)
language sql stable security definer set search_path = ''
as $$
  select r.id,
    case when r.recipient = auth.uid() then r.requester else r.recipient end,
    case when r.recipient = auth.uid() then sender.name else r.recipient_alias end,
    r.recipient = auth.uid(), r.state
  from coffee_private.chat_requests r
  join public.profiles sender on sender.id = r.requester
  where auth.uid() in (r.requester, r.recipient) and r.state <> 'closed'
  order by (r.state = 'pending' and r.recipient = auth.uid()) desc, r.created_at desc;
$$;

create function public.boba_update_chat(request_id uuid, action text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  viewer uuid := auth.uid();
begin
  if action = 'accept' then
    update coffee_private.chat_requests set state = 'accepted'
      where id = request_id and recipient = viewer and state = 'pending';
  elsif action = 'close' then
    update coffee_private.chat_requests set state = 'closed'
      where id = request_id and viewer in (requester, recipient) and state <> 'closed';
  else
    raise exception 'Invalid chat action.' using errcode = '22023';
  end if;

  if not found then
    raise exception 'This chat request is unavailable.' using errcode = '42501';
  end if;
end;
$$;

revoke all on function public.boba_chat_directory() from public, anon, authenticated;
grant execute on function public.boba_chat_directory() to anon, authenticated;
revoke all on function public.boba_request_chat(uuid) from public, anon, authenticated;
revoke all on function public.boba_chat_requests() from public, anon, authenticated;
revoke all on function public.boba_update_chat(uuid, text) from public, anon, authenticated;
grant execute on function public.boba_request_chat(uuid) to authenticated;
grant execute on function public.boba_chat_requests() to authenticated;
grant execute on function public.boba_update_chat(uuid, text) to authenticated;

create or replace function public.boba_match_availability(other_id uuid, selected_slots bigint[] default null)
returns table (my_slots bigint[], overlap bigint[], match_shared boolean)
language plpgsql security definer set search_path = ''
as $$
declare
  viewer uuid := auth.uid();
  now_minute bigint := floor(extract(epoch from now()) / 60);
begin
  if viewer is null or viewer = other_id or (not exists (
    select 1
    from public.profiles me
    join public.profiles other on other.id = other_id
    where me.id = viewer and (
      coffee_private.terms(me.learning) && coffee_private.terms(other.experience)
      or coffee_private.terms(me.experience) && coffee_private.terms(other.learning)
      or coffee_private.terms(me.learning) && coffee_private.terms(other.learning)
    )
  ) and not exists (
    select 1 from coffee_private.chat_requests r
    where r.state = 'accepted' and (
      (r.requester = viewer and r.recipient = other_id)
      or (r.recipient = viewer and r.requester = other_id)
    )
  )) then
    raise exception 'This match is unavailable.' using errcode = '42501';
  end if;

  if selected_slots is not null then
    if cardinality(selected_slots) > 32 then
      raise exception 'Choose up to 32 times.' using errcode = '22023';
    end if;
    if exists (
      select from unnest(selected_slots) as slot
      where slot is null or slot < now_minute or slot > now_minute + 11520 or slot % 15 <> 0
    ) then
      raise exception 'Choose times over the next seven days.' using errcode = '22023';
    end if;

    if cardinality(selected_slots) = 0 then
      delete from coffee_private.match_availability where owner_id = viewer and match_id = other_id;
    else
      insert into coffee_private.match_availability (owner_id, match_id, slots)
      values (viewer, other_id, array(select distinct unnest(selected_slots) order by 1))
      on conflict (owner_id, match_id) do update set slots = excluded.slots;
    end if;
  end if;

  return query
    with mine as (
      select slot from coffee_private.match_availability a, unnest(a.slots) as slot
      where a.owner_id = viewer and a.match_id = other_id and slot >= now_minute
    ), theirs as (
      select slot from coffee_private.match_availability a, unnest(a.slots) as slot
      where a.owner_id = other_id and a.match_id = viewer and slot >= now_minute
    )
    select array(select slot from mine order by slot),
      array(select slot from mine intersect select slot from theirs order by 1),
      exists (select from theirs);
end;
$$;
