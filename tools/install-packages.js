// Installs Foundry packages by package id from the setup screen (http://localhost:30000/setup), through
// a browser tool's script call. Evaluate this file's text once on the setup screen, then call
//   await dtInstall(["lib-wrapper", "socketlib", "pf2e-toolbelt", "xdy-pf2e-workbench", "item-piles"])
//   await dtInstall(["pf2e"], {type: "system"})
// Every package is checked before anything installs. An id Foundry does not list, a protected (paid)
// package this license does not own, and one already installed are skipped with a line saying why; a
// package whose required library is skipped is skipped too. Required libraries (from each manifest)
// install before the packages that need them. A call works for at most `budget` seconds (default 35,
// under the browser tool's 45-second limit) and returns {installed, skipped, failed, left, running};
// call it again with the same list until `left` is empty and nothing is `running`. An install still
// going when the budget runs out carries on in Foundry and is picked up by the next call.
// dryRun: true returns the plan (install order and skips) and installs nothing.
(() => {
  const state = globalThis.dtInstall?.state ?? { checks: new Map(), done: new Map(), pending: null };
  const sleep = (ms) => new Promise((r) => setTimeout(r, Math.max(0, ms)));
  class OutOfTime extends Error {}

  async function plan(ids, type, deadline) {
    const lists = { module: await game.getPackages({ type: "module" }), system: await game.getPackages({ type: "system" }) };
    const owned = new Set([...(game.packageCache.module.owned ?? []), ...(game.packageCache.system.owned ?? [])]);
    const installed = (t, id) => (t === "system" ? game.systems : game.modules)?.get(id) ?? null;
    const order = [], skipped = [], ok = new Map();
    const visit = async (t, id, neededBy) => {
      const key = `${t}:${id}`;
      if (ok.has(key)) return ok.get(key);
      ok.set(key, false);
      const why = neededBy ? ` (needed by ${neededBy})` : "";
      const have = installed(t, id);
      if (have) {
        if (!neededBy) skipped.push(`${id}: already installed, version ${have.version}`);
        ok.set(key, true);
        return true;
      }
      const pkg = lists[t].get(id);
      if (!pkg) { skipped.push(`${id}: not in Foundry's ${t} list${why}`); return false; }
      if (pkg.protected && !owned.has(id)) { skipped.push(`${id} (${pkg.title}): protected, a paid package this license does not own${why}`); return false; }
      if (!state.checks.has(key)) {
        if (Date.now() > deadline) throw new OutOfTime();
        state.checks.set(key, await game.checkPackage({ type: t, id, manifest: pkg.manifest }).catch((e) => ({ error: e.message })));
      }
      const check = state.checks.get(key);
      for (const r of check?.remote?.relationships?.requires ?? []) {
        if (!(await visit(r.type ?? "module", r.id, id))) { skipped.push(`${id}: its required ${r.id} cannot be installed${why}`); return false; }
      }
      order.push({ type: t, id, title: pkg.title, version: check?.remote?.version ?? pkg.version, manifest: pkg.manifest });
      ok.set(key, true);
      return true;
    };
    for (const id of ids) await visit(type, id, null);
    return { order, skipped };
  }

  async function dtInstall(ids, { type = "module", budget = 35, dryRun = false } = {}) {
    if (game.constructor.name !== "Setup") throw new Error("dtInstall runs on the setup screen (http://localhost:30000/setup)");
    const deadline = Date.now() + budget * 1000;
    const report = (extra) => ({
      installed: [...state.done].filter(([, v]) => v === "installed").map(([k]) => k.split(":")[1]),
      failed: [...state.done].filter(([, v]) => v !== "installed").map(([k, v]) => `${k.split(":")[1]}: ${v}`),
      ...extra,
    });
    if (state.pending) {
      await Promise.race([state.pending.promise, sleep(deadline - Date.now())]);
      if (!state.done.has(state.pending.key)) return report({ running: state.pending.id, then: "call dtInstall again with the same list" });
      state.pending = null;
    }
    let p;
    try { p = await plan([ids].flat(), type, deadline); }
    catch (e) {
      if (e instanceof OutOfTime) return report({ planning: true, then: "call dtInstall again with the same list" });
      throw e;
    }
    const todo = p.order.filter((x) => !state.done.has(`${x.type}:${x.id}`));
    if (dryRun) return { order: todo.map((x) => `${x.type} ${x.id} ${x.version} (${x.title})`), skipped: p.skipped };
    for (const x of todo) {
      if (Date.now() > deadline - 2000) break;
      const key = `${x.type}:${x.id}`;
      const promise = game.installPackage({ type: x.type, id: x.id, manifest: x.manifest, notify: false, dependencies: false })
        .then(() => state.done.set(key, "installed"))
        .catch((e) => state.done.set(key, `failed: ${String(e.message).split("\n")[0]}`));
      state.pending = { key, id: x.id, promise };
      await Promise.race([promise, sleep(deadline - Date.now())]);
      if (!state.done.has(key)) return report({ skipped: p.skipped, running: x.id, left: todo.filter((y) => !state.done.has(`${y.type}:${y.id}`)).map((y) => y.id), then: "call dtInstall again with the same list" });
      state.pending = null;
    }
    const left = todo.filter((y) => !state.done.has(`${y.type}:${y.id}`)).map((y) => y.id);
    return report({ skipped: p.skipped, left, ...(left.length ? { then: "call dtInstall again with the same list" } : {}) });
  }

  dtInstall.state = state;
  globalThis.dtInstall = dtInstall;
  return "dtInstall ready";
})();
