interface ApiErrorBody {
  error?: string;
  message?: string;
  errors?: Array<{ field?: string; message?: string }>;
}

/** What went wrong, in the API's own words when it gave any. */
export function apiError(error: unknown, fallback: string): string {
  const body = (error as { response?: { data?: ApiErrorBody } })?.response?.data;
  const fields = (body?.errors || []).map((e) => e.field).filter(Boolean);
  if (fields.length) return `Please check: ${[...new Set(fields)].join(', ')}`;
  return body?.error || body?.message || fallback;
}
