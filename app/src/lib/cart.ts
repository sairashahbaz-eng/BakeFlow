export interface CartItem {
  variantId: string;
  productId: string;
  productName: string;
  label: string;
  unitPrice: number;
  quantity: number;
  imageUrl: string | null;
}

const CART_KEY_PREFIX = "bakeflow.cart.v1:";
const MIN_QTY = 1;
const MAX_QTY = 10;

function getStorage(storage?: Storage): Storage | null {
  if (storage) return storage;
  const maybeStorage = (globalThis as { localStorage?: Storage }).localStorage;
  return maybeStorage ?? null;
}

export function getCartStorageKey(slug: string): string {
  return `${CART_KEY_PREFIX}${slug.trim().toLowerCase()}`;
}

export function readStoreCart(slug: string, storage?: Storage): CartItem[] {
  const store = getStorage(storage);
  if (!store) return [];

  try {
    const raw = store.getItem(getCartStorageKey(slug));
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is CartItem =>
        typeof item === "object" &&
        item !== null &&
        typeof (item as CartItem).variantId === "string" &&
        typeof (item as CartItem).productId === "string" &&
        typeof (item as CartItem).productName === "string" &&
        typeof (item as CartItem).label === "string" &&
        typeof (item as CartItem).unitPrice === "number" &&
        typeof (item as CartItem).quantity === "number" &&
        (item as CartItem).quantity >= MIN_QTY &&
        (item as CartItem).quantity <= MAX_QTY
    );
  } catch {
    return [];
  }
}

function writeStoreCart(slug: string, items: CartItem[], storage?: Storage): CartItem[] {
  const store = getStorage(storage);
  if (store) {
    store.setItem(getCartStorageKey(slug), JSON.stringify(items));
  }
  return items;
}

export function addToStoreCart(
  slug: string,
  item: Omit<CartItem, "quantity"> & { quantity?: number },
  storage?: Storage
): CartItem[] {
  const current = readStoreCart(slug, storage);
  const qtyToAdd = Math.max(MIN_QTY, Math.min(MAX_QTY, Math.trunc(item.quantity ?? 1)));
  const existingIndex = current.findIndex((c) => c.variantId === item.variantId);

  if (existingIndex >= 0) {
    const next = [...current];
    const existing = next[existingIndex]!;
    next[existingIndex] = {
      ...existing,
      unitPrice: item.unitPrice,
      label: item.label,
      productName: item.productName,
      imageUrl: item.imageUrl,
      quantity: Math.min(MAX_QTY, existing.quantity + qtyToAdd),
    };
    return writeStoreCart(slug, next, storage);
  }

  return writeStoreCart(
    slug,
    [
      ...current,
      {
        variantId: item.variantId,
        productId: item.productId,
        productName: item.productName,
        label: item.label,
        unitPrice: item.unitPrice,
        quantity: qtyToAdd,
        imageUrl: item.imageUrl,
      },
    ],
    storage
  );
}

export function updateCartItemQuantity(
  slug: string,
  variantId: string,
  quantity: number,
  storage?: Storage
): CartItem[] {
  const current = readStoreCart(slug, storage);
  const rounded = Math.trunc(quantity);
  if (rounded <= 0) {
    return writeStoreCart(
      slug,
      current.filter((c) => c.variantId !== variantId),
      storage
    );
  }

  const clamped = Math.max(MIN_QTY, Math.min(MAX_QTY, rounded));
  return writeStoreCart(
    slug,
    current.map((c) => (c.variantId === variantId ? { ...c, quantity: clamped } : c)),
    storage
  );
}

export function removeCartItem(
  slug: string,
  variantId: string,
  storage?: Storage
): CartItem[] {
  const current = readStoreCart(slug, storage);
  return writeStoreCart(
    slug,
    current.filter((c) => c.variantId !== variantId),
    storage
  );
}

export function clearStoreCart(slug: string, storage?: Storage): void {
  const store = getStorage(storage);
  if (store) {
    store.removeItem(getCartStorageKey(slug));
  }
}

export function getCartCount(items: readonly CartItem[]): number {
  return items.reduce((sum, item) => sum + item.quantity, 0);
}

export function getCartSubtotal(items: readonly CartItem[]): number {
  return items.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0);
}

/** Build a safe click-to-chat WhatsApp draft link without sending automatically. */
export function buildWhatsAppUrl(phone: string, bakeryName: string): string | null {
  const digits = phone.replace(/[^0-9]/g, "");
  if (digits.length < 7) return null;
  const normalized = digits.startsWith("0") ? `92${digits.slice(1)}` : digits;
  const text = encodeURIComponent(`Hello ${bakeryName}, I would like to ask about an order.`);
  return `https://wa.me/${normalized}?text=${text}`;
}
