import { z } from "zod";

export const PAYMENT_PROOF_METHODS = ["bank", "jazzcash", "easypaisa"] as const;
export const PAYMENT_STATUSES = ["pending", "verified", "rejected"] as const;
export const ORDER_PAYMENT_STATES = ["unpaid", "partial", "paid"] as const;

export type PaymentProofMethod = (typeof PAYMENT_PROOF_METHODS)[number];
export type PaymentEntryStatus = (typeof PAYMENT_STATUSES)[number];
export type OrderPaymentState = (typeof ORDER_PAYMENT_STATES)[number];

export const DEMO_TRANSFER_INSTRUCTIONS: ReadonlyArray<{
  method: PaymentProofMethod;
  label: string;
  accountTitle: string;
  accountNumber: string;
  note: string;
}> = [
  {
    method: "bank",
    label: "Bank Transfer (Demo)",
    accountTitle: "BakeFlow Demo Bakery",
    accountNumber: "PK00 DEMO 0000 0000 1234 5678",
    note: "Fictional demo account for prototype testing only.",
  },
  {
    method: "jazzcash",
    label: "JazzCash (Demo)",
    accountTitle: "BakeFlow Demo Wallet",
    accountNumber: "0300-0000001",
    note: "Fictional demo mobile wallet only.",
  },
  {
    method: "easypaisa",
    label: "Easypaisa (Demo)",
    accountTitle: "BakeFlow Demo Wallet",
    accountNumber: "0345-0000002",
    note: "Fictional demo mobile wallet only.",
  },
];

export const SubmitPaymentProofSchema = z.object({
  method: z.enum(PAYMENT_PROOF_METHODS),
  amount: z
    .number()
    .int("Amount must be a whole integer in PKR.")
    .positive("Amount must be greater than 0 PKR.")
    .max(10000000, "Amount is unreasonably large."),
});

export const ReviewPaymentSchema = z.object({
  action: z.enum(["verify", "reject"]),
});

export const RecordCashPaymentSchema = z.object({
  amount: z
    .number()
    .int("Amount must be a whole integer in PKR.")
    .positive("Amount must be greater than 0 PKR.")
    .max(10000000, "Amount is unreasonably large."),
});

export interface PaymentRecord {
  id: string;
  bakeryId: string;
  orderId: string;
  orderReference?: string;
  method: string;
  amount: number;
  proofId: string | null;
  status: PaymentEntryStatus;
  reviewedAt: string | null;
  createdAt: string;
}

/** Compute overall order payment state from total and verified payments. */
export function computeOrderPaymentState(
  total: number,
  verifiedPaid: number
): OrderPaymentState {
  if (verifiedPaid <= 0) return "unpaid";
  if (verifiedPaid >= total) return "paid";
  return "partial";
}
