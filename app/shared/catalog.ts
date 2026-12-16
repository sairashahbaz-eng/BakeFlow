import { z } from "zod";
import type { PublicBakerySummary } from "./bakery.ts";

export const MEDIA_KINDS = [
  "logo",
  "banner",
  "product",
  "gallery",
  "custom_request",
  "payment_proof",
] as const;

export const OWNER_UPLOAD_KINDS = ["logo", "banner", "product", "gallery"] as const;
export const ALLOWED_IMAGE_MIMES = ["image/jpeg", "image/png", "image/webp"] as const;
export const MAX_IMAGE_BYTES = 3 * 1024 * 1024; // 3 MiB

export type MediaKind = (typeof MEDIA_KINDS)[number];
export type OwnerUploadKind = (typeof OWNER_UPLOAD_KINDS)[number];
export type AllowedImageMime = (typeof ALLOWED_IMAGE_MIMES)[number];

export interface MediaRecord {
  id: string;
  bakeryId: string;
  kind: MediaKind;
  objectKey: string;
  mime: AllowedImageMime;
  bytes: number;
  caption: string;
  createdAt: string;
}

export interface CategoryRecord {
  id: string;
  bakeryId: string;
  name: string;
  sortOrder: number;
  active: boolean;
  createdAt: string;
}

export interface DeliveryAreaRecord {
  id: string;
  bakeryId: string;
  name: string;
  fee: number;
  active: boolean;
  createdAt: string;
}

export interface ProductVariantRecord {
  id: string;
  bakeryId: string;
  productId: string;
  label: string;
  price: number;
  active: boolean;
  createdAt: string;
}

export interface ProductRecord {
  id: string;
  bakeryId: string;
  categoryId: string;
  name: string;
  description: string;
  active: boolean;
  featured: boolean;
  imageId: string | null;
  createdAt: string;
  updatedAt: string;
  variants: ProductVariantRecord[];
}

export interface PublicCategoryProjection {
  id: string;
  name: string;
  sortOrder: number;
}

export interface PublicAreaProjection {
  id: string;
  name: string;
  fee: number;
}

export interface PublicGalleryItem {
  id: string;
  caption: string;
  url: string;
}

export interface PublicProductVariantProjection {
  id: string;
  label: string;
  price: number;
}

export interface PublicProductProjection {
  id: string;
  categoryId: string;
  name: string;
  description: string;
  featured: boolean;
  imageUrl: string | null;
  variants: PublicProductVariantProjection[];
}

export interface PublicStorefrontDetail extends PublicBakerySummary {
  phone: string;
  faq: string;
  logoUrl: string | null;
  bannerUrl: string | null;
  galleryEnabled: boolean;
  categories: PublicCategoryProjection[];
  areas: PublicAreaProjection[];
  gallery: PublicGalleryItem[];
  products: PublicProductProjection[];
}

export const CreateCategorySchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Category name must be at least 2 characters.")
    .max(50, "Category name must be 50 characters or fewer."),
  sortOrder: z.number().int().min(0).max(999).optional().default(0),
  active: z.boolean().optional().default(true),
});

export const UpdateCategorySchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, "Category name must be at least 2 characters.")
      .max(50, "Category name must be 50 characters or fewer.")
      .optional(),
    sortOrder: z.number().int().min(0).max(999).optional(),
    active: z.boolean().optional(),
  })
  .strict();

export const CreateAreaSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Area name must be at least 2 characters.")
    .max(60, "Area name must be 60 characters or fewer."),
  fee: z
    .number()
    .int("Delivery fee must be a whole integer in PKR.")
    .min(0, "Delivery fee cannot be negative.")
    .max(100000, "Delivery fee is unreasonably large."),
  active: z.boolean().optional().default(true),
});

export const UpdateAreaSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, "Area name must be at least 2 characters.")
      .max(60, "Area name must be 60 characters or fewer.")
      .optional(),
    fee: z
      .number()
      .int("Delivery fee must be a whole integer in PKR.")
      .min(0, "Delivery fee cannot be negative.")
      .max(100000, "Delivery fee is unreasonably large.")
      .optional(),
    active: z.boolean().optional(),
  })
  .strict();

export const VariantInputSchema = z.object({
  id: z.string().trim().min(1).optional(),
  label: z
    .string()
    .trim()
    .min(1, "Variant label is required (e.g. 1 lb, Box of 6).")
    .max(40, "Variant label must be 40 characters or fewer."),
  price: z
    .number()
    .int("Price must be a whole integer in PKR.")
    .positive("Price must be greater than 0 PKR.")
    .max(1000000, "Price is unreasonably large."),
  active: z.boolean().optional().default(true),
});

export const CreateProductSchema = z.object({
  categoryId: z.string().trim().min(1, "Choose a category."),
  name: z
    .string()
    .trim()
    .min(2, "Product name must be at least 2 characters.")
    .max(80, "Product name must be 80 characters or fewer."),
  description: z
    .string()
    .trim()
    .max(500, "Description must be 500 characters or fewer.")
    .optional()
    .default(""),
  active: z.boolean().optional().default(true),
  featured: z.boolean().optional().default(false),
  imageId: z.string().trim().min(1).nullable().optional().default(null),
  variants: z
    .array(VariantInputSchema)
    .min(1, "Add at least one weight or size variant.")
    .max(10, "Maximum 10 variants per product."),
});

export const UpdateProductSchema = z
  .object({
    categoryId: z.string().trim().min(1).optional(),
    name: z
      .string()
      .trim()
      .min(2, "Product name must be at least 2 characters.")
      .max(80, "Product name must be 80 characters or fewer.")
      .optional(),
    description: z
      .string()
      .trim()
      .max(500, "Description must be 500 characters or fewer.")
      .optional(),
    active: z.boolean().optional(),
    featured: z.boolean().optional(),
    imageId: z.string().trim().min(1).nullable().optional(),
    variants: z
      .array(VariantInputSchema)
      .min(1, "Keep at least one variant on a product.")
      .max(10, "Maximum 10 variants per product.")
      .optional(),
  })
  .strict();

export const OwnerMediaUploadKindSchema = z.enum(OWNER_UPLOAD_KINDS);
