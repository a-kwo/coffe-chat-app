alter table public.member_listings
  add column interests text check (interests is null or char_length(trim(interests)) between 2 and 100);

create function public.coffee_directory_with_interests()
returns table (display_name text, topics text, interests text)
language sql stable security definer set search_path = ''
as $$
  select listing.display_name, listing.topics, listing.interests
  from public.member_listings listing
  order by lower(listing.display_name), listing.member_id
  limit 100;
$$;

revoke all on function public.coffee_directory_with_interests() from public, anon, authenticated;
grant execute on function public.coffee_directory_with_interests() to anon, authenticated;
