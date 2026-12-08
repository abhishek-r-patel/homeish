// Bound and account Zoho Desk HTTP calls without exposing request or response content.
import 'server-only';
import { zohoDeskTokenResponseSchema } from './schemas';
import {
  ZOHO_DESK_REQUEST_TIMEOUT_MS,
  type ZohoDeskAdapterOptions,
  type ZohoDeskOperation,
  type ZohoDeskRequestResult,
  type ZohoDeskUsage,
} from './types';

const INDIA_API_BASE = 'https://desk.zoho.in';
const INDIA_ACCOUNTS_URL = 'https://accounts.zoho.in';
const DEFAULT_TOKEN_EXPIRY_SKEW_MS = 60_000;
const REQUEST_WEIGHT_HEADER = 'X-Rate-Limit-Request-Weight-v3';

type RequestInput<T> = {
  body?: BodyInit;
  emptyValue?: T;
  headers?: HeadersInit;
  method: 'GET' | 'POST';
  operation: ZohoDeskOperation;
  parse: (body: unknown) => T | null;
  retryable: boolean;
  url: string;
  usage: ZohoDeskUsage;
};

export type ZohoDeskHttpClient = {
  apiBaseUrl: string;
  configured: () => boolean;
  headers: (requestId: string, token: string) => HeadersInit;
  now: () => Date;
  request: <T>(input: RequestInput<T>) => Promise<ZohoDeskRequestResult<T>>;
  token: (
    usage: ZohoDeskUsage,
  ) => Promise<ZohoDeskRequestResult<{ accessToken: string }>>;
};

function indiaEndpoint(value: string, expected: string): string {
  const url = new URL(value);
  if (
    url.origin !== expected ||
    (url.pathname !== '' && url.pathname !== '/') ||
    url.search !== '' ||
    url.hash !== ''
  ) {
    throw new Error('Zoho Desk must use the India endpoint.');
  }
  return url.origin;
}

function parseRequestWeight(headers: Headers): {
  source: 'header' | 'fallback';
  value: number;
} {
  const match = headers
    .get(REQUEST_WEIGHT_HEADER)
    ?.match(/^\s*(\d+)(?:\s*\/.*)?\s*$/);
  if (match) {
    const value = Number(match[1]);
    if (Number.isSafeInteger(value) && value > 0) {
      return { source: 'header', value };
    }
  }
  return { source: 'fallback', value: 1 };
}

function isAbortError(error: unknown): boolean {
  return error instanceof DOMException
    ? error.name === 'AbortError'
    : typeof error === 'object' &&
        error !== null &&
        'name' in error &&
        error.name === 'AbortError';
}

export function createZohoDeskHttpClient(
  options: ZohoDeskAdapterOptions,
): ZohoDeskHttpClient {
  const apiBaseUrl = indiaEndpoint(
    options.apiBaseUrl ?? INDIA_API_BASE,
    INDIA_API_BASE,
  );
  const accountsUrl = indiaEndpoint(
    options.accountsUrl ?? INDIA_ACCOUNTS_URL,
    INDIA_ACCOUNTS_URL,
  );
  const fetcher = options.fetcher ?? fetch;
  const now = options.now ?? (() => new Date());
  const timeoutMs = options.timeoutMs ?? ZOHO_DESK_REQUEST_TIMEOUT_MS;
  const tokenExpirySkewMs =
    options.tokenExpirySkewMs ?? DEFAULT_TOKEN_EXPIRY_SKEW_MS;
  let accessToken: { expiresAt: number; value: string } | null = null;
  let accessTokenRefresh: Promise<
    ZohoDeskRequestResult<{ accessToken: string }>
  > | null = null;

  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
    throw new Error('Zoho Desk timeout must be positive.');
  }

  const recordUsage = (
    usage: ZohoDeskUsage,
    operation: ZohoDeskOperation,
    response: Response | undefined,
  ) => {
    const weight = response
      ? parseRequestWeight(response.headers)
      : { source: 'fallback' as const, value: 1 };
    usage.requestCount += 1;
    usage.creditWeight += weight.value;
    usage.requests.push({
      creditWeight: weight.value,
      operation,
      source: weight.source,
      status: response?.status ?? null,
    });
  };

  const safeLog = (context: {
    attempt: number;
    operation: ZohoDeskOperation;
    reason: 'invalid_response' | 'network' | 'provider_response' | 'timeout';
    status: number | null;
  }) => {
    if (!options.logger) return;
    try {
      options.logger('Homeish Zoho Desk request failed.', context);
    } catch {
      // Adapter failures must not be replaced by a logging failure.
    }
  };

  async function request<T>(
    input: RequestInput<T>,
  ): Promise<ZohoDeskRequestResult<T>> {
    for (let attempt = 1; attempt <= 2; attempt += 1) {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), timeoutMs);
      let response: Response | undefined;
      let timedOut = false;
      try {
        response = await fetcher(input.url, {
          body: input.body,
          headers: input.headers,
          method: input.method,
          redirect: 'error',
          signal: controller.signal,
        });
      } catch (error) {
        timedOut = isAbortError(error);
      } finally {
        clearTimeout(timeout);
      }
      recordUsage(input.usage, input.operation, response);

      if (!response) {
        const code = timedOut ? 'timeout' : 'network';
        if (attempt === 1 && input.retryable && timedOut) continue;
        safeLog({
          attempt,
          operation: input.operation,
          reason: timedOut ? 'timeout' : 'network',
          status: null,
        });
        return { code, ok: false };
      }
      if (response.ok) {
        let parsed: T | null;
        try {
          parsed =
            response.status === 204 && input.emptyValue !== undefined
              ? input.emptyValue
              : input.parse(await response.json());
        } catch {
          parsed = null;
        }
        if (parsed !== null) return { ok: true, value: parsed };
        safeLog({
          attempt,
          operation: input.operation,
          reason: 'invalid_response',
          status: response.status,
        });
        return { code: 'invalid_response', ok: false };
      }

      if (
        attempt === 1 &&
        input.retryable &&
        (response.status === 429 || response.status >= 500)
      ) {
        continue;
      }
      const code =
        response.status === 404
          ? 'not_found'
          : response.status === 401 || response.status === 403
            ? 'unauthorized'
            : response.status === 429
              ? 'rate_limited'
              : response.status === 408
                ? 'timeout'
                : response.status >= 400 && response.status < 500
                  ? 'invalid_input'
                  : 'provider';
      safeLog({
        attempt,
        operation: input.operation,
        reason: 'provider_response',
        status: response.status,
      });
      return { code, ok: false };
    }
    return { code: 'provider', ok: false };
  }

  async function refreshAccessToken(
    usage: ZohoDeskUsage,
  ): Promise<ZohoDeskRequestResult<{ accessToken: string }>> {
    const result = await request({
      body: new URLSearchParams({
        client_id: options.clientId ?? '',
        client_secret: options.clientSecret ?? '',
        grant_type: 'refresh_token',
        refresh_token: options.refreshToken ?? '',
      }),
      headers: {
        accept: 'application/json',
        'content-type': 'application/x-www-form-urlencoded',
      },
      method: 'POST',
      operation: 'oauth_refresh',
      parse: (value) => {
        const parsed = zohoDeskTokenResponseSchema.safeParse(value);
        return parsed.success
          ? {
              accessToken: parsed.data.access_token,
              expiresInSeconds: parsed.data.expires_in,
            }
          : null;
      },
      retryable: true,
      url: `${accountsUrl}/oauth/v2/token`,
      usage,
    });
    if (!result.ok) return result;
    const expiresInMs = result.value.expiresInSeconds * 1_000;
    accessToken = {
      expiresAt:
        now().getTime() +
        expiresInMs -
        Math.min(tokenExpirySkewMs, expiresInMs / 2),
      value: result.value.accessToken,
    };
    return { ok: true, value: { accessToken: accessToken.value } };
  }

  return {
    apiBaseUrl,
    configured: () =>
      Boolean(
        options.clientId &&
        options.clientSecret &&
        options.refreshToken &&
        options.orgId,
      ),
    headers: (requestId, token) => ({
      accept: 'application/json',
      Authorization: `Zoho-oauthtoken ${token}`,
      orgId: options.orgId ?? '',
      'X-Homeish-Request-Id': requestId,
    }),
    now,
    request,
    async token(usage) {
      if (accessToken && accessToken.expiresAt > now().getTime()) {
        return { ok: true, value: { accessToken: accessToken.value } };
      }
      if (accessTokenRefresh) return accessTokenRefresh;
      const pending = refreshAccessToken(usage);
      accessTokenRefresh = pending;
      const result = await pending;
      if (accessTokenRefresh === pending) accessTokenRefresh = null;
      return result;
    },
  };
}
