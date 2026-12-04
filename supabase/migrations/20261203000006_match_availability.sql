create table coffee_private.match_availability (
  owner_id uuid not null references public.profiles(id) on delete cascade,
  match_id uuid not null references public.profiles(id) on delete cascade,
  slots bigint[] not null,
  primary key (owner_id, match_id),
  check (owner_id <> match_id)
);

alter table coffee_private.match_availability enable row level security;

create function public.boba_match_availability(other_id uuid, selected_slots bigint[] default null)
returns table (my_slots bigint[], overlap bigint[], match_shared boolean)
language plpgsql security definer set search_path = ''
as $$
declare
  viewer uuid := auth.uid();
  now_minute bigint := floor(extract(epoch from now()) / 60);
begin
  if viewer is null or viewer = other_id or not exists (
    select 1
    from public.profiles me
    join public.profiles other on other.id = other_id
    where me.id = viewer and (
      coffee_private.terms(me.learning) && coffee_private.terms(other.experience)
      or coffee_private.terms(me.experience) && coffee_private.terms(other.learning)
      or coffee_private.terms(me.learning) && coffee_private.terms(other.learning)
    )
  ) then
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

revoke all on function public.boba_match_availability(uuid, bigint[]) from public, anon, authenticated;
grant execute on function public.boba_match_availability(uuid, bigint[]) to authenticated;
