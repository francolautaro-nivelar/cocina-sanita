"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { slugify } from "@/lib/slug";

function revalidateStorefront() {
  revalidatePath("/admin/productos");
  revalidatePath("/productos");
  revalidatePath("/");
}

const MAX_IMAGE_BYTES = 8 * 1024 * 1024;

// El bucket de fotos es público y se sirve directo (sin pasar por el
// optimizador de Next). El nombre y el "type" del archivo los manda el
// navegador y se pueden falsear, así que en vez de confiar en ellos se mira
// el contenido real (magic bytes) y se arma el content-type a partir de eso.
function detectImageType(bytes: Uint8Array): { ext: string; mime: string } | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { ext: "jpg", mime: "image/jpeg" };
  }
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return { ext: "png", mime: "image/png" };
  }
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return { ext: "webp", mime: "image/webp" };
  }
  if (
    bytes.length >= 6 &&
    bytes[0] === 0x47 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x38 &&
    (bytes[4] === 0x37 || bytes[4] === 0x39) &&
    bytes[5] === 0x61
  ) {
    return { ext: "gif", mime: "image/gif" };
  }
  return null;
}

async function uploadImageIfPresent(
  supabase: Awaited<ReturnType<typeof createClient>>,
  formData: FormData,
  slug: string
) {
  const file = formData.get("image");
  if (!(file instanceof File) || file.size === 0) return null;

  if (file.size > MAX_IMAGE_BYTES) {
    throw new Error("La foto pesa demasiado (máximo 8MB).");
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  const detected = detectImageType(bytes);
  if (!detected) {
    throw new Error("El archivo no es una imagen válida (admite JPG, PNG, WEBP o GIF).");
  }

  const path = `${slug}-${Date.now()}.${detected.ext}`;

  const { error } = await supabase.storage
    .from("product-images")
    .upload(path, bytes, { upsert: true, contentType: detected.mime });

  if (error) {
    throw new Error(`No se pudo subir la foto: ${error.message}`);
  }

  const { data } = supabase.storage.from("product-images").getPublicUrl(path);
  return data.publicUrl;
}

// Varios productos comparten nombre a propósito (ej. "Almendras" en 500g y en
// 1kg) con slugs distintos cargados a mano. Si al editar o crear uno el slug
// se recalcula igual al de su gemelo, el unique constraint de "products"
// rechaza el guardado entero (también la foto nueva) con un error de Postgres
// que termina mostrándosele a Carla como un error genérico ilegible. En vez de
// fallar, se desambigua solo agregando "-2", "-3", etc.
async function ensureUniqueSlug(
  supabase: Awaited<ReturnType<typeof createClient>>,
  baseSlug: string,
  excludeId?: string
) {
  let candidate = baseSlug;
  for (let suffix = 2; ; suffix++) {
    let query = supabase.from("products").select("id").eq("slug", candidate).limit(1);
    if (excludeId) query = query.neq("id", excludeId);
    const { data } = await query;
    if (!data || data.length === 0) return candidate;
    candidate = `${baseSlug}-${suffix}`;
  }
}

function readProductFields(formData: FormData) {
  const name = String(formData.get("name") || "").trim();
  const categoryId = String(formData.get("category_id") || "");
  const priceRaw = String(formData.get("price") || "").trim();
  const price = priceRaw ? Math.round(Number(priceRaw)) : null;
  const unitLabel = String(formData.get("unit_label") || "").trim() || null;
  const description = String(formData.get("description") || "").trim() || null;
  const inStock = formData.get("in_stock") === "on";
  const active = formData.get("active") === "on";
  const featured = formData.get("featured") === "on";
  const sortOrder = Number(formData.get("sort_order") || 0);
  const slugInput = String(formData.get("slug") || "").trim();
  const slug = slugify(slugInput || name);

  return { name, categoryId, price, unitLabel, description, inStock, active, featured, sortOrder, slug };
}

export async function createProduct(formData: FormData) {
  const supabase = await createClient();
  const fields = readProductFields(formData);
  const slug = await ensureUniqueSlug(supabase, fields.slug);
  const imageUrl = await uploadImageIfPresent(supabase, formData, slug);

  const { error } = await supabase.from("products").insert({
    category_id: fields.categoryId,
    name: fields.name,
    slug,
    description: fields.description,
    price: fields.price,
    unit_label: fields.unitLabel,
    image_url: imageUrl,
    in_stock: fields.inStock,
    active: fields.active,
    featured: fields.featured,
    sort_order: fields.sortOrder,
  });

  if (error) {
    throw new Error(`No se pudo crear el producto: ${error.message}`);
  }

  revalidateStorefront();
  redirect("/admin/productos");
}

export async function updateProduct(productId: string, formData: FormData) {
  const supabase = await createClient();
  const fields = readProductFields(formData);
  const slug = await ensureUniqueSlug(supabase, fields.slug, productId);
  const newImageUrl = await uploadImageIfPresent(supabase, formData, slug);

  const update: Record<string, unknown> = {
    category_id: fields.categoryId,
    name: fields.name,
    slug,
    description: fields.description,
    price: fields.price,
    unit_label: fields.unitLabel,
    in_stock: fields.inStock,
    active: fields.active,
    featured: fields.featured,
    sort_order: fields.sortOrder,
  };
  if (newImageUrl) update.image_url = newImageUrl;

  const { error } = await supabase.from("products").update(update).eq("id", productId);

  if (error) {
    throw new Error(`No se pudo actualizar el producto: ${error.message}`);
  }

  revalidateStorefront();
  redirect("/admin/productos");
}

export async function deleteProduct(productId: string) {
  const supabase = await createClient();
  const { error } = await supabase.from("products").delete().eq("id", productId);

  if (error) {
    throw new Error(`No se pudo eliminar el producto: ${error.message}`);
  }

  revalidateStorefront();
}

export async function toggleProductField(
  productId: string,
  field: "in_stock" | "active" | "featured",
  value: boolean
) {
  const supabase = await createClient();
  const { error } = await supabase
    .from("products")
    .update({ [field]: value })
    .eq("id", productId);

  if (error) {
    throw new Error(`No se pudo actualizar el producto: ${error.message}`);
  }

  revalidateStorefront();
}
