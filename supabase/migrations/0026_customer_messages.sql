-- Feedback and complaints sent in our apps, as tickets (founder's request, 2026-12-29).
--
-- An app's server hands a message over at /api/customer-tickets. It becomes the app's next ticket (an `issues`
-- plan record). What the person wrote is kept here and never in the ticket, so it isn't copied into the ticket's
-- history, the emails or the runs that read tickets, and it can be taken out when the person asks for that.
-- No name, address or user id is stored: `ref` is the app's own id of the message. Adds only; changes nothing.

create table private.customer_messages (
  app text not null check (app ~ '^[a-z]{1,20}$'),
  ref text not null check (ref ~ '^[A-Za-z0-9_-]{1,100}$'),
  ticket text not null unique check (ticket ~ '^[a-z]{1,20}-[0-9]{1,6}$'),
  -- Null once the person asked for it to be removed, or 12 months after it came.
  body text check (length(body) between 1 and 4100),
  link text check (length(link) <= 500),
  received_at timestamptz not null default now(),
  forgotten_at timestamptz,
  primary key (app, ref)
);
create index customer_messages_received on private.customer_messages (app, received_at desc);
alter table private.customer_messages enable row level security;
revoke all on private.customer_messages from public, anon, authenticated;

-- The app a key belongs to, or null. The keys are the ones of migration 0024.
create function public.customer_app(write_key text, p_sha256 text) returns text
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.dashboard_key_ok(write_key) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  return (select k.app from private.email_app_keys k where k.sha256 = p_sha256);
end;
$$;

-- One ticket per app and ref, whatever is sent twice or at once. p_ticket is the ticket's record without the message.
create function public.customer_ticket_add(write_key text, p_app text, p_ref text, p_body text, p_link text, p_ticket jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_id text;
  n integer;
begin
  if not private.dashboard_key_ok(write_key) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtext('customer:' || p_app));
  select m.ticket into v_id from private.customer_messages m where m.app = p_app and m.ref = p_ref;
  if v_id is not null then
    return jsonb_build_object('ticket', v_id, 'created', false);
  end if;
  if (select count(*) from private.customer_messages m where m.app = p_app and m.received_at > now() - interval '1 hour') >= 40
    or (select count(*) from private.customer_messages m where m.app = p_app and m.received_at > now() - interval '1 day') >= 200 then
    return jsonb_build_object('limited', true);
  end if;
  select coalesce(max(substring(r.id from '-([0-9]{1,6})$')::integer), 0) into n
    from private.plan_records r where r.collection = 'issues' and r.id ~ ('^' || p_app || '-[0-9]{1,6}$');
  -- Someone may add a ticket by hand at the same moment: then the number after it.
  for i in 1..20 loop
    v_id := null;
    insert into private.plan_records (collection, id, data, updated_by)
      values ('issues', p_app || '-' || lpad((n + i)::text, greatest(2, length((n + i)::text)), '0'), p_ticket, 'A customer')
      on conflict (collection, id) do nothing returning id into v_id;
    exit when v_id is not null;
  end loop;
  if v_id is null then
    raise exception 'no free ticket number';
  end if;
  insert into private.customer_messages (app, ref, ticket, body, link) values (p_app, p_ref, v_id, p_body, p_link);
  return jsonb_build_object('ticket', v_id, 'created', true);
end;
$$;

-- Takes the message out and keeps the ticket. False: there never was one with that ref.
create function public.customer_message_forget(write_key text, p_app text, p_ref text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if not private.dashboard_key_ok(write_key) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  update private.customer_messages m set body = null, link = null, forgotten_at = coalesce(m.forgotten_at, now())
    where m.app = p_app and m.ref = p_ref;
  return found;
end;
$$;

-- What a customer wrote is kept for 12 months; the apps' privacy pages say so. The ticket itself stays.
create function public.customer_messages_expire(write_key text) returns integer
language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  if not private.dashboard_key_ok(write_key) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  update private.customer_messages m set body = null, link = null, forgotten_at = now()
    where m.body is not null and m.received_at < now() - interval '12 months';
  get diagnostics n = row_count;
  return n;
end;
$$;

-- One ticket's message in full, or the start of the newest ones for the list.
create function public.customer_messages_read(write_key text, p_ticket text default null)
returns table (ticket text, body text, link text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.dashboard_key_ok(write_key) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if p_ticket is not null then
    return query select m.ticket, m.body, m.link from private.customer_messages m where m.ticket = p_ticket;
  else
    return query select m.ticket, left(m.body, 160), null::text from private.customer_messages m
      where m.body is not null order by m.received_at desc limit 500;
  end if;
end;
$$;

revoke all on function public.customer_app(text, text) from public;
revoke all on function public.customer_ticket_add(text, text, text, text, text, jsonb) from public;
revoke all on function public.customer_message_forget(text, text, text) from public;
revoke all on function public.customer_messages_read(text, text) from public;
revoke all on function public.customer_messages_expire(text) from public;
grant execute on function public.customer_app(text, text) to anon, authenticated;
grant execute on function public.customer_ticket_add(text, text, text, text, text, jsonb) to anon, authenticated;
grant execute on function public.customer_message_forget(text, text, text) to anon, authenticated;
grant execute on function public.customer_messages_read(text, text) to anon, authenticated;
grant execute on function public.customer_messages_expire(text) to anon, authenticated;
