// Settings come from environment variables (see README.md and .env.example).
const bool = (v, d) => (v == null || v === "" ? d : /^(1|true|yes|on)$/i.test(v));
const list = (v) => (v ? v.split(",").map((s) => s.trim()).filter(Boolean) : []);

// The Foundry address without its page: "https://host/game" (a route prefix) stays as it is, while
// "https://host/join", "https://host/game/join" or "https://host/game/game" lose the page part.
export function baseUrl(u) {
  u = u.trim().replace(/[?#].*$/, "").replace(/\/+$/, "");
  if (/\/(join|setup|auth|players|stream)$/.test(u)) return u.replace(/\/[^/]+$/, "");
  if (/\/game\/game$/.test(u)) return u.replace(/\/game$/, "");
  return u;
}

export function loadConfig(env) {
  return {
    url: baseUrl(env.FOUNDRY_URL ?? ""),
    user: env.FOUNDRY_USER ?? "",
    password: env.FOUNDRY_PASSWORD ?? "",
    headless: bool(env.FOUNDRY_HEADLESS, true),
    noCanvas: bool(env.FOUNDRY_NO_CANVAS, true),
    browserChannel: env.FOUNDRY_BROWSER_CHANNEL || null,
    browserPath: env.FOUNDRY_BROWSER_PATH || null,
    timeoutMs: Number(env.FOUNDRY_TIMEOUT_MS ?? 30000),
    readyTimeoutMs: Number(env.FOUNDRY_READY_TIMEOUT_MS ?? 120000),
    pbpFolder: env.FOUNDRY_PBP_FOLDER || null,
    mapDir: env.FOUNDRY_MAP_DIR || null,
    uploadDirs: list(env.FOUNDRY_UPLOAD_DIRS),
    allowScripts: bool(env.FOUNDRY_ALLOW_SCRIPTS, false),
    pollMs: Number(env.FOUNDRY_POLL_MS ?? 4000),
    transport: (env.MCP_TRANSPORT ?? "stdio").toLowerCase(),
    host: env.MCP_HOST ?? "127.0.0.1",
    port: Number(env.MCP_PORT ?? 8765),
    httpPath: env.MCP_PATH ?? "/mcp",
    token: env.MCP_TOKEN ?? "",
  };
}
