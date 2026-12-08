# Vertical apps on VibeTasking

A vertical app is a custom or white label frontend hosted on a SITE asset (or your own domain) that signs people in with their VibeTasking account and talks directly to the VibeTasking API from the browser. Use this guide alongside `sites.md` whenever you build a dedicated client portal, an embedded workspace UI, or a branded product surface on top of VibeTasking.

## Architecture

A vertical app combines four browser direct primitives with no intermediate backend proxy required for signed in user actions:

- **Direct `/v1` API calls** from the browser using the person's Supabase Auth session access token in `Authorization: Bearer <access_token>`. The API validates the live session and workspace MFA requirements on every request and exposes `RateLimit`, `RateLimit-Policy`, `Retry-After`, `Request-Id`, `Idempotent-Replayed`, `ETag`, and `Content-Disposition` over CORS.
- **Direct browser SSE streaming** of live run execution (`GET /v1/runs/{id}/stream-url` followed by `fetch` to the returned stream URL with `Authorization: Bearer <stream_token>` and `Last-Event-ID` on reconnect).
- **Live state synchronization** via Supabase Broadcast from Database topics (`rt:{table}:{dimension}:{value}`), which push lightweight id only change notices so the UI refetches changed resources over `/v1`.
- **Custom origin routing** by attaching a custom domain to the SITE asset (`add_site_domain`) and saving that origin on the workspace or partner (`app_origin`).

Dynamic CORS automatically admits every platform site address and every custom domain registered on a SITE asset, workspace, or partner. Use server code in `functions/` with a scoped `api-key` secret only for unauthenticated visitor flows or server side operations that act outside a signed in user session (see **Calling the VibeTasking API from the app** in `sites.md`).

## Origin and branding setup

1. Provision or select a SITE asset and attach the custom hostname with `add_site_domain` (see **Custom domains** in `sites.md`).
2. Save the custom origin as `app_origin` (exact `https://<hostname>` with no trailing path) via `update_workspace` for a single workspace app, or via `update_partner` for a multi client partner portal.
3. Once `app_origin` is set, outbound workspace invitations, Stripe Checkout and billing portal return links, agent share links, ask links, and OAuth connect popup `postMessage` targets resolve to that origin instead of the default app address.
4. For OAuth popups (channels and integrations), open the returned connect URL in a popup window and listen for `message` events from the API origin. Only trusted platform origins and registered `app_origin` values receive OAuth completion messages.

## Project layout

Keep the source under `sites/<reference>/` and build into `.scratch/sites/<reference>/` (see **Deploying** in `sites.md`):

```text
sites/<reference>/
  index.html
  vite.config.ts
  package.json
  src/
    lib/vibetasking/
      api.ts
      stream.ts
      realtime.ts
      surfaces.ts
    App.tsx
    main.tsx
```

Configure `vite.config.ts` so live sandbox previews work on `PREVIEW_HOST`:

```ts
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  server: {
    host: true,
    allowedHosts: process.env.PREVIEW_HOST ? [process.env.PREVIEW_HOST] : [],
  },
});
```

Ship only public configuration in browser environment variables (`VITE_VIBETASKING_API_URL=https://api.vibetasking.com`, `VITE_SUPABASE_URL`, and `VITE_SUPABASE_ANON_KEY`).

## Starter module: typed `/v1` client

Save as `src/lib/vibetasking/api.ts`. It authenticates with the current Supabase session access token, sends `Idempotency-Key` automatically on create calls, supports optimistic concurrency via `If-Match`, and surfaces structured errors including MFA prompts:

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

  get mfaRequired(): boolean {
    return this.status === 403 && this.details?.mfa_required === true;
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
    private readonly getAccessToken: () => Promise<string | null>,
  ) {}

  async request<T>(path: string, options: RequestOptions = {}): Promise<ApiResponse<T>> {
    const token = await this.getAccessToken();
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

When a call throws `VibeTaskingApiError` with `err.mfaRequired === true`, guide the person through Supabase MFA verification (`supabase.auth.mfa.challengeAndVerify`) so their session upgrades to AAL2, then refresh the session token and retry.

## Starter module: direct browser SSE streaming

Save as `src/lib/vibetasking/stream.ts`. Browsers cannot send `Authorization` headers on `EventSource`, so read the Server Sent Events stream with `fetch` and `ReadableStream`. On reconnect, pass `Last-Event-ID` and refresh credentials from `/v1/runs/{id}/stream-url` whenever the token nears `expires_at`:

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

        let dataLines: string[] = [];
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

## Starter module: Broadcast from Database live sync

Save as `src/lib/vibetasking/realtime.ts`. Realtime topics follow `rt:{table}:{dimension}:{value}` (for example `rt:runs:workspace_id:<uuid>`, `rt:messages:run_id:<uuid>`, `rt:inbox:workspace_id:<uuid>`) and emit id only notices `{ type, old: { id }, new: { id } }`. Coalesce rapid bursts and refetch affected records from `/v1`:

```ts
import type { RealtimeChannel, SupabaseClient } from "@supabase/supabase-js";

export interface BroadcastNotice {
  type: "INSERT" | "UPDATE" | "DELETE";
  old?: { id?: string } | null;
  new?: { id?: string } | null;
}

export function subscribeTopic(
  supabase: SupabaseClient,
  topic: string,
  onChangedIds: (ids: string[]) => void,
  debounceMs = 150,
): () => void {
  const pending = new Set<string>();
  let timer: ReturnType<typeof setTimeout> | null = null;

  const flush = () => {
    timer = null;
    if (pending.size === 0) {
      return;
    }
    const batch = Array.from(pending);
    pending.clear();
    onChangedIds(batch);
  };

  const channel: RealtimeChannel = supabase
    .channel(topic, { config: { private: true } })
    .on("broadcast", { event: "*" }, ({ payload }) => {
      const notice = payload as BroadcastNotice;
      const id = notice.new?.id ?? notice.old?.id;
      if (id) {
        pending.add(id);
        if (!timer) {
          timer = setTimeout(flush, debounceMs);
        }
      }
    })
    .subscribe();

  return () => {
    if (timer) {
      clearTimeout(timer);
    }
    void supabase.removeChannel(channel);
  };
}
```

## Starter module: previews, voice, speech, and direct connect flows

Save as `src/lib/vibetasking/surfaces.ts` to cover interactive UI capabilities exposed on `/v1` and `/connect/api`:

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
  options: { sdp?: string; channel_id?: string } = {},
) {
  const { data } = await client.request<Record<string, unknown>>(
    `/v1/runs/${runId}/call`,
    { method: "POST", body: options },
  );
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

export async function connectApiRequest<T>(
  baseUrl: string,
  connectToken: string,
  path: string,
  init: RequestInit = {},
): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set("X-Connect-Token", connectToken);
  if (init.body && !(init.body instanceof FormData)) {
    headers.set("Content-Type", "application/json");
  }
  const response = await fetch(new URL(path, baseUrl).toString(), { ...init, headers });
  if (!response.ok) {
    throw new Error(`Connect request failed with status ${response.status}.`);
  }
  return (await response.json()) as T;
}
```