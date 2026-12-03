create function public.coffee_discover()
returns table (id uuid, name text, experience text, learning text, topics text[])
language sql stable security definer set search_path = ''
as $$
  select m.id, m.name, m.experience, m.learning, m.topics
  from public.coffee_matches() m;
$$;

revoke all on function public.coffee_discover() from public, anon, authenticated;
grant execute on function public.coffee_discover() to authenticated;
revoke execute on function public.coffee_matches() from authenticated;
revoke execute on function public.set_coffee_intro(uuid, boolean) from authenticated;
