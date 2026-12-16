import type {
  AdminUpdateBakeryInput,
  CreateBakeryInput,
  OwnerBakeryRecord,
  PublicBakeryDetail,
  PublicBakerySummary,
  UpdateOwnerStoreInput,
} from "../../shared/bakery.ts";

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
    method?: "GET" | "POST" | "PATCH";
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
  return requestJson<OwnerBakeryRecord>(`/api/admin/bakeries/${encodeURIComponent(bakeryId)}`, {
    method: "PATCH",
    body: input,
  });
}

export function fetchPublicStores(signal?: AbortSignal): Promise<PublicBakerySummary[]> {
  return requestJson<PublicBakerySummary[]>("/api/stores", { signal });
}

export function fetchPublicStoreBySlug(
  slug: string,
  signal?: AbortSignal
): Promise<PublicBakeryDetail> {
  return requestJson<PublicBakeryDetail>(`/api/stores/${encodeURIComponent(slug)}`, {
    signal,
  });
}
