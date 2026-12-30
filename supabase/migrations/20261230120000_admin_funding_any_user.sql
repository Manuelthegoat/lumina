-- Let authenticated admins view funding destinations and credit a chosen account.
-- Both operations remain protected by the database admin role check.

create or replace function public.admin_list_funding_accounts()
returns table (
  id uuid,
  user_id uuid,
  email text,
  full_name text,
  name text,
  type text,
  account_number text,
  balance numeric
)
language plpgsql
security definer
set search_path = public, auth
as $$
begin
  if not public.is_admin() then raise exception 'Admin access required.'; end if;
  return query
    select a.id, a.user_id, u.email::text, p.full_name, a.name, a.type,
           a.account_number, a.balance
    from public.accounts a
    left join auth.users u on u.id = a.user_id
    left join public.profiles p on p.id = a.user_id
    order by coalesce(p.full_name, u.email::text), a.created_at;
end;
$$;
grant execute on function public.admin_list_funding_accounts() to authenticated;

create or replace function public.admin_fund_account(
  p_account_id uuid,
  p_amount numeric,
  p_description text default 'Deposit'
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  acct public.accounts;
  credit_amount numeric;
begin
  if not public.is_admin() then raise exception 'Admin access required.'; end if;
  if p_account_id is null then raise exception 'Choose an account to fund.'; end if;
  if p_amount is null or p_amount <= 0 or p_amount > 999999999999.99 then
    raise exception 'Enter a valid funding amount.';
  end if;
  credit_amount := round(p_amount, 2);
  if credit_amount <= 0 then raise exception 'Enter a valid funding amount.'; end if;
  if length(coalesce(p_description, '')) > 500 then
    raise exception 'Description must be 500 characters or fewer.';
  end if;

  select * into acct from public.accounts where id = p_account_id for update;
  if not found then raise exception 'Account not found.'; end if;

  update public.accounts set balance = balance + credit_amount where id = acct.id;
  insert into public.transactions (user_id, account_id, type, amount, description)
    values (acct.user_id, acct.id, 'credit', credit_amount,
            coalesce(nullif(trim(p_description), ''), 'Deposit'));
end;
$$;
grant execute on function public.admin_fund_account(uuid, numeric, text) to authenticated;
