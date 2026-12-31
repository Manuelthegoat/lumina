-- Let administrators review and answer support tickets while customers retain
-- access only to their own ticket threads.

alter table public.ticket_replies
  add column if not exists author_role text not null default 'customer';

alter table public.ticket_replies
  drop constraint if exists ticket_replies_author_role_check;
alter table public.ticket_replies
  add constraint ticket_replies_author_role_check
  check (author_role in ('customer', 'admin'));

drop policy if exists "Tickets: owner can select" on public.support_tickets;
create policy "Tickets: owner or admin can select"
  on public.support_tickets for select
  using (auth.uid() = user_id or public.is_admin());

drop policy if exists "Tickets: owner can update" on public.support_tickets;
create policy "Tickets: owner or admin can update"
  on public.support_tickets for update
  using (auth.uid() = user_id or public.is_admin())
  with check (auth.uid() = user_id or public.is_admin());

drop policy if exists "Replies: owner can select" on public.ticket_replies;
create policy "Replies: ticket owner or admin can select"
  on public.ticket_replies for select
  using (
    public.is_admin()
    or exists (
      select 1 from public.support_tickets t
      where t.id = ticket_replies.ticket_id and t.user_id = auth.uid()
    )
  );

drop policy if exists "Replies: owner can insert" on public.ticket_replies;
create policy "Replies: customer can insert"
  on public.ticket_replies for insert
  with check (
    user_id = auth.uid()
    and author_role = 'customer'
    and exists (
      select 1 from public.support_tickets t
      where t.id = ticket_replies.ticket_id and t.user_id = auth.uid()
    )
  );

drop policy if exists "Replies: admin can insert" on public.ticket_replies;
create policy "Replies: admin can insert"
  on public.ticket_replies for insert
  with check (
    user_id = auth.uid()
    and author_role = 'admin'
    and public.is_admin()
    and exists (
      select 1 from public.support_tickets t
      where t.id = ticket_replies.ticket_id
    )
  );
