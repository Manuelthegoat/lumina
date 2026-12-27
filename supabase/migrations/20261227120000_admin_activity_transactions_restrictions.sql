-- Admin user activity, account restrictions, and transaction history editing.
alter table public.profiles
  add column if not exists is_restricted boolean not null default false;

drop function if exists public.admin_list_users();
create function public.admin_list_users()
returns table (
  id uuid,
  email text,
  full_name text,
  is_admin boolean,
  is_restricted boolean,
  created_at timestamptz,
  last_sign_in_at timestamptz
)
language plpgsql
security definer
set search_path = public, auth
as $$
begin
  if not public.is_admin() then raise exception 'Admin access required.'; end if;
  return query
    select u.id, u.email::text, p.full_name, coalesce(p.is_admin, false),
           coalesce(p.is_restricted, false), u.created_at, u.last_sign_in_at
    from auth.users u
    left join public.profiles p on p.id = u.id
    order by u.created_at desc;
end;
$$;
grant execute on function public.admin_list_users() to authenticated;

create or replace function public.admin_set_user_restriction(p_user_id uuid, p_is_restricted boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then raise exception 'Admin access required.'; end if;
  if p_user_id is null or p_is_restricted is null then
    raise exception 'A user and restriction state are required.';
  end if;
  if p_user_id = auth.uid() and p_is_restricted then
    raise exception 'You cannot restrict your own administrator account.';
  end if;
  if p_is_restricted and exists (
    select 1 from public.profiles where id = p_user_id and is_admin
  ) then
    raise exception 'Remove administrator access before restricting this account.';
  end if;
  update public.profiles set is_restricted = p_is_restricted where id = p_user_id;
  if not found then raise exception 'User profile not found.'; end if;
end;
$$;
grant execute on function public.admin_set_user_restriction(uuid, boolean) to authenticated;

-- Even SECURITY DEFINER money functions cannot write for a restricted customer.
create or replace function public.reject_restricted_account_writes()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  affected_user uuid;
begin
  if public.is_admin() then
    if tg_op = 'DELETE' then return old; else return new; end if;
  end if;
  if tg_op = 'DELETE' then affected_user := old.user_id;
  else affected_user := new.user_id; end if;
  if exists (select 1 from public.profiles where id = affected_user and is_restricted) then
    raise exception 'This account is restricted. Contact support for help.';
  end if;
  if tg_op = 'DELETE' then return old; else return new; end if;
end;
$$;

drop trigger if exists reject_restricted_account_writes on public.accounts;
create trigger reject_restricted_account_writes
  before insert or update or delete on public.accounts
  for each row execute function public.reject_restricted_account_writes();
drop trigger if exists reject_restricted_transaction_writes on public.transactions;
create trigger reject_restricted_transaction_writes
  before insert or update or delete on public.transactions
  for each row execute function public.reject_restricted_account_writes();

create or replace function public.admin_list_transactions()
returns table (
  id uuid,
  user_id uuid,
  user_email text,
  user_name text,
  account_name text,
  type text,
  amount numeric,
  description text,
  created_at timestamptz
)
language plpgsql
security definer
set search_path = public, auth
as $$
begin
  if not public.is_admin() then raise exception 'Admin access required.'; end if;
  return query
    select t.id, t.user_id, u.email::text, p.full_name, a.name,
           t.type, t.amount, t.description, t.created_at
    from public.transactions t
    join public.accounts a on a.id = t.account_id
    left join auth.users u on u.id = t.user_id
    left join public.profiles p on p.id = t.user_id
    order by t.created_at desc
    limit 1000;
end;
$$;
grant execute on function public.admin_list_transactions() to authenticated;

create or replace function public.admin_update_transaction(
  p_transaction_id uuid,
  p_type text,
  p_amount numeric,
  p_description text,
  p_created_at timestamptz
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  rec public.transactions;
  balance_delta numeric;
begin
  if not public.is_admin() then raise exception 'Admin access required.'; end if;
  if p_type not in ('credit', 'debit') then raise exception 'Transaction type must be credit or debit.'; end if;
  if p_amount is null or p_amount <= 0 or p_amount > 999999999999.99 then
    raise exception 'Enter a valid transaction amount.';
  end if;
  p_amount := round(p_amount, 2);
  if p_amount <= 0 then raise exception 'Enter a valid transaction amount.'; end if;
  if p_created_at is null then raise exception 'A transaction date is required.'; end if;
  if length(coalesce(p_description, '')) > 500 then raise exception 'Description must be 500 characters or fewer.'; end if;

  select * into rec from public.transactions where id = p_transaction_id for update;
  if not found then raise exception 'Transaction not found.'; end if;

  balance_delta :=
    (case when p_type = 'credit' then p_amount else -p_amount end) -
    (case when rec.type = 'credit' then rec.amount else -rec.amount end);
  update public.accounts set balance = balance + balance_delta where id = rec.account_id;
  update public.transactions
    set type = p_type,
        amount = p_amount,
        description = nullif(trim(p_description), ''),
        created_at = p_created_at
    where id = p_transaction_id;
end;
$$;
grant execute on function public.admin_update_transaction(uuid, text, numeric, text, timestamptz) to authenticated;
