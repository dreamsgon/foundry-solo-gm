#!/usr/bin/env node
// Foundry GM MCP server. Runs over stdio (for Claude Desktop / Claude Code on the GM's computer)
// or over Streamable HTTP with a bearer token (MCP_TRANSPORT=http, e.g. on the Foundry VPS).
import { createServer } from "node:http";
import { timingSafeEqual } from "node:crypto";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { FoundryClient } from "./foundry-client.mjs";
import { registerTools } from "./tools.mjs";
import { loadConfig } from "./config.mjs";

// A .env file next to package.json is read if there is one (values already in the environment win).
try { process.loadEnvFile(new URL("../.env", import.meta.url)); } catch {}
const cfg = loadConfig(process.env);
const log = (m) => process.stderr.write(`[foundry-mcp] ${m}\n`);
const foundry = new FoundryClient(cfg, { log });

const INSTRUCTIONS = `Tools for running a Foundry VTT game as its GM (world at ${cfg.url || "FOUNDRY_URL"}).
Start with foundry_status. For play-by-post: foundry_get_new_posts to read what players wrote since the AI GM last read,
reply with foundry_post (chat) or foundry_write_journal (journal threads), then call foundry_get_new_posts with markRead
(or foundry_mark_read) so the next AI that GMs this world starts from the right place. Use foundry_roll for honest dice.`;

function makeServer() {
  const server = new McpServer({ name: "foundry-gm", version: "0.1.0" }, { instructions: INSTRUCTIONS });
  registerTools(server, foundry, cfg);
  return server;
}

async function main() {
  if (cfg.transport === "http") {
    if (!cfg.token) throw new Error("MCP_TOKEN must be set for MCP_TRANSPORT=http");
    const want = Buffer.from(`Bearer ${cfg.token}`);
    const http = createServer(async (req, res) => {
      if (!req.url.startsWith(cfg.httpPath)) { res.writeHead(404).end(); return; }
      const got = Buffer.from(req.headers.authorization ?? "");
      if (got.length !== want.length || !timingSafeEqual(got, want)) { res.writeHead(401).end("Unauthorized"); return; }
      // Stateless: a fresh MCP server and transport per request, one shared Foundry client.
      const server = makeServer();
      const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
      res.on("close", () => { transport.close(); server.close(); });
      try {
        await server.connect(transport);
        await transport.handleRequest(req, res);
      } catch (e) {
        log(`HTTP error: ${e.message}`);
        if (!res.headersSent) res.writeHead(500).end();
      }
    });
    http.listen(cfg.port, cfg.host, () => log(`Listening on http://${cfg.host}:${cfg.port}${cfg.httpPath}`));
  } else {
    await makeServer().connect(new StdioServerTransport());
    log("Ready on stdio");
  }
}

const stop = async () => { await foundry.shutdown(); process.exit(0); };
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
main().catch((e) => { log(e.message); process.exit(1); });
