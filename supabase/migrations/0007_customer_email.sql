-- El checkout va a pedir el mail del cliente (obligatorio) para poder
-- mandarle un comprobante del pedido. Se agrega la columna a orders y
-- cart_sessions, y se extiende upsert_cart_session para poder guardarlo
-- también mientras el carrito está en curso (no solo al confirmar).

alter table orders add column if not exists customer_email text;
alter table cart_sessions add column if not exists customer_email text;

drop function if exists public.upsert_cart_session(uuid, jsonb, integer, text, text, text, text);

create or replace function public.upsert_cart_session(
  p_session_id uuid,
  p_items jsonb default null,
  p_total integer default null,
  p_customer_name text default null,
  p_customer_phone text default null,
  p_delivery_method text default null,
  p_address_ref text default null,
  p_customer_email text default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into cart_sessions as cs (
    session_id, items, total, customer_name, customer_phone,
    delivery_method, address_ref, customer_email, updated_at
  )
  values (
    p_session_id,
    coalesce(p_items, '[]'::jsonb),
    coalesce(p_total, 0),
    p_customer_name,
    p_customer_phone,
    p_delivery_method,
    p_address_ref,
    p_customer_email,
    now()
  )
  on conflict (session_id) do update set
    items           = coalesce(p_items, cs.items),
    total           = coalesce(p_total, cs.total),
    customer_name   = coalesce(p_customer_name, cs.customer_name),
    customer_phone  = coalesce(p_customer_phone, cs.customer_phone),
    delivery_method = coalesce(p_delivery_method, cs.delivery_method),
    address_ref     = coalesce(p_address_ref, cs.address_ref),
    customer_email  = coalesce(p_customer_email, cs.customer_email),
    updated_at      = now()
  where cs.status = 'open';
end;
$$;

revoke all on function public.upsert_cart_session(uuid, jsonb, integer, text, text, text, text, text) from public;
grant execute on function public.upsert_cart_session(uuid, jsonb, integer, text, text, text, text, text) to anon, authenticated;
