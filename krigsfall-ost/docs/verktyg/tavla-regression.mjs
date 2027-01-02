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
  { width: 2560, height: 1300 },
  { width: 1920, height: 1080 },
  { width: 1920, height: 940 },
  { width: 3440, height: 1000 },
  { width: 390, height: 844 },
];
const MAL = [
  ["LÄGE", "#lage"],
  ["klocka", "#klocka"],
  ["karta", "#karta-oppna"],
  ["lägeskarta", "#lagekarta-oppna"],
  ["kork", "#tavla"],
  ["konsekvenser", ".konsekvenser"],
  ["vykort", "#vykort-horn"],
  ["arkiv", "#arkiv"],
  ["TV / RADIO", '[data-hog="tv-radio"]'],
  ["FST/UND", '[data-hog="fst-und"]'],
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
    const radioNu = await page.locator("#radio-nu").textContent();
    if (!/1987-01-14/.test(radioNu) || !/Skånes sydkust/.test(radioNu) || /Inga sändningar/.test(radioNu)) {
      throw new Error(storlek.width + " radiolistan visar inte inslaget 1987-01-14: " + radioNu);
    }
    if (await page.locator("#radio-spela").isDisabled()) throw new Error(storlek.width + " radions Spela senaste är avstängd");
    const vader = await page.locator("#lage").innerText();
    if (!vader.includes("QNH 1004") || !vader.includes("+1") || !vader.includes("0,4–0,8 mil")) throw new Error(storlek.width + " lägesbrädet visar inte vädret 15 januari: " + vader);
    const vaderLapp = page.locator('[data-oppna="vaderprognos-1987-01-15"]');
    if (!(await vaderLapp.count())) throw new Error(storlek.width + " väderprognosen 15 januari saknas på tavlan");
    if (await page.locator('[data-oppna="vaderprognos-1987-01-08"]').count()) throw new Error(storlek.width + " den ersatta väderprognosen 8 januari ligger kvar på tavlan");
    if (await page.locator('[data-oppna="permissionslista-1987-01-15"]').count()) {
      throw new Error(storlek.width + " permissionslistan ligger kvar på tavlan");
    }
    const tjanst = page.locator('[data-oppna="tjanstgoringslista-1987-01-15"]');
    if (!(await tjanst.count())) throw new Error(storlek.width + " tjanstgoringslista-1987-01-15 saknas på tavlan");
    await tjanst.scrollIntoViewIfNeeded();
    await tjanst.click();
    await page.waitForSelector("#lasare:not([hidden]) img");
    const lista = await page.evaluate(() => {
      const img = document.querySelector("#lasare img");
      const r = img?.getBoundingClientRect();
      return {
        src: img?.getAttribute("src") || "",
        w: r?.width || 0,
        inne: Boolean(r && r.width > 40 && r.width <= innerWidth + 1 && r.left >= -1 && r.right <= innerWidth + 1),
      };
    });
    if (!lista.src.includes("tjanstgoringslista-1987-01-15-r2") || !lista.inne) {
      throw new Error(storlek.width + " tjanstgoringslista-1987-01-15 visar inte den nya versionen: " + JSON.stringify(lista));
    }
    await page.click("#lasare-stang");
    const order = page.locator('[data-oppna="divisionsorder-op003-r2"]');
    if (!(await order.count())) throw new Error(storlek.width + " divisionsorder OP-003 rättelse 2 saknas på tavlan");
    const orderrubrik = await order.innerText();
    if (!/RÄTTELSE 2/.test(orderrubrik)) throw new Error(storlek.width + " OP-003-ordern är inte märkt RÄTTELSE 2: " + orderrubrik);
    if (await page.locator('[data-oppna="divisionsorder-op003-r1"]').count()) throw new Error(storlek.width + " indragen rättelse 1 ligger kvar på tavlan");
    await order.scrollIntoViewIfNeeded();
    await order.click();
    await page.waitForSelector("#lasare:not([hidden]) img");
    const ordersida = await page.evaluate(() => {
      const img = document.querySelector("#lasare img");
      const r = img?.getBoundingClientRect();
      const raknare = document.querySelector("#lasare .tidning-bladdring")?.innerText || "";
      return {
        src: img?.getAttribute("src") || "",
        inne: Boolean(r && r.width > 40 && r.width <= innerWidth + 1 && r.left >= -1 && r.right <= innerWidth + 1),
        raknare,
      };
    });
    if (!ordersida.src.includes("divisionsorder-op003-r2-1") || !ordersida.inne || !/1 av 6/.test(ordersida.raknare)) {
      throw new Error(storlek.width + " OP-003-ordern visas inte läsbart: " + JSON.stringify(ordersida));
    }
    await page.click("#lasare-stang");
    const metod = await page.evaluate(async () => {
      const data = await (await fetch("data/metodovningar.json")).json();
      const ovningar = data.ovningar || [];
      if (ovningar.length !== 16) return "metodövningarna är inte 16";
      for (const ovning of ovningar) {
        const { rattelse, ...utanRattelse } = ovning;
        const text = JSON.stringify(utanRattelse);
        if (text.includes("Special 3") || text.includes("special 3") || text.includes("122,10")) return ovning.kod + " nämner fortfarande special 3";
        if (!(ovning.radio || "").includes("special 1: 315,70 AM (Rotetvåa och Revinge torn)")) return ovning.kod + " saknar special 1 för rotetvåan och tornet";
        if (!(ovning.radio || "").includes("Special 2: 315,70 AM (Flight)")) return ovning.kod + " saknar special 2 för hela roten";
        if (/\b\d+(?:[,.]\d+)?\s*km\b(?!\/h)/.test(text)) return ovning.kod + " anger avstånd eller sikt i km";
        if (text.includes("U22/A")) return ovning.kod + " använder fortfarande namnet U22/A";
        if (/^MÖ-0[1-8]$/.test(ovning.kod || "") && !/U 22 \(reg\)/.test(rattelse || "")) return ovning.kod + " saknar rättelsen om U 22 (reg)";
      }
      if (!(data.forfarande || []).some((rad) => String(rad).includes("U 22 med registrerutrustning (försöksmodifiering)"))) {
        return "metodövningsboken saknar kapselns fullständiga namn";
      }
      return "";
    });
    if (metod) throw new Error(storlek.width + " " + metod);
    const kassett = await page.locator("#karta-oppna").innerText();
    if (!/UPPDRAGSKARTA/.test(kassett) || !/Klicka för att rulla ner/.test(kassett)) throw new Error(storlek.width + " uppdragskartan saknar namn på duken");
    const lageetikett = await page.locator("#lagekarta-oppna").innerText();
    if (!/DIVISIONSKARTA/.test(lageetikett) || !/Klicka för att rulla ner/.test(lageetikett)) {
      throw new Error(storlek.width + " divisionskartan saknar namn på duken");
    }
    if (await page.locator(".kartduk-etikett").count()) throw new Error(storlek.width + " den gamla etikettlappen finns kvar");
    if (!(await page.locator("#karta-oppna .rullgardin-ring").count()) || !(await page.locator("#lagekarta-oppna .rullgardin-skena").count())) {
      throw new Error(storlek.width + " rullgardinen saknar skena eller dragring");
    }
    await page.locator("#lagekarta-oppna").click();
    await page.waitForSelector("#lageduk.nedrullad");
    await page.waitForSelector("#lageduk-lager img");
    await page.waitForTimeout(700);
    const lagekarta = await page.locator("#lageduk-info").innerText();
    if (!/LÄGET PER/.test(lagekarta) || !/15/.test(lagekarta) || !/Stålhammar/.test(lagekarta)) {
      throw new Error(storlek.width + " lägeskartan saknar stämpel eller orientering");
    }
    if (/krigsmätare|krigsmatare/i.test(lagekarta)) throw new Error(storlek.width + " lägeskartan visar krigsmätare");
    const lageinne = await page.evaluate(() => {
      const duk = document.querySelector("#lageduk .kartduk-duk")?.getBoundingClientRect();
      return Boolean(duk && duk.width > 40 && duk.left >= -1 && duk.right <= innerWidth + 1);
    });
    if (!lageinne) throw new Error(storlek.width + " lägeskartan ryms inte i fönstret");
    await page.keyboard.press("Escape");
    await page.waitForSelector("#lageduk", { state: "hidden" });
    if (await page.locator("#karta-mini").count()) throw new Error(storlek.width + " den gamla kartrutan finns kvar");
    await page.evaluate(() => window.scrollTo(0, 0));
    const arkivLage = await page.evaluate(() => {
      const knappar = [...document.querySelectorAll("#arkiv .arkiv-hog-knapp")];
      if (!knappar.length) return { fel: "arkivlådor saknas" };
      for (const knapp of knappar) {
        const r = knapp.getBoundingClientRect();
        const etikett = knapp.querySelector(".arkiv-hog-etikett")?.getBoundingClientRect();
        const antal = knapp.querySelector(".arkiv-hog-antal")?.getBoundingClientRect();
        if (!(r.height > 0) || !etikett || !antal) return { fel: "arkivlåda saknar etikett eller räknare" };
        if (r.bottom > innerHeight + 1 || etikett.bottom > innerHeight + 1 || r.top < -1) {
          return { fel: "arkivlåda ligger utanför fönstret", bottom: Math.round(r.bottom), vh: innerHeight };
        }
      }
      return { fel: "" };
    });
    if (arkivLage.fel) throw new Error(storlek.width + "x" + storlek.height + " " + arkivLage.fel + " " + (arkivLage.bottom || "") + "/" + (arkivLage.vh || ""));
    await page.locator("#karta-oppna").click();
    await page.waitForSelector("#kartduk.nedrullad");
    await page.waitForSelector("#kartduk-lager img");
    const tackning = await page.evaluate(async () => {
      const blad = await (await fetch("data/karta/blad.json")).json();
      const g = blad.blad.find((b) => b.id === "germanycw");
      if (!(g.lonMin <= 6.6 && g.lonMax >= 15.6 && g.latMin <= 48.4 && g.latMax >= 55.8)) {
        return { fel: "GermanyCW-bladet täcker inte den spelbara kartan" };
      }
      if (!blad.blad.some((b) => b.id === "kola")) return { fel: "Kolabladet saknas" };
      return { fel: "" };
    });
    if (tackning.fel) throw new Error(storlek.width + " " + tackning.fel);
    const filterordning = await page.evaluate(() => {
      const rader = [...document.querySelectorAll("#kartduk-filter .karta-val-grupp")].map((grupp) => ({
        rubrik: grupp.querySelector(".karta-val-rubrik")?.textContent || "",
        chips: [...grupp.querySelectorAll("[data-kartval], [data-rote-val]")].map((knapp) => knapp.textContent.trim()),
      }));
      return rader;
    });
    const allmanna = filterordning[0]?.chips || [];
    if (allmanna[0] !== "Alla" || allmanna[1] !== "Senaste") throw new Error(storlek.width + " kartfiltren börjar inte med Alla och Senaste");
    const metodrad = filterordning.find((rad) => rad.rubrik === "Metodövningar");
    const skarprad = filterordning.find((rad) => rad.rubrik === "Skarpa uppdrag");
    const nummer = (text) => {
      const mo = text.toUpperCase().replace("Ö", "O").match(/MO-?\s*0*(\d+)/);
      if (mo) return Number(mo[1]);
      const op = text.toUpperCase().match(/OP-?\s*0*(\d+)([A-Z]?)/);
      return op ? Number(op[1]) + (op[2] ? (op[2].charCodeAt(0) - 64) / 10 : 0) : 999;
    };
    const stigande = (chips) => chips.every((chip, i) => i === 0 || nummer(chip) >= nummer(chips[i - 1]));
    if (!metodrad || !metodrad.chips.length || !metodrad.chips.every((chip) => /MÖ-|MO-/i.test(chip)) || !stigande(metodrad.chips)) {
      throw new Error(storlek.width + " metodövningarna är inte samlade i nummerordning");
    }
    if (!skarprad || !skarprad.chips.length || !skarprad.chips.every((chip) => /OP/i.test(chip)) || !stigande(skarprad.chips)) {
      throw new Error(storlek.width + " de skarpa uppdragen är inte samlade i nummerordning");
    }
    await page.locator('[data-kartval]').filter({ hasText: "OP-002" }).first().click();
    await page.waitForSelector("#kartduk-overlay path.kartrutt-flugen");
    const rutt = await page.evaluate(async () => {
      const flugen = document.querySelector("#kartduk-overlay path.kartrutt-flugen");
      const plan = document.querySelector("#kartduk-overlay path.kartrutt-plan");
      const rote = document.querySelector("#kartduk-overlay path.kartrutt-rote");
      const bryt = document.querySelectorAll("#kartduk-overlay .kartbryt").length;
      const d = flugen?.getAttribute("d") || "";
      const steg = (d.match(/L /g) || []).length;
      const skala = document.querySelector("#kartduk-lager")?.style.transform || "";
      const forklaring = document.querySelector("#kartduk .karta-forklaring")?.textContent || "";
      const blad = (await (await fetch("data/karta/blad.json")).json()).blad.find((b) => b.id === "germanycw");
      async function land(lat, lon) {
        const niva = blad.nivaer[blad.nivaer.length - 1];
        // samma Lambert som projektion.js, via procent från nålen
        const nal = [...document.querySelectorAll("#kartduk-overlay .kartnal")].find((n) => (n.title || "").includes("Revinge") || (n.title || "").includes("Bornholm"));
        return nal;
      }
      void land;
      const revinge = [...document.querySelectorAll("#kartduk-overlay .kartnal")].find((n) => /Revinge/.test(n.title || n.textContent || ""));
      return { steg, plan: Boolean(plan), rote: Boolean(rote), bryt, skala, forklaring, revinge: Boolean(revinge), blad };
    });
    if (!(rutt.steg > 8) || !rutt.plan || !rutt.rote || rutt.bryt < 2) {
      throw new Error(storlek.width + " OP-002 saknar planerad rutt, Adam Ett, Adam Två eller brytpunkter");
    }
    if (!/scale\(/.test(rutt.skala)) throw new Error(storlek.width + " kartzoomen saknas");
    if (!/Planerad rutt/.test(rutt.forklaring) || !/Adam Ett/.test(rutt.forklaring) || !/Adam Två/.test(rutt.forklaring)) {
      throw new Error(storlek.width + " kartförklaringen saknas");
    }
    const land = await page.evaluate(async () => {
      const blad = (await (await fetch("data/karta/blad.json")).json()).blad.find((b) => b.id === "germanycw");
      const niva = blad.nivaer[0];
      const img = new Image();
      const prov = async (lat, lon) => {
        // projicera grovt via nålens procent går inte för Bornholm utan nål; räkna Lambert här
        return { lat, lon, niva };
      };
      void prov;
      const canvas = document.createElement("canvas");
      const bild = document.querySelector("#kartduk-lager img");
      if (!bild) return { fel: "kartruta saknas" };
      await bild.decode();
      canvas.width = bild.naturalWidth;
      canvas.height = bild.naturalHeight;
      const ctx = canvas.getContext("2d");
      ctx.drawImage(bild, 0, 0);
      return { fel: "", w: bild.naturalWidth };
    });
    if (land.fel) throw new Error(storlek.width + " " + land.fel);
    const zoomFore = await page.locator("#kartduk-lager").evaluate((el) => el.style.transform);
    await page.locator("#kartduk-in").click();
    const zoomEfter = await page.locator("#kartduk-lager").evaluate((el) => el.style.transform);
    if (zoomFore === zoomEfter) throw new Error(storlek.width + " zoomknappen ändrade inte kartan");
    await page.locator('[data-kartblad="kola"]').click();
    await page.waitForSelector("#kartduk-lager img");
    const kolaSrc = await page.locator("#kartduk-lager img").first().getAttribute("src");
    if (!/kola/.test(kolaSrc || "")) throw new Error(storlek.width + " Kolabladet visades inte");
    await page.locator('[data-kartblad="germanycw"]').click();
    await page.keyboard.press("Escape");
    await page.waitForSelector("#kartduk", { state: "hidden" });
    await page.goto(BAS + "?v=regression#karta", { waitUntil: "networkidle" });
    await page.waitForSelector("#kartduk.nedrullad");
    await page.locator("#kartduk-stang").click();
    await page.waitForSelector("#kartduk", { state: "hidden" });
    if (await page.locator('[data-oppna="foljesedel-spaningsfilm-op002"]').count()) throw new Error(storlek.width + " den okvitterade följesedeln ligger kvar på tavlan");
    if (await page.locator('[data-oppna="foljesedel-film-op002"]').count()) throw new Error(storlek.width + " Holms okvitterade följesedel ligger kvar på tavlan");
    if (await page.locator('[data-oppna="foljesedel-spaningsfilm-op002-signerad"]').count()) throw new Error(storlek.width + " den signerade följesedeln ligger kvar på tavlan");
    if (await page.locator('[data-oppna="foljesedel-film-op002-signerad"]').count()) throw new Error(storlek.width + " Holms signerade följesedel ligger kvar på tavlan");
    const lageText = await page.locator("#lage").innerText();
    if (!/OP-002 \/ MÖ-02, 8 JAN 1987/.test(lageText)) throw new Error(storlek.width + " senaste uppdrag är inte OP-002 / MÖ-02: " + lageText);
    const division = page.locator("#divisionen");
    if (!(await division.count()) || !(await division.isVisible())) throw new Error(storlek.width + " sektionen DIVISIONEN saknas");
    await page.locator("#division-piloter").click();
    await page.waitForSelector("#lasare:not([hidden]) iframe");
    const pilotRam = page.frameLocator("#lasare iframe");
    const pilotText = await pilotRam.locator("body").innerText();
    if (!/DIVISIONENS PILOTER/.test(pilotText) || !/Adam Ett/.test(pilotText) || !/Adam Elva/.test(pilotText)) {
      throw new Error(storlek.width + " DIVISIONENS PILOTER visar inte alla förare");
    }
    const tabellRull = await page.locator("#lasare .division-ram").evaluate((el) => el.scrollWidth > el.clientWidth - 1 || el.querySelector("iframe")?.getBoundingClientRect().width > el.clientWidth);
    if (storlek.width <= 700 && !tabellRull) throw new Error(storlek.width + " pilottabellen går inte att rulla i sidled");
    await page.click("#lasare-stang");
    await page.locator('[data-division-logg="divisionslogg-1-15jan87"]').click();
    await page.waitForSelector("#lasare:not([hidden]) iframe");
    const loggText = await page.frameLocator("#lasare iframe").locator("body").innerText();
    if (!/DIVISIONSLOGG/.test(loggText)) throw new Error(storlek.width + " divisionsloggen öppnades inte");
    await page.click("#lasare-stang");
    const fstArkiv = page.locator('[data-hog="fst-und"]');
    await fstArkiv.scrollIntoViewIfNeeded();
    await fstArkiv.click();
    await page.waitForSelector("#lasare:not([hidden]) .arkiv-lista");
    const sedelRad = page.locator('[data-arkiv-post="foljesedel-spaningsfilm-op002-signerad"]');
    if (!(await sedelRad.count())) throw new Error(storlek.width + " den signerade följesedeln saknas i arkivet");
    await sedelRad.click();
    await page.waitForSelector("#lasare:not([hidden]) img");
    const sedelbild = await page.evaluate(() => {
      const img = document.querySelector("#lasare img");
      const r = img?.getBoundingClientRect();
      return {
        src: img?.getAttribute("src") || "",
        inne: Boolean(r && r.width > 40 && r.width <= innerWidth + 1 && r.left >= -1 && r.right <= innerWidth + 1),
      };
    });
    if (!sedelbild.src.includes("foljesedel-spaningsfilm-op002-signerad") || !sedelbild.inne) {
      throw new Error(storlek.width + " den signerade följesedeln visas inte läsbart: " + JSON.stringify(sedelbild));
    }
    await page.waitForSelector("#lasare:not([hidden]) .underskrift");
    const signatur = await page.locator("#lasare .underskrift-namnteckning").first().innerText();
    if (!/Stålhammar/.test(signatur)) throw new Error(storlek.width + " följesedeln saknar Stålhammars namnteckning");
    const kvittens = await page.locator("#lasare .underskrift-namnteckning").nth(1).innerText();
    if (!/Ahlström/.test(kvittens)) throw new Error(storlek.width + " följesedeln saknar Ahlströms kvittens");
    await page.click("#lasare-stang");
    await fstArkiv.scrollIntoViewIfNeeded();
    await fstArkiv.click();
    await page.waitForSelector("#lasare:not([hidden]) .arkiv-lista");
    const holmsedel = page.locator('[data-arkiv-post="foljesedel-film-op002-signerad"]');
    if (!(await holmsedel.count())) throw new Error(storlek.width + " Holms signerade följesedel saknas i arkivet");
    await holmsedel.click();
    await page.waitForSelector("#lasare:not([hidden]) img");
    const holmbild = await page.evaluate(() => {
      const img = document.querySelector("#lasare img");
      const r = img?.getBoundingClientRect();
      return Boolean(r && r.width > 40 && r.width <= innerWidth + 1 && r.left >= -1 && r.right <= innerWidth + 1);
    });
    if (!holmbild) throw new Error(storlek.width + " Holms signerade följesedel ryms inte i läsaren");
    await page.click("#lasare-stang");
    const fst = page.locator('[data-hog="fst-und"]');
    await fst.scrollIntoViewIfNeeded();
    const fstAntal = Number(await fst.locator(".arkiv-hog-antal").innerText());
    if (!(fstAntal > 0)) throw new Error(storlek.width + " FST/UND-lådan är tom");
    await fst.click();
    await page.waitForSelector("#lasare:not([hidden]) .arkiv-lista");
    const fstRader = await page.locator("#lasare .arkiv-rad").count();
    if (fstRader !== fstAntal) throw new Error(storlek.width + " FST/UND-räknaren stämmer inte med innehållet");
    const fstText = await page.locator("#lasare-kropp").innerText();
    if (!/ersatt/i.test(fstText)) throw new Error(storlek.width + " ersatt bildtolkning är inte märkt i FST/UND");
    await page.click("#lasare-stang");
    const orderarkiv = page.locator('[data-hog="divisionsorder"]');
    await orderarkiv.scrollIntoViewIfNeeded();
    await orderarkiv.click();
    await page.waitForSelector("#lasare:not([hidden]) .arkiv-lista");
    const ordertext = await page.locator("#lasare-kropp").innerText();
    if (!/INDRAGEN\/ERSATT AV RÄTTELSE 2/.test(ordertext)) throw new Error(storlek.width + " rättelse 1 är inte märkt indragen i arkivet");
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
