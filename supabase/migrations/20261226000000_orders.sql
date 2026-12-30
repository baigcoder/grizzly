-- Orders from the website's checkout.
--
-- The browser can do one thing here: call place_order(). It cannot read or write any table (row level security is on,
-- there are no policies, and the API roles have no grants). The function checks the details again and works out the money
-- itself from shop_config, so an edited page can never choose its own price.
--
-- Orders are read and updated in the Supabase dashboard (Table Editor > orders).

create table public.shop_config (
  id boolean primary key default true check (id), -- one row
  config jsonb not null
);

-- Must match src/data/grizzly.json (src/__tests__/orders.test.ts fails if they drift apart). After a price change,
-- update this row in the database too.
insert into public.shop_config (config) values ($config${
  "provisional": true,
  "packs": { "single": { "cans": 1, "price": 250 }, "pack-6": { "cans": 6, "price": 1400 }, "pack-12": { "cans": 12, "price": 2700 }, "case-24": { "cans": 24, "price": 5200 } },
  "flavors": ["blue-raspberry", "mango-fuego", "watermelon", "strawberry-kiwi", "peach", "blackout-berry", "falsa-frost", "cold-coffee"],
  "freeDeliveryThreshold": 3000,
  "deliveryFee": 250,
  "promo": { "code": "WILD10", "percent": 10 },
  "provinces": ["Punjab", "Sindh", "Khyber Pakhtunkhwa", "Balochistan", "Islamabad Capital Territory", "Gilgit-Baltistan", "Azad Jammu and Kashmir"]
}$config$);

create table public.orders (
  id uuid primary key default gen_random_uuid(),
  reference text not null unique,
  created_at timestamptz not null default now(),
  status text not null default 'new' check (status in ('new', 'confirmed', 'sent', 'delivered', 'returned', 'cancelled')),
  name text not null,
  phone text not null,
  email text,
  address text not null,
  city text not null,
  province text not null,
  notes text,
  payment text not null default 'cod' check (payment = 'cod'),
  lines jsonb not null,
  subtotal integer not null,
  discount integer not null,
  delivery integer not null,
  total integer not null,
  promo text,
  provisional_prices boolean not null, -- taken while the site still showed placeholder prices: agree the price first
  site text,                           -- which address it came from (live site or a preview)
  request_id uuid not null unique,     -- one per checkout, so pressing the button twice never makes two orders
  request_hash text not null           -- of what was sent, to notice a retry with changed details
);

create index orders_created_at on public.orders (created_at desc);
create index orders_phone on public.orders (phone, created_at desc);

alter table public.shop_config enable row level security;
alter table public.orders enable row level security;
revoke all on public.shop_config, public.orders from public, anon, authenticated;

create function public.place_order(p_order jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  cfg jsonb;
  existing public.orders;
  item jsonb;
  part jsonb;
  pack jsonb;
  qty integer;
  cans integer;
  lines jsonb := '[]'::jsonb;
  sub integer := 0;
  disc integer := 0;
  deliv integer;
  code text;
  ref text;
  req uuid;
  v_name text := btrim(coalesce(p_order->>'name', ''));
  v_phone text := regexp_replace(coalesce(p_order->>'phone', ''), '\D', '', 'g');
  v_email text := nullif(btrim(coalesce(p_order->>'email', '')), '');
  v_address text := btrim(coalesce(p_order->>'address', ''));
  v_city text := btrim(coalesce(p_order->>'city', ''));
  v_notes text := nullif(btrim(coalesce(p_order->>'notes', '')), '');
begin
  if p_order is null or length(p_order::text) > 20000 then raise exception 'invalid-order'; end if;
  begin
    req := (p_order->>'requestId')::uuid;
  exception when others then
    raise exception 'invalid-order';
  end;
  if req is null then raise exception 'invalid-order'; end if;

  -- one order at a time through the checks below: they count what is already there
  perform pg_catalog.pg_advisory_xact_lock(7204521);

  select * into existing from public.orders o where o.request_id = req;
  if found then
    if existing.request_hash <> md5(p_order::text) then raise exception 'already-placed'; end if;
    return jsonb_build_object('reference', existing.reference, 'subtotal', existing.subtotal, 'discount', existing.discount, 'delivery', existing.delivery, 'total', existing.total);
  end if;

  select c.config into strict cfg from public.shop_config c;

  v_phone := regexp_replace(v_phone, '^(0092|92|0)', '');
  if v_phone !~ '^3\d{9}$' then raise exception 'invalid-phone'; end if;
  v_phone := '+92' || v_phone;
  if length(v_name) not between 2 and 100
    or length(v_address) not between 5 and 300
    or length(v_city) not between 2 and 80
    or length(coalesce(v_notes, '')) > 1000
    or not (cfg->'provinces' ? coalesce(p_order->>'province', '')) then
    raise exception 'invalid-details';
  end if;
  if v_email is not null and (length(v_email) > 200 or v_email !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$') then
    raise exception 'invalid-details';
  end if;

  -- floods: a person never needs more than this
  if (select count(*) from public.orders o where o.phone = v_phone and o.created_at > now() - interval '1 hour') >= 5
    or (select count(*) from public.orders o where o.created_at > now() - interval '1 hour') >= 300 then
    raise exception 'too-many-orders';
  end if;

  if jsonb_typeof(p_order->'lines') is distinct from 'array' or jsonb_array_length(p_order->'lines') not between 1 and 40 then
    raise exception 'invalid-items';
  end if;
  for item in select value from jsonb_array_elements(p_order->'lines') loop
    pack := cfg->'packs'->(item->>'pack');
    if pack is null or coalesce(item->>'quantity', '') !~ '^[1-9]\d?$' then raise exception 'invalid-items'; end if;
    qty := (item->>'quantity')::integer;
    if item->>'slug' = 'mix' then
      cans := 0;
      if jsonb_typeof(item->'mix') is distinct from 'array' then raise exception 'invalid-items'; end if;
      for part in select value from jsonb_array_elements(item->'mix') loop
        if not (cfg->'flavors' ? coalesce(part->>'slug', '')) or coalesce(part->>'count', '') !~ '^[1-9]\d?$' then raise exception 'invalid-items'; end if;
        cans := cans + (part->>'count')::integer;
      end loop;
      if cans <> (pack->>'cans')::integer or cans < 6 then raise exception 'invalid-items'; end if;
    elsif not (cfg->'flavors' ? coalesce(item->>'slug', '')) then
      raise exception 'invalid-items';
    end if;
    sub := sub + qty * (pack->>'price')::integer;
    lines := lines || jsonb_build_array(jsonb_strip_nulls(jsonb_build_object(
      'slug', item->>'slug', 'pack', item->>'pack', 'quantity', qty,
      'amount', qty * (pack->>'price')::integer,
      'mix', case when item->>'slug' = 'mix' then item->'mix' end)));
  end loop;

  code := nullif(upper(btrim(coalesce(p_order->>'promo', ''))), '');
  if code is not null then
    if code is distinct from cfg->'promo'->>'code' then raise exception 'price-changed'; end if;
    disc := round(sub * (cfg->'promo'->>'percent')::numeric / 100);
  end if;
  deliv := case when sub - disc >= (cfg->>'freeDeliveryThreshold')::integer then 0 else (cfg->>'deliveryFee')::integer end;
  -- never charge a total the customer was not shown
  if (p_order->>'total') is distinct from (sub - disc + deliv)::text then raise exception 'price-changed'; end if;

  loop
    ref := 'GE-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));
    exit when not exists (select 1 from public.orders o where o.reference = ref);
  end loop;

  insert into public.orders (reference, name, phone, email, address, city, province, notes, lines, subtotal, discount, delivery, total, promo, provisional_prices, site, request_id, request_hash)
  values (ref, v_name, v_phone, v_email, v_address, v_city, p_order->>'province', v_notes, lines, sub, disc, deliv, sub - disc + deliv, code, (cfg->>'provisional')::boolean, left(p_order->>'site', 100), req, md5(p_order::text));

  return jsonb_build_object('reference', ref, 'subtotal', sub, 'discount', disc, 'delivery', deliv, 'total', sub - disc + deliv);
end;
$$;

revoke all on function public.place_order(jsonb) from public, authenticated;
grant execute on function public.place_order(jsonb) to anon;
