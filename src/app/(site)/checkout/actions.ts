"use server";

import { createClient } from "@/lib/supabase/server";
import { sendNewOrderEmail, sendOrderConfirmationEmail } from "@/lib/email";
import type { DeliveryMethod, OrderItem } from "@/lib/types";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function submitOrder(input: {
  customerName: string;
  phone: string;
  email: string;
  deliveryMethod: DeliveryMethod;
  addressRef?: string;
  notes?: string;
  items: OrderItem[];
  total: number;
  cartSessionId?: string;
}) {
  if (
    !input.customerName.trim() ||
    !input.phone.trim() ||
    !input.email.trim() ||
    input.items.length === 0
  ) {
    return { ok: false as const, error: "Faltan datos del pedido." };
  }

  if (!EMAIL_RE.test(input.email.trim())) {
    return { ok: false as const, error: "El mail no parece válido." };
  }

  if (input.deliveryMethod === "envio" && !input.addressRef?.trim()) {
    return {
      ok: false as const,
      error: "Falta la dirección o zona de referencia para el envío.",
    };
  }

  if (input.items.some((item) => !Number.isInteger(item.quantity) || item.quantity < 1)) {
    return { ok: false as const, error: "Cantidad de producto inválida." };
  }

  const supabase = await createClient();

  // El precio y el total vienen del carrito en el navegador: no son dato de
  // confianza. Se recalculan acá contra el precio real en "products" antes de
  // guardar, para que nadie pueda armar un pedido con precios inventados.
  const productIds = [...new Set(input.items.map((item) => item.product_id))];
  const { data: products, error: productsError } = await supabase
    .from("products")
    .select("id, price")
    .in("id", productIds);

  if (productsError) {
    console.error("submitOrder: products lookup", productsError);
    return { ok: false as const, error: "No pudimos registrar el pedido. Probá de nuevo." };
  }

  const priceById = new Map((products ?? []).map((p) => [p.id, p.price]));
  const verifiedItems: OrderItem[] = [];
  let total = 0;

  for (const item of input.items) {
    const realPrice = priceById.get(item.product_id);
    if (realPrice == null) {
      return {
        ok: false as const,
        error: `"${item.name}" ya no está disponible. Actualizá el carrito e intentá de nuevo.`,
      };
    }
    verifiedItems.push({ ...item, price: realPrice });
    total += realPrice * item.quantity;
  }

  // El id se genera acá en vez de leerlo con un .select() después del insert:
  // por RLS el visitante anónimo puede crear pedidos pero no leerlos, y el
  // RETURNING del select hace fallar el insert completo (Postgres 42501).
  const orderId = crypto.randomUUID();
  const { error } = await supabase.from("orders").insert({
    id: orderId,
    customer_name: input.customerName.trim(),
    phone: input.phone.trim(),
    customer_email: input.email.trim(),
    delivery_method: input.deliveryMethod,
    address_ref: input.addressRef?.trim() || null,
    notes: input.notes?.trim() || null,
    items: verifiedItems,
    total,
  });

  if (error) {
    console.error("submitOrder", error);
    return { ok: false as const, error: "No pudimos registrar el pedido. Probá de nuevo." };
  }

  // El carrito ya se convirtió en pedido: lo sacamos de "abandonados". No es
  // grave si esto falla (puede no existir el registro todavía).
  if (input.cartSessionId) {
    await supabase.rpc("mark_cart_session_ordered", {
      p_session_id: input.cartSessionId,
      p_order_id: orderId,
    });
  }

  // Los mails son un aviso secundario: si fallan, el pedido ya quedó guardado igual.
  await sendNewOrderEmail({
    customerName: input.customerName.trim(),
    phone: input.phone.trim(),
    deliveryMethod: input.deliveryMethod,
    addressRef: input.addressRef?.trim() || undefined,
    notes: input.notes?.trim() || undefined,
    items: verifiedItems,
    total,
  });

  await sendOrderConfirmationEmail({
    customerEmail: input.email.trim(),
    customerName: input.customerName.trim(),
    deliveryMethod: input.deliveryMethod,
    addressRef: input.addressRef?.trim() || undefined,
    items: verifiedItems,
    total,
  });

  return { ok: true as const };
}
