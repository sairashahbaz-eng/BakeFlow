import { z } from "zod";
import type { PlanId } from "./plans.ts";

export type StoreStatus = "pending" | "approved" | "rejected" | "suspended";

export const STORE_STATUSES = ["pending", "approved", "rejected", "suspended"] as const;
export const PLAN_IDS = ["free", "pro", "premium"] as const;

export const SLUG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const HEX_COLOR_REGEX = /^#[0-9a-fA-F]{6}$/;

/** Normalize a string into a lower-case slug with internal hyphens (max 40 chars). */
export function normalizeSlug(input: string): string {
  const cleaned = input
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

  if (cleaned.length <= 40) {
    return cleaned;
  }

  return cleaned.slice(0, 40).replace(/-+$/g, "");
}

export const CreateBakerySchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Bakery name must be at least 2 characters.")
    .max(80, "Bakery name must be 80 characters or fewer."),
  slug: z
    .string()
    .trim()
    .min(3, "Slug must be at least 3 characters.")
    .max(40, "Slug must be 40 characters or fewer.")
    .transform((val) => normalizeSlug(val))
    .refine(
      (val) => val.length >= 3 && val.length <= 40 && SLUG_REGEX.test(val),
      "Slug may contain only lowercase letters, digits, and internal hyphens (3–40 chars)."
    ),
  city: z
    .string()
    .trim()
    .min(2, "City must be at least 2 characters.")
    .max(60, "City must be 60 characters or fewer."),
  phone: z
    .string()
    .trim()
    .min(7, "Enter a valid contact/WhatsApp number (7–20 characters).")
    .max(20, "Phone number must be 20 characters or fewer."),
  accent: z
    .string()
    .trim()
    .regex(HEX_COLOR_REGEX, "Accent must be a valid 6-digit hex color (e.g. #633054).")
    .default("#633054"),
  about: z
    .string()
    .trim()
    .min(10, "About description must be at least 10 characters.")
    .max(1000, "About description must be 1000 characters or fewer."),
  faq: z
    .string()
    .trim()
    .max(2000, "FAQ must be 2000 characters or fewer.")
    .optional()
    .default(""),
});

export const UpdateOwnerStoreSchema = z
  .object({
    slug: z.string().optional(),
    name: z
      .string()
      .trim()
      .min(2, "Bakery name must be at least 2 characters.")
      .max(80, "Bakery name must be 80 characters or fewer.")
      .optional(),
    city: z
      .string()
      .trim()
      .min(2, "City must be at least 2 characters.")
      .max(60, "City must be 60 characters or fewer.")
      .optional(),
    phone: z
      .string()
      .trim()
      .min(7, "Enter a valid contact/WhatsApp number (7–20 characters).")
      .max(20, "Phone number must be 20 characters or fewer.")
      .optional(),
    accent: z
      .string()
      .trim()
      .regex(HEX_COLOR_REGEX, "Accent must be a valid 6-digit hex color (e.g. #633054).")
      .optional(),
    about: z
      .string()
      .trim()
      .min(10, "About description must be at least 10 characters.")
      .max(1000, "About description must be 1000 characters or fewer.")
      .optional(),
    faq: z
      .string()
      .trim()
      .max(2000, "FAQ must be 2000 characters or fewer.")
      .optional(),
    published: z.boolean().optional(),
    resubmit: z.boolean().optional(),
    logoId: z.string().trim().min(1).nullable().optional(),
    bannerId: z.string().trim().min(1).nullable().optional(),
  })
  .strict();

export const AdminUpdateBakerySchema = z
  .object({
    action: z.enum(["approve", "reject", "suspend", "reinstate"]).optional(),
    rejectionReason: z
      .string()
      .trim()
      .max(300, "Rejection reason must be 300 characters or fewer.")
      .optional(),
    plan: z.enum(PLAN_IDS).optional(),
  })
  .refine(
    (val) => val.action !== undefined || val.plan !== undefined,
    "Provide an action or plan update."
  );

export interface OwnerBakeryRecord {
  id: string;
  ownerId: string;
  slug: string;
  name: string;
  city: string;
  phone: string;
  about: string;
  faq: string;
  accent: string;
  logoId: string | null;
  bannerId: string | null;
  status: StoreStatus;
  rejectionReason: string | null;
  published: boolean;
  plan: PlanId;
  createdAt: string;
  updatedAt: string;
}

export interface PublicBakerySummary {
  slug: string;
  name: string;
  city: string;
  about: string;
  accent: string;
  plan: PlanId;
}

export interface PublicBakeryDetail extends PublicBakerySummary {
  phone: string;
  faq: string;
  logoId: string | null;
  bannerId: string | null;
  categories: [];
  areas: [];
  gallery: [];
}

export type CreateBakeryInput = z.infer<typeof CreateBakerySchema>;
export type UpdateOwnerStoreInput = z.infer<typeof UpdateOwnerStoreSchema>;
export type AdminUpdateBakeryInput = z.infer<typeof AdminUpdateBakerySchema>;
