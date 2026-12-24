-- Admin-only user role management. Profile role changes must go through the
-- checked RPC so the owner-update profile policy cannot promote regular users.
create or replace function public.protect_profile_admin_role()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if old.is_admin is distinct from new.is_admin
     and not public.is_admin() then
    raise exception 'Admin access required to change administrator roles.';
  end if;
  return new;
end;
$$;

drop trigger if exists protect_profile_admin_role on public.profiles;
create trigger protect_profile_admin_role
  before update of is_admin on public.profiles
  for each row execute function public.protect_profile_admin_role();

create or replace function public.admin_list_users()
returns table (id uuid, email text, full_name text, is_admin boolean)
language plpgsql
security definer
set search_path = public, auth
as $$
begin
  if not public.is_admin() then raise exception 'Admin access required.'; end if;
  return query
    select u.id, u.email::text, p.full_name, coalesce(p.is_admin, false)
    from auth.users u
    left join public.profiles p on p.id = u.id
    order by lower(coalesce(p.full_name, u.email, ''));
end;
$$;
grant execute on function public.admin_list_users() to authenticated;

create or replace function public.admin_set_user_role(p_user_id uuid, p_is_admin boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then raise exception 'Admin access required.'; end if;
  if p_user_id is null or p_is_admin is null then
    raise exception 'A user and role are required.';
  end if;
  update public.profiles set is_admin = p_is_admin where id = p_user_id;
  if not found then raise exception 'User profile not found.'; end if;
end;
$$;
grant execute on function public.admin_set_user_role(uuid, boolean) to authenticated;
