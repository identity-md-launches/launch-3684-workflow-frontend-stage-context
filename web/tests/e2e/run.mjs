// Browser validation of the built export (../dist), served under /preview/ by this script.
//   IMD_PLAYWRIGHT=/path/to/playwright/index.mjs node tests/e2e/run.mjs [outDir]
// Reads go to the real public Sepolia RPCs (through HTTPS_PROXY when set). The wallet is a mocked
// EIP-6963 provider: it never signs; eth_sendTransaction returns a fake hash whose receipt the
// script supplies by intercepting the RPC, so no real transaction is ever broadcast.
import { createServer } from "node:http";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { join, extname, resolve } from "node:path";
import { pathToFileURL, fileURLToPath } from "node:url";
import { keccak256, toHex } from "viem";

const pw = process.env.IMD_PLAYWRIGHT ? await import(pathToFileURL(process.env.IMD_PLAYWRIGHT).href) : await import("playwright");
const dist = fileURLToPath(new URL("../../../dist/", import.meta.url));
const out = resolve(process.argv[2] ?? "e2e-out");
await mkdir(out, { recursive: true });
const manifest = JSON.parse(await readFile(join(dist, "imd-deployment.json"), "utf8"));
const CONTRACT = manifest.contracts[0].address;
const OWNER = "0x48E4E74fE1d0c14404cEB57B9fec5b21329C6ec9"; // the deployed owner(), read from chain
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".glb": "model/gltf-binary" };
const server = createServer(async (req, res) => {
  const url = new URL(req.url, "http://x");
  if (!url.pathname.startsWith("/preview/")) { res.writeHead(404); return res.end(); }
  const p = url.pathname.slice("/preview/".length) || "index.html";
  try { const b = await readFile(join(dist, p)); res.writeHead(200, { "content-type": TYPES[extname(p)] ?? "application/octet-stream" }); res.end(b); }
  catch { res.writeHead(404); res.end(); }
}).listen(0, "127.0.0.1");
await new Promise((r) => server.once("listening", r));
const BASE = `http://127.0.0.1:${server.address().port}/preview/`;
const proxy = process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY, bypass: "127.0.0.1,localhost" } : undefined;
const browser = await pw.chromium.launch({ proxy, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
const results = { base: BASE, checks: [], perf: [], picking: null };
const check = (name, passed, detail = "") => { results.checks.push({ name, passed, detail }); console.log(`${passed ? "PASS" : "FAIL"} ${name}${detail ? `: ${detail}` : ""}`); };
const rpc = async (method, params = []) => (await (await fetch(manifest.network.rpcUrls[0], { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) })).json()).result;

function walletInit({ account, chainId }) {
  const listeners = {};
  const w = (window.__wallet = { calls: [], mode: "ok", chainId, account, added: false, n: 0 });
  const emit = (ev, v) => (listeners[ev] ?? []).forEach((f) => f(v));
  const provider = {
    on: (ev, f) => { (listeners[ev] ??= []).push(f); }, removeListener: (ev, f) => { listeners[ev] = (listeners[ev] ?? []).filter((g) => g !== f); },
    async request({ method, params }) {
      w.calls.push({ method, params });
      switch (method) {
        case "eth_requestAccounts": w.authorized = true; return [w.account];
        case "eth_accounts": return w.authorized ? [w.account] : [];
        case "eth_chainId": return w.chainId;
        case "wallet_switchEthereumChain":
          if (w.mode === "reject") throw Object.assign(new Error("User rejected the request."), { code: 4001 });
          if (!w.added && params[0].chainId !== "0x1") throw Object.assign(new Error("Unrecognized chain ID"), { code: 4902 });
          w.chainId = params[0].chainId; emit("chainChanged", w.chainId); return null;
        case "wallet_addEthereumChain": w.added = true; return null;
        case "eth_sendTransaction":
          if (w.mode === "reject") throw Object.assign(new Error("User rejected the request."), { code: 4001 });
          w.n++; return `0x${"ab".repeat(31)}${w.n.toString(16).padStart(2, "0")}`;
        case "wallet_requestPermissions": return [{ parentCapability: "eth_accounts" }];
        case "wallet_getPermissions": return [{ parentCapability: "eth_accounts" }];
        default: throw Object.assign(new Error(`mock wallet: ${method} unsupported`), { code: 4200 });
      }
    },
  };
  const info = { uuid: "6f0e3d1c-0000-4000-8000-000000000001", name: "IMD Test Wallet", icon: "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 28 28'%3E%3Crect width='28' height='28' fill='%23f2c14e'/%3E%3C/svg%3E", rdns: "fun.imd.testwallet" };
  const announce = () => window.dispatchEvent(new CustomEvent("eip6963:announceProvider", { detail: Object.freeze({ info, provider }) }));
  window.addEventListener("eip6963:requestProvider", announce);
  announce();
}

async function fakeReceipts(page, eventSig) {
  const head = await rpc("eth_getBlockByNumber", ["latest", false]);
  const topic0 = keccak256(toHex(eventSig));
  const synth = (it) => {
    const h = it.params?.[0];
    if (it.method === "eth_getTransactionReceipt") return { jsonrpc: "2.0", id: it.id, result: { transactionHash: h, transactionIndex: "0x0", blockHash: head.hash, blockNumber: head.number, from: OWNER.toLowerCase(), to: CONTRACT, cumulativeGasUsed: "0x8000", gasUsed: "0x8000", effectiveGasPrice: "0x1", contractAddress: null, logsBloom: `0x${"0".repeat(512)}`, status: "0x1", type: "0x2",
      logs: [{ address: CONTRACT, topics: [topic0], data: `0x${"0".repeat(64)}`, blockNumber: head.number, blockHash: head.hash, transactionHash: h, transactionIndex: "0x0", logIndex: "0x0", removed: false }] } };
    return { jsonrpc: "2.0", id: it.id, result: { hash: h, blockHash: head.hash, blockNumber: head.number, from: OWNER.toLowerCase(), to: CONTRACT, nonce: "0x0", gas: "0x8000", gasPrice: "0x1", input: "0x", value: "0x0", transactionIndex: "0x0", type: "0x0", v: "0x1b", r: "0x1", s: "0x1", chainId: "0xaa36a7" } };
  };
  const isFake = (it) => ["eth_getTransactionReceipt", "eth_getTransactionByHash"].includes(it.method) && String(it.params?.[0]).startsWith(`0x${"ab".repeat(31)}`);
  for (const u of manifest.network.rpcUrls) {
    await page.route(`${u}**`, async (route) => {
      const body = JSON.parse(route.request().postData() ?? "null");
      const items = Array.isArray(body) ? body : [body];
      if (!items.some(isFake)) return route.continue();
      const res = await Promise.all(items.map((it) => isFake(it) ? synth(it) : route.fetch({ postData: JSON.stringify(it) }).then((r) => r.json())));
      return route.fulfill({ json: Array.isArray(body) ? res : res[0] });
    });
  }
}

const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const watch = (page) => { const errs = []; page.on("console", (m) => m.type() === "error" && errs.push(m.text())); page.on("pageerror", (e) => errs.push(String(e))); page.on("requestfailed", (r) => r.url().startsWith(BASE) && r.failure()?.errorText !== "net::ERR_ABORTED" && errs.push(`failed ${r.url()}`)); return errs; };

try {
  // ---- A. visitor without a wallet, phone width, live chain reads
  {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
    const page = await ctx.newPage(); const errs = watch(page);
    await page.goto(BASE);
    await page.getByText(/of 10,000 ornaments hung/).waitFor();
    await page.getByText(/Sales not open yet|Sales open|Sales closed/).waitFor({ timeout: 30000 });
    check("live read: sale state shown", true, await page.locator(".pill").innerText());
    check("live read: confirmed block shown", await page.getByText(/Confirmed state at block \d+/).isVisible());
    const buy = page.getByRole("button", { name: /^Buy for/ });
    check("buy disabled with reason when disconnected", await buy.isDisabled() && await page.getByText("Connect a wallet to buy.").isVisible());
    check("main action within first screen at 390x844", (await buy.boundingBox()).y + 44 <= 844, JSON.stringify(await buy.boundingBox()));
    check("no horizontal scroll at 390", (await overflow(page)) <= 0);
    await page.waitForFunction(() => !document.querySelector(".scene-msg"), null, { timeout: 60000 });
    await page.screenshot({ path: join(out, "visitor-390.png") });
    await page.setViewportSize({ width: 320, height: 640 });
    await page.waitForTimeout(300);
    check("no horizontal scroll at 320", (await overflow(page)) <= 0);
    await page.screenshot({ path: join(out, "visitor-320.png") });
    // wish text and long values wrap; the find tab lists nothing on an empty tree
    await page.getByRole("button", { name: "Find" }).click();
    await page.getByLabel(/Slot number, owner address/).fill("1234");
    check("search runs on confirmed state", await page.getByText(/\d+ found/).isVisible());
    await page.getByRole("button", { name: "Rules" }).click();
    check("rules show actual unset configuration", await page.getByText("Not launched: the owner can still change every setting.").isVisible());
    check("no console errors or failed local requests (visitor)", errs.length === 0, errs.join(" | "));
    await ctx.close();
  }
  // ---- B-E. mocked wallet as the deployed owner, starting on the wrong chain
  {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    await ctx.addInitScript({ content: `try { (${walletInit.toString()})(${JSON.stringify({ account: OWNER, chainId: "0x1" })}); } catch (e) { console.error("wallet init", e); }` });
    const page = await ctx.newPage(); const errs = watch(page); page.on("console", (m) => m.type() === "error" && console.log("console:", m.text().slice(0, 300)));
    await fakeReceipts(page, "FailureRuleSet(uint8)");
    await page.goto(BASE);
    await page.getByRole("button", { name: "Connect" }).click();
    const row = page.getByRole("button", { name: /IMD Test Wallet/ });
    await row.waitFor({ timeout: 10000 }).catch(() => {});
    check("EIP-6963 wallet listed by its own name", await row.isVisible());
    check("generic 'Injected' row hidden", !(await page.getByText(/Injected/).count()));
    await row.click();
    await page.getByRole("button", { name: "Switch to Sepolia" }).waitFor();
    check("wrong chain shows one Switch control", true);
    check("transactions disabled on wrong chain", await page.getByRole("button", { name: /^Buy for/ }).isDisabled());
    await page.getByRole("button", { name: "Switch to Sepolia" }).click();
    await page.getByRole("button", { name: /Disconnect/ }).waitFor();
    const calls = await page.evaluate(() => window.__wallet.calls.filter((c) => c.method.startsWith("wallet_") && c.method.includes("Chain")));
    check("switch -> 4902 -> wallet_addEthereumChain with network.json params -> switch", calls.map((c) => c.method).join(",") === "wallet_switchEthereumChain,wallet_addEthereumChain,wallet_switchEthereumChain" && JSON.stringify(calls[1].params[0]) === JSON.stringify(manifest.walletAddChain), calls.map((c) => c.method).join(","));
    await page.getByRole("button", { name: "Owner" }).click();
    await page.getByRole("button", { name: "Approve RefundBuyers (0)" }).click();
    await page.getByText("Refund rule saved.").waitFor({ timeout: 60000 });
    check("receipt-reported outcome after owner transaction", await page.getByText(/Confirmed in block \d+/).isVisible());
    await page.getByRole("button", { name: "Dismiss" }).click();
    await page.evaluate(() => (window.__wallet.mode = "reject"));
    await page.getByRole("button", { name: "Approve RefundBuyers (0)" }).click();
    await page.getByText("You rejected the request in your wallet.").waitFor({ timeout: 30000 });
    check("wallet rejection reported", true);
    await page.getByRole("button", { name: "Dismiss" }).click();
    await page.evaluate(() => (window.__wallet.mode = "ok"));
    await page.getByLabel("Judge address").fill(OWNER);
    await page.getByRole("button", { name: "Set judge" }).click();
    await page.getByText(/launch setting is missing or out of range/).waitFor({ timeout: 30000 });
    const sent = await page.evaluate(() => window.__wallet.calls.filter((c) => c.method === "eth_sendTransaction").length);
    check("simulation revert shown before signing (no wallet prompt)", sent === 2, `eth_sendTransaction calls: ${sent} (1 confirmed + 1 rejected; none for the reverting setJudge)`);
    await page.getByRole("button", { name: "Account" }).click();
    check("claim disabled with nothing to claim", await page.getByRole("button", { name: /^Claim/ }).isDisabled());
    check("refund disabled while refunds closed", await page.getByRole("button", { name: "Request refund" }).isDisabled());
    await page.getByRole("button", { name: "Hang" }).click();
    check("buy disabled before launch with reason", await page.getByText(/Sales open when the owner finishes setup/).isVisible());
    await page.screenshot({ path: join(out, "owner-1440.png"), timeout: 90000 }).catch(() => {});
    check("no console errors (wallet flows)", errs.length === 0, errs.join(" | "));
    await ctx.close();
  }
  // ---- F/G. labelled fixtures: performance and picking across LODs
  for (const vp of [{ name: "desktop", width: 1440, height: 900 }, { name: "mobile", width: 390, height: 844 }]) {
    for (const n of [0, 100, 10000]) {
      const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
      const page = await ctx.newPage();
      let bytes = 0; page.on("response", async (r) => { try { if (r.url().startsWith(BASE)) bytes += (await r.body()).length; } catch {} });
      const t0 = Date.now();
      await page.goto(`${BASE}#fixture=${n}`);
      await page.waitForFunction(() => window.__tree && !document.querySelector(".scene-msg"), null, { timeout: 120000 });
      const loadMs = Date.now() - t0;
      check(`fixture ${n} ${vp.name}: labelled`, await page.getByText(`Fixture: ${n.toLocaleString("en-US")} synthetic ornaments, not chain state.`).isVisible());
      const measure = (ms) => page.evaluate(async (ms) => {
        const t = window.__tree; t.controls.autoRotate = true; t.controls.autoRotateSpeed = 6; t.frameTimes.length = 0;
        await new Promise((r) => setTimeout(r, ms));
        const f = [...t.frameTimes].sort((a, b) => a - b); const s = t.stats();
        return { frames: f.length, medianMs: f[Math.floor(f.length / 2)], p95Ms: f[Math.floor(f.length * 0.95)], drawCalls: s.drawCalls, triangles: s.triangles, treeLod: s.lod, jsHeapMB: performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : null, deviceMemoryGB: navigator.deviceMemory ?? null };
      }, ms);
      const orbit = await measure(2500);
      await page.evaluate(() => window.__tree.focusSlot(5000));
      const closeUp = await page.evaluate(async () => { const t = window.__tree; t.frameTimes.length = 0; await new Promise((r) => setTimeout(r, 1500)); const f = [...t.frameTimes].sort((a, b) => a - b); const s = t.stats(); return { medianMs: f[Math.floor(f.length / 2)], p95Ms: f[Math.floor(f.length * 0.95)], drawCalls: s.drawCalls, triangles: s.triangles }; });
      await page.screenshot({ path: join(out, `fixture-${n}-${vp.name}-closeup.png`), timeout: 90000 }).catch(() => {});
      results.perf.push({ viewport: `${vp.width}x${vp.height}`, ornaments: n, loadMs, transferredBytes: bytes, orbit, closeUp });
      console.log(JSON.stringify(results.perf.at(-1)));
      if (n === 10000 && vp.name === "desktop") {
        results.picking = await page.evaluate(() => {
          const t = window.__tree, slots = t.slots.slots; let same = 0, exact = 0, total = 0;
          for (let id = 0; id < 10000; id += 50) {
            const r = slots[id], len = Math.hypot(r[3], r[5]) || 1, ox = r[3] / len, oz = r[5] / len;
            const ray = t.raycaster.ray; ray.origin.set(r[3] + ox * 0.4, r[4], r[5] + oz * 0.4); ray.direction.set(-ox, 0, -oz);
            const a = t.pickRay(ray.clone(), 0), b = t.pickRay(ray.clone(), 1);
            total++; if (a && b && a.slot === b.slot) same++; if (a && a.slot === id) exact++;
          }
          return { sampled: total, sameAcrossLods: same, hitIntendedSlot: exact };
        });
        check("picking stable across ornament LODs", results.picking.sameAcrossLods === results.picking.sampled, JSON.stringify(results.picking));
      }
      await ctx.close();
    }
  }
  // OG image from the live page without overlays
  {
    const ctx = await browser.newContext({ viewport: { width: 1200, height: 630 } });
    const page = await ctx.newPage();
    await page.goto(`${BASE}#fixture=100`);
    await page.waitForFunction(() => window.__tree && !document.querySelector(".scene-msg"), null, { timeout: 120000 });
    await page.addStyleTag({ content: ".panel,.fixture{display:none!important}" });
    await page.evaluate(() => { const t = window.__tree; t.controls.autoRotate = false; t.camera.position.set(0, 6.5, 15.5); t.controls.target.set(0, 5.6, 0); t.controls.update(); });
    await page.waitForTimeout(800);
    await page.screenshot({ path: join(out, "og.png") });
    await ctx.close();
  }
} finally {
  await writeFile(join(out, "results.json"), JSON.stringify(results, null, 2));
  await browser.close(); server.close();
}
const failed = results.checks.filter((c) => !c.passed).length;
console.log(`${results.checks.length - failed}/${results.checks.length} checks passed`);
process.exit(failed ? 1 : 0);
