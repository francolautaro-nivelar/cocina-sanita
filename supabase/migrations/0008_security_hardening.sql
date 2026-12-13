-- Auditoría de seguridad (2026-12-13): dos ajustes a políticas/funciones.
--
-- 1) "public update cart_sessions" (0005_cart_sessions.sql) dejaba actualizar
--    CUALQUIER fila con CUALQUIER valor ("using (true) with check (true)").
--    El guardado real del carrito pasa siempre por upsert_cart_session(), una
--    función security definer que ya corre con permisos propios (no depende
--    de esta policy) y que sí protege el estado ("where cs.status = 'open'").
--    Esta policy no la usa ningún código de la app — solo queda como una
--    puerta abierta para pegarle directo a la tabla por REST y pisar el
--    carrito de cualquier otra persona. Se elimina.
drop policy if exists "public update cart_sessions" on cart_sessions;

-- 2) mark_cart_session_ordered() marcaba un carrito como "convertido en
--    pedido X" sin chequear que ese pedido exista. Se agrega la validación.
create or replace function public.mark_cart_session_ordered(
  p_session_id uuid,
  p_order_id uuid
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  update cart_sessions
  set status = 'ordered', order_id = p_order_id, updated_at = now()
  where session_id = p_session_id
    and exists (select 1 from orders o where o.id = p_order_id);
end;
$$;
