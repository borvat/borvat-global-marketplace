-- Candidate only. This file is outside the application migration directory.
-- Only this caller's own pending, versioned proposal can be created. Neither
-- an effective price nor the product itself can be written by this routine.
create function public.record_product_suggestion_v1(
  p_product_id uuid, p_expected_version timestamptz, p_kind text,
  p_before jsonb, p_after jsonb, p_note text
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  item public.products%rowtype;
  proposal public.product_suggestions%rowtype;
  content text;
  basis jsonb;
  key text;
  amount bigint;
  cost bigint := 0;
  net bigint;
  charge bigint;
  meets boolean;
begin
  if actor is null or auth.role() is distinct from 'authenticated' or
     (public.has_role(actor, 'seller') or public.has_role(actor, 'admin')) is not true then
    raise exception 'not available' using errcode = '42501';
  end if;
  if (p_kind in ('title','description','price')
      and jsonb_typeof(p_before) = 'object' and jsonb_typeof(p_after) = 'object'
      and octet_length(p_before::text) <= 20000 and octet_length(p_after::text) <= 20000
      and (p_note is null or (length(p_note) between 1 and 500 and p_note = btrim(p_note)
            and p_note !~* '(@|https?://|www\.|[[:cntrl:]])'))) is not true then
    raise exception 'invalid request';
  end if;
  -- Serialize proposals for a product, including retries after a lost response.
  select * into item from public.products
    where id = p_product_id and seller_id = actor and updated_at = p_expected_version for update;
  if not found then raise exception 'not available'; end if;

  if p_kind = 'price' then
    basis := p_before->'scenario';
    if (item.price_cents between 1 and 99999999
        and p_before = jsonb_build_object('price_cents',item.price_cents,'model','pack-eur-v1','scenario',basis)
        and jsonb_typeof(basis) = 'object' and basis->>'feeBase' in ('net','gross')
        and basis - array['purchaseCents','shippingCents','storageCents','returnsCents','otherCents',
                         'feeBase','feeBps','vatBps','targetBps'] = '{}'::jsonb
        and jsonb_typeof(p_after->'price_cents') = 'number'
        and p_after->>'price_cents' ~ '^[1-9][0-9]{0,7}$'
        and p_after = jsonb_build_object('price_cents',p_after->'price_cents','price_floor_cents',p_after->'price_cents')
       ) is not true then raise exception 'invalid pricing details'; end if;
    foreach key in array array['purchaseCents','shippingCents','storageCents','returnsCents',
                               'otherCents','feeBps','vatBps','targetBps'] loop
      if (jsonb_typeof(basis->key) = 'number' and basis->>key ~ '^(0|[1-9][0-9]{0,7})$') is not true then
        raise exception 'invalid pricing basis';
      end if;
      if key like '%Cents' then cost := cost + (basis->>key)::bigint; end if;
    end loop;
    if cost = 0 or (basis->>'feeBps')::integer > 5000 or (basis->>'targetBps')::integer > 9000
       or (basis->>'vatBps')::integer > 3000 then raise exception 'invalid pricing basis'; end if;
    -- Test the two claimed margins in integer cents. The seller screen also
    -- independently recomputes the exact minimum before offering acceptance.
    foreach amount in array array[item.price_cents::bigint, (p_after->>'price_cents')::bigint] loop
      net := (amount * 10000) / (10000 + (basis->>'vatBps')::integer);
      charge := ((case when basis->>'feeBase' = 'net' then net else amount end)
                  * (basis->>'feeBps')::integer + 9999) / 10000;
      meets := net > 0 and (net - charge - cost) * 10000 >= (basis->>'targetBps')::integer * net;
      if meets = (amount = item.price_cents) then raise exception 'unconfirmed margin'; end if;
    end loop;
    if (p_after->>'price_cents')::int = item.price_cents then raise exception 'unchanged'; end if;
  else
    content := p_after->>'value';
    if (p_before = jsonb_build_object('value',case p_kind when 'title' then item.title else item.description end)
        and p_after = jsonb_build_object('value',content)
        and p_after <> p_before and content = btrim(content)
        and length(content) between 3 and (case p_kind when 'title' then 200 else 4000 end)
        and content !~* '(@|https?://|www\.)'
        and (case p_kind when 'title' then content else replace(replace(content,E'\r\n',' '),E'\n',' ') end)
             !~ '[[:cntrl:]]'
       ) is not true then raise exception 'invalid text'; end if;
  end if;

  select * into proposal from public.product_suggestions
    where seller_id = actor and product_id = item.id
      and product_updated_at_at_suggestion = item.updated_at
      and suggestion_type = p_kind and current_value = p_before and suggested_value = p_after
      and reasoning is not distinct from p_note
    order by created_at desc, id limit 1;
  if found then
    if proposal.status <> 'pending' then raise exception 'already decided'; end if;
    return jsonb_build_object('id',proposal.id, 'status','pending', 'reused',true);
  end if;
  insert into public.product_suggestions
      (seller_id,product_id,suggestion_type,current_value,suggested_value,
       reasoning,status,product_updated_at_at_suggestion)
    values (actor,item.id,p_kind,p_before,p_after,p_note,'pending',item.updated_at)
    returning * into proposal;
  return jsonb_build_object('id',proposal.id, 'status','pending', 'reused',false);
end;
$$;
revoke all on function public.record_product_suggestion_v1(uuid,timestamptz,text,jsonb,jsonb,text)
  from public, anon, service_role;
grant execute on function public.record_product_suggestion_v1(uuid,timestamptz,text,jsonb,jsonb,text)
  to authenticated;
