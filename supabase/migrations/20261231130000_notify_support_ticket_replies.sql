-- Notify a customer whenever an administrator posts a reply to their ticket.
create or replace function public.notify_customer_of_ticket_reply()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  ticket public.support_tickets;
begin
  if new.author_role <> 'admin' then
    return new;
  end if;

  select * into ticket
  from public.support_tickets
  where id = new.ticket_id;

  if not found then
    return new;
  end if;

  insert into public.notifications (user_id, title, body)
  values (
    ticket.user_id,
    'Support ticket reply',
    'Our support team replied to “' || ticket.subject || '” (' || ticket.ref || '). Open Support to read the reply.'
  );

  return new;
end;
$$;

drop trigger if exists support_ticket_admin_reply_notification on public.ticket_replies;
create trigger support_ticket_admin_reply_notification
  after insert on public.ticket_replies
  for each row
  execute function public.notify_customer_of_ticket_reply();
