// Started by vpn_browser.py with a temporary local server and synthetic addresses.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const origin = "https://vps.zhaoyouning.com";
const site = "https://127.0.0.1:" + Number(process.argv[2]);

async function check(browser) {
  const page = await browser.newPage({ ignoreHTTPSErrors: true });
  const errors = [];
  const api = page.context().request;
  const rows = page.locator("[data-a=vpDetail]");
  const capture = async (name) => {
    if (process.env.VPN_TEST_SHOTS)
      await page.screenshot({
        path: path.join(
          process.env.VPN_TEST_SHOTS,
          "vpn-classify-" + name + ".png",
        ),
        animations: "disabled",
      });
  };
  const close = async () => {
    await click("#close");
    await page.locator("#sheet").waitFor({ state: "hidden" });
  };
  const click = (selector) =>
    page
      .locator(selector + ":visible")
      .first()
      .click();
  page.setDefaultTimeout(7000);
  page.on("pageerror", (err) => errors.push(err.message));
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  await page.route("**/*", async (route) => {
    const url = route.request().url();
    if (!url.startsWith(site + "/")) {
      errors.push("Non-local request");
      return route.abort();
    }
    if (!url.includes("/api/vpn/")) return route.continue();
    // The API requires the monitor's exact Origin. Only send to the loopback server.
    const response = await api.post(url, {
      headers: { Origin: origin, "Content-Type": "application/json" },
      data: route.request().postData(),
    });
    return route.fulfill({ response });
  });
  const login = await api.post(site + "/api/login", {
    headers: { Origin: origin },
    data: { token: "local-fixture" },
  });
  assert.equal(login.status(), 200);
  await page.goto(site + "/#vpn");
  await rows.first().waitFor();
  assert.equal(await page.title(), "VPN 访问 · VPS Monitor");
  for (const width of [
    1560, 1280, 1180, 1101, 960, 820, 790, 600, 561, 390, 320,
  ]) {
    await page.setViewportSize({ width, height: 844 });
    const overflow = await page
      .locator(
        "#screen, #topnav, #footnav, .vp-figures, .vp-provinces, .vp-tools, .vp-tools .tabs, .vp-device, .vp-devices, .vp-tr",
      )
      .evaluateAll((elements) =>
        elements.some(
          (el) => el.clientWidth && el.scrollWidth > el.clientWidth + 2,
        ),
      );
    assert.equal(overflow, false, "Overflow at " + width);
    if (width === 390) await capture("mobile");
  }
  assert.equal(await page.locator(".vp-device").count(), 2);
  assert.match(await page.locator(".vp-devices").innerText(), /2 个出口 IP/);
  await click("[data-a=vpDevices]");
  assert.equal(await page.locator(".vp-egress").count(), 3);
  assert.match(
    await page.locator("#content").innerText(),
    /相邻分钟对比 29 次，出口变化 1 次/,
  );
  assert.match(
    await page.locator("#content").innerText(),
    /192\.0\.2\.11 → 192\.0\.2\.54/,
  );
  await click("[data-a=vpFind]");
  assert.equal(await rows.count(), 3);
  assert.equal(await page.inputValue("[data-q=vq]"), "192.0.2.54");
  assert(
    !JSON.stringify(await page.evaluate(() => history.state)).includes(
      "192.0.2.54",
    ),
  );
  await click("[data-a=reset]");
  await click("#footnav [data-v=nodes]");
  await click("#footnav [data-v=vpn]");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator("#vp-tools").evaluate((el) => el.scrollIntoView());
  await capture("mobile-list");
  await click('[data-v="vtab|auth"]');
  assert.equal(await rows.count(), 1);
  assert.match(await rows.first().innerText(), /已认证使用/);
  await page.selectOption("[data-k=vline]", "zz");
  assert.equal(await rows.count(), 0);
  assert.match(
    await page.locator(".vp-table").innerText(),
    /无法判断是否有人通过认证/,
  );
  await page.selectOption("[data-k=vline]", "all");
  await click('[data-v="vtab|alerts"]');
  assert.equal(await rows.count(), 1);
  assert.match(await rows.first().innerText(), /未知异常/);
  await rows.first().click();
  assert.match(await page.locator("#content").innerText(), /15 分钟/);
  await page.locator(".vp-day").first().waitFor();
  await capture("mobile-alert");
  await close();
  await click('[data-v="vtab|probes"]');
  assert.equal(await rows.count(), 6);
  assert.match(await rows.first().innerText(), /疑似探测/);
  await rows.first().click();
  assert.match(await page.locator("#content").innerText(), /20 KiB/);
  await close();
  await click('[data-v="vtab|access"]');
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.locator("#screen").evaluate((el) => (el.scrollTop = 0));
  await capture("desktop");
  await click("[data-a=vpDevices]");
  await capture("devices");
  await close();
  await click("[data-a=vpInfo]");
  assert.match(await page.locator("#content").innerText(), /512 KiB/);
  assert.match(await page.locator("#content").innerText(), /不会自动封禁/);
  await close();
  for (const range of ["1h", "7d", "30d", "24h"]) {
    await click('[data-v="vrange|' + range + '"]');
    await rows.first().waitFor();
    assert.equal(await rows.count(), 50);
  }
  const download = async () => {
    const [file] = await Promise.all([
      page.waitForEvent("download"),
      click("[data-a=vpExport]"),
    ]);
    const text = await fs.readFile(await file.path(), "utf8");
    assert.equal(text.charCodeAt(0), 65279);
    return text.split("\r\n");
  };
  const access = await download();
  assert.equal(access.length, 57);
  assert(!access.join("").includes("198.51.100.44"));
  assert.match(access[1], /Mac mini、MacBook/);
  await click('[data-v="vtab|all"]');
  const raw = await download();
  assert.equal(raw.length, 63);
  assert.match(raw.join(""), /20 KiB/);
  assert.match(raw.join(""), /连接失败/);
  await click('[data-v="vtab|probes"]');
  await rows.first().click();
  await page.check("#vp-known");
  await click("#vp-form button");
  await page.getByText("已保存", { exact: true }).waitFor();
  assert.match(await page.locator("#content").innerText(), /手动标为已知/);
  await close();
  assert.equal(await rows.count(), 5);
  await click('[data-v="vtab|access"]');
  await click('[data-a=vpMove][data-v="1"]');
  assert.equal(await rows.count(), 7);
  await page.selectOption("[data-k=vline]", "tt");
  await page.selectOption("[data-k=vregion]", "浙江");
  await click("[data-a=vpSort]");
  assert.equal(
    await rows.first().locator(".vp-address strong").innerText(),
    "192.0.2.1",
  );
  await page.fill("[data-q=vq]", "192.0.2.54");
  assert.equal(await rows.count(), 1);
  assert(
    !JSON.stringify(await page.evaluate(() => history.state)).includes(
      "192.0.2.54",
    ),
  );
  await rows.first().click();
  await click(".vp-day summary");
  assert.equal(await page.locator(".vp-day").count(), 2);
  assert.match(await page.locator(".vp-day[open]").innerText(), /小时段/);
  await page.fill("#vp-note", '=1+1,"<img>"');
  await page.check("#vp-known");
  await page.locator("#vp-known").blur();
  await page.evaluate(() => refresh(["vpn"]));
  await page.locator(".vp-day[open]").waitFor();
  assert.equal(await page.inputValue("#vp-note"), '=1+1,"<img>"');
  await click("#vp-form button");
  await page.getByText("已保存", { exact: true }).waitFor();
  await click("#close");
  await page.locator("#sheet").waitFor({ state: "hidden" });
  assert.equal(await rows.locator("img").count(), 0);
  const csv = await download();
  assert.equal(csv.length, 2);
  assert(csv[1].includes('"是","\'=1+1,""<img>"""'));
  await page.reload();
  await rows.first().click();
  assert(await page.isChecked("#vp-known"));
  assert.equal(await page.inputValue("#vp-note"), '=1+1,"<img>"');
  assert.deepEqual(errors, []);
  console.log("VPN desktop and mobile checks passed");
}

(async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    await check(browser);
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
