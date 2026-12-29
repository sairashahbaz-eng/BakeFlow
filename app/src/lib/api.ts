import type {
  AdminUpdateBakeryInput,
  CreateBakeryInput,
  OwnerBakeryRecord,
  PublicBakerySummary,
  UpdateOwnerStoreInput,
} from "../../shared/bakery.ts";
import type {
  CategoryRecord,
  DeliveryAreaRecord,
  MediaRecord,
  OwnerUploadKind,
  ProductRecord,
  PublicProductProjection,
  PublicStorefrontDetail,
} from "../../shared/catalog.ts";
import type {
  CheckoutRequestInput,
  CheckoutResponseData,
  OrderStatus,
  OwnerOrderDetail,
  OwnerOrderSummary,
  PaymentMethod,
  PrivateOrderTrackingData,
} from "../../shared/orders.ts";
import type {
  PaymentProofMethod,
  PaymentRecord,
} from "../../shared/payments.ts";
import type {
  OwnerCustomRequestRecord,
  PrivateRequestDetail,
  RequestDecisionResult,
} from "../../shared/quotes.ts";
import type { PlanDefinition, PlanId } from "../../shared/plans.ts";

export interface HealthData {
  ok: true;
  service: string;
  phase: string;
  environment: string;
}

export interface MeData {
  user: {
    id: string;
    name: string;
    email: string;
  };
  role: "owner" | "admin";
  bakery: OwnerBakeryRecord | null;
}

export interface OwnerDashboardData {
  owner: {
    id: string;
    name: string;
    email: string;
  };
  role: "owner" | "admin";
  bakery: OwnerBakeryRecord | null;
  activeProductCount: number;
  planLimits: PlanDefinition | null;
  phaseNote: string;
}

export interface AdminSummaryData {
  usersCount: number;
  adminsCount: number;
  bakeriesCount: number;
  pendingCount: number;
  approvedCount: number;
  rejectedCount: number;
  suspendedCount: number;
  phase: string;
}

export interface AdminBakeryItem extends OwnerBakeryRecord {
  ownerName: string;
  ownerEmail: string;
}

export interface ApiErrorBody {
  error: {
    code: string;
    message: string;
    fields?: Record<string, string>;
  };
}

export class ApiRequestError extends Error {
  readonly status: number;
  readonly code: string;
  readonly fields?: Record<string, string>;

  constructor(
    status: number,
    code: string,
    message: string,
    fields?: Record<string, string>
  ) {
    super(message);
    this.name = "ApiRequestError";
    this.status = status;
    this.code = code;
    this.fields = fields;
  }
}

async function requestJson<T>(
  path: string,
  options: {
    method?: "GET" | "POST" | "PATCH" | "DELETE";
    body?: unknown;
    signal?: AbortSignal;
  } = {}
): Promise<T> {
  const method = options.method ?? "GET";
  const headers: Record<string, string> = {
    Accept: "application/json",
  };
  if (options.body !== undefined) {
    headers["Content-Type"] = "application/json";
  }

  const response = await fetch(path, {
    method,
    credentials: "include",
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    signal: options.signal,
  });

  const payload = (await response.json()) as { data?: T } & Partial<ApiErrorBody>;

  if (!response.ok || payload.data === undefined) {
    throw new ApiRequestError(
      response.status,
      payload.error?.code ?? "REQUEST_FAILED",
      payload.error?.message ?? `Request failed with HTTP ${response.status}`,
      payload.error?.fields
    );
  }

  return payload.data;
}

export function fetchHealth(signal?: AbortSignal): Promise<HealthData> {
  return requestJson<HealthData>("/api/health", { signal });
}

export async function fetchMe(signal?: AbortSignal): Promise<MeData | null> {
  try {
    return await requestJson<MeData>("/api/me", { signal });
  } catch (error) {
    if (error instanceof ApiRequestError && error.status === 401) {
      return null;
    }
    throw error;
  }
}

export function fetchOwnerDashboard(signal?: AbortSignal): Promise<OwnerDashboardData> {
  return requestJson<OwnerDashboardData>("/api/owner/dashboard", { signal });
}

export function createBakery(input: CreateBakeryInput): Promise<OwnerBakeryRecord> {
  return requestJson<OwnerBakeryRecord>("/api/bakery", {
    method: "POST",
    body: input,
  });
}

export async function fetchOwnerStore(
  signal?: AbortSignal
): Promise<OwnerBakeryRecord | null> {
  try {
    return await requestJson<OwnerBakeryRecord>("/api/owner/store", { signal });
  } catch (error) {
    if (error instanceof ApiRequestError && error.status === 404) {
      return null;
    }
    throw error;
  }
}

export function updateOwnerStore(
  input: UpdateOwnerStoreInput
): Promise<OwnerBakeryRecord> {
  return requestJson<OwnerBakeryRecord>("/api/owner/store", {
    method: "PATCH",
    body: input,
  });
}

export function fetchOwnerCategories(signal?: AbortSignal): Promise<CategoryRecord[]> {
  return requestJson<CategoryRecord[]>("/api/owner/categories", { signal });
}

export function createOwnerCategory(input: {
  name: string;
  sortOrder?: number;
  active?: boolean;
}): Promise<CategoryRecord> {
  return requestJson<CategoryRecord>("/api/owner/categories", {
    method: "POST",
    body: input,
  });
}

export function updateOwnerCategory(
  categoryId: string,
  input: { name?: string; sortOrder?: number; active?: boolean }
): Promise<CategoryRecord> {
  return requestJson<CategoryRecord>(
    `/api/owner/categories/${encodeURIComponent(categoryId)}`,
    {
      method: "PATCH",
      body: input,
    }
  );
}

export function fetchOwnerAreas(signal?: AbortSignal): Promise<DeliveryAreaRecord[]> {
  return requestJson<DeliveryAreaRecord[]>("/api/owner/areas", { signal });
}

export function createOwnerArea(input: {
  name: string;
  fee: number;
  active?: boolean;
}): Promise<DeliveryAreaRecord> {
  return requestJson<DeliveryAreaRecord>("/api/owner/areas", {
    method: "POST",
    body: input,
  });
}

export function updateOwnerArea(
  areaId: string,
  input: { name?: string; fee?: number; active?: boolean }
): Promise<DeliveryAreaRecord> {
  return requestJson<DeliveryAreaRecord>(
    `/api/owner/areas/${encodeURIComponent(areaId)}`,
    {
      method: "PATCH",
      body: input,
    }
  );
}

export function fetchOwnerProducts(signal?: AbortSignal): Promise<ProductRecord[]> {
  return requestJson<ProductRecord[]>("/api/owner/products", { signal });
}

export function createOwnerProduct(input: {
  categoryId: string;
  name: string;
  description?: string;
  active?: boolean;
  featured?: boolean;
  imageId?: string | null;
  variants: Array<{ label: string; price: number; active?: boolean }>;
}): Promise<ProductRecord> {
  return requestJson<ProductRecord>("/api/owner/products", {
    method: "POST",
    body: input,
  });
}

export function updateOwnerProduct(
  productId: string,
  input: {
    categoryId?: string;
    name?: string;
    description?: string;
    active?: boolean;
    featured?: boolean;
    imageId?: string | null;
    variants?: Array<{ id?: string; label: string; price: number; active?: boolean }>;
  }
): Promise<ProductRecord> {
  return requestJson<ProductRecord>(
    `/api/owner/products/${encodeURIComponent(productId)}`,
    {
      method: "PATCH",
      body: input,
    }
  );
}

export function fetchOwnerMedia(
  kind?: OwnerUploadKind,
  signal?: AbortSignal
): Promise<MediaRecord[]> {
  const suffix = kind ? `?kind=${encodeURIComponent(kind)}` : "";
  return requestJson<MediaRecord[]>(`/api/owner/media${suffix}`, { signal });
}

export async function uploadOwnerMediaFile(input: {
  file: File;
  kind: OwnerUploadKind;
  caption?: string;
}): Promise<MediaRecord> {
  const form = new FormData();
  form.append("file", input.file);
  form.append("kind", input.kind);
  if (input.caption) {
    form.append("caption", input.caption);
  }

  const response = await fetch("/api/owner/media", {
    method: "POST",
    credentials: "include",
    body: form,
  });

  const payload = (await response.json()) as {
    data?: MediaRecord;
  } & Partial<ApiErrorBody>;

  if (!response.ok || !payload.data) {
    throw new ApiRequestError(
      response.status,
      payload.error?.code ?? "UPLOAD_FAILED",
      payload.error?.message ?? `Upload failed with HTTP ${response.status}`,
      payload.error?.fields
    );
  }

  return payload.data;
}

export function deleteOwnerMediaFile(mediaId: string): Promise<{ deleted: boolean }> {
  return requestJson<{ deleted: boolean }>(
    `/api/owner/media/${encodeURIComponent(mediaId)}`,
    {
      method: "DELETE",
    }
  );
}

export function fetchAdminSummary(signal?: AbortSignal): Promise<AdminSummaryData> {
  return requestJson<AdminSummaryData>("/api/admin/summary", { signal });
}

export function fetchAdminBakeries(
  params: { status?: string; q?: string },
  signal?: AbortSignal
): Promise<AdminBakeryItem[]> {
  const qs = new URLSearchParams();
  if (params.status && params.status !== "all") {
    qs.set("status", params.status);
  }
  if (params.q && params.q.trim()) {
    qs.set("q", params.q.trim());
  }
  const suffix = qs.toString() ? `?${qs.toString()}` : "";
  return requestJson<AdminBakeryItem[]>(`/api/admin/bakeries${suffix}`, { signal });
}

export function updateAdminBakery(
  bakeryId: string,
  input: AdminUpdateBakeryInput
): Promise<OwnerBakeryRecord> {
  return requestJson<OwnerBakeryRecord>(
    `/api/admin/bakeries/${encodeURIComponent(bakeryId)}`,
    {
      method: "PATCH",
      body: input,
    }
  );
}

export function fetchPublicStores(signal?: AbortSignal): Promise<PublicBakerySummary[]> {
  return requestJson<PublicBakerySummary[]>("/api/stores", { signal });
}

export function fetchPublicStoreBySlug(
  slug: string,
  signal?: AbortSignal
): Promise<PublicStorefrontDetail> {
  return requestJson<PublicStorefrontDetail>(`/api/stores/${encodeURIComponent(slug)}`, {
    signal,
  });
}

export function fetchPublicStoreProducts(
  slug: string,
  categoryId?: string,
  signal?: AbortSignal
): Promise<PublicProductProjection[]> {
  const suffix = categoryId ? `?categoryId=${encodeURIComponent(categoryId)}` : "";
  return requestJson<PublicProductProjection[]>(
    `/api/stores/${encodeURIComponent(slug)}/products${suffix}`,
    { signal }
  );
}

export function fetchPublicProductById(
  slug: string,
  productId: string,
  signal?: AbortSignal
): Promise<PublicProductProjection> {
  return requestJson<PublicProductProjection>(
    `/api/stores/${encodeURIComponent(slug)}/products/${encodeURIComponent(productId)}`,
    { signal }
  );
}

export async function submitGuestOrder(
  slug: string,
  input: CheckoutRequestInput,
  idempotencyKey: string
): Promise<CheckoutResponseData> {
  const response = await fetch(`/api/stores/${encodeURIComponent(slug)}/orders`, {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      "Idempotency-Key": idempotencyKey,
    },
    body: JSON.stringify(input),
  });

  const payload = (await response.json()) as {
    data?: CheckoutResponseData;
  } & Partial<ApiErrorBody>;

  if (!response.ok || !payload.data) {
    throw new ApiRequestError(
      response.status,
      payload.error?.code ?? "CHECKOUT_FAILED",
      payload.error?.message ?? `Checkout failed with HTTP ${response.status}`,
      payload.error?.fields
    );
  }

  return payload.data;
}

export function fetchOwnerOrders(
  params: { status?: string; serviceDate?: string },
  signal?: AbortSignal
): Promise<OwnerOrderSummary[]> {
  const qs = new URLSearchParams();
  if (params.status && params.status !== "all") {
    qs.set("status", params.status);
  }
  if (params.serviceDate && params.serviceDate.trim()) {
    qs.set("serviceDate", params.serviceDate.trim());
  }
  const suffix = qs.toString() ? `?${qs.toString()}` : "";
  return requestJson<OwnerOrderSummary[]>(`/api/owner/orders${suffix}`, { signal });
}

export function fetchOwnerOrderDetail(
  orderId: string,
  signal?: AbortSignal
): Promise<OwnerOrderDetail> {
  return requestJson<OwnerOrderDetail>(
    `/api/owner/orders/${encodeURIComponent(orderId)}`,
    { signal }
  );
}

export function updateOwnerOrderStatus(
  orderId: string,
  status: OrderStatus
): Promise<OwnerOrderDetail> {
  return requestJson<OwnerOrderDetail>(
    `/api/owner/orders/${encodeURIComponent(orderId)}/status`,
    {
      method: "PATCH",
      body: { status },
    }
  );
}

export async function fetchPrivateOrderTracking(
  token: string,
  signal?: AbortSignal
): Promise<PrivateOrderTrackingData> {
  const response = await fetch("/api/track", {
    method: "GET",
    headers: {
      Accept: "application/json",
      Authorization: `Bearer ${token}`,
    },
    signal,
  });

  const payload = (await response.json()) as {
    data?: PrivateOrderTrackingData;
  } & Partial<ApiErrorBody>;

  if (!response.ok || !payload.data) {
    throw new ApiRequestError(
      response.status,
      payload.error?.code ?? "TRACKING_FAILED",
      payload.error?.message ?? `Tracking failed with HTTP ${response.status}`
    );
  }

  return payload.data;
}

export async function uploadOrderPaymentProof(
  token: string,
  idempotencyKey: string,
  input: { method: PaymentProofMethod; amount: number; file: File }
): Promise<PaymentRecord> {
  const form = new FormData();
  form.append("method", input.method);
  form.append("amount", String(input.amount));
  form.append("file", input.file);

  const response = await fetch("/api/track/proofs", {
    method: "POST",
    headers: {
      Accept: "application/json",
      Authorization: `Bearer ${token}`,
      "Idempotency-Key": idempotencyKey,
    },
    body: form,
  });

  const payload = (await response.json()) as {
    data?: PaymentRecord;
  } & Partial<ApiErrorBody>;

  if (!response.ok || !payload.data) {
    throw new ApiRequestError(
      response.status,
      payload.error?.code ?? "UPLOAD_FAILED",
      payload.error?.message ?? `Proof upload failed with HTTP ${response.status}`,
      payload.error?.fields
    );
  }
  return payload.data;
}

export interface DailyReportPoint {
  date: string;
  deliveredSales: number;
  verifiedCollections: number;
}

export interface OwnerReportData {
  plan: PlanId;
  simulatedPlanLabel: string;
  sevenDayBreakdownEnabled: boolean;
  deliveredOrdersCount: number;
  activeOrdersCount: number;
  deliveredSalesTotal: number;
  verifiedCollectionsTotal: number;
  dailyBreakdown: DailyReportPoint[] | null;
}

export function fetchOwnerReports(signal?: AbortSignal): Promise<OwnerReportData> {
  return requestJson<OwnerReportData>("/api/owner/reports", { signal });
}

export function fetchOwnerPayments(
  status?: string,
  signal?: AbortSignal
): Promise<PaymentRecord[]> {
  const suffix = status && status !== "all" ? `?status=${encodeURIComponent(status)}` : "";
  return requestJson<PaymentRecord[]>(`/api/owner/payments${suffix}`, { signal });
}

export function reviewOwnerPaymentApi(
  paymentId: string,
  action: "verify" | "reject"
): Promise<PaymentRecord> {
  return requestJson<PaymentRecord>(
    `/api/owner/payments/${encodeURIComponent(paymentId)}`,
    {
      method: "PATCH",
      body: { action },
    }
  );
}

export function recordOrderCashPayment(
  orderId: string,
  amount: number
): Promise<PaymentRecord> {
  return requestJson<PaymentRecord>(
    `/api/owner/orders/${encodeURIComponent(orderId)}/cash`,
    {
      method: "POST",
      body: { amount },
    }
  );
}

export async function submitCustomRequest(
  slug: string,
  formData: FormData
): Promise<{ requestUrl: string; occasion: string }> {
  const response = await fetch(`/api/stores/${encodeURIComponent(slug)}/requests`, {
    method: "POST",
    body: formData,
  });
  const payload = (await response.json()) as {
    data?: { requestUrl: string; occasion: string };
  } & Partial<ApiErrorBody>;

  if (!response.ok || !payload.data) {
    throw new ApiRequestError(
      response.status,
      payload.error?.code ?? "REQUEST_FAILED",
      payload.error?.message ?? `Request failed with HTTP ${response.status}`,
      payload.error?.fields
    );
  }
  return payload.data;
}

export function fetchOwnerRequests(
  signal?: AbortSignal
): Promise<OwnerCustomRequestRecord[]> {
  return requestJson<OwnerCustomRequestRecord[]>("/api/owner/requests", { signal });
}

export function issueOwnerQuote(
  requestId: string,
  input: { total: number; advance: number; expiresAt: string }
): Promise<OwnerCustomRequestRecord> {
  return requestJson<OwnerCustomRequestRecord>(
    `/api/owner/requests/${encodeURIComponent(requestId)}/quote`,
    { method: "POST", body: input }
  );
}

export function rejectOwnerRequestApi(
  requestId: string
): Promise<OwnerCustomRequestRecord> {
  return requestJson<OwnerCustomRequestRecord>(
    `/api/owner/requests/${encodeURIComponent(requestId)}`,
    { method: "PATCH" }
  );
}

export async function fetchPrivateRequest(
  token: string,
  signal?: AbortSignal
): Promise<PrivateRequestDetail> {
  const response = await fetch("/api/request", {
    method: "GET",
    headers: {
      Accept: "application/json",
      Authorization: `Bearer ${token}`,
    },
    signal,
  });
  const payload = (await response.json()) as {
    data?: PrivateRequestDetail;
  } & Partial<ApiErrorBody>;

  if (!response.ok || !payload.data) {
    throw new ApiRequestError(
      response.status,
      payload.error?.code ?? "REQUEST_FAILED",
      payload.error?.message ?? `Request failed with HTTP ${response.status}`
    );
  }
  return payload.data;
}

export async function submitRequestDecision(
  token: string,
  input: { decision: "accept" | "decline"; method?: PaymentMethod }
): Promise<RequestDecisionResult> {
  const response = await fetch("/api/request/decision", {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(input),
  });
  const payload = (await response.json()) as {
    data?: RequestDecisionResult;
  } & Partial<ApiErrorBody>;

  if (!response.ok || !payload.data) {
    throw new ApiRequestError(
      response.status,
      payload.error?.code ?? "DECISION_FAILED",
      payload.error?.message ?? `Decision failed with HTTP ${response.status}`
    );
  }
  return payload.data;
}

export interface SubscriptionPaymentItem {
  id: string;
  plan: "pro" | "premium";
  amount: number;
  currency: string;
  status: "pending" | "successful" | "failed" | "cancelled" | "refunded";
  basketId: string;
  transactionId: string | null;
  proofMediaId?: string | null;
  createdAt: string;
}

export async function fetchSubscriptionPayments(): Promise<SubscriptionPaymentItem[]> {
  const res = await requestJson<{ payments: SubscriptionPaymentItem[] }>(
    "/api/owner/subscription/payments"
  );
  return res.payments;
}

export async function initiateSubscriptionCheckout(plan: "pro" | "premium"): Promise<{
  paymentId: string;
  basketId: string;
  plan: "pro" | "premium";
  amount: number;
  currency: string;
  gatewayUrl: string;
  merchantId: string;
  fields: Record<string, string>;
}> {
  return requestJson("/api/owner/subscription/checkout", {
    method: "POST",
    body: { plan },
  });
}

export interface AdminSubscriptionPayment extends SubscriptionPaymentItem {
  bakeryId: string;
  bakeryName: string;
  bakerySlug: string;
  ownerName: string;
  ownerEmail: string;
  adminStatus: "pending" | "approved" | "rejected";
  adminReason: string | null;
  reviewedAt: string | null;
  gateway: string;
}

export async function fetchAdminSubscriptionPayments(): Promise<AdminSubscriptionPayment[]> {
  const res = await requestJson<{ payments: AdminSubscriptionPayment[] }>(
    "/api/admin/subscription-payments"
  );
  return res.payments;
}

export interface AdminPlatformData {
  users: Array<{ id: string; name: string; email: string; emailVerified: number; createdAt: string }>;
  orders: Array<{
    id: string;
    reference: string;
    guest_name: string;
    total: number;
    status: string;
    method: string;
    created_at: string;
    bakery_name: string;
  }>;
  products: Array<{
    id: string;
    name: string;
    active: number;
    featured: number;
    bakery_name: string;
    bakery_slug: string;
  }>;
  emails: Array<{
    id: string;
    event_key: string;
    recipient_email: string;
    recipient_role: string;
    subject: string;
    status: string;
    error_message: string | null;
    created_at: string;
  }>;
  events: Array<{
    id: string;
    status: string;
    actor: string;
    occurred_at: string;
    order_reference: string | null;
  }>;
}

export async function fetchAdminPlatformData(): Promise<AdminPlatformData> {
  return requestJson<AdminPlatformData>("/api/admin/platform-data");
}

export async function approveAdminSubscriptionPayment(id: string): Promise<void> {
  await requestJson(`/api/admin/subscription-payments/${id}/approve`, { method: "POST" });
}

export async function rejectAdminSubscriptionPayment(id: string, reason: string): Promise<void> {
  await requestJson(`/api/admin/subscription-payments/${id}/reject`, {
    method: "POST",
    body: { reason },
  });
}

export async function submitDemoSubscriptionPayment(input: {
  plan: "pro" | "premium";
  outcome: "successful" | "failed";
}): Promise<{
  paymentId: string;
  basketId: string;
  transactionId: string;
  plan: "pro" | "premium";
  amount: number;
  currency: string;
  status: "successful" | "failed";
  gateway: "demo";
}> {
  return requestJson("/api/owner/subscription/demo-checkout", {
    method: "POST",
    body: input,
  });
}

export async function cancelSubscription(): Promise<{ subscriptionStatus: string }> {
  return requestJson("/api/owner/subscription/cancel", { method: "POST" });
}

export async function uploadSubscriptionProof(file: File): Promise<{ proofMediaId: string }> {
  const form = new FormData();
  form.append("file", file);
  const res = await fetch("/api/owner/subscription/proof", {
    method: "POST",
    credentials: "include",
    body: form,
  });
  const json = (await res.json()) as {
    ok?: boolean;
    data?: { proofMediaId: string };
    error?: { message?: string };
  };
  if (!res.ok || !json.data) {
    throw new Error(json.error?.message || "Could not upload payment receipt.");
  }
  return json.data;
}

export interface OwnerEmailSettings {
  loginEmail: string;
  businessEmail: string;
  businessEmailVerified: boolean;
  businessEmailPublic: boolean;
  notificationEmail: string;
}

export async function requestPasswordReset(email: string): Promise<{ message: string }> {
  return requestJson("/api/auth/forgot-password", {
    method: "POST",
    body: { email },
  });
}

export async function resetPasswordWithToken(input: {
  token: string;
  password: string;
}): Promise<{ reset: boolean }> {
  return requestJson("/api/auth/reset-password", {
    method: "POST",
    body: input,
  });
}

export async function verifyEmailWithToken(token: string): Promise<{ verified: boolean; purpose: string }> {
  return requestJson("/api/auth/verify-email", {
    method: "POST",
    body: { token },
  });
}

export async function fetchOwnerEmailSettings(): Promise<OwnerEmailSettings> {
  return requestJson("/api/owner/email-settings");
}

export async function updateOwnerEmailSettings(input: {
  businessEmail: string;
  businessEmailPublic: boolean;
  notificationEmail: string;
}): Promise<{ saved: boolean; verificationSent: boolean }> {
  return requestJson("/api/owner/email-settings", {
    method: "PATCH",
    body: input,
  });
}

export async function resendBusinessEmailVerification(): Promise<{ sent: boolean }> {
  return requestJson("/api/owner/email-settings/resend", { method: "POST" });
}
