import { z } from "zod";
import type { OrderPaymentState, PaymentRecord } from "./payments.ts";

export const SERVICE_SLOTS = ["12-15", "16-19"] as const;
export const FULFILLMENT_MODES = ["delivery", "pickup"] as const;
export const PAYMENT_METHODS = ["cod", "transfer"] as const;

export type ServiceSlot = (typeof SERVICE_SLOTS)[number];
export type FulfillmentMode = (typeof FULFILLMENT_MODES)[number];
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

const PAKISTANI_PHONE_REGEX = /^(?:\+92|0)?3\d{2}[- ]?\d{7}$/;

/** Return YYYY-MM-DD in Asia/Karachi timezone. */
export function getKarachiDateString(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Karachi",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

/** Return tomorrow's YYYY-MM-DD date in Asia/Karachi timezone. */
export function getTomorrowKarachiDateString(now: Date = new Date()): string {
  const todayStr = getKarachiDateString(now);
  const [y, m, d] = todayStr.split("-").map(Number);
  const utc = new Date(Date.UTC(y!, m! - 1, d! + 1));
  return utc.toISOString().slice(0, 10);
}

/** Validate YYYY-MM-DD is at least tomorrow in Asia/Karachi. */
export function isValidServiceDate(dateStr: string, now: Date = new Date()): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    return false;
  }
  const [y, m, d] = dateStr.split("-").map(Number);
  const parsed = new Date(Date.UTC(y!, m! - 1, d!));
  if (parsed.toISOString().slice(0, 10) !== dateStr) {
    return false;
  }
  return dateStr >= getTomorrowKarachiDateString(now);
}

export const CheckoutItemInputSchema = z.object({
  variantId: z.string().trim().min(1, "Variant ID is required."),
  quantity: z
    .number()
    .int("Quantity must be a whole number.")
    .min(1, "Quantity must be at least 1.")
    .max(10, "Maximum 10 per variant."),
});

export const CheckoutRequestSchema = z
  .object({
    guestName: z
      .string()
      .trim()
      .min(2, "Enter your full name (at least 2 characters).")
      .max(80, "Name must be 80 characters or fewer."),
    guestEmail: z
      .string()
      .trim()
      .email("Enter a valid email address.")
      .max(120, "Email must be 120 characters or fewer."),
    phone: z
      .string()
      .trim()
      .regex(
        PAKISTANI_PHONE_REGEX,
        "Enter a valid Pakistani mobile number (e.g. 03001234567)."
      ),
    items: z
      .array(CheckoutItemInputSchema)
      .min(1, "Your cart is empty.")
      .max(20, "Too many items in one order."),
    mode: z.enum(FULFILLMENT_MODES),
    areaId: z.string().trim().min(1).optional(),
    address: z.string().trim().max(300, "Address must be 300 characters or fewer.").optional(),
    serviceDate: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD date format."),
    slot: z.enum(SERVICE_SLOTS),
    method: z.enum(PAYMENT_METHODS),
    expectedTotal: z.number().int().positive().optional(),
  })
  .superRefine((val, ctx) => {
    if (val.mode === "delivery") {
      if (!val.areaId) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["areaId"],
          message: "Select a delivery area.",
        });
      }
      if (!val.address || val.address.trim().length < 5) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["address"],
          message: "Enter a delivery street address (at least 5 characters).",
        });
      }
    }
  });

export type CheckoutRequestInput = z.infer<typeof CheckoutRequestSchema>;

export interface ResolvedVariantLine {
  variantId: string;
  label: string;
  unitPrice: number;
  qty: number;
}

export interface OrderCalculationResult {
  lines: ResolvedVariantLine[];
  subtotal: number;
  deliveryFee: number;
  total: number;
}

/** Pure order calculation: merges duplicate variants, enforces 1-10 qty, and computes PKR total. */
export function calculateOrderTotals(
  rawLines: readonly ResolvedVariantLine[],
  mode: FulfillmentMode,
  areaFee: number
): OrderCalculationResult {
  const merged = new Map<string, ResolvedVariantLine>();

  for (const line of rawLines) {
    const existing = merged.get(line.variantId);
    const nextQty = (existing?.qty ?? 0) + line.qty;
    if (nextQty < 1 || nextQty > 10) {
      throw new Error(`Quantity for ${line.label} must be between 1 and 10.`);
    }
    if (!Number.isInteger(line.unitPrice) || line.unitPrice <= 0) {
      throw new Error(`Invalid unit price for ${line.label}.`);
    }
    merged.set(line.variantId, {
      variantId: line.variantId,
      label: line.label,
      unitPrice: line.unitPrice,
      qty: nextQty,
    });
  }

  const lines = Array.from(merged.values());
  const subtotal = lines.reduce((sum, l) => sum + l.unitPrice * l.qty, 0);
  const deliveryFee = mode === "pickup" ? 0 : Math.max(0, Math.trunc(areaFee));
  const total = subtotal + deliveryFee;

  return {
    lines,
    subtotal,
    deliveryFee,
    total,
  };
}

export interface CheckoutResponseData {
  reference: string;
  subtotal: number;
  deliveryFee: number;
  total: number;
  status: "pending";
  trackingUrl: string;
}

export const ORDER_STATUSES = [
  "pending",
  "confirmed",
  "preparing",
  "ready",
  "out_for_delivery",
  "delivered",
  "rejected",
  "cancelled",
] as const;

export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const TERMINAL_ORDER_STATUSES: readonly OrderStatus[] = [
  "delivered",
  "rejected",
  "cancelled",
];

export const UpdateOrderStatusSchema = z.object({
  status: z.enum(ORDER_STATUSES),
});

/** Return allowed next order statuses for a given current status and fulfillment mode. */
export function getAllowedOrderTransitions(
  current: OrderStatus,
  mode: FulfillmentMode
): OrderStatus[] {
  switch (current) {
    case "pending":
      return ["confirmed", "rejected"];
    case "confirmed":
      return ["preparing", "cancelled"];
    case "preparing":
      return ["ready"];
    case "ready":
      return mode === "pickup" ? ["delivered"] : ["out_for_delivery"];
    case "out_for_delivery":
      return ["delivered"];
    case "delivered":
    case "rejected":
    case "cancelled":
      return [];
  }
}

export interface OrderItemSnapshot {
  id: string;
  variantId: string | null;
  label: string;
  unitPrice: number;
  qty: number;
}

export interface OrderEventEntry {
  id: string;
  status: string;
  actor: string;
  occurredAt: string;
}

export interface OwnerOrderSummary {
  id: string;
  reference: string;
  guestName: string;
  phone: string;
  mode: FulfillmentMode;
  areaName: string | null;
  serviceDate: string;
  slot: ServiceSlot;
  total: number;
  deliveryFee: number;
  advance: number;
  method: PaymentMethod;
  status: OrderStatus;
  deliveredAt: string | null;
  createdAt: string;
}

export interface OwnerOrderDetail extends OwnerOrderSummary {
  address: string | null;
  verifiedPaid: number;
  amountDue: number;
  paymentStatus: OrderPaymentState;
  payments: PaymentRecord[];
  items: OrderItemSnapshot[];
  events: OrderEventEntry[];
  allowedTransitions: OrderStatus[];
}

export interface PrivateOrderTrackingData {
  reference: string;
  bakeryName: string;
  bakerySlug: string;
  bakeryPhone: string;
  mode: FulfillmentMode;
  areaName: string | null;
  serviceDate: string;
  slot: ServiceSlot;
  total: number;
  deliveryFee: number;
  advance: number;
  verifiedPaid: number;
  amountDue: number;
  paymentStatus: OrderPaymentState;
  payments: PaymentRecord[];
  method: PaymentMethod;
  status: OrderStatus;
  items: OrderItemSnapshot[];
  events: OrderEventEntry[];
}
