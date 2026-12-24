import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { existsSync } from "node:fs";

const url = process.env.RELAY_URL || "http://127.0.0.1:3999/";
const executablePath =
  process.env.CHROME_PATH ||
  ["/usr/bin/google-chrome", "/usr/bin/chromium"].find(existsSync);
const browser = await chromium.launch({ executablePath, headless: true });
try {
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", (err) => errors.push(err.message));
  await page.goto(url, { timeout: 120000 });
  await page.waitForSelector(".metric");
  const report = await page.evaluate(() =>
    fetch("report.json").then((r) => r.json()),
  );
  assert.equal(await page.locator(".metric").count(), 4);
  await page.locator('[data-stage="1"]').click();
  assert.ok(await page.locator("dialog").isVisible());
  await page.keyboard.press("Escape");
  await page.locator("#series").selectOption("accuracy");
  await page.setViewportSize({ width: 375, height: 812 });
  for (const name of ["Experiments", "Evaluation", "Playground"]) {
    await page.locator("nav").getByText(name).click();
    await page.getByRole("heading", { name, exact: true }).waitFor();
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
  }
  const sample = report.browser.examples.find((x) => x.correct);
  await page.locator("#question").fill(sample.query);
  await page.getByText("Run model", { exact: true }).click();
  await page.waitForFunction(
    () => !document.querySelector("#question").disabled,
    null,
    { timeout: 180000 },
  );
  console.log(await page.locator(".output").innerText());
  assert.equal(await page.locator("#answer").textContent(), sample.prediction);
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
