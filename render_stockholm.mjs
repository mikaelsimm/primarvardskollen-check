import { chromium } from "playwright";
import { createHash } from "node:crypto";

const target = process.argv[2];
const expected = "https://vardgivarguiden.se/avtal/avtalsomrade/lov-vardval-stockholm/vardcentral/";
if (target !== expected) {
  console.error("Bara vårdval vårdcentral i Stockholm stöds av piloten.");
  process.exit(2);
}

const browser = await chromium.launch({ headless: true });
try {
  const context = await browser.newContext({ locale: "sv-SE", acceptDownloads: true });
  const page = await context.newPage();
  const response = await page.goto(target, { waitUntil: "domcontentloaded", timeout: 30000 });
  if (!response?.ok()) throw Error(`Sidan svarade HTTP ${response?.status() ?? "okänt"}`);
  await page.locator("main").waitFor({ timeout: 20000 }).catch(async error => {
    const title = await page.title();
    const excerpt = (await page.locator("body").innerText().catch(() => "")).slice(0, 900);
    throw Error(`Sidan renderades inte: ${error.message.split("\n")[0]}; URL ${page.url()}; titel ${title}; text ${excerpt}`);
  });

  await page.locator('main a[href*="/globalassets/"][href*=".pdf"]').first()
    .waitFor({ timeout: 30000 }).catch(async () => {
      const excerpt = (await page.locator("main").innerText().catch(() => "")).slice(0, 500);
      throw Error(`Dokumentlänkarna laddades inte; sidtext: ${excerpt}`);
    });

  const content = await page.locator("main").evaluate(main => {
    const lines = main.innerText.split("\n").map(line => line.trim()).filter(Boolean);
    const links = [...main.querySelectorAll("a[href]")].map(a => ({
      label: a.innerText.trim().replace(/\s+/g, " "), url: a.href
    })).filter(link => link.label && link.url.startsWith("https://vardgivarguiden.se/"));
    return { lines, links };
  });

  if (!content.lines.some(line => /Förfrågningsunderlag/i.test(line)))
    throw Error("Förfrågningsunderlaget laddades inte i webbläsaren.");

  // Include links and document bytes so that replacing a PDF at the same URL is detected.
  const unique = [...new Map(content.links.map(link => [link.url, link])).values()]
    .sort((a, b) => a.url.localeCompare(b.url));
  const documents = unique.filter(link => /^https:\/\/vardgivarguiden\.se\/globalassets\/avtal\/avtalsomrade\/lov-vardval-stockholm\/vardcentral\/.*\.pdf(?:\?|$)/i.test(link.url));
  if (!documents.length) throw Error(`Inga avtalsbilagor hittades; länkar ${unique.length}; PDF-exempel: ${unique.filter(link => /pdf/i.test(link.url)).slice(0, 8).map(link => link.url).join("; ")}`);
  const hashes = [];
  const failures = [];
  for (const link of documents) {
    try {
      const document = await context.request.get(link.url, { timeout: 20000 });
      if (!document.ok()) throw Error(`HTTP ${document.status()}`);
      const bytes = await document.body();
      if (!bytes.subarray(0, 4).equals(Buffer.from("%PDF"))) throw Error(`Innehållet är inte en PDF (${document.headers()["content-type"] || "okänd typ"}, ${bytes.subarray(0, 100).toString("utf8").replace(/\s+/g, " ")})`);
      hashes.push(`${link.label} | ${link.url} | SHA256 ${createHash("sha256").update(bytes).digest("hex")}`);
    } catch (error) {
      failures.push(`${link.label} | ${link.url}`);
    }
  }
  if (failures.length) console.error(`Bilagor kunde inte kontrolleras (${failures.length}/${documents.length}): ${failures.slice(0, 3).join("; ")}`);

  process.stdout.write(["Vårdcentral", ...content.lines, "LÄNKAR", ...unique.map(link => `${link.label} | ${link.url}`), "BILAGOR", ...hashes, ...(failures.length ? ["BILAGOR EJ VERIFIERADE", ...failures] : [])].join("\n") + "\n");
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  await browser.close();
}
