export interface CommerceApiErrorBody {
  error?: {
    code?: string;
    message?: string;
    details?: unknown;
  };
}

export class CommerceApiError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly details?: unknown;

  constructor(statusCode: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = "CommerceApiError";
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

export interface CommerceClientConfig {
  baseUrl: string;
  bearerToken: string;
}

export async function callCommerceApi<T = unknown>(
  config: CommerceClientConfig,
  path: string,
  options: {
    method?: "GET" | "POST" | "PATCH" | "DELETE";
    query?: Record<string, string | number | boolean | undefined>;
    body?: unknown;
  } = {},
): Promise<T> {
  const url = new URL(path, config.baseUrl);
  if (options.query) {
    for (const [key, value] of Object.entries(options.query)) {
      if (value !== undefined) {
        url.searchParams.set(key, String(value));
      }
    }
  }

  const response = await fetch(url, {
    method: options.method ?? "GET",
    headers: {
      Authorization: `Bearer ${config.bearerToken}`,
      ...(options.body !== undefined ? { "Content-Type": "application/json" } : {}),
    },
    ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
  });

  const text = await response.text();
  let parsed: unknown = null;
  if (text) {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = null;
    }
  }

  if (!response.ok) {
    const errBody = parsed as CommerceApiErrorBody | null;
    const code = errBody?.error?.code ?? "COMMERCE_API_ERROR";
    const message = errBody?.error?.message ?? `Commerce API request failed (${response.status})`;
    throw new CommerceApiError(response.status, code, message, errBody?.error?.details);
  }

  return parsed as T;
}
