// A headless GM client: a browser (Playwright) that joins the Foundry world as the AI GM's user and
// runs page-api.js inside it. Foundry has no server-side REST API, so this is how the MCP server
// reads and writes the world without anyone's browser being open.
import { readFile } from "node:fs/promises";

const PAGE_API = new URL("./page-api.js", import.meta.url);

export class FoundryClient {
  constructor(cfg, { log = () => {} } = {}) {
    this.cfg = cfg;
    this.log = log;
    this.browser = null;
    this.page = null;
    this.queue = Promise.resolve();
  }

  // Calls run one at a time, so a reconnect is never started twice.
  call(op, args = {}) {
    const run = this.queue.then(() => this.#call(op, args));
    this.queue = run.catch(() => {});
    return run;
  }

  async #call(op, args, retried = false) {
    await this.#ensure();
    try {
      return await this.page.evaluate(([o, a]) => {
        if (!globalThis.__aigm?.[o]) throw new Error(`Unknown operation ${o}`);
        return globalThis.__aigm[o](a);
      }, [op, args]);
    } catch (e) {
      const lost = /Target (page, context or browser )?(has been )?closed|Execution context was destroyed|__aigm|not ready|navigat/i.test(e.message);
      if (lost && !retried) {
        this.log(`Foundry page lost (${e.message.split("\n")[0]}); rejoining`);
        await this.close();
        return this.#call(op, args, true);
      }
      throw new Error(cleanError(e.message));
    }
  }

  async #ensure() {
    if (this.page && !this.page.isClosed()) {
      const ok = await this.page.evaluate(() => !!(globalThis.game?.ready && globalThis.__aigm)).catch(() => false);
      if (ok) return;
      await this.close();
    }
    await this.#join();
  }

  async #launch() {
    const { chromium } = await import("playwright-core");
    const opts = { headless: this.cfg.headless };
    if (this.cfg.browserPath) opts.executablePath = this.cfg.browserPath;
    else if (this.cfg.browserChannel) opts.channel = this.cfg.browserChannel;
    try {
      return await chromium.launch(opts);
    } catch (e) {
      if (opts.executablePath || opts.channel) throw e;
      // No Playwright browser downloaded: fall back to an installed Google Chrome.
      this.log("Playwright's Chromium is not installed; trying Google Chrome");
      return chromium.launch({ ...opts, channel: "chrome" }).catch(() => {
        throw new Error("No browser found. Run `npx playwright-core install chromium` in foundry-mcp, or set FOUNDRY_BROWSER_CHANNEL=chrome.");
      });
    }
  }

  async #join() {
    const { url, user, password } = this.cfg;
    if (!url || !user) throw new Error("FOUNDRY_URL and FOUNDRY_USER must be set");
    this.browser ??= await this.#launch();
    const context = await this.browser.newContext({ viewport: { width: 1280, height: 800 } });
    if (this.cfg.noCanvas) {
      // Foundry's own "Disable Game Canvas" client setting: no WebGL work in the headless client.
      await context.addInitScript(() => { try { localStorage.setItem("core.noCanvas", "true"); } catch {} });
    }
    try {
      this.page = await this.#joinPage(context);
    } catch (e) {
      await context.close().catch(() => {});
      throw e;
    }
    this.log("Joined; GM client ready");
  }

  async #joinPage(context) {
    const { url, user, password } = this.cfg;
    const page = await context.newPage();
    page.setDefaultTimeout(this.cfg.timeoutMs);
    this.log(`Joining ${url} as ${user}`);
    await page.goto(`${url}/join`, { waitUntil: "domcontentloaded" });
    const path = new URL(page.url()).pathname;
    if (/\/(setup|auth|license)$/.test(path)) throw new Error(`No world is running at ${url} (Foundry shows its ${path.split("/").pop()} screen). Launch the world first.`);
    if (/\/game$/.test(path)) {
      // Already joined (a remembered session).
    } else {
      const select = page.locator('select[name="userid"]');
      await select.waitFor({ timeout: this.cfg.timeoutMs });
      const options = await select.locator("option").evaluateAll((os) => os.map((o) => ({ v: o.value, t: o.textContent.trim(), d: o.disabled })));
      const opt = options.find((o) => o.t === user) ?? options.find((o) => o.t.toLowerCase() === user.toLowerCase());
      if (!opt) throw new Error(`User "${user}" is not in this world. Users: ${options.filter((o) => o.v).map((o) => o.t).join(", ")}`);
      if (opt.d) throw new Error(`User "${user}" is already logged in somewhere else. Give the AI GM its own Foundry user.`);
      await select.selectOption(opt.v);
      await page.locator('input[name="password"]').fill(password ?? "");
      await Promise.all([
        page.waitForURL(/\/game(\?|$)/, { timeout: this.cfg.timeoutMs }).catch(() => null),
        page.locator('button[name="join"]').click(),
      ]);
      if (!/\/game$/.test(new URL(page.url()).pathname)) {
        const note = await page.locator("#notifications .notification.error, .notification.error").first().textContent({ timeout: 2000 }).catch(() => null);
        throw new Error(`Could not join as ${user}: ${note?.trim() || "wrong password or the join was refused"}`);
      }
    }
    await page.waitForFunction(() => globalThis.game?.ready === true, null, { timeout: this.cfg.readyTimeoutMs });
    const isGM = await page.evaluate(() => game.user.isGM);
    if (!isGM) throw new Error(`${user} is not a Gamemaster or Assistant GM in Foundry; the AI GM needs one of those roles.`);
    await page.evaluate(`${await readFile(PAGE_API, "utf8")}\ninstallAiGm();`);
    page.on("framenavigated", (f) => { if (f === page.mainFrame()) this.log("Foundry page navigated (world reloaded?)"); });
    return page;
  }

  async close() {
    const ctx = this.page?.context();
    this.page = null;
    await ctx?.close().catch(() => {});
  }

  async shutdown() {
    await this.close();
    await this.browser?.close().catch(() => {});
    this.browser = null;
  }
}

function cleanError(msg) {
  return msg.replace(/^page\.evaluate: /, "").replace(/^(Error: )+/, "").split(/\nCall log:|\n    at /)[0].replace(/\u001b\[\d+m/g, "").trim();
}
