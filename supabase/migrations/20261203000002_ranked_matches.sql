create function public.coffee_ranked_matches()
returns table (
  id uuid, name text, experience text, learning text,
  learn_from_them text[], learn_from_you text[], shared_interests text[]
)
language sql stable security definer set search_path = ''
as $$
  with me as (
    select p.id, coffee_private.terms(p.experience) as skills,
      coffee_private.terms(p.learning) as interests
    from public.profiles p where p.id = auth.uid()
  )
  select p.id, p.name, p.experience, p.learning,
    overlap.from_them[1:4], overlap.from_you[1:4], overlap.shared[1:4]
  from me
  join public.profiles p on p.id <> me.id
  cross join lateral (
    select coffee_private.terms(p.experience) as skills,
      coffee_private.terms(p.learning) as interests
  ) member
  cross join lateral (
    select
      array(select unnest(me.interests) intersect select unnest(member.skills) order by 1) as from_them,
      array(select unnest(me.skills) intersect select unnest(member.interests) order by 1) as from_you,
      array(select unnest(me.interests) intersect select unnest(member.interests) order by 1) as shared
  ) overlap
  cross join lateral (
    select cardinality(overlap.from_them) as teach,
      cardinality(overlap.from_you) as learn,
      cardinality(overlap.shared) as shared
  ) counts
  where counts.teach + counts.learn + counts.shared > 0
  order by (counts.teach > 0 and counts.learn > 0) desc,
    4 * (least(counts.teach, 3) + least(counts.learn, 3)) + least(counts.shared, 3) desc,
    p.id
  limit 30;
$$;

revoke all on function public.coffee_ranked_matches() from public, anon, authenticated;
grant execute on function public.coffee_ranked_matches() to authenticated;
