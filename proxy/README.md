# AgentX Hosted AI Proxy (Cloudflare Worker)

Allows all AgentX desktop users to use AI out of the box without exposing your `NVIDIA_API_KEY` inside the installer or GitHub repository.

## Protections Included
- Holds `NVIDIA_API_KEY` strictly in Cloudflare Worker secrets (never in code or `.exe` installers).
- Restricts models to `ALLOWED_MODELS` (`nemotron-3.5-lightning`, `nemotron-3.5-super-vl`, `qwen2.5-72b-instruct`).
- Caps `max_tokens` (`<= 2048`), `messages` (`<= 24`), and payload size (`<= 4 MB`).
- Rate-limits requests per IP (`30` per 10-minute window; add `RATE_LIMIT_KV` in `wrangler.toml` for multi-POP persistence).

## Deploy Steps
1. Authenticate Wrangler once:
   ```bash
   npx wrangler login
   ```
2. Save your secret key securely on Cloudflare:
   ```bash
   cd proxy
   npx wrangler secret put NVIDIA_API_KEY
   ```
3. Deploy the Worker:
   ```bash
   npx wrangler deploy
   ```
   Copy your deployed URL (e.g. `https://agentx-ai-proxy.<your-subdomain>.workers.dev`).

4. Point AgentX to your proxy:
   - Either set `DEFAULT_AI_PROXY_URL = "https://agentx-ai-proxy.<your-subdomain>.workers.dev/v1"` in `backend/config.py` before building your release `.exe`, OR
   - In the AgentX Desktop app: open **Settings → Provider Adapter → Hosted AI Proxy** and paste `<worker-url>/v1` as **API Base URL**.

## Local Testing
```bash
cd proxy
npx wrangler dev --port 8787
```
Then check `http://127.0.0.1:8787/health`.
