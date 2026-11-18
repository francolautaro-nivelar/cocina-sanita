import type { OrderItem } from "@/lib/types";
import { formatPrice } from "@/lib/format";

// Mailto que Carla usa desde /admin/carritos-abandonados para ofrecerle una
// mano por mail a alguien que dejó un carrito sin confirmar — mismo criterio
// que buildCartRecoveryLink (WhatsApp): es ella quien decide escribir, no
// algo que se manda solo.
export function buildCartRecoveryMailtoLink({
  email,
  customerName,
  items,
  total,
}: {
  email: string;
  customerName?: string | null;
  items: OrderItem[];
  total: number;
}) {
  const subject = "¿Te ayudo a cerrar tu pedido? — Cocina Sanita";
  const lines = [
    `¡Hola${customerName ? ` ${customerName}` : ""}! Soy Carla, de Cocina Sanita.`,
    "",
    "Vi que dejaste armado un pedido en la web y no llegaste a confirmarlo:",
    "",
    ...items.map(
      (item) =>
        `- ${item.quantity}x ${item.name}${
          item.unit_label ? ` (${item.unit_label})` : ""
        } — ${formatPrice(item.price * item.quantity)}`
    ),
    "",
    `Total: ${formatPrice(total)}`,
    "",
    "¿Te ayudo a cerrarlo? Cualquier duda, acá estoy.",
  ];

  return `mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent(
    subject
  )}&body=${encodeURIComponent(lines.join("\n"))}`;
}
