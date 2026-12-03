create table public.member_listings (
  member_id uuid primary key default auth.uid() references public.profiles(id) on delete cascade,
  display_name text not null check (char_length(trim(display_name)) between 1 and 40),
  topics text not null check (char_length(trim(topics)) between 2 and 100)
);

alter table public.member_listings enable row level security;
revoke all on public.member_listings from public, anon, authenticated;
grant select, insert, update, delete on public.member_listings to authenticated;
create policy "Manage own directory listing" on public.member_listings
  for all to authenticated using (member_id = auth.uid()) with check (member_id = auth.uid());

create function public.coffee_directory()
returns table (display_name text, topics text)
language sql stable security definer set search_path = ''
as $$
  select listing.display_name, listing.topics
  from public.member_listings listing
  order by lower(listing.display_name), listing.member_id
  limit 100;
$$;

revoke all on function public.coffee_directory() from public, anon, authenticated;
grant execute on function public.coffee_directory() to anon, authenticated;
