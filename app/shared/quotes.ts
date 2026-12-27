import { z } from "zod";
import {
  FULFILLMENT_MODES,
  PAYMENT_METHODS,
  SERVICE_SLOTS,
  type FulfillmentMode,
  type PaymentMethod,
  type ServiceSlot,
} from "./orders.ts";

export const REQUEST_STATUSES = ["open", "rejected", "quoted"] as const;
export const QUOTE_STATUSES = ["open", "declined", "expired", "accepted"] as const;

export type RequestStatus = (typeof REQUEST_STATUSES)[number];
export type QuoteStatus = (typeof QUOTE_STATUSES)[number];

const PAKISTANI_PHONE_REGEX = /^(?:\+92|0)?3\d{2}[- ]?\d{7}$/;

export const CreateCustomRequestSchema = z
  .object({
    guestName: z.string().trim().min(2, "Enter your full name.").max(80),
    guestEmail: z
      .string()
      .trim()
      .email("Enter a valid email address.")
      .max(120, "Email must be 120 characters or fewer."),
    phone: z
      .string()
      .trim()
      .regex(PAKISTANI_PHONE_REGEX, "Enter a valid Pakistani mobile number."),
    occasion: z.string().trim().min(2, "Enter an occasion.").max(80),
    weight: z.string().trim().min(1, "Enter desired weight.").max(40),
    flavor: z.string().trim().min(2, "Enter flavor.").max(60),
    shape: z.string().trim().min(2, "Enter shape.").max(60),
    frosting: z.string().trim().min(2, "Enter frosting.").max(60),
    message: z.string().trim().max(120).optional().default(""),
    budget: z.number().int("Budget must be whole PKR.").min(0),
    notes: z.string().trim().max(1000).optional().default(""),
    serviceDate: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD."),
    slot: z.enum(SERVICE_SLOTS),
    mode: z.enum(FULFILLMENT_MODES),
    areaId: z.string().trim().min(1).optional(),
    address: z.string().trim().max(300).optional(),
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
          message: "Enter a delivery street address.",
        });
      }
    }
  });

export const CreateQuoteSchema = z
  .object({
    total: z.number().int("Total must be whole PKR.").positive("Total must be > 0."),
    advance: z.number().int("Advance must be whole PKR.").min(0),
    expiresAt: z.string().trim().min(1, "Expiry timestamp is required."),
  })
  .superRefine((val, ctx) => {
    if (val.advance > val.total) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["advance"],
        message: "Advance cannot exceed total.",
      });
    }
    const parsed = Date.parse(val.expiresAt);
    if (Number.isNaN(parsed)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["expiresAt"],
        message: "Expiry must be a valid ISO timestamp.",
      });
    }
  });

export const RequestDecisionSchema = z
  .object({
    decision: z.enum(["accept", "decline"]),
    method: z.enum(PAYMENT_METHODS).optional(),
  })
  .superRefine((val, ctx) => {
    if (val.decision === "accept" && !val.method) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["method"],
        message: "Select a payment method to accept the quote.",
      });
    }
  });

export interface QuoteSummary {
  id: string;
  total: number;
  advance: number;
  status: QuoteStatus;
  expiresAt: string;
  createdAt: string;
}

export interface OwnerCustomRequestRecord {
  id: string;
  guestName: string;
  phone: string;
  occasion: string;
  weight: string;
  flavor: string;
  shape: string;
  frosting: string;
  message: string;
  budget: number;
  notes: string;
  mediaId: string | null;
  serviceDate: string;
  slot: ServiceSlot;
  mode: FulfillmentMode;
  areaId: string | null;
  address: string | null;
  status: RequestStatus;
  createdAt: string;
  quote: QuoteSummary | null;
  convertedOrderReference: string | null;
}

export interface PrivateRequestDetail {
  bakeryName: string;
  bakerySlug: string;
  bakeryPhone: string;
  occasion: string;
  weight: string;
  flavor: string;
  shape: string;
  frosting: string;
  message: string;
  budget: number;
  notes: string;
  hasPhoto: boolean;
  serviceDate: string;
  slot: ServiceSlot;
  mode: FulfillmentMode;
  status: RequestStatus;
  quote: QuoteSummary | null;
  orderReference: string | null;
  orderTrackingUrl: string | null;
}

export interface RequestDecisionResult {
  status: QuoteStatus;
  orderReference?: string;
  orderTrackingUrl?: string;
  method?: PaymentMethod;
}
