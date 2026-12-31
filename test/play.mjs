import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import test from "node:test";
import { chromium } from "playwright";
import { preview } from "vite";

test("Wildy boots directly and the player can drive, switch view, brake and get out", async t => {
    const server = await preview({ preview: { host: "127.0.0.1", port: 0 } });
    t.after(() => server.close());
    const url = "http://127.0.0.1:" + server.httpServer.address().port;
    for (const path of ["/cad", "/cad.html"]) {
        assert.equal((await fetch(url + path)).status, 404);
    }

    const browser = await chromium.launch({
        channel: process.env.PLAYWRIGHT_CHANNEL || (existsSync(chromium.executablePath()) ? "chromium" : "chrome"),
        args: ["--enable-unsafe-webgpu", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"],
    });
    t.after(() => browser.close());
    const page = await browser.newPage({ viewport: { width: 1024, height: 640 } });
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    page.on("response", response => {
        if (response.status() >= 400) errors.push(response.status() + " " + response.url());
    });
    await page.goto(url);
    await page.getByText("Enter Sedan", { exact: false }).waitFor();
    await page.keyboard.press("e");
    await page.locator('.hud[data-view="tps"] .speed').waitFor();
    await page.keyboard.down("w");
    await page.waitForFunction(() => Number(document.querySelector(".speed strong")?.textContent) >= 15);
    t.diagnostic("Chase view at " + await page.locator(".speed").innerText());
    await page.keyboard.up("w");
    await page.keyboard.press("v");
    await page.locator('.hud[data-view="fps"] .speed').waitFor();
    await page.keyboard.down("c");
    await page.waitForFunction(() => Number(document.querySelector(".speed strong")?.textContent) === 0);
    t.diagnostic("Cockpit view at rest");
    await page.keyboard.up("c");
    await page.keyboard.press("e");
    await page.locator(".speed").waitFor({ state: "detached" });
    await page.keyboard.press("1");
    await page.locator(".reticle").waitFor();
    assert.deepEqual(errors, []);
});
