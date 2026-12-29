# VibeTasking OAuth login and vertical frontends

Offer **Sign in with VibeTasking** for an internal VibeApp. A teammate can open the same record inside VibeTasking or in their browser, sign in with their existing account and return to it. The app can identify the teammate without asking to act for them. For access to runs, agents or other VibeTasking data, declare the operations it needs separately.

## Choosing who gets in

- **Workspace members.** Use `update_site_oauth` with `scopes: []` for identity alone. VibeTasking checks the person's active membership in the site's workspace. A member can sign in without creating an API key. A restricted team can narrow access further by checking a list of approved profiles on the app's server after the membership check.
- **Other visitors.** For customers, partners outside the workspace or public signups, use **Signing people in** in `sites.md`. The app's own sign in also works for a workspace that needs its built in data permissions.
- **Existing accounts.** Before switching, link verified accounts to the site's members by their stable profile IDs. Preserve record ownership and roles. For a SUPABASE asset, use its own sign in or configure its identity provider to verify the site's ID token. Its database requires its own session for row level security.
- **Actions on behalf of a member.** List the scopes the app needs. The person can narrow the request. An empty list grants identity only, while `null` sets no limit on the requested operations. Keep sign in, two step verification and credentials on VibeTasking's page.

## Sign in from a VibeApp

Use the shared button on the app's sign in page. For example, a CRM can return to the open customer after sign in.

```html
<script defer src="https://app.vibetasking.com/sign-in.js"
  data-app="CRM" data-start="/auth/start" data-finish="/auth/finish"></script>
```

The script opens a desktop popup and uses the same tab on phones or when a standalone popup is blocked. In an embedded app it opens the popup from the click and completes sign in inside the original frame. Load the script and its neighboring `sign-in.css` together if serving them from your own site.

- At `/auth/start`, create a fresh state, PKCE verifier and S256 challenge. Save the state, verifier and validated local destination in a secure HttpOnly cookie. Redirect to the registered authorization endpoint. For `embedded=1`, set a partitioned cookie with `SameSite=None`, use a state starting with `frame_` and return JSON with `authorizeUrl` and `state` to the frame.
- At `/auth/callback`, verify the state and exchange the code on the server. For a frame state, render the script with `data-result="relay"` and do the verification and exchange at `/auth/finish` inside the frame. The popup sends the result only to its own origin.
- Verify `GET /v1/me` with the access token on the server. Require the registered workspace in both `workspace_id` and `workspaces`, and bind the app session to `profile_id`. Check live membership on protected requests. The site receives the person's name, email and membership in this workspace. Keep tokens on the server and give the browser an opaque session cookie.
- A popup callback renders the same script with `data-result="signed-in"` and a validated local `data-destination`, or with `data-result="canceled"` or `data-result="error"`. In the same tab redirect to the destination or back to sign in. Sign out invalidates the session and expires the cookie.

The browser modules below are for apps that call VibeTasking directly from a member's browser. The server flow above keeps credentials out of page scripts.

## Enabling OAuth 2.1 on a SITE asset

1. Provision or select the SITE asset and attach any custom domains first with `add_site_domain` (see **Custom domains** in `sites.md`).
2. Call `update_site_oauth` with the asset's `asset_id`, an optional `callback_path` (defaults to `/auth/callback`), optional `name` shown on the consent screen, and explicit `scopes` (the narrowest set of `resource:action` scopes the app calls, such as `["runs:read", "runs:create", "agents:read"]`).
3. The response returns the public browser configuration to embed in the frontend: `client_id`, `authorization_endpoint`, `token_endpoint`, `callback_path`, and `redirect_uris`. None of these values is secret.
4. Enabling OAuth registers the site's platform hostnames plus every custom domain currently verified `active` in `list_site_domains` (up to 10 redirect URIs) and admits those origins over CORS on `https://api.vibetasking.com`. Once a newly attached custom domain reaches `status: "active"`, call `update_site_oauth` again with `{}` to add it to `redirect_uris`. Detaching a custom domain removes it automatically.
5. `get_site_oauth` reads the current configuration, and `delete_site_oauth` deletes the OAuth client, revokes every member's existing grant to it, and removes its origins from dynamic CORS.
6. For multi client partner portals on a branded domain, a partner's `app_origin` (set via `update_partner`) routes outbound invitations, billing return links, and OAuth connect popup `postMessage` targets to the partner's domain.

## Project layout

Keep the source under `sites/<reference>/` and build into `.scratch/sites/<reference>/` (see **Deploying** in `sites.md`):

```text
sites/<reference>/
  index.html
  vite.config.ts
  package.json
  src/
    lib/vibetasking/
      auth.ts
      api.ts
      stream.ts
      surfaces.ts
    App.tsx
    main.tsx
```

Ship only public configuration from `update_site_oauth` in browser environment variables:

```text
VITE_VIBETASKING_API_URL=https://api.vibetasking.com
VITE_VIBETASKING_CLIENT_ID=<client_id from update_site_oauth>
VITE_VIBETASKING_AUTHORIZE_URL=<authorization_endpoint from update_site_oauth>
VITE_VIBETASKING_TOKEN_URL=<token_endpoint from update_site_oauth>
VITE_VIBETASKING_CALLBACK_PATH=/auth/callback
```

Because `redirect_uris` are registered on the site's deployed HTTPS hostnames, deploy the site (`deploy_site`) before testing the OAuth sign in redirect in a browser.

## Starter module: OAuth 2.1 PKCE auth

Save as `src/lib/vibetasking/auth.ts`. It runs standard Authorization Code flow with PKCE (`S256`) directly in the browser, stores the pending verifier in `sessionStorage`, exchanges the authorization code at `token_endpoint`, and rotates expired tokens automatically with the refresh token:

```ts
const STORAGE_KEY = "vt_oauth_session";
const VERIFIER_KEY = "vt_oauth_verifier";
const STATE_KEY = "vt_oauth_state";

export interface OAuthConfig {
  clientId: string;
  authorizeUrl: string;
  tokenUrl: string;
  callbackPath: string;
}

interface StoredSession {
  accessToken: string;
  refreshToken: string | null;
  expiresAt: number;
}

function base64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function sha256Base64Url(input: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(input));
  return base64Url(new Uint8Array(digest));
}

function randomVerifier(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return base64Url(bytes);
}

function redirectUri(config: OAuthConfig): string {
  return `${window.location.origin}${config.callbackPath}`;
}

export function loadSession(): StoredSession | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as StoredSession) : null;
  } catch {
    return null;
  }
}

export function clearSession(): void {
  localStorage.removeItem(STORAGE_KEY);
}

export async function startSignIn(config: OAuthConfig): Promise<void> {
  const verifier = randomVerifier();
  const state = randomVerifier();
  const challenge = await sha256Base64Url(verifier);
  sessionStorage.setItem(VERIFIER_KEY, verifier);
  sessionStorage.setItem(STATE_KEY, state);

  const url = new URL(config.authorizeUrl);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("client_id", config.clientId);
  url.searchParams.set("redirect_uri", redirectUri(config));
  url.searchParams.set("scope", "openid profile email offline_access");
  url.searchParams.set("code_challenge", challenge);
  url.searchParams.set("code_challenge_method", "S256");
  url.searchParams.set("state", state);
  window.location.assign(url.toString());
}

export async function completeSignIn(config: OAuthConfig, search = window.location.search): Promise<StoredSession> {
  const params = new URLSearchParams(search);
  const error = params.get("error");
  if (error) {
    throw new Error(params.get("error_description") || error);
  }
  const code = params.get("code");
  const state = params.get("state");
  const expectedState = sessionStorage.getItem(STATE_KEY);
  const verifier = sessionStorage.getItem(VERIFIER_KEY);
  sessionStorage.removeItem(STATE_KEY);
  sessionStorage.removeItem(VERIFIER_KEY);

  if (!code || !verifier || !state || state !== expectedState) {
    throw new Error("Sign in state did not match. Start signing in again.");
  }

  const body = new URLSearchParams({
    grant_type: "authorization_code",
    client_id: config.clientId,
    code,
    redirect_uri: redirectUri(config),
    code_verifier: verifier,
  });
  const response = await fetch(config.tokenUrl, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });
  if (!response.ok) {
    throw new Error(`Token exchange failed with status ${response.status}.`);
  }
  const json = (await response.json()) as {
    access_token: string;
    refresh_token?: string;
    expires_in?: number;
  };
  const session: StoredSession = {
    accessToken: json.access_token,
    refreshToken: json.refresh_token ?? null,
    expiresAt: Date.now() + (json.expires_in ?? 3600) * 1000,
  };
  localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
  return session;
}

let refreshInFlight: Promise<string | null> | null = null;

export async function getAccessToken(config: OAuthConfig): Promise<string | null> {
  const current = loadSession();
  if (!current) {
    return null;
  }
  if (current.expiresAt - Date.now() > 60_000) {
    return current.accessToken;
  }
  if (!current.refreshToken) {
    clearSession();
    return null;
  }
  if (refreshInFlight) {
    return refreshInFlight;
  }

  refreshInFlight = (async () => {
    const body = new URLSearchParams({
      grant_type: "refresh_token",
      client_id: config.clientId,
      refresh_token: current.refreshToken!,
    });
    const response = await fetch(config.tokenUrl, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body,
    });
    if (!response.ok) {
      clearSession();
      return null;
    }
    const json = (await response.json()) as {
      access_token: string;
      refresh_token?: string;
      expires_in?: number;
    };
    const refreshed: StoredSession = {
      accessToken: json.access_token,
      refreshToken: json.refresh_token ?? current.refreshToken,
      expiresAt: Date.now() + (json.expires_in ?? 3600) * 1000,
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(refreshed));
    return refreshed.accessToken;
  })().finally(() => {
    refreshInFlight = null;
  });

  return refreshInFlight;
}
```

## Starter module: typed `/v1` client

Save as `src/lib/vibetasking/api.ts`. It authenticates every request with the member's OAuth 2.1 access token (`Authorization: Bearer <token>`), sends `Idempotency-Key` on `POST` calls, supports `If-Match` concurrency checks, and parses structured `/v1` errors:

```ts
export interface InvalidField {
  param: string;
  message: string;
}

export interface ApiErrorBody {
  code: string;
  message: string;
  status: number;
  param?: string | null;
  errors?: InvalidField[] | null;
  details?: Record<string, unknown> | null;
  request_id?: string | null;
}

export class VibeTaskingApiError extends Error {
  readonly code: string;
  readonly status: number;
  readonly param?: string | null;
  readonly errors?: InvalidField[] | null;
  readonly details?: Record<string, unknown> | null;
  readonly requestId?: string | null;
  readonly retryAfter?: number | null;

  constructor(body: ApiErrorBody, retryAfter?: number | null) {
    super(body.message);
    this.name = "VibeTaskingApiError";
    this.code = body.code;
    this.status = body.status;
    this.param = body.param;
    this.errors = body.errors;
    this.details = body.details;
    this.requestId = body.request_id;
    this.retryAfter = retryAfter ?? null;
  }
}

export interface RequestOptions {
  method?: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
  query?: Record<string, string | number | boolean | null | undefined>;
  body?: unknown;
  ifMatch?: string;
  idempotencyKey?: string;
  signal?: AbortSignal;
}

export interface ApiResponse<T> {
  data: T;
  etag: string | null;
  requestId: string | null;
  rateLimit: string | null;
  replayed: boolean;
}

export class VibeTaskingClient {
  constructor(
    private readonly baseUrl: string,
    private readonly getToken: () => Promise<string | null>,
  ) {}

  async request<T>(path: string, options: RequestOptions = {}): Promise<ApiResponse<T>> {
    const token = await this.getToken();
    if (!token) {
      throw new VibeTaskingApiError({
        code: "UNAUTHENTICATED",
        message: "Sign in to continue.",
        status: 401,
      });
    }

    const url = new URL(path.startsWith("/") ? path : `/${path}`, this.baseUrl);
    if (options.query) {
      for (const [key, value] of Object.entries(options.query)) {
        if (value !== undefined && value !== null) {
          url.searchParams.set(key, String(value));
        }
      }
    }

    const method = options.method ?? "GET";
    const headers = new Headers({
      Authorization: `Bearer ${token}`,
      Accept: "application/json",
    });

    if (options.body !== undefined && !(options.body instanceof FormData)) {
      headers.set("Content-Type", "application/json");
    }
    if (options.ifMatch) {
      headers.set("If-Match", options.ifMatch);
    }
    if (options.idempotencyKey) {
      headers.set("Idempotency-Key", options.idempotencyKey);
    } else if (method === "POST") {
      headers.set("Idempotency-Key", crypto.randomUUID());
    }

    const response = await fetch(url.toString(), {
      method,
      headers,
      body:
        options.body === undefined
          ? undefined
          : options.body instanceof FormData
            ? options.body
            : JSON.stringify(options.body),
      signal: options.signal,
    });

    if (!response.ok) {
      const retryHeader = response.headers.get("Retry-After");
      const retryAfter = retryHeader ? Number(retryHeader) : null;
      let parsed: ApiErrorBody = {
        code: "INTERNAL_ERROR",
        message: `Request failed with status ${response.status}.`,
        status: response.status,
        request_id: response.headers.get("Request-Id"),
      };
      try {
        const json = (await response.json()) as { error?: ApiErrorBody };
        if (json.error) {
          parsed = json.error;
        }
      } catch {
        // Keep fallback error body when the response is not JSON.
      }
      throw new VibeTaskingApiError(parsed, Number.isFinite(retryAfter) ? retryAfter : null);
    }

    const data = response.status === 204 ? (undefined as T) : ((await response.json()) as T);
    return {
      data,
      etag: response.headers.get("ETag"),
      requestId: response.headers.get("Request-Id"),
      rateLimit: response.headers.get("RateLimit"),
      replayed: response.headers.get("Idempotent-Replayed") === "true",
    };
  }
}
```

Call `GET /v1/me` after sign in to learn the signed in person's `profile_id`, `name`, `email`, pinned `workspace_id`, and the membership in `workspaces`.

## Starter module: direct browser SSE run streaming

Save as `src/lib/vibetasking/stream.ts`. VibeTasking's internal Realtime topics refuse OAuth tokens: follow live runs through `/v1/runs/{id}/stream-url` with `fetch` and `ReadableStream`, passing `Last-Event-ID` on reconnect, and refresh list views through `/v1/runs` or `/v1/activities`:

```ts
import type { VibeTaskingClient } from "./api";

export interface RunStreamUrl {
  object: "run_stream_url";
  run_id: string;
  url: string | null;
  token: string | null;
  expires_at: number | null;
}

export interface StreamEvent {
  type:
    | "part_start"
    | "part_delta"
    | "part_end"
    | "function_tool_call"
    | "function_tool_result"
    | "final_result"
    | "reset"
    | "error";
  timestamp?: string;
  [key: string]: unknown;
}

export interface LiveRunState {
  text: string;
  thinking: string;
  activeTools: Record<string, { name: string; args?: unknown; done: boolean }>;
  resetCount: number;
}

export function initialLiveRunState(): LiveRunState {
  return { text: "", thinking: "", activeTools: {}, resetCount: 0 };
}

export function reduceLiveRunEvent(state: LiveRunState, event: StreamEvent): LiveRunState {
  if (event.type === "reset") {
    return { ...initialLiveRunState(), resetCount: state.resetCount + 1 };
  }
  if (event.type === "part_delta") {
    const delta = typeof event.content === "string" ? event.content : "";
    if (event.part_kind === "thinking") {
      return { ...state, thinking: state.thinking + delta };
    }
    if (event.part_kind === "text") {
      return { ...state, text: state.text + delta };
    }
  }
  if (event.type === "function_tool_call") {
    const id = String(event.tool_call_id ?? event.tool_name ?? "tool");
    return {
      ...state,
      activeTools: {
        ...state.activeTools,
        [id]: { name: String(event.tool_name ?? "tool"), args: event.args, done: false },
      },
    };
  }
  if (event.type === "function_tool_result") {
    const id = String(event.tool_call_id ?? event.tool_name ?? "tool");
    const existing = state.activeTools[id] ?? { name: String(event.tool_name ?? "tool") };
    return {
      ...state,
      activeTools: {
        ...state.activeTools,
        [id]: { ...existing, done: true },
      },
    };
  }
  return state;
}

export async function followRunStream(
  client: VibeTaskingClient,
  runId: string,
  onEvent: (event: StreamEvent) => void,
  signal: AbortSignal,
): Promise<void> {
  let lastEventId: string | null = null;

  while (!signal.aborted) {
    const { data: creds } = await client.request<RunStreamUrl>(`/v1/runs/${runId}/stream-url`, { signal });
    if (!creds.url || !creds.token) {
      return;
    }

    const headers: Record<string, string> = {
      Authorization: `Bearer ${creds.token}`,
      Accept: "text/event-stream",
    };
    if (lastEventId) {
      headers["Last-Event-ID"] = lastEventId;
    }

    const response = await fetch(creds.url, { headers, signal });
    if (!response.ok || !response.body) {
      if (response.status === 401 || response.status === 410) {
        continue;
      }
      throw new Error(`Stream connection failed with status ${response.status}.`);
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";

    while (!signal.aborted) {
      const { value, done } = await reader.read();
      if (done) {
        break;
      }
      buffer += decoder.decode(value, { stream: true });
      let boundary = buffer.indexOf("\n\n");
      while (boundary !== -1) {
        const frame = buffer.slice(0, boundary);
        buffer = buffer.slice(boundary + 2);
        boundary = buffer.indexOf("\n\n");

        const dataLines: string[] = [];
        for (const line of frame.split("\n")) {
          if (line.startsWith(":")) {
            continue;
          }
          if (line.startsWith("id:")) {
            lastEventId = line.slice(3).trim();
          } else if (line.startsWith("data:")) {
            dataLines.push(line.slice(5).trimStart());
          }
        }
        if (dataLines.length > 0) {
          const parsed = JSON.parse(dataLines.join("\n")) as StreamEvent;
          onEvent(parsed);
        }
      }
    }
  }
}
```

## Starter module: previews, voice calls, and speech

Save as `src/lib/vibetasking/surfaces.ts` to cover interactive UI capabilities exposed on `/v1`:

```ts
import type { VibeTaskingClient } from "./api";

export async function openPreviewGrant(client: VibeTaskingClient, previewId: string, next = "/") {
  const { data } = await client.request<{ object: "preview_grant"; location: string }>(
    `/v1/previews/${previewId}/grant`,
    { method: "POST", query: { next } },
  );
  return data;
}

export async function startRunVoiceCall(
  client: VibeTaskingClient,
  runId: string,
  body: { sdp?: string | null; channel_id?: string | null } = {},
) {
  const { data } = await client.request<{
    object: "run_call";
    run_id: string;
    call_id: string;
    provider: string;
    sdp: string;
  }>(`/v1/runs/${runId}/call`, { method: "POST", body });
  return data;
}

export async function stopRunVoiceCall(client: VibeTaskingClient, runId: string) {
  await client.request<void>(`/v1/runs/${runId}/call`, { method: "DELETE" });
}

export async function createDictationSession(
  client: VibeTaskingClient,
  workspaceId?: string,
  language?: string,
) {
  const { data } = await client.request<{
    object: "stt_session";
    value: string | null;
    expires_at: number | null;
    expires_in: number;
    url: string;
  }>("/v1/stt/sessions", {
    method: "POST",
    body: { workspace_id: workspaceId, language },
  });
  return data;
}

export async function transcribeMessageAttachment(
  client: VibeTaskingClient,
  messageId: string,
  attachment: string,
) {
  const { data } = await client.request<{
    object: "message_transcript";
    message_id: string;
    attachment: string;
    transcript: string;
    cached: boolean;
  }>(`/v1/messages/${messageId}/transcript`, {
    method: "POST",
    body: { attachment },
  });
  return data;
}

export async function fetchMessageSpeech(
  baseUrl: string,
  accessToken: string,
  messageId: string,
): Promise<Blob> {
  const response = await fetch(new URL(`/v1/messages/${messageId}/speech`, baseUrl).toString(), {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Idempotency-Key": crypto.randomUUID(),
    },
  });
  if (!response.ok) {
    throw new Error(`Speech synthesis failed with status ${response.status}.`);
  }
  return response.blob();
}
```