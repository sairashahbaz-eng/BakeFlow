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
  bakery: null;
}

export interface OwnerDashboardData {
  owner: {
    id: string;
    name: string;
    email: string;
  };
  role: "owner" | "admin";
  bakery: null;
  phaseNote: string;
}

export interface AdminSummaryData {
  usersCount: number;
  adminsCount: number;
  bakeriesCount: number;
  phase: string;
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

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = "ApiRequestError";
    this.status = status;
    this.code = code;
  }
}

async function requestJson<T>(path: string, signal?: AbortSignal): Promise<T> {
  const response = await fetch(path, {
    method: "GET",
    credentials: "include",
    headers: {
      Accept: "application/json",
    },
    signal,
  });

  const payload = (await response.json()) as { data?: T } & Partial<ApiErrorBody>;

  if (!response.ok || !payload.data) {
    throw new ApiRequestError(
      response.status,
      payload.error?.code ?? "REQUEST_FAILED",
      payload.error?.message ?? `Request failed with HTTP ${response.status}`
    );
  }

  return payload.data;
}

export function fetchHealth(signal?: AbortSignal): Promise<HealthData> {
  return requestJson<HealthData>("/api/health", signal);
}

export async function fetchMe(signal?: AbortSignal): Promise<MeData | null> {
  try {
    return await requestJson<MeData>("/api/me", signal);
  } catch (error) {
    if (error instanceof ApiRequestError && error.status === 401) {
      return null;
    }
    throw error;
  }
}

export function fetchOwnerDashboard(signal?: AbortSignal): Promise<OwnerDashboardData> {
  return requestJson<OwnerDashboardData>("/api/owner/dashboard", signal);
}

export function fetchAdminSummary(signal?: AbortSignal): Promise<AdminSummaryData> {
  return requestJson<AdminSummaryData>("/api/admin/summary", signal);
}
