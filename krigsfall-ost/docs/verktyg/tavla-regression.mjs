import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";

const require = createRequire(import.meta.url);
let chromium;
try {
  ({ chromium } = await import("playwright-core"));
} catch {
  const reserv = process.env.PLAYWRIGHT_CORE || "/tmp/pw/node_modules/playwright-core/index.js";
  ({ chromium } = require(reserv));
}
void pathToFileURL;
import { spawn } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";

const BAS = process.env.TAVLA_URL || "http://127.0.0.1:8765/krigsfall-ost/";
const STORLEKAR = [
  { width: 2560, height: 1440 },
  { width: 1920, height: 1080 },
  { width: 390, height: 844 },
];
const MAL = [
  ["LÄGE", "#lage"],
  ["klocka", "#klocka"],
  ["karta", "#karta-oppna"],
  ["kork", "#tavla"],
  ["konsekvenser", ".konsekvenser"],
  ["vykort", "#vykort-horn"],
  ["arkiv", "#arkiv"],
  ["TV / RADIO", '[data-hog="tv-radio"]'],
  ["tidning", "#tidning-senaste"],
  ["TV", "#tv-spela"],
  ["radio", "#radio-spela"],
];

async function svarar(url) {
  try {
    const res = await fetch(url);
    return res.ok;
  } catch {
    return false;
  }
}

async function sakerstallServer() {
  if (await svarar(BAS)) return null;
  const barn = spawn("python3", ["-m", "http.server", "8765"], {
    cwd: new URL("../../..", import.meta.url).pathname,
    stdio: "ignore",
  });
  for (let i = 0; i < 30; i++) {
    if (await svarar(BAS)) return barn;
    await sleep(200);
  }
  barn.kill();
  throw new Error("Tavlan svarade inte på " + BAS);
}

function synlig(el) {
  const r = el.getBoundingClientRect();
  const stil = getComputedStyle(el);
  return r.width > 0 && r.height > 0 && stil.visibility !== "hidden" && stil.display !== "none";
}

async function granska(page, namn, sel, kravIVy) {
  const el = page.locator(sel).first();
  if (!(await el.count())) throw new Error(namn + " saknas");
  if (!kravIVy) await el.scrollIntoViewIfNeeded();
  const lage = await el.evaluate((node) => {
    const r = node.getBoundingClientRect();
    const x = Math.min(innerWidth - 2, Math.max(2, r.left + r.width / 2));
    const y = Math.min(innerHeight - 2, Math.max(2, r.top + Math.min(r.height / 2, 28)));
    const traff = document.elementFromPoint(x, y);
    return {
      w: r.width,
      h: r.height,
      tackt: !(traff && (node === traff || node.contains(traff))),
      traff: traff ? traff.id || traff.className || traff.tagName : "",
      iVy: r.top >= -1 && r.bottom <= innerHeight + 1 && r.left >= -1 && r.right <= innerWidth + 1,
    };
  });
  if (!(lage.w > 0 && lage.h > 0)) throw new Error(namn + " har ingen storlek");
  if (kravIVy && !lage.iVy) throw new Error(namn + " syns inte i fönstret");
  if (lage.tackt) throw new Error(namn + " är täckt av " + lage.traff);
}

const server = await sakerstallServer();
const browser = await chromium.launch({
  executablePath: process.env.CHROME || "/usr/local/bin/google-chrome",
  headless: true,
  args: ["--no-sandbox"],
});
let fel = 0;
try {
  for (const storlek of STORLEKAR) {
    const page = await browser.newPage({ viewport: storlek });
    await page.goto(BAS + "?v=regression", { waitUntil: "networkidle" });
    await page.waitForSelector("#tavla .lapp");
    const desktop = storlek.width >= 900;
    for (const [namn, sel] of MAL) await granska(page, storlek.width + " " + namn, sel, desktop);
    const lappar = page.locator("#tavla .lapp");
    const antal = await lappar.count();
    if (!antal) throw new Error(storlek.width + " korken saknar lappar");
    for (let i = 0; i < antal; i++) {
      const lapp = lappar.nth(i);
      await lapp.scrollIntoViewIfNeeded();
      const matt = await lapp.evaluate((node) => {
        const r = node.getBoundingClientRect();
        return { w: r.width, h: r.height };
      });
      if (!(matt.w > 0 && matt.h > 0)) throw new Error(storlek.width + " lapp " + i + " är kollapsad");
    }
    const tidning = await page.locator("#tidning-senaste").innerText();
    if (!/1987-01-15/.test(tidning) || /Inga tidningar/.test(tidning)) {
      throw new Error(storlek.width + " tidningshyllan visar inte numret 1987-01-15: " + tidning);
    }
    const tv = await page.locator("#tv-lista").innerText();
    if (!tv.trim() || /Inga inslag/.test(tv)) throw new Error(storlek.width + " TV-hyllan saknar inslag");
    const spela = page.locator("#tv-spela");
    if (await spela.isDisabled()) throw new Error(storlek.width + " Spela senaste är avstängd");
    const radioNu = await page.locator("#radio-nu").innerText();
    if (!/1987-01-14/.test(radioNu) || !/Skånes sydkust/.test(radioNu) || /Inga sändningar/.test(radioNu)) {
      throw new Error(storlek.width + " radiolistan visar inte inslaget 1987-01-14: " + radioNu);
    }
    if (await page.locator("#radio-spela").isDisabled()) throw new Error(storlek.width + " radions Spela senaste är avstängd");
    await page.locator("#karta-oppna").scrollIntoViewIfNeeded();
    const karta = await page.evaluate(() => {
      const img = document.querySelector("#karta-oppna img");
      const yta = document.querySelector("#karta-oppna .karta-yta");
      if (!img || !yta) return { fel: "kartytan saknas" };
      const ir = img.getBoundingClientRect();
      const yr = yta.getBoundingClientRect();
      if (Math.abs(ir.width - yr.width) > 2 || Math.abs(ir.height - yr.height) > 2) {
        return { fel: "overlay och kartbild har olika storlek" };
      }
      const punkter = [...yta.querySelectorAll(".kartnal, .kartbryt")];
      if (!punkter.length) return { fel: "kartan saknar nålar" };
      for (const punkt of punkter) {
        const r = punkt.getBoundingClientRect();
        const x = r.left + r.width / 2;
        const y = r.top + r.height / 2;
        if (x < ir.left - 1 || x > ir.right + 1 || y < ir.top - 1 || y > ir.bottom + 1) {
          return { fel: "en kartpunkt ligger utanför kartbilden" };
        }
      }
      return { fel: "" };
    });
    if (karta.fel) throw new Error(storlek.width + " " + karta.fel);
    await page.locator("#karta-oppna").click();
    await page.waitForSelector("#lasare:not([hidden])");
    await page.click("#lasare-stang");
    await page.locator('[data-oppna="foljesedel-spaningsfilm-op002"]').scrollIntoViewIfNeeded();
    await page.locator('[data-oppna="foljesedel-spaningsfilm-op002"]').click();
    await page.waitForSelector("#lasare:not([hidden]) .underskrift");
    const signatur = await page.locator("#lasare .underskrift-namnteckning").first().innerText();
    if (!/Stålhammar/.test(signatur)) throw new Error(storlek.width + " följesedeln saknar Stålhammars namnteckning");
    await page.click("#lasare-stang");
    await page.locator('[data-hog="tv-radio"]').scrollIntoViewIfNeeded();
    await page.locator('[data-hog="tv-radio"]').click();
    await page.waitForSelector("#lasare:not([hidden])");
    const rubrik = await page.locator("#lasare-rubrik").innerText();
    if (!/TV \/ RADIO/.test(rubrik)) throw new Error("TV / RADIO öppnade fel ruta: " + rubrik);
    await page.click("#lasare-stang");
    console.log("ok", storlek.width + "x" + storlek.height, antal + " lappar");
    await page.close();
  }
} catch (err) {
  fel = 1;
  console.error(err.message || err);
} finally {
  await browser.close();
  server?.kill();
}
process.exit(fel);
