export interface HealthData {
  ok: true;
  service: string;
  phase: string;
  environment: string;
}

export interface ApiErrorBody {
  error: {
    code: string;
    message: string;
    fields?: Record<string, string>;
  };
}

export async function fetchHealth(signal?: AbortSignal): Promise<HealthData> {
  const response = await fetch("/api/health", {
    method: "GET",
    headers: {
      Accept: "application/json",
    },
    signal,
  });

  const payload = (await response.json()) as { data?: HealthData } & Partial<ApiErrorBody>;

  if (!response.ok || !payload.data) {
    throw new Error(payload.error?.message ?? `Health check failed with HTTP ${response.status}`);
  }

  return payload.data;
}
