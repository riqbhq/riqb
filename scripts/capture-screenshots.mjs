// Captures the landing-page screenshots through the Chrome DevTools Protocol, with exact device
// emulation at 2x pixel density. Needs Node 22+ (built-in WebSocket) and no npm packages.
//
//   1. Run the app with the frontend on http://127.0.0.1:5174 and let it collect a few minutes of history.
//   2. chrome --headless=new --remote-debugging-port=9333 --user-data-dir=<empty temp folder> about:blank
//   3. node scripts/capture-screenshots.mjs <outDir> 9333
//
// Overview shots wait until the dashboard reports every system operational. See site/README.md for the
// WebP conversion.
import { writeFileSync } from "node:fs";

const [outDir, port] = process.argv.slice(2);
const BASE = "http://127.0.0.1:5174";
const HEALTHY = /جميع الأنظمة تعمل بكفاءة|All systems operational/;
const shots = [
  { name: "overview-ar-desktop", path: "/?lang=ar", w: 1440, h: 1100, dpr: 2, mobile: false, healthy: true },
  { name: "overview-en-desktop", path: "/?lang=en", w: 1440, h: 1100, dpr: 2, mobile: false, healthy: true },
  { name: "overview-ar-mobile", path: "/?lang=ar", w: 390, h: 750, dpr: 2, mobile: true, healthy: true },
  { name: "overview-en-mobile", path: "/?lang=en", w: 390, h: 750, dpr: 2, mobile: true, healthy: true },
  { name: "services-ar", path: "/services?lang=ar", w: 1180, h: 900, dpr: 2, mobile: false },
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const target = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: "PUT" })).json();
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener("open", r, { once: true }));
let id = 0;
const pending = new Map();
ws.addEventListener("message", (e) => {
  const msg = JSON.parse(e.data);
  if (msg.id && pending.has(msg.id)) {
    const { resolve, reject } = pending.get(msg.id);
    pending.delete(msg.id);
    msg.error ? reject(new Error(msg.error.message)) : resolve(msg.result);
  }
});
const send = (method, params = {}) =>
  new Promise((resolve, reject) => {
    const n = ++id;
    pending.set(n, { resolve, reject });
    ws.send(JSON.stringify({ id: n, method, params }));
  });

await send("Page.enable");
for (const s of shots) {
  await send("Emulation.setDeviceMetricsOverride", {
    width: s.w, height: s.h, deviceScaleFactor: s.dpr, mobile: s.mobile,
  });
  await send("Emulation.setTouchEmulationEnabled", { enabled: s.mobile });
  await send("Page.navigate", { url: BASE + s.path });
  await sleep(6000); // first poll, charts and fonts
  for (let i = 0; s.healthy && i < 40; i++) {
    const { result } = await send("Runtime.evaluate", { expression: "document.querySelector('main')?.innerText.slice(0, 600) ?? ''" });
    if (HEALTHY.test(result.value)) break;
    await sleep(5000);
  }
  await send("Runtime.evaluate", { expression: "window.scrollTo(0,0)" });
  await sleep(500);
  const { data } = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: false });
  writeFileSync(`${outDir}/${s.name}.png`, Buffer.from(data, "base64"));
  console.log("saved", s.name);
}
ws.close();
