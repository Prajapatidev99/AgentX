/**
 * AgentX Hosted AI Proxy (Cloudflare Worker)
 *
 * Holds NVIDIA_API_KEY exclusively as a Cloudflare secret (`npx wrangler secret put NVIDIA_API_KEY`).
 * Enforces:
 *   - Strict model allowlist
 *   - Safe max_tokens / message-count / body-size caps
 *   - Per-IP sliding-window rate limiting (optional KV backing + in-isolate fallback)
 *   - Non-streaming OpenAI-compatible `/v1/models` and `/v1/chat/completions`
 */

const UPSTREAM_BASE = "https://integrate.api.nvidia.com/v1";

const DEFAULT_ALLOWED_MODELS = [
  "nvidia/nemotron-3.5-lightning-30b-a3b",
  "nvidia/nemotron-3.5-super-vl-120b-a12b",
  "qwen/qwen2.5-72b-instruct",
];

const MAX_BODY_BYTES = 4 * 1024 * 1024; // 4 MB (allows base64 Vision screenshots safely)
const MAX_TOKENS_CAP = 2048;
const MAX_MESSAGES = 24;
const DEFAULT_RPM_LIMIT = 30; // Requests per IP per rolling 10-minute window

// Per-isolate fallback counter when KV is not bound
const memoryBuckets = new Map();

function jsonResponse(payload, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Headers": "Content-Type, Authorization",
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      ...extraHeaders,
    },
  });
}

function getAllowedModels(env) {
  const raw = (env.ALLOWED_MODELS || "").trim();
  if (!raw) return DEFAULT_ALLOWED_MODELS;
  return raw
    .split(",")
    .map((m) => m.trim())
    .filter(Boolean);
}

async function checkRateLimit(request, env) {
  const ip =
    request.headers.get("CF-Connecting-IP") ||
    request.headers.get("X-Forwarded-For")?.split(",")[0]?.trim() ||
    "unknown";
  const limit = Number(env.RATE_LIMIT_PER_WINDOW || DEFAULT_RPM_LIMIT);
  const windowSeconds = 600; // 10-minute window
  const bucket = Math.floor(Date.now() / (windowSeconds * 1000));
  const key = `rl:${ip}:${bucket}`;

  if (env.RATE_LIMIT_KV) {
    const currentRaw = await env.RATE_LIMIT_KV.get(key);
    const current = Number(currentRaw || "0");
    if (current >= limit) {
      return { allowed: false, remaining: 0, limit };
    }
    await env.RATE_LIMIT_KV.put(key, String(current + 1), {
      expirationTtl: windowSeconds + 60,
    });
    return { allowed: true, remaining: limit - (current + 1), limit };
  }

  // Fallback isolate-local counter (best-effort when KV isn't configured)
  const entry = memoryBuckets.get(key) || 0;
  if (entry >= limit) {
    return { allowed: false, remaining: 0, limit };
  }
  memoryBuckets.set(key, entry + 1);
  if (memoryBuckets.size > 2000) {
    const oldestKey = memoryBuckets.keys().next().value;
    if (oldestKey) memoryBuckets.delete(oldestKey);
  }
  return { allowed: true, remaining: limit - (entry + 1), limit };
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, "") || "/";

    if (request.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: {
          "Access-Control-Allow-Origin": "*",
          "Access-Control-Allow-Headers": "Content-Type, Authorization",
          "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
        },
      });
    }

    const allowedModels = getAllowedModels(env);

    if (request.method === "GET" && (path === "/health" || path === "/v1/health")) {
      return jsonResponse({
        status: "ok",
        service: "agentx-ai-proxy",
        configured: Boolean(env.NVIDIA_API_KEY),
        allowed_models: allowedModels,
      });
    }

    if (request.method === "GET" && path === "/v1/models") {
      return jsonResponse({
        object: "list",
        data: allowedModels.map((id) => ({
          id,
          object: "model",
          owned_by: "agentx-proxy",
        })),
      });
    }

    if (request.method === "POST" && path === "/v1/chat/completions") {
      if (!env.NVIDIA_API_KEY) {
        return jsonResponse(
          { error: { message: "Proxy upstream API key is not configured." } },
          503
        );
      }

      const contentLength = Number(request.headers.get("Content-Length") || "0");
      if (contentLength > MAX_BODY_BYTES) {
        return jsonResponse({ error: { message: "Request payload too large." } }, 413);
      }

      const rate = await checkRateLimit(request, env);
      if (!rate.allowed) {
        return jsonResponse(
          { error: { message: "Rate limit reached. Please wait a few minutes or add your own key in Settings." } },
          429,
          { "Retry-After": "120" }
        );
      }

      let payload;
      try {
        const text = await request.text();
        if (text.length > MAX_BODY_BYTES) {
          return jsonResponse({ error: { message: "Request payload too large." } }, 413);
        }
        payload = JSON.parse(text);
      } catch {
        return jsonResponse({ error: { message: "Invalid JSON body." } }, 400);
      }

      const model = typeof payload?.model === "string" ? payload.model.trim() : "";
      if (!allowedModels.includes(model)) {
        return jsonResponse(
          { error: { message: `Model '${model}' is not enabled on this proxy.` } },
          400
        );
      }

      if (!Array.isArray(payload?.messages) || payload.messages.length === 0 || payload.messages.length > MAX_MESSAGES) {
        return jsonResponse(
          { error: { message: `messages must be an array of 1..${MAX_MESSAGES} entries.` } },
          400
        );
      }

      const requestedTokens = Number(payload.max_tokens || 1200);
      const safeBody = {
        model,
        messages: payload.messages,
        temperature: typeof payload.temperature === "number" ? payload.temperature : 0.2,
        max_tokens: Math.min(Math.max(64, requestedTokens), MAX_TOKENS_CAP),
        stream: false,
      };
      if (typeof payload.top_p === "number") safeBody.top_p = payload.top_p;
      if (payload.response_format && typeof payload.response_format === "object") {
        safeBody.response_format = payload.response_format;
      }
      if (payload.chat_template_kwargs && typeof payload.chat_template_kwargs === "object") {
        safeBody.chat_template_kwargs = payload.chat_template_kwargs;
      }

      const upstreamResp = await fetch(`${UPSTREAM_BASE}/chat/completions`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
          Authorization: `Bearer ${env.NVIDIA_API_KEY}`,
        },
        body: JSON.stringify(safeBody),
      });

      const upstreamText = await upstreamResp.text();
      return new Response(upstreamText, {
        status: upstreamResp.status,
        headers: {
          "Content-Type": upstreamResp.headers.get("Content-Type") || "application/json",
          "Access-Control-Allow-Origin": "*",
          "X-RateLimit-Remaining": String(rate.remaining),
        },
      });
    }

    return env.ASSETS ? env.ASSETS.fetch(request) : jsonResponse({ error: { message: "Not found" } }, 404);
  },
};
