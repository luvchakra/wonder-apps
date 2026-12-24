-- Lets the app mask a stored sheet again when its masking rules improve (2026-12-24).
-- `connection_sheet_sealed` returns the encrypted file; only the app holds the key that opens it.

create function public.connection_sheet_sealed(write_key text, p_id uuid)
returns text
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.dashboard_key_ok(write_key) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  return (select s.sealed from private.connection_secrets s where s.id = p_id and s.kind = 'sheet' and s.removed_at is null);
end;
$$;

create function public.connection_sheet_outline_set(write_key text, p_id uuid, p_outline jsonb)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.dashboard_key_ok(write_key) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if p_outline is null then
    raise exception 'bad outline' using errcode = '22023';
  end if;
  update private.connection_secrets s set outline = p_outline where s.id = p_id and s.kind = 'sheet' and s.removed_at is null;
end;
$$;

revoke all on function public.connection_sheet_sealed(text, uuid) from public;
revoke all on function public.connection_sheet_outline_set(text, uuid, jsonb) from public;
grant execute on function public.connection_sheet_sealed(text, uuid) to anon, authenticated;
grant execute on function public.connection_sheet_outline_set(text, uuid, jsonb) to anon, authenticated;
