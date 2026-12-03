create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade default auth.uid(),
  name text not null check (char_length(trim(name)) between 1 and 60),
  experience text not null check (char_length(trim(experience)) between 10 and 1200),
  learning text not null check (char_length(trim(learning)) between 10 and 1200)
);

alter table public.profiles enable row level security;
revoke all on public.profiles from public, anon, authenticated;
grant select, insert, update, delete on public.profiles to authenticated;

create policy "Manage own profile" on public.profiles
  for all to authenticated using (id = auth.uid()) with check (id = auth.uid());

create table public.introductions (
  sender uuid references public.profiles(id) on delete cascade,
  recipient uuid references public.profiles(id) on delete cascade,
  shared_phone text not null,
  primary key (sender, recipient),
  check (sender <> recipient)
);

create index introductions_recipient_idx on public.introductions (recipient);
alter table public.introductions enable row level security;
revoke all on public.introductions from public, anon, authenticated;

create schema if not exists coffee_private;
revoke all on schema coffee_private from public, anon, authenticated;

create function coffee_private.terms(body text) returns text[]
language sql immutable set search_path = ''
as $$
  select array(
    select distinct term
    from pg_catalog.regexp_split_to_table(lower(body), '[^a-z0-9+#.-]+') as words(word)
    cross join lateral (select trim(both '.' from word) as term) as cleaned
    where char_length(term) >= 2
      and length(to_tsvector('english', term)) > 0
      and term <> all(array['building','built','working','worked','using','used','want','learn','interested','project','projects','deep','like','looking','help','study','explore','understand','improve','better','currently','recently','experience'])
    order by term
  );
$$;

create function public.coffee_matches()
returns table (
  id uuid, name text, experience text, learning text, topics text[],
  outgoing boolean, incoming boolean, phone text
)
language sql stable security definer set search_path = ''
as $$
  with me as (
    select p.id, coffee_private.terms(p.experience) as skills,
      coffee_private.terms(p.learning) as interests
    from public.profiles p where p.id = auth.uid()
  )
  select candidate.id, candidate.name, candidate.experience, candidate.learning,
    (overlap.my_interests || overlap.their_interests || overlap.shared_interests)[1:8],
    sent.sender is not null, received.sender is not null,
    case when sent.sender is not null and received.sender is not null
      then received.shared_phone end
  from me
  join public.profiles candidate on candidate.id <> me.id
  left join auth.users own_auth on own_auth.id = me.id and own_auth.phone_confirmed_at is not null
  left join auth.users other_auth on other_auth.id = candidate.id and other_auth.phone_confirmed_at is not null
  left join public.introductions sent on sent.sender = me.id and sent.recipient = candidate.id
    and sent.shared_phone = '+' || ltrim(own_auth.phone, '+')
  left join public.introductions received on received.sender = candidate.id and received.recipient = me.id
    and received.shared_phone = '+' || ltrim(other_auth.phone, '+')
  cross join lateral (
    select coffee_private.terms(candidate.experience) as skills,
      coffee_private.terms(candidate.learning) as interests
  ) other
  cross join lateral (
    select
      array(select unnest(me.interests) intersect select unnest(other.skills) order by 1) as my_interests,
      array(select unnest(me.skills) intersect select unnest(other.interests) order by 1) as their_interests,
      array(select unnest(me.interests) intersect select unnest(other.interests) order by 1) as shared_interests
  ) overlap
  where sent.sender is not null or received.sender is not null
    or cardinality(overlap.my_interests || overlap.their_interests || overlap.shared_interests) > 0
  order by (received.sender is not null and sent.sender is null) desc,
    (sent.sender is not null and received.sender is not null) desc,
    (cardinality(overlap.my_interests) + cardinality(overlap.their_interests)) * 3
      + cardinality(overlap.shared_interests) desc, candidate.id
  limit 30;
$$;

create function public.set_coffee_intro(person_id uuid, share boolean)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  viewer uuid := auth.uid();
  verified_phone text;
begin
  if viewer is null or person_id is null or viewer = person_id then
    raise exception 'Invalid introduction.';
  end if;

  if not share then
    delete from public.introductions where sender = viewer and recipient = person_id;
    return;
  end if;

  if not exists (select 1 from public.coffee_matches() as match where match.id = person_id) then
    raise exception 'This match is no longer available.';
  end if;

  select '+' || ltrim(u.phone, '+') into verified_phone
  from auth.users u where u.id = viewer and u.phone_confirmed_at is not null;
  if verified_phone is null or verified_phone !~ '^\+[1-9][0-9]{7,14}$' then
    raise exception 'Verify your phone before sharing it.';
  end if;

  insert into public.introductions (sender, recipient, shared_phone)
  values (viewer, person_id, verified_phone)
  on conflict (sender, recipient) do update set shared_phone = excluded.shared_phone;
end;
$$;

revoke all on function public.coffee_matches() from public, anon, authenticated;
revoke all on function public.set_coffee_intro(uuid, boolean) from public, anon, authenticated;
grant execute on function public.coffee_matches() to authenticated;
grant execute on function public.set_coffee_intro(uuid, boolean) to authenticated;
