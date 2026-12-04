create table coffee_private.signup_limits (
  hour_start timestamptz not null,
  bucket text not null,
  attempts integer not null,
  primary key (hour_start, bucket)
);

alter table coffee_private.signup_limits enable row level security;

create function public.reserve_boba_signup(client_bucket text)
returns boolean
language plpgsql security definer set search_path = ''
as $$
declare
  current_hour timestamptz := date_trunc('hour', now());
  bucket_count integer;
begin
  delete from coffee_private.signup_limits where hour_start < current_hour;

  insert into coffee_private.signup_limits values (current_hour, client_bucket, 1)
  on conflict (hour_start, bucket) do update set attempts = signup_limits.attempts + 1
    where signup_limits.attempts < 8
  returning attempts into bucket_count;
  if bucket_count is null then return false; end if;

  insert into coffee_private.signup_limits values (current_hour, 'all', 1)
  on conflict (hour_start, bucket) do update set attempts = signup_limits.attempts + 1
    where signup_limits.attempts < 120
  returning attempts into bucket_count;

  return bucket_count is not null;
end;
$$;

revoke all on function public.reserve_boba_signup(text) from public, anon, authenticated;
grant execute on function public.reserve_boba_signup(text) to service_role;
