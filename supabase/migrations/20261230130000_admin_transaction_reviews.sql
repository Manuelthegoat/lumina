-- High value transactions are held for admin review before affecting balances.
-- Admins can approve or decline reviews and reverse transactions already posted.

alter table public.transactions
  add column if not exists status text not null default 'posted',
  add column if not exists reversal_of uuid references public.transactions(id),
  add column if not exists review_group_id uuid;

alter table public.transactions drop constraint if exists transactions_status_check;
alter table public.transactions add constraint transactions_status_check
  check (status in ('pending_review', 'posted', 'declined', 'reversed'));
create unique index if not exists transactions_reversal_of_idx
  on public.transactions (reversal_of) where reversal_of is not null;

create table if not exists public.transaction_review_settings (
  id boolean primary key default true check (id),
  threshold numeric(14, 2) not null default 10000 check (threshold >= 0)
);
insert into public.transaction_review_settings (id, threshold)
values (true, 10000)
on conflict (id) do nothing;
alter table public.transaction_review_settings enable row level security;
revoke all on public.transaction_review_settings from anon, authenticated;

create or replace function public.apply_transaction_review_threshold()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare review_limit numeric;
begin
  if new.amount::text = 'NaN' or new.amount <= 0 then
    raise exception 'Enter a valid transaction amount.';
  end if;
  if current_setting('app.skip_transaction_review', true) = 'on' then
    return new;
  end if;
  select threshold into review_limit
    from public.transaction_review_settings where id = true;
  if review_limit is not null and new.amount > review_limit then
    update public.transactions set status = 'pending_review' where id = new.id;
    -- A debit stays deducted as a hold. Credits are removed until approved.
    if new.type = 'credit' then
      update public.accounts set balance = balance - new.amount where id = new.account_id;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists transactions_review_threshold on public.transactions;
create trigger transactions_review_threshold
  after insert on public.transactions
  for each row execute function public.apply_transaction_review_threshold();

create or replace function public.admin_get_transaction_review_threshold()
returns numeric
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then raise exception 'Admin access required.'; end if;
  return (select threshold from public.transaction_review_settings where id = true);
end;
$$;
grant execute on function public.admin_get_transaction_review_threshold() to authenticated;

create or replace function public.admin_set_transaction_review_threshold(p_threshold numeric)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then raise exception 'Admin access required.'; end if;
  if p_threshold is null or p_threshold::text = 'NaN' or p_threshold < 0 or p_threshold > 999999999999.99 then
    raise exception 'Enter a valid review threshold.';
  end if;
  update public.transaction_review_settings set threshold = round(p_threshold, 2) where id = true;
end;
$$;
grant execute on function public.admin_set_transaction_review_threshold(numeric) to authenticated;

drop function if exists public.admin_list_transactions();
create function public.admin_list_transactions()
returns table (
  id uuid,
  user_id uuid,
  user_email text,
  user_name text,
  account_name text,
  type text,
  amount numeric,
  description text,
  created_at timestamptz,
  status text,
  reversal_of uuid,
  review_group_id uuid
)
language plpgsql
security definer
set search_path = public, auth
as $$
begin
  if not public.is_admin() then raise exception 'Admin access required.'; end if;
  return query
    select t.id, t.user_id, u.email::text, p.full_name, a.name,
           t.type, t.amount, t.description, t.created_at, t.status, t.reversal_of, t.review_group_id
    from public.transactions t
    join public.accounts a on a.id = t.account_id
    left join auth.users u on u.id = t.user_id
    left join public.profiles p on p.id = t.user_id
    order by (t.status = 'pending_review') desc, t.created_at desc
    limit 1000;
end;
$$;
grant execute on function public.admin_list_transactions() to authenticated;

create or replace function public.admin_decide_transaction(p_transaction_id uuid, p_decision text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  rec public.transactions;
  group_rec public.transactions;
  group_count integer;
begin
  if not public.is_admin() then raise exception 'Admin access required.'; end if;
  if p_decision is null or p_decision not in ('approve', 'decline') then raise exception 'Invalid transaction decision.'; end if;
  select * into rec from public.transactions where id = p_transaction_id for update;
  if not found then raise exception 'Transaction not found.'; end if;
  if rec.status <> 'pending_review' then raise exception 'This transaction is no longer awaiting review.'; end if;

  if rec.review_group_id is null then
    if p_decision = 'approve' then
      if rec.type = 'credit' then
        update public.accounts set balance = balance + rec.amount where id = rec.account_id;
      end if;
      update public.transactions set status = 'posted' where id = rec.id;
    else
      if rec.type = 'debit' then
        update public.accounts set balance = balance + rec.amount where id = rec.account_id;
      end if;
      update public.transactions set status = 'declined' where id = rec.id;
    end if;
  else
    select count(*) into group_count from public.transactions
      where review_group_id = rec.review_group_id and status = 'pending_review';
    if group_count < 2 then raise exception 'The linked transfer is incomplete and cannot be reviewed.'; end if;
    if p_decision = 'approve' then
      for group_rec in select * from public.transactions
        where review_group_id = rec.review_group_id and status = 'pending_review'
        order by account_id for update
      loop
        if group_rec.type = 'credit' then
          update public.accounts set balance = balance + group_rec.amount where id = group_rec.account_id;
        end if;
      end loop;
      update public.transactions set status = 'posted'
        where review_group_id = rec.review_group_id and status = 'pending_review';
    else
      update public.accounts a
        set balance = a.balance + t.amount
        from public.transactions t
        where t.review_group_id = rec.review_group_id
          and t.status = 'pending_review'
          and t.type = 'debit'
          and a.id = t.account_id;
      update public.transactions set status = 'declined'
        where review_group_id = rec.review_group_id and status = 'pending_review';
    end if;
  end if;
end;
$$;
grant execute on function public.admin_decide_transaction(uuid, text) to authenticated;

create or replace function public.admin_reverse_transaction(p_transaction_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  rec public.transactions;
  group_rec public.transactions;
  reversal_id uuid;
  account_balance numeric;
  group_total integer;
  posted_total integer;
begin
  if not public.is_admin() then raise exception 'Admin access required.'; end if;
  select * into rec from public.transactions where id = p_transaction_id for update;
  if not found then raise exception 'Transaction not found.'; end if;
  if rec.status <> 'posted' then raise exception 'Only posted transactions can be reversed.'; end if;
  if rec.reversal_of is not null then raise exception 'A reversal entry cannot be reversed again.'; end if;

  if rec.review_group_id is not null then
    select count(*), count(*) filter (where status = 'posted')
      into group_total, posted_total
      from public.transactions where review_group_id = rec.review_group_id;
    if group_total < 2 or posted_total <> group_total then
      raise exception 'The linked transfer is not fully posted and cannot be reversed.';
    end if;
  end if;

  -- Reverse both sides of a transfer together so its ledger stays balanced.
  for group_rec in
    select * from public.transactions
    where id = rec.id or (rec.review_group_id is not null and review_group_id = rec.review_group_id)
    order by account_id for update
  loop
    if group_rec.reversal_of is not null then raise exception 'A reversal entry cannot be reversed again.'; end if;
    if group_rec.type = 'credit' then
      select balance into account_balance from public.accounts where id = group_rec.account_id for update;
      if account_balance < group_rec.amount then
        raise exception 'An account balance is too low to reverse this credit.';
      end if;
    end if;
  end loop;

  perform set_config('app.skip_transaction_review', 'on', true);
  for group_rec in
    select * from public.transactions
    where id = rec.id or (rec.review_group_id is not null and review_group_id = rec.review_group_id)
    order by account_id for update
  loop
    update public.accounts
      set balance = balance + case when group_rec.type = 'credit' then -group_rec.amount else group_rec.amount end
      where id = group_rec.account_id;
    insert into public.transactions (user_id, account_id, type, amount, description, status, reversal_of)
      values (group_rec.user_id, group_rec.account_id,
              case when group_rec.type = 'credit' then 'debit' else 'credit' end,
              group_rec.amount, 'Reversal of transaction ' || group_rec.id, 'posted', group_rec.id)
      returning id into reversal_id;
    update public.transactions set status = 'reversed' where id = group_rec.id;
  end loop;
  return reversal_id;
end;
$$;
grant execute on function public.admin_reverse_transaction(uuid) to authenticated;

-- Edits remain available for posted transactions; pending, declined, and
-- reversed ledger rows must be handled through their review action instead.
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
  if p_amount is null or p_amount::text = 'NaN' or p_amount <= 0 or p_amount > 999999999999.99 then
    raise exception 'Enter a valid transaction amount.';
  end if;
  p_amount := round(p_amount, 2);
  if p_amount <= 0 then raise exception 'Enter a valid transaction amount.'; end if;
  if p_created_at is null then raise exception 'A transaction date is required.'; end if;
  if length(coalesce(p_description, '')) > 500 then raise exception 'Description must be 500 characters or fewer.'; end if;

  select * into rec from public.transactions where id = p_transaction_id for update;
  if not found then raise exception 'Transaction not found.'; end if;
  if rec.status <> 'posted' then raise exception 'Only posted transactions can be edited.'; end if;
  if p_amount > (select threshold from public.transaction_review_settings where id = true)
      and rec.amount <= (select threshold from public.transaction_review_settings where id = true) then
    raise exception 'Edit this transaction below the review threshold or create a new transaction for review.';
  end if;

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

-- Keep the debit and credit legs of every transfer tied together for review
-- decisions and reversals.
create or replace function public.app_transfer(p_from uuid, p_to uuid, p_amount numeric, p_memo text, p_pin text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  f public.accounts;
  t public.accounts;
  lbl text;
  transfer_group uuid := gen_random_uuid();
begin
  if not public.verify_pin(p_pin) then raise exception 'Incorrect transaction PIN.'; end if;
  if p_from = p_to then raise exception 'Choose two different accounts.'; end if;
  if p_amount is null or p_amount <= 0 then raise exception 'Enter a valid amount.'; end if;
  select * into f from public.accounts where id = p_from and user_id = auth.uid();
  if not found then raise exception 'Source account not found.'; end if;
  select * into t from public.accounts where id = p_to and user_id = auth.uid();
  if not found then raise exception 'Destination account not found.'; end if;
  if f.balance < p_amount then raise exception 'Insufficient funds.'; end if;
  lbl := coalesce(nullif(trim(p_memo), ''), 'Transfer');
  update public.accounts set balance = balance - p_amount where id = f.id;
  update public.accounts set balance = balance + p_amount where id = t.id;
  insert into public.transactions (user_id, account_id, type, amount, description, review_group_id) values
    (auth.uid(), f.id, 'debit', p_amount, lbl || ' to ' || t.name, transfer_group),
    (auth.uid(), t.id, 'credit', p_amount, lbl || ' from ' || f.name, transfer_group);
  if p_amount > (select threshold from public.transaction_review_settings where id = true) then
    insert into public.notifications (user_id, title, body)
      values (auth.uid(), 'Transfer Under Review', public.fmt_usd(p_amount) || ' transfer from ' || f.name || ' to ' || t.name || ' is awaiting review.');
  else
    insert into public.notifications (user_id, title, body)
      values (auth.uid(), 'Transfer Completed', public.fmt_usd(p_amount) || ' moved from ' || f.name || ' to ' || t.name || '.');
  end if;
end;
$$;

create or replace function public.app_transfer_to_number(
  p_from uuid, p_to_number text, p_amount numeric, p_memo text, p_pin text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  f public.accounts;
  d public.accounts;
  num text := regexp_replace(coalesce(p_to_number, ''), '\s', '', 'g');
  lbl text := coalesce(nullif(trim(p_memo), ''), 'Transfer');
  sender_name text;
  recv_name text;
  transfer_group uuid := gen_random_uuid();
begin
  if not public.verify_pin(p_pin) then raise exception 'Incorrect transaction PIN.'; end if;
  if p_amount is null or p_amount <= 0 then raise exception 'Enter a valid amount.'; end if;
  select * into f from public.accounts where id = p_from and user_id = auth.uid();
  if not found then raise exception 'Source account not found.'; end if;
  select * into d from public.accounts where account_number = num limit 1;
  if not found then raise exception 'Recipient account number not found.'; end if;
  if d.id = f.id then raise exception 'Choose a different destination account.'; end if;
  if f.balance < p_amount then raise exception 'Insufficient funds.'; end if;
  select full_name into sender_name from public.profiles where id = auth.uid();
  select full_name into recv_name from public.profiles where id = d.user_id;
  sender_name := coalesce(sender_name, 'a CityBankGo customer');
  recv_name := coalesce(recv_name, 'CityBankGo Customer');
  update public.accounts set balance = balance - p_amount where id = f.id;
  update public.accounts set balance = balance + p_amount where id = d.id;
  insert into public.transactions (user_id, account_id, type, amount, description, review_group_id)
    values (auth.uid(), f.id, 'debit', p_amount,
      lbl || ' to ' || recv_name || ' (acct **' || right(num, 4) || ')', transfer_group);
  insert into public.transactions (user_id, account_id, type, amount, description, review_group_id)
    values (d.user_id, d.id, 'credit', p_amount, lbl || ' from ' || sender_name, transfer_group);

  if p_amount > (select threshold from public.transaction_review_settings where id = true) then
    insert into public.notifications (user_id, title, body) values
      (auth.uid(), 'Transfer Under Review', public.fmt_usd(p_amount) || ' transfer to ' || recv_name || ' is awaiting review.'),
      (d.user_id, 'Incoming Transfer Under Review', 'An incoming transfer of ' || public.fmt_usd(p_amount) || ' is awaiting review.');
  else
    insert into public.notifications (user_id, title, body) values
      (auth.uid(), 'Transfer Sent', public.fmt_usd(p_amount) || ' sent to ' || recv_name || ' (acct **' || right(num, 4) || ').'),
      (d.user_id, 'Money Received', public.fmt_usd(p_amount) || ' received from ' || sender_name || '.');
  end if;
end;
$$;
grant execute on function public.app_transfer_to_number(uuid, text, numeric, text, text) to authenticated;
