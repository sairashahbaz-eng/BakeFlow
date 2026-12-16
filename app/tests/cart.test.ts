import { describe, expect, it } from "vitest";
import {
  addToStoreCart,
  buildWhatsAppUrl,
  clearStoreCart,
  getCartCount,
  getCartSubtotal,
  readStoreCart,
  updateCartItemQuantity,
} from "../src/lib/cart.ts";

function createMemoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(key: string) {
      return map.get(key) ?? null;
    },
    key(index: number) {
      return Array.from(map.keys())[index] ?? null;
    },
    removeItem(key: string) {
      map.delete(key);
    },
    setItem(key: string, value: string) {
      map.set(key, value);
    },
  };
}

describe("Phase 05 Per-shop localStorage cart and WhatsApp helper (T07)", () => {
  it("keeps Sara Bakes and Cocoa House carts isolated across shops and refreshes", () => {
    const storage = createMemoryStorage();

    addToStoreCart(
      "sara-bakes",
      {
        variantId: "var_sara_1",
        productId: "prd_sara_1",
        productName: "Classic Brownie Box",
        label: "Box of 6",
        unitPrice: 1200,
        imageUrl: null,
        quantity: 2,
      },
      storage
    );

    addToStoreCart(
      "cocoa-house",
      {
        variantId: "var_cocoa_2lb",
        productId: "prd_cocoa_fudge",
        productName: "Signature Fudge Cake",
        label: "2 lb",
        unitPrice: 2800,
        imageUrl: null,
        quantity: 1,
      },
      storage
    );

    const saraCart = readStoreCart("sara-bakes", storage);
    const cocoaCart = readStoreCart("cocoa-house", storage);

    expect(saraCart).toHaveLength(1);
    expect(cocoaCart).toHaveLength(1);
    expect(getCartSubtotal(saraCart)).toBe(2400);
    expect(getCartSubtotal(cocoaCart)).toBe(2800);

    // Updating quantity clamps 1-10 and removes at 0
    const updated = updateCartItemQuantity("cocoa-house", "var_cocoa_2lb", 15, storage);
    expect(getCartCount(updated)).toBe(10);
    expect(getCartSubtotal(updated)).toBe(28000);

    clearStoreCart("sara-bakes", storage);
    expect(readStoreCart("sara-bakes", storage)).toEqual([]);
    expect(readStoreCart("cocoa-house", storage)).toHaveLength(1);
  });

  it("formats click-to-chat WhatsApp draft links safely", () => {
    expect(buildWhatsAppUrl("0300-1234567", "Cocoa House")).toBe(
      "https://wa.me/923001234567?text=Hello%20Cocoa%20House%2C%20I%20would%20like%20to%20ask%20about%20an%20order."
    );
    expect(buildWhatsAppUrl("123", "Short")).toBeNull();
  });
});
