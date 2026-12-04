import { chromium } from "playwright";

const target = process.argv[2];
const allowed = new Set([
  "https://vardgivare.skane.se/uppdrag-avtal/lov/informationsmote-och-dialogmote/",
  "https://vardgivare.skane.se/kompetens-utveckling/nyheter/?archive=true",
  "https://www.skane.se/politik-och-demokrati/politik/politiska-organ/primarvardsnamnden/",
  "https://vardgivare.skane.se/kompetens-utveckling/sakkunniggrupper/ako-skane/",
  "https://vardgivare.skane.se/vardriktlinjer/lakemedel/skanelistan-med-bakgrundsmaterial/",
  "https://driftinfo.skane.se/",
]);
if (!allowed.has(target)) throw Error("Källan finns inte i webbläsarkontrollen.");

const browser = await chromium.launch({ headless: true });
try {
  const context = await browser.newContext({ locale: "sv-SE" });
  const page = await context.newPage();
  const response = await page.goto(target, { waitUntil: "domcontentloaded", timeout: 30000 });
  if (!response?.ok()) throw Error(`HTTP ${response?.status() ?? "okänt"}`);
  await page.locator("main, [role=main], body").first().waitFor({ timeout: 15000 });
  // Allow the site's client-side content to replace its initial placeholder.
  await page.waitForTimeout(2500);
  const content = await page.evaluate(() => {
    const main = document.querySelector("main, [role=main]") || document.body;
    const lines = main.innerText.split("\n").map(line => line.trim()).filter(Boolean);
    const links = [...main.querySelectorAll("a[href]")].map(a => ({
      label: a.innerText.trim().replace(/\s+/g, " "), url: a.href
    })).filter(link => link.label && /^https?:/.test(link.url));
    return { lines, links };
  });
  const unique = [...new Map(content.links.map(link => [link.url, link])).values()]
    .sort((a, b) => a.url.localeCompare(b.url));
  if (content.lines.join(" ").length < 200 || !unique.length ||
      /enable javascript|aktivera javascript/i.test(content.lines.slice(0, 5).join(" ")))
    throw Error(`Sidinnehåll saknas: ${content.lines.slice(0, 5).join(" ").slice(0, 200)}`);
  process.stdout.write(["SIDA", ...content.lines, "LÄNKAR", ...unique.map(link => `${link.label} | ${link.url}`)].join("\n") + "\n");
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  await browser.close();
}
