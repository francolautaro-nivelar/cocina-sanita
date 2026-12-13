import { Resend } from "resend";
import type { DeliveryMethod, OrderItem } from "@/lib/types";
import { formatPrice } from "@/lib/format";

const RESEND_API_KEY = process.env.RESEND_API_KEY;
const NOTIFICATION_TO = process.env.ORDER_NOTIFICATION_EMAIL ?? "cocinasanita@gmail.com";
// "onboarding@resend.dev" funciona sin configurar nada, pero Resend solo deja
// mandar con ese remitente a la casilla dueña de la cuenta. Para que le
// lleguen los avisos a NOTIFICATION_TO hay que verificar cocinasanita.com en
// Resend y setear EMAIL_FROM (ver README).
const EMAIL_FROM = process.env.EMAIL_FROM ?? "Cocina Sanita <onboarding@resend.dev>";

// Todo lo que llega acá (nombre, notas, nombre de producto) lo escribió un
// visitante anónimo del checkout — hay que escaparlo antes de meterlo en el
// HTML del mail, si no cualquiera puede inyectar un link o un botón falso en
// el aviso que recibe Carla o en el comprobante que recibe el cliente.
function escapeHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export async function sendNewOrderEmail(order: {
  customerName: string;
  phone: string;
  deliveryMethod: DeliveryMethod;
  addressRef?: string;
  notes?: string;
  items: OrderItem[];
  total: number;
}) {
  if (!RESEND_API_KEY) {
    console.warn(
      "Email no configurado (falta RESEND_API_KEY en .env.local) — se omite el aviso por mail."
    );
    return;
  }

  const itemsHtml = order.items
    .map(
      (item) =>
        `<li>${item.quantity}x ${escapeHtml(item.name)}${
          item.unit_label ? ` (${escapeHtml(item.unit_label)})` : ""
        } — ${formatPrice(item.price * item.quantity)}</li>`
    )
    .join("");

  const html = `
    <div style="font-family: sans-serif; color: #1f3320;">
      <h2 style="color: #2e4a2e;">Nuevo pedido en la web 🥑</h2>
      <p><strong>${escapeHtml(order.customerName)}</strong> (${escapeHtml(order.phone)})</p>
      <ul>${itemsHtml}</ul>
      <p><strong>Total: ${formatPrice(order.total)}</strong></p>
      <p>Entrega: ${order.deliveryMethod === "retiro" ? "Retiro" : "Envío a coordinar"}${
        order.addressRef ? ` — ${escapeHtml(order.addressRef)}` : ""
      }</p>
      ${order.notes ? `<p>Notas: ${escapeHtml(order.notes)}</p>` : ""}
      ${
        process.env.NEXT_PUBLIC_SITE_URL
          ? `<p style="margin-top: 24px;">
              <a href="${process.env.NEXT_PUBLIC_SITE_URL}/admin/pedidos" style="color:#2e4a2e;">
                Ver en el panel de pedidos
              </a>
            </p>`
          : ""
      }
    </div>
  `;

  try {
    const resend = new Resend(RESEND_API_KEY);
    const { error } = await resend.emails.send({
      from: EMAIL_FROM,
      to: NOTIFICATION_TO,
      subject: `Nuevo pedido de ${order.customerName} — ${formatPrice(order.total)}`,
      html,
    });
    if (error) console.error("sendNewOrderEmail", error);
  } catch (err) {
    console.error("sendNewOrderEmail", err);
  }
}

// Comprobante que recibe el cliente apenas confirma su pedido — no es el
// aviso de pago (eso se sigue coordinando por WhatsApp), solo el detalle de
// lo que pidió para que le quede guardado.
export async function sendOrderConfirmationEmail(order: {
  customerEmail: string;
  customerName: string;
  deliveryMethod: DeliveryMethod;
  addressRef?: string;
  items: OrderItem[];
  total: number;
}) {
  if (!RESEND_API_KEY) {
    console.warn(
      "Email no configurado (falta RESEND_API_KEY en .env.local) — se omite el comprobante al cliente."
    );
    return;
  }

  const itemsHtml = order.items
    .map(
      (item) =>
        `<li>${item.quantity}x ${escapeHtml(item.name)}${
          item.unit_label ? ` (${escapeHtml(item.unit_label)})` : ""
        } — ${formatPrice(item.price * item.quantity)}</li>`
    )
    .join("");

  const html = `
    <div style="font-family: sans-serif; color: #1f3320;">
      <h2 style="color: #2e4a2e;">¡Gracias por tu pedido, ${escapeHtml(order.customerName)}! 🥑</h2>
      <p>Así quedó registrado en Cocina Sanita:</p>
      <ul>${itemsHtml}</ul>
      <p><strong>Total: ${formatPrice(order.total)}</strong></p>
      <p>Entrega: ${order.deliveryMethod === "retiro" ? "Retiro" : "Envío a coordinar"}${
        order.addressRef ? ` — ${escapeHtml(order.addressRef)}` : ""
      }</p>
      <p style="margin-top: 16px;">
        Te vamos a contactar por WhatsApp para coordinar el pago y la entrega.
      </p>
    </div>
  `;

  try {
    const resend = new Resend(RESEND_API_KEY);
    const { error } = await resend.emails.send({
      from: EMAIL_FROM,
      to: order.customerEmail,
      subject: `Tu pedido en Cocina Sanita — ${formatPrice(order.total)}`,
      html,
    });
    if (error) console.error("sendOrderConfirmationEmail", error);
  } catch (err) {
    console.error("sendOrderConfirmationEmail", err);
  }
}
