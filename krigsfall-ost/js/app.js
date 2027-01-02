import { escapeHtml, renderMarkdown } from "./markdown.js?v=20261231aa";
import { tillProcent } from "./projektion.js?v=20270102k";
import { skapaKartduk } from "./kartduk.js?v=20270102k";
import { skapaLageskarta } from "./lageskarta.js?v=20270102q";

const STORE = "krigsfall-ost-anslag";
const SETT = "krigsfall-ost-sett";
const SOUND = "krigsfall-ost-ljud";
const ARKIV = "krigsfall-ost-arkiv";
const KARTVAL = "krigsfall-ost-kartval";
const ARKIV_ALDRE = ["krigsfall-ost-arkiverade", "krigsfall-arkiv"];
const TYPETIKETT = {
  text: "Meddelande",
  bild: "Karta",
  pdf: "Dokument",
  personlig: "Brev",
  hemlig: "Kuvert",
  "fjärrskrift": "Telex",
  divisionsorder: "Divisionsorder",
  "tjänstgöringslista": "Tjänstgöringslista",
  permissionslista: "Permissionslista",
  "väderprognos": "Väderprognos",
  flygplansstatus: "Verkstadskort",
  sambandsschema: "Sambandsschema",
  spaningsfoto: "Spaningsfoto",
  "fra-utdrag": "FRA-utdrag",
  video: "TV",
  radio: "Radio",
  tidning: "Tidning",
  vykort: "Vykort",
  journal: "Journal",
  personakt: "Personakt",
  rekvisition: "Rekvisition",
  foljesedel: "Följesedel",
  verkstadskort: "Verkstadskort",
  forrad: "Förrådskort",
};

const state = {
  data: null,
  lasta: loadRead(),
  sett: null,
  arkiv: loadArkiv(),
  uppdrag: "",
  avsandare: "",
  tvId: null,
  tvArkivId: null,
  radioId: null,
  radioArkivId: null,
  tidningSida: 0,
  vykortValt: null,
  vykortLasareVand: false,
  oppen: null,
  oppenSektion: null,
  tidigareFokus: null,
  radio: true,
  kampanj: null,
  flygbaraViggen: null,
  visaRote: true,
};

let ljudCtx = null;
let signalVantar = false;
let ljudLastUpp = false;

init().catch(() => {
  document.getElementById("tavla").textContent = "Anslagstavlan kunde inte laddas.";
});

const SCEN_VILLKOR = "(min-width: 900px) and (min-height: 560px) and (orientation: landscape) and (not (pointer: coarse))";

function passaScen() {
  const duk = document.querySelector(".scen-duk");
  if (!window.matchMedia(SCEN_VILLKOR).matches) {
    document.documentElement.style.removeProperty("--scen-skala");
    duk?.style.removeProperty("width");
    duk?.style.removeProperty("height");
    return;
  }
  document.documentElement.style.setProperty("--scen-skala", "1");
  if (duk) {
    duk.style.width = `${window.innerWidth}px`;
    duk.style.height = `${window.innerHeight}px`;
  }
}

passaScen();
window.addEventListener("resize", () => {
  passaScen();
  sakraKork();
  passaStorKarta();
});
document.addEventListener("fullscreenchange", () => {
  passaScen();
  sakraKork();
});
window.matchMedia(SCEN_VILLKOR).addEventListener("change", () => {
  passaScen();
  sakraKork();
});

async function hamtaAnslag() {
  const res = await fetch(`data/anslagstavla.json?v=20270102v&t=${Date.now()}`, { cache: "no-store" });
  if (!res.ok) throw new Error("data");
  return res.json();
}

function ritaAllt() {
  const lage = state.data.läge || {};
  document.body.className = `ljus-${lage.tid || "dag"}`;
  uppdateraKampanjtid(false);
  ritaLage();
  ritaArmatur();
  uppdateraFlygbaraViggen();
  ritaKlocka();
  ritaAlmanacka();
  ritaKarta();
  ritaDivision();
  rita();
  uppdateraRadio();
}

async function init() {
  state.data = await hamtaAnslag();
  await hamtaJournal();
  await hamtaPersonakt();
  await hamtaMateriel();
  await hamtaResultat();
  await hamtaForare();
  await hamtaBildarkiv();
  await hamtaMetodovningar();
  await hamtaDivision();
  state.arkiv = loadArkiv();
  lasDataArkiv();
  state.kampanj = kampanjNu();
  state.idag = state.kampanj.datum;
  forberedSett();
  await hamtaRutter();
  await hamtaKartblad();
  await hamtaLageskarta();
  startaKartduk();
  startaLageskarta();
  state.radio = ljudPaFranStart();
  document.getElementById("ljud-radio").checked = state.radio;
  fyllFilter();
  ritaAllt();
  bind();
  startaForarlankar();
  oppnaForareFranAdress();
  startaKampanjklocka();
  startaDatahamtning();
  if (state.radio && harNyttInslag()) spelaSignal();
  uppdateraRadio();
}

function startaDatahamtning() {
  window.setInterval(async () => {
    try {
      state.data = await hamtaAnslag();
      await hamtaJournal();
      await hamtaPersonakt();
      await hamtaMateriel();
      await hamtaResultat();
      await hamtaForare();
      await hamtaBildarkiv();
      await hamtaMetodovningar();
      await hamtaDivision();
      await hamtaRutter();
      lasDataArkiv();
      ritaAllt();
      markeraForarnamn(document.body);
    } catch {
      /* Behåll senaste tavlan om hämtningen misslyckas. */
    }
  }, 60000);
}

function ljudPaFranStart() {
  const ljud = loadSound();
  if (typeof ljud.radio === "boolean") return ljud.radio;
  return true;
}

function bind() {
  document.getElementById("filter-uppdrag").addEventListener("change", (ev) => {
    state.uppdrag = ev.target.value;
    ritaTavla();
    ritaVykort();
  });
  document.getElementById("filter-avsandare").addEventListener("change", (ev) => {
    state.avsandare = ev.target.value;
    ritaTavla();
    ritaVykort();
  });
  document.getElementById("arkivera-allt").addEventListener("click", fragaArkiveraAllt);
  document.getElementById("markera-last").addEventListener("click", markeraAlltLast);
  document.getElementById("viggen-plansch")?.addEventListener("click", oppnaViggenplansch);
  document.getElementById("arkiv-bekrafta-ja").addEventListener("click", () => {
    stangBekrafta();
    arkiveraAllt();
  });
  document.getElementById("arkiv-bekrafta-nej").addEventListener("click", stangBekrafta);
  document.querySelector("[data-avbryt-arkiv]").addEventListener("click", stangBekrafta);
  document.getElementById("lasare-arkiv").addEventListener("click", klickLasareArkiv);
  document.getElementById("tv-arkivera").addEventListener("click", () => arkiveraMedia("tv"));
  document.getElementById("tv-tillbaka").addEventListener("click", () => {
    if (!state.tvArkivId) return;
    sattArkiv(state.tvArkivId, false);
    state.tvArkivId = null;
    rita();
  });
  document.getElementById("radio-arkivera").addEventListener("click", () => arkiveraMedia("radio"));
  document.getElementById("radio-tillbaka").addEventListener("click", () => {
    if (!state.radioArkivId) return;
    sattArkiv(state.radioArkivId, false);
    state.radioArkivId = null;
    rita();
  });
  document.getElementById("ljud-radio").addEventListener("change", (ev) => {
    state.radio = ev.target.checked;
    saveSound();
    lasUppLjud();
    if (state.radio && harNyttInslag()) spelaSignal();
    else signalVantar = false;
    uppdateraRadio();
  });
  document.addEventListener("pointerdown", lasUppLjud, { passive: true });
  document.addEventListener("keydown", lasUppLjud);
  document.addEventListener("touchstart", lasUppLjud, { passive: true });
  document.getElementById("tv-spela").addEventListener("click", () => {
    const senaste = sortera(state.data.tv || []).filter((post) => synlig(post) && !arArkiverad(post))[0];
    if (senaste) startaTv(senaste.id, true);
  });
  document.getElementById("radio-spela").addEventListener("click", () => {
    const senaste = sortera(state.data.radio || []).filter((post) => synlig(post) && !arArkiverad(post))[0];
    if (senaste) startaRadio(senaste.id, true);
  });
  document.getElementById("flygbok").addEventListener("click", oppnaFlygbok);
  document.getElementById("division-piloter")?.addEventListener("click", () => oppnaDivision("piloter"));
  document.getElementById("journal-parm")?.addEventListener("click", () => oppnaJournal());
  document.getElementById("foto-oppna").addEventListener("click", oppnaFoto);
  document.getElementById("radio-ljud").addEventListener("play", stallRadioLage);
  document.getElementById("radio-ljud").addEventListener("pause", stallRadioLage);
  document.getElementById("tv-video").addEventListener("play", stallTvLage);
  document.getElementById("tv-video").addEventListener("pause", stallTvLage);
  document.getElementById("lasare-stang").addEventListener("click", stang);
  document.querySelector("[data-stang]").addEventListener("click", stang);
  document.addEventListener("keydown", (ev) => {
    if (ev.key === "Escape" && !document.getElementById("arkiv-bekrafta").hidden) {
      stangBekrafta();
      return;
    }
    if (ev.key === "Escape" && document.getElementById("lageduk") && !document.getElementById("lageduk").hidden) {
      state.lageskarta?.stang();
      return;
    }
    if (ev.key === "Escape" && document.getElementById("kartduk") && !document.getElementById("kartduk").hidden) {
      state.kartduk?.stang();
      return;
    }
    if (ev.key === "Escape" && state.oppen) stang();
    if (state.oppen?.typ === "flygdagbok") {
      if (ev.key === "ArrowRight") bladdraDagbok(1);
      if (ev.key === "ArrowLeft") bladdraDagbok(-1);
      return;
    }
    if (state.oppen?.typ === "journal" && !state.journalHel) {
      if (ev.key === "ArrowRight") bladdraJournal(1);
      if (ev.key === "ArrowLeft") bladdraJournal(-1);
      return;
    }
    if (state.oppen?.typ === "personakt") {
      if (ev.key === "ArrowRight") bladdraPersonakt(1);
      if (ev.key === "ArrowLeft") bladdraPersonakt(-1);
      return;
    }
    if (state.oppen?.typ === "resultatbok") {
      if (ev.key === "ArrowRight") bladdraResultat(1);
      if (ev.key === "ArrowLeft") bladdraResultat(-1);
      return;
    }
    if (state.oppen?.typ === "flygplansbok") {
      if (ev.key === "ArrowRight") bladdraFlygplansbok(1);
      if (ev.key === "ArrowLeft") bladdraFlygplansbok(-1);
      return;
    }
    if (state.oppen?.typ === "forarregister") {
      if (ev.key === "ArrowRight") bladdraForarregister(1);
      if (ev.key === "ArrowLeft") bladdraForarregister(-1);
      return;
    }
    if (state.oppen?.typ === "metodovningar") {
      if (ev.key === "ArrowRight") bladdraMetodovningar(1);
      if (ev.key === "ArrowLeft") bladdraMetodovningar(-1);
      return;
    }
    if (!state.oppen || !Array.isArray(state.oppen.sidor) || !state.oppen.sidor.length) return;
    if (ev.key === "ArrowRight") bladdraTidning(1);
    if (ev.key === "ArrowLeft") bladdraTidning(-1);
  });
  document.addEventListener("click", vidForarlankKlick, true);
  document.addEventListener("keydown", vidForarlankTangent, true);
  window.addEventListener("hashchange", oppnaForareFranAdress);
  window.addEventListener("popstate", oppnaForareFranAdress);
}

function fyllFilter() {
  const poster = (state.data.lappar || []).filter(synlig);
  const kort = (state.data.vykort || []).filter(synlig);
  fyllSelect("filter-uppdrag", unique([...poster.map((p) => p.uppdrag), ...kort.map((p) => p.op)]));
  fyllSelect("filter-avsandare", unique([...poster.map((p) => p.avsändare), ...kort.map((p) => p.avsändare)]));
}

function fyllSelect(id, varden) {
  const el = document.getElementById(id);
  for (const varde of varden) {
    const opt = document.createElement("option");
    opt.value = varde;
    opt.textContent = varde;
    el.appendChild(opt);
  }
}

function rita() {
  ritaTavla();
  ritaVykort();
  ritaArkiv();
  ritaDcs();
  ritaFlygbok();
  ritaBokhylla();
  ritaJournal();
  ritaPersonakt();
  ritaTv();
  ritaRadio();
  ritaTidning();
  ritaArkiveraAllt();
  sakraKork();
  markeraForarnamn(document.body);
}

function sakraKork() {
  const kork = document.getElementById("tavla");
  if (!kork) return;
  if (!window.matchMedia(SCEN_VILLKOR).matches) {
    kork.style.height = "";
    kork.style.maxHeight = "";
    kork.style.minHeight = "";
    kork.style.overflowX = "";
    kork.style.overflowY = "";
    kork.style.gridTemplateColumns = "";
    kork.style.gridTemplateRows = "";
    return;
  }
  kork.style.height = "100%";
  kork.style.maxHeight = "100%";
  kork.style.minHeight = "0";
  kork.style.overflowX = "hidden";
  const lappar = kork.querySelectorAll(".lapp").length;
  const bredd = Math.max(kork.clientWidth, 320);
  const hojd = Math.max(kork.clientHeight, 120);
  const kolumner = Math.max(3, Math.min(8, Math.floor(bredd / 168)));
  const rader = Math.max(1, Math.ceil(Math.max(lappar, 1) / kolumner) + (kork.querySelector(".dagslista") ? 1 : 0));
  const minRad = Math.max(156, kork.querySelector(".personaktkort")
    ? (hojd < 220 ? 92 : 108)
    : kork.querySelector(".individkort, .forradskort")
      ? (hojd < 220 ? 86 : 104)
      : (hojd < 220 ? 58 : 74));
  kork.style.gridTemplateColumns = `repeat(${kolumner}, minmax(0, 1fr))`;
  kork.style.gridTemplateRows = `repeat(${rader}, minmax(${minRad}px, auto))`;
  kork.style.overflowY = "auto";
}

const BEREDSKAPSNIVAER = [
  { id: "FRED", etikett: "FRED", farg: "fred" },
  { id: "GRUNDBEREDSKAP", etikett: "GRUNDBEREDSKAP", farg: "grund" },
  { id: "LYSTRING", etikett: "LYSTRING", farg: "lystring" },
  { id: "GIVAKT", etikett: "GIVAKT", farg: "givakt" },
  { id: "PARTIELL MOBILISERING", etikett: "PARTIELL MOB", farg: "partiell" },
  { id: "ALLMÄN MOBILISERING", etikett: "ALLMÄN MOB", farg: "allman", blink: true },
];

function beredskapsnivaer() {
  const lista = state.data?.läge?.beredskapsnivaer;
  const nivaer = Array.isArray(lista) && lista.length ? lista : BEREDSKAPSNIVAER;
  const harFred = nivaer.some((niva) => String(niva.id || niva.etikett || "").toUpperCase() === "FRED");
  return harFred ? nivaer : [{ id: "FRED", etikett: "FRED", farg: "fred" }, ...nivaer];
}

function beredskapsniva(varde) {
  const aktuell = String(varde || "").toUpperCase();
  return beredskapsnivaer().find((niva) => aktuell === String(niva.id || "").toUpperCase() || aktuell.startsWith(String(niva.etikett || niva.id || "").toUpperCase())) || null;
}

function ritaArmatur() {
  const b = state.data.läge?.beredskap && typeof state.data.läge.beredskap === "object" ? state.data.läge.beredskap : {};
  const nivaer = beredskapsnivaer();
  const tänd = beredskapsniva(b.krigsmakten);
  const start = [b.division, b.divisionTid].filter(Boolean).join(" ");
  const lampor = nivaer.map((niva) => {
    const lyser = tänd && niva.id === tänd.id;
    return `<div class="lampa ${escapeHtml(niva.farg || "")}${lyser ? " tand" : ""}${lyser && niva.blink ? " blink" : ""}">
      <span class="glas" aria-hidden="true"></span>
      <span class="dymo">${escapeHtml(niva.etikett || niva.id || "")}</span>
    </div>`;
  }).join("");
  document.getElementById("armatur").innerHTML = `
    <div class="skena" style="--nivaer:${nivaer.length}">${lampor}</div>
    <div class="startskylt"><span>STARTBEREDSKAP</span><strong>${escapeHtml(start || "–")}</strong></div>`;
  document.getElementById("armatur").dataset.glod = tänd ? tänd.farg : "";
}

function flygbaraFranVerkstadskort(text) {
  const kalla = String(text || "");
  const angivet = kalla.match(/Flygbara(?:\s+Viggen)?:\s*(\d+)/i);
  if (angivet) return Number(angivet[1]);
  const rader = kalla.split("\n").filter((rad) => /^\|/.test(rad) && !/^\|\s*-+/.test(rad) && !/Individ/i.test(rad));
  if (!rader.length) return null;
  return rader.filter((rad) => /flygbar|klargjord/i.test(rad)).length;
}

async function uppdateraFlygbaraViggen() {
  const franData = flygbaraFranRegister();
  if (franData != null) {
    if (state.flygbaraViggen === franData) return;
    state.flygbaraViggen = franData;
    ritaLage();
    return;
  }
  const kort = sortera(state.data?.lappar || []).find((post) => post.typ === "flygplansstatus" && synlig(post));
  if (!kort?.fil) {
    state.flygbaraViggen = null;
    return;
  }
  try {
    const antal = flygbaraFranVerkstadskort(await fetchText(kort.fil));
    if (antal == null || state.flygbaraViggen === antal) return;
    state.flygbaraViggen = antal;
    ritaLage();
  } catch {
    /* Behåll senaste siffran om verkstadskortet inte kan läsas. */
  }
}

function ritaLage() {
  const lage = state.data.läge || {};
  const b = lage.beredskap && typeof lage.beredskap === "object" ? lage.beredskap : {};
  const niva = beredskapsniva(b.krigsmakten);
  const krig = [b.krigsmakten, b.krigsmaktenTid ? `(${b.krigsmaktenTid})` : ""].filter(Boolean).join(" ");
  const div = [b.division, b.divisionTid].filter(Boolean).join(" ");
  const bricka = niva
    ? `<span class="lage-niva ${escapeHtml(niva.farg || "")}">${escapeHtml(krig)}</span>`
    : escapeHtml(krig || String(lage.beredskap || ""));
  document.getElementById("lage").innerHTML = `
    <div class="lage-yta">
      <p class="lage-rubrik"><span>LÄGE</span></p>
      <p class="lage-rad bla"><span>${escapeHtml(kampanjNu().datumText)}</span></p>
      <p class="lage-rad"><span>${bricka}</span></p>
      <p class="lage-rad bla"><span>${escapeHtml(div)}</span></p>
      <p class="lage-rad"><span>INCIDENTBEREDSKAP: ${escapeHtml(b.incident || "")}</span></p>
      <p class="lage-rad lage-vader"><span>${escapeHtml(lage.väder || "")}</span></p>
      <p class="lage-rad"><span>Flygbara Viggen: ${escapeHtml(String(state.flygbaraViggen ?? lage.viggen ?? "–"))}</span></p>
    <p class="lage-rad lage-uppdrag"><span>Senaste uppdrag: ${escapeHtml(lage.senasteUppdragText || lage.senasteUppdrag || "–")}</span></p>
    </div>
    <div class="lage-bricka" aria-hidden="true">
      <span class="lage-krita rod"></span>
      <span class="lage-krita gul"></span>
      <span class="lage-krita svart"></span>
    </div>`;
  const tavla = document.getElementById("tavla");
  if (tavla) ritaKonsekvenser(tavla);
}

const VECKODAGAR = ["söndag", "måndag", "tisdag", "onsdag", "torsdag", "fredag", "lördag"];
const MÅNADSNAMN = ["januari", "februari", "mars", "april", "maj", "juni", "juli", "augusti", "september", "oktober", "november", "december"];

function zondelar(nu, tidszon) {
  const fmt = new Intl.DateTimeFormat("en-GB", {
    timeZone: tidszon,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  });
  const delar = {};
  for (const del of fmt.formatToParts(nu)) {
    if (del.type !== "literal") delar[del.type] = del.value;
  }
  return {
    år: Number(delar.year),
    månad: Number(delar.month),
    dag: Number(delar.day),
    tim: Number(delar.hour),
    min: Number(delar.minute),
    sek: Number(delar.second),
  };
}

function svenskDatum(datum) {
  const [år, månad, dag] = String(datum).split("-").map(Number);
  const veckodag = new Date(Date.UTC(år, månad - 1, dag)).getUTCDay();
  return `${VECKODAGAR[veckodag]} ${dag} ${MÅNADSNAMN[månad - 1]} ${år}`;
}

function uppdragNu(nu = new Date()) {
  const uppdrag = state.data?.läge?.uppdragsklocka;
  if (!uppdrag || uppdrag.aktiv !== true || !uppdrag.verklig_start || !uppdrag.datum || !uppdrag.starttid) return null;
  const start = Date.parse(uppdrag.verklig_start);
  if (!Number.isFinite(start)) return null;
  const [startTim, startMin] = String(uppdrag.starttid).split(":").map(Number);
  if (!Number.isFinite(startTim) || !Number.isFinite(startMin)) return null;
  const forflutet = Math.max(0, Math.floor((nu.getTime() - start) / 1000));
  const total = startTim * 3600 + startMin * 60 + forflutet;
  const dagar = Math.floor(total / 86400);
  const rest = total % 86400;
  const [år, månad, dag] = String(uppdrag.datum).split("-").map(Number);
  const datumObj = new Date(Date.UTC(år, månad - 1, dag + dagar));
  const datum = `${datumObj.getUTCFullYear()}-${String(datumObj.getUTCMonth() + 1).padStart(2, "0")}-${String(datumObj.getUTCDate()).padStart(2, "0")}`;
  const tim = Math.floor(rest / 3600);
  const min = Math.floor((rest % 3600) / 60);
  const sek = rest % 60;
  return {
    år: datumObj.getUTCFullYear(),
    månad: datumObj.getUTCMonth() + 1,
    dag: datumObj.getUTCDate(),
    tim,
    min,
    sek,
    datum,
    datumText: svenskDatum(datum),
    klocka: `${String(tim).padStart(2, "0")}.${String(min).padStart(2, "0")}`,
    op: uppdrag.op || "",
    uppdrag: true,
  };
}

function kampanjNu(nu = new Date()) {
  const lage = state.data?.läge || {};
  const tidszon = lage.tidszon || "Europe/Stockholm";
  const årBakåt = Number.isFinite(Number(lage.årBakåt)) ? Number(lage.årBakåt) : 40;
  const zon = { ...zondelar(nu, tidszon) };
  let år = zon.år - årBakåt;
  let månad = zon.månad;
  let dag = zon.dag;
  const pad = (n) => String(n).padStart(2, "0");
  const kampanjdatum = String(lage.kampanjdatum || "");
  const valt = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(kampanjdatum)
    ? kampanjdatum
    : [lage.datum, state.data?.datum].map((v) => String(v || "")).find((v) => /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(v));
  if (valt) {
    [år, månad, dag] = valt.split("-").map(Number);
  }
  const tid = /^([01][0-9]|2[0-3]):([0-5][0-9])$/.exec(String(lage.kampanjtid || ""));
  if (tid) {
    zon.tim = Number(tid[1]);
    zon.min = Number(tid[2]);
    zon.sek = 0;
  }
  const datum = [år, pad(månad), pad(dag)].join("-");
  const datumText = svenskDatum(datum);
  const klocka = [pad(zon.tim), pad(zon.min)].join(".");
  return { ...zon, år, månad, dag, datum, datumText, klocka };
}

function uppdateraKampanjtid(ritaOm = true) {
  const kampanj = kampanjNu();
  const datumBytt = state.idag !== kampanj.datum;
  state.kampanj = kampanj;
  state.idag = kampanj.datum;
  document.getElementById("underrad").textContent = `${state.data.plats || ""} · ${kampanj.datumText}`;
  ritaKlocka();
  if (ritaOm && datumBytt) {
    ritaLage();
    ritaAlmanacka();
    ritaKarta();
    rita();
    uppdateraRadio();
  }
}

function startaKampanjklocka() {
  window.setInterval(() => uppdateraKampanjtid(true), 1000);
}

function ritaKlocka() {
  const kampanj = uppdragNu() || state.kampanj || kampanjNu();
  const h = kampanj.tim;
  const m = kampanj.min;
  const s = kampanj.sek || 0;
  const tim = ((h % 12) + m / 60) * 30;
  const min = (m + s / 60) * 6;
  document.getElementById("visare-tim").style.transform = `rotate(${tim}deg)`;
  document.getElementById("visare-min").style.transform = `rotate(${min}deg)`;
  document.getElementById("klocka-datum").textContent = kampanjNu().datumText;
  document.getElementById("klocka-tid").textContent = kampanj.klocka;
  const op = document.getElementById("klocka-op");
  if (kampanj.uppdrag && kampanj.op) {
    op.hidden = false;
    op.textContent = kampanj.op;
  } else {
    op.hidden = true;
    op.textContent = "";
  }
  document.getElementById("klocka").setAttribute("aria-label", `${kampanjNu().datumText}, klockan ${kampanj.klocka}${kampanj.op ? ", " + kampanj.op : ""}`);
}

function ritaAlmanacka() {
  const datum = kampanjNu().datum;
  const [y, man, dag] = datum.split("-").map(Number);
  const manader = ["JANUARI", "FEBRUARI", "MARS", "APRIL", "MAJ", "JUNI", "JULI", "AUGUSTI", "SEPTEMBER", "OKTOBER", "NOVEMBER", "DECEMBER"];
  const forsta = new Date(Date.UTC(y, man - 1, 1)).getUTCDay();
  const start = (forsta + 6) % 7;
  const dagar = new Date(Date.UTC(y, man, 0)).getUTCDate();
  const genomforda = [...(state.data.flygdagbok?.poster || [])]
    .filter((p) => p?.datum && String(p.datum) >= "1987-01-01" && String(p.datum) <= datum && String(p.resultat || "").toLowerCase() !== "planerat")
    .sort((a, b) => String(a.datum).localeCompare(String(b.datum), "sv"));
  const manadens = genomforda.filter((p) => String(p.datum).slice(0, 7) === datum.slice(0, 7));
  const celler = ["M", "T", "O", "T", "F", "L", "S"].map((d) => "<span class='vecka'>" + d + "</span>");
  for (let i = 0; i < start; i++) celler.push("<span></span>");
  for (let d = 1; d <= dagar; d++) {
    const uppdrag = manadens.filter((p) => Number(String(p.datum).slice(8, 10)) === d);
    const klasser = [d === dag ? "idag" : "", uppdrag.length ? "genomfort" : ""].filter(Boolean).join(" ");
    const beskrivning = uppdrag.length ? " title='" + escapeHtml(uppdrag.map((p) => [p.op, p.uppdrag].filter(Boolean).join(" – ")).join(", ")).replaceAll(String.fromCharCode(39), "&#39;") + "'" : "";
    const aktuell = d === dag ? " aria-current='date'" : "";
    celler.push("<span class='" + klasser + "'" + beskrivning + aktuell + ">" + d + "</span>");
  }
  const noter = manadens.map((p) => escapeHtml([p.op, Number(String(p.datum).slice(8, 10)) + "/" + man].join(" "))).join(", ");
  const fot = noter ? "<p class='inringat almanacka-uppdrag'>Genomfört: " + noter + "</p>" : "";
  document.getElementById("almanacka").innerHTML = "<p>" + manader[(man || 1) - 1] + " " + y + "</p><div class='rutnat'>" + celler.join("") + "</div>" + fot;
}

function ritaKarta() {
  state.kartduk?.rita();
}

function arKartbas(u) {
  const id = String(u?.id || "").replace(/\s+/g, "").toUpperCase();
  return u?.typ === "bas" || String(u?.id || "").startsWith("Bas") || id === "OP000";
}

function kartBaser(karta) {
  return (karta.uppdrag || []).filter((u) => u.spelat && synlig(u) && arKartbas(u));
}

function loggKoordinat(post) {
  const kalla = [post?.koordinat, post?.område, post?.omrade, post].find((del) => del && typeof del === "object" && del.lat != null && del.lon != null);
  if (!kalla) return null;
  const lat = Number(String(kalla.lat).replace(",", "."));
  const lon = Number(String(kalla.lon).replace(",", "."));
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  return { lat, lon };
}

function loggKartEtikett(post) {
  if (post?.kartetikett) return String(post.kartetikett).trim();
  const op = String(post?.op || "").trim();
  const omrade = String(post?.omrade || post?.område || post?.uppdrag || "").trim().split(/\s+/)[0] || "";
  return [op, omrade].filter(Boolean).join(" ");
}

function kartUppdragId(post) {
  return `${post?.datum || ""}|${post?.op || ""}|${post?.uppdrag || ""}`;
}

function kartUppdragFranLogg() {
  return synligaLoggposter().flatMap((post) => {
    const koord = loggKoordinat(post);
    if (!koord || !String(post.bas || "").trim()) return [];
    return [{
      ...koord,
      id: kartUppdragId(post),
      bas: String(post.bas).trim(),
      etikett: loggKartEtikett(post),
      op: post.op,
      datum: post.datum,
    }];
  });
}

function lastKartval() {
  try {
    return localStorage.getItem(KARTVAL) || "alla";
  } catch {
    return "alla";
  }
}

function sparaKartval(val) {
  try {
    localStorage.setItem(KARTVAL, val);
  } catch {
    /* valet gäller bara den här visningen */
  }
}

function giltigtKartval(val, uppdrag) {
  if (val === "alla" || val === "senaste") return val;
  return uppdrag.some((u) => u.id === val) ? val : "alla";
}

function filtreradeKartuppdrag() {
  const alla = kartUppdragFranLogg();
  const val = giltigtKartval(lastKartval(), alla);
  if (val === "senaste") return alla.slice(0, 1);
  if (val === "alla") return alla;
  return alla.filter((u) => u.id === val);
}

function harRotetvaa() {
  return Object.values(state.rutter || {}).some((rutt) => ruttPunkter(rutt?.rotetvaa).length >= 2);
}

function uppdragsSort(u) {
  const kod = String(u.op || u.etikett || "").toUpperCase().replaceAll("Ö", "O").replace(/\s+/g, "");
  const mo = kod.match(/^MO-?0*(\d+)/);
  if (mo) return { grupp: "mo", nr: Number(mo[1]), suffix: "" };
  const op = kod.match(/^OP-?0*(\d+)([A-Z]?)/);
  if (op) return { grupp: "op", nr: Number(op[1]), suffix: op[2] || "" };
  return { grupp: "ovrigt", nr: 9999, suffix: kod };
}

function sorteradeUppdrag(lista) {
  return [...lista].sort((a, b) => {
    const aa = uppdragsSort(a);
    const bb = uppdragsSort(b);
    return aa.nr - bb.nr || aa.suffix.localeCompare(bb.suffix, "sv");
  });
}

function kartvalHtml() {
  const alla = kartUppdragFranLogg();
  const val = giltigtKartval(lastKartval(), alla);
  const knapp = (id, text) => `<button type="button" class="karta-flik${val === id ? " vald" : ""}" data-kartval="${escapeHtml(id)}" aria-pressed="${val === id ? "true" : "false"}">${escapeHtml(text)}</button>`;
  const rote = harRotetvaa()
    ? `<button type="button" class="karta-flik karta-rote${state.visaRote ? " vald" : ""}" data-rote-val aria-pressed="${state.visaRote ? "true" : "false"}">Rotetvåa</button>`
    : "";
  const metod = sorteradeUppdrag(alla.filter((u) => uppdragsSort(u).grupp === "mo"));
  const skarpa = sorteradeUppdrag(alla.filter((u) => uppdragsSort(u).grupp === "op"));
  const ovriga = sorteradeUppdrag(alla.filter((u) => uppdragsSort(u).grupp === "ovrigt"));
  const rad = (rubrik, lista) => lista.length
    ? `<div class="karta-val-grupp"><span class="karta-val-rubrik">${rubrik}</span><div class="karta-val">${lista.map((u) => knapp(u.id, u.etikett)).join("")}</div></div>`
    : "";
  return `<div class="karta-val-rader" role="toolbar" aria-label="Visa uppdrag på kartan">
    <div class="karta-val-grupp"><div class="karta-val">${knapp("alla", "Alla")}${knapp("senaste", "Senaste")}${rote}</div></div>
    ${rad("Metodövningar", metod)}
    ${rad("Skarpa uppdrag", skarpa)}
    ${rad("Övriga", ovriga)}
  </div>`;
}

function hittaKartbas(baser, namn) {
  const sok = String(namn || "").trim().toLowerCase();
  if (!sok) return null;
  return baser.find((bas) => `${bas.rubrik || ""} ${bas.id || ""}`.toLowerCase().includes(sok)) || null;
}

function garnBage(a, b) {
  const mx = (a.x + b.x) / 2;
  const my = (a.y + b.y) / 2;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy) || 1;
  const slack = Math.min(4.2, Math.max(1.4, len * 0.18));
  let nx = -dy / len;
  let ny = dx / len;
  if (ny < 0) {
    nx = -nx;
    ny = -ny;
  }
  const cx = mx + nx * slack;
  const cy = my + ny * slack + slack * 0.22;
  return `M ${a.x.toFixed(2)} ${a.y.toFixed(2)} Q ${cx.toFixed(2)} ${cy.toFixed(2)} ${b.x.toFixed(2)} ${b.y.toFixed(2)}`;
}

function ruttForUppdrag(u) {
  const op = String(u?.op || "").trim();
  return op && state.rutter?.[op] ? state.rutter[op] : null;
}

function ruttPunkter(lista) {
  return (Array.isArray(lista) ? lista : []).flatMap((punkt) => {
    const lat = Number(Array.isArray(punkt) ? punkt[0] : punkt?.lat);
    const lon = Number(Array.isArray(punkt) ? punkt[1] : punkt?.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return [];
    return [{
      lat,
      lon,
      alt: Array.isArray(punkt) ? punkt[2] : punkt?.alt_m,
      t: Array.isArray(punkt) ? punkt[3] : punkt?.t_s,
    }];
  });
}

function ruttLinje(punkter, karta) {
  return punkter.map((punkt, i) => {
    const p = proj(punkt, karta);
    return `${i ? "L" : "M"} ${p.x.toFixed(2)} ${p.y.toFixed(2)}`;
  }).join(" ");
}

function milText(varde) {
  const n = Number(String(varde ?? "").replace(",", "."));
  if (!Number.isFinite(n)) return "–";
  return n.toFixed(1).replace(".", ",");
}

function kmText(varde) {
  const n = Number(String(varde ?? "").replace(",", "."));
  if (!Number.isFinite(n)) return "–";
  return (Math.round(n * 10) / 10).toFixed(1).replace(".", ",");
}

function brytpunktEtikett(namn) {
  const text = String(namn || "").trim();
  if (/^LS\b/i.test(text)) return "LS Revinge";
  if (/^L1\b/i.test(text)) return "L1 Revinge";
  return text.split(/\s+/)[0] || text;
}

function avvikelseBen(statistik) {
  const fran = String(statistik?.max_avvikelse_punkt?.fran || "").trim().split(/\s+/)[0];
  const till = String(statistik?.max_avvikelse_punkt?.till || "").trim().split(/\s+/)[0];
  if (fran && till) return `${fran}–${till}`;
  const vid = String(statistik?.max_avvikelse_vid || "");
  const traff = vid.match(/\b([A-ZÅÄÖ]?\d+|LS|L1)\s*[–-]\s*([A-ZÅÄÖ]?\d+|LS|L1)\b/i);
  return traff ? `${traff[1]}–${traff[2]}` : "";
}

function ruttLappText(statistik) {
  const ben = avvikelseBen(statistik);
  return `Flugen sträcka ${milText(statistik?.flugen_mil)} mil · planerad ${milText(statistik?.planerad_mil)} mil · största avvikelse ${kmText(statistik?.max_avvikelse_km)} km${ben ? ` (${ben})` : ""}`;
}

function avvikelseKryss(statistik, karta) {
  const punkt = statistik?.max_avvikelse_punkt;
  const lat = Number(punkt?.lat);
  const lon = Number(punkt?.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return "";
  const p = proj({ lat, lon }, karta);
  const a = 0.85;
  return `<path class="kartavvik" d="M ${(p.x - a).toFixed(2)} ${(p.y - a).toFixed(2)} L ${(p.x + a).toFixed(2)} ${(p.y + a).toFixed(2)} M ${(p.x + a).toFixed(2)} ${(p.y - a).toFixed(2)} L ${(p.x - a).toFixed(2)} ${(p.y + a).toFixed(2)}" />`;
}

function ruttTidText(sekunder) {
  const n = Number(sekunder);
  if (!Number.isFinite(n)) return "";
  const s = Math.max(0, Math.round(n));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

function kartruttHtml(karta, uppdrag, stor) {
  const linjer = [];
  const marken = [];
  const lappar = [];
  uppdrag.forEach((u) => {
    const rutt = ruttForUppdrag(u);
    const flugen = ruttPunkter(rutt?.flugen);
    if (!rutt || flugen.length < 2) return;
    const plan = ruttPunkter(rutt.planerad);
    if (plan.length >= 2) linjer.push(`<path class="kartrutt-plan" d="${ruttLinje(plan, karta)}" />`);
    const d = ruttLinje(flugen, karta);
    linjer.push(`<path class="kartrutt-flugen" d="${d}" />`);
    linjer.push(`<path class="kartrutt-traff" data-rutt-op="${escapeHtml(u.op)}" d="${d}" />`);
    const rote = ruttPunkter(rutt.rotetvaa);
    if (state.visaRote && rote.length >= 2) linjer.push(`<path class="kartrutt-rote" d="${ruttLinje(rote, karta)}" />`);
    if (rutt.statistik) linjer.push(avvikelseKryss(rutt.statistik, karta));
    plan.forEach((punkt, i) => {
      const p = proj(punkt, karta);
      const namn = rutt.planerad?.[i]?.namn || "";
      const etikett = brytpunktEtikett(namn);
      const hoger = p.x > 62 ? " hoger" : "";
      const nara = /^L1\b/i.test(namn) ? " nara" : "";
      const kort = etikett.replace(/\s+Revinge$/, "");
      marken.push(`<span class="kartbryt${hoger}${nara}" style="left:${p.x}%;top:${p.y}%" title="${escapeHtml(namn)}"><span class="kartbryt-etikett"><span class="lang">${escapeHtml(etikett)}</span><span class="kort">${escapeHtml(kort)}</span></span></span>`);
    });
    if (stor && rutt.statistik) {
      lappar.push(`<p>${escapeHtml(ruttLappText(rutt.statistik))}</p>`);
    }
  });
  const lapp = stor && lappar.length ? lappar.join("") : "";
  return { linjer: linjer.join(""), marken: marken.join(""), lapp };
}

function bindKartrutt(yta) {
  if (!yta) return;
  const tips = document.createElement("div");
  tips.className = "kartrutt-tips";
  tips.hidden = true;
  yta.appendChild(tips);
  const visa = (ev) => {
    const traff = ev.target.closest?.("[data-rutt-op]");
    if (!traff) {
      tips.hidden = true;
      return;
    }
    const rutt = state.rutter?.[traff.dataset.ruttOp];
    const punkter = ruttPunkter(rutt?.flugen);
    if (!punkter.length) return;
    const rect = yta.getBoundingClientRect();
    const x = ((ev.clientX - rect.left) / rect.width) * 100;
    const y = ((ev.clientY - rect.top) / rect.height) * 100;
    let bast = punkter[0];
    let avstand = Infinity;
    punkter.forEach((punkt) => {
      const p = proj(punkt, state.data.karta);
      const d = Math.hypot(p.x - x, p.y - y);
      if (d < avstand) {
        avstand = d;
        bast = punkt;
      }
    });
    const tid = ruttTidText(bast.t);
    const hojd = Number(bast.alt);
    tips.hidden = false;
    tips.textContent = [tid ? `Tid ${tid}` : "", Number.isFinite(hojd) ? `Höjd ${Math.round(hojd)} m` : ""].filter(Boolean).join(" · ");
    tips.style.left = `${Math.min(78, Math.max(2, x))}%`;
    tips.style.top = `${Math.min(88, Math.max(2, y - 6))}%`;
  };
  yta.addEventListener("pointermove", visa);
  yta.addEventListener("pointerdown", visa);
  yta.addEventListener("pointerleave", () => { tips.hidden = true; });
}

function kartaYtaHtml(karta, stor = false) {
  const baser = kartBaser(karta);
  const uppdrag = filtreradeKartuppdrag();
  const basNalar = baser.map((u) => {
    const p = proj(u, karta);
    const riktigBas = u.typ === "bas" || String(u.id || "").startsWith("Bas");
    const niva = riktigBas ? beredskapsniva(u.beredskap || state.data.läge?.beredskap?.krigsmakten) : null;
    const farg = niva ? ` ${niva.farg}` : "";
    const titel = niva ? `${kartEtikett(u)} · ${niva.id}` : kartEtikett(u);
    const sjobo = String(u.id || "").replace(/\s+/g, "").toUpperCase() === "OP000" ? " sjobo" : "";
    return `<span class="kartnal bas${sjobo}${farg}" style="left:${p.x}%;top:${p.y}%" title="${escapeHtml(titel)}">
      <span class="kartnal-nal" aria-hidden="true"></span>
      <span class="kartnal-huvud" aria-hidden="true"></span>
      <span class="kartnal-etikett">${escapeHtml(kartEtikett(u))}</span>
    </span>`;
  }).join("");
  const uppdragsNalar = uppdrag.map((u) => {
    const p = proj(u, karta);
    const hoger = p.x > 58 ? " hoger" : "";
    return `<span class="kartnal uppdrag${hoger}" style="left:${p.x}%;top:${p.y}%" title="${escapeHtml(u.etikett)}">
      <span class="kartnal-nal" aria-hidden="true"></span>
      <span class="kartnal-huvud" aria-hidden="true"></span>
      <span class="kartnal-etikett">${escapeHtml(u.etikett)}</span>
    </span>`;
  }).join("");
  const rutt = kartruttHtml(karta, uppdrag, stor);
  return `<span class="karta-yta">
    <img src="${escapeHtml(karta.bild)}" alt="Karta över Skåne, Själland, Bornholm och södra Östersjön" decoding="async">
    <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">${rutt.linjer}</svg>
    ${basNalar}${uppdragsNalar}${rutt.marken}
  </span>`;
}

function passaStorKarta(scen = document.querySelector("[data-karta-scen]")) {
  const img = scen?.querySelector(".karta-stor img");
  if (!scen || !img || !img.naturalWidth || !img.naturalHeight) return;
  const skala = Math.min(scen.clientWidth / img.naturalWidth, scen.clientHeight / img.naturalHeight);
  const bredd = `${Math.max(1, Math.floor(img.naturalWidth * skala))}px`;
  const hojd = `${Math.max(1, Math.floor(img.naturalHeight * skala))}px`;
  img.style.width = bredd;
  img.style.height = hojd;
  const yta = img.closest(".karta-yta");
  if (yta) {
    yta.style.width = bredd;
    yta.style.height = hojd;
  }
}

function ritaStorKarta() {
  const karta = state.data?.karta;
  const scen = document.querySelector("[data-karta-scen]");
  if (!karta || !scen) return;
  const rutt = kartruttHtml(karta, filtreradeKartuppdrag(), true);
  scen.innerHTML = `<div class="karta-stor">${kartaYtaHtml(karta, true)}</div>`;
  const lapp = document.querySelector("[data-ruttlapp]");
  if (lapp) {
    lapp.hidden = !rutt.lapp;
    lapp.innerHTML = rutt.lapp;
  }
  const img = scen.querySelector(".karta-stor img");
  const passa = () => {
    passaStorKarta(scen);
    startaKartzoom(scen, scen.querySelector(".karta-stor"), valdKartBbox());
    bindKartrutt(scen.querySelector(".karta-yta"));
  };
  if (img?.complete) passa();
  else img?.addEventListener("load", passa, { once: true });
}

function bindKartval() {
  document.querySelectorAll("[data-kartval]").forEach((knapp) => {
    knapp.addEventListener("click", () => {
      sparaKartval(knapp.dataset.kartval);
      const verktyg = document.querySelector(".karta-val");
      if (verktyg) verktyg.outerHTML = kartvalHtml();
      bindKartval();
      ritaStorKarta();
      ritaKarta();
    });
  });
  document.querySelector("[data-rote-val]")?.addEventListener("click", () => {
    state.visaRote = !state.visaRote;
    const verktyg = document.querySelector(".karta-val");
    if (verktyg) verktyg.outerHTML = kartvalHtml();
    bindKartval();
    ritaStorKarta();
    ritaKarta();
  });
}

function oppnaKarta() {
  state.kartduk?.oppna();
}

function kartBboxZoom(bbox, karta, duk) {
  if (!bbox || !karta || !duk) return null;
  const nv = proj({ lat: Number(bbox.latMax), lon: Number(bbox.lonMin) }, karta);
  const so = proj({ lat: Number(bbox.latMin), lon: Number(bbox.lonMax) }, karta);
  if (![nv.x, nv.y, so.x, so.y].every(Number.isFinite)) return null;
  const bredd = Math.max(3, so.x - nv.x) / 100;
  const hojd = Math.max(3, so.y - nv.y) / 100;
  const skala = Math.min(14, Math.max(1, 0.84 / Math.max(bredd, hojd)));
  const cx = ((nv.x + so.x) / 2) / 100;
  const cy = ((nv.y + so.y) / 2) / 100;
  return {
    skala,
    tx: (0.5 - cx) * duk.offsetWidth * skala,
    ty: (0.5 - cy) * duk.offsetHeight * skala,
  };
}

function valdKartBbox() {
  const uppdrag = filtreradeKartuppdrag();
  if (uppdrag.length !== 1) return null;
  return ruttForUppdrag(uppdrag[0])?.bbox || null;
}

function startaKartzoom(scen, duk, bbox = null) {
  if (!scen || !duk) return;
  let skala = 1;
  let tx = 0;
  let ty = 0;
  let drag = null;
  let nyp = null;
  const start = kartBboxZoom(bbox, state.data?.karta, duk);
  if (start) {
    skala = start.skala;
    tx = start.tx;
    ty = start.ty;
  }

  const applicera = () => {
    duk.style.transform = `translate(${tx}px, ${ty}px) scale(${skala})`;
  };
  const begransa = () => {
    const extraX = Math.max(0, (duk.offsetWidth * skala - scen.clientWidth) / 2);
    const extraY = Math.max(0, (duk.offsetHeight * skala - scen.clientHeight) / 2);
    tx = Math.min(extraX + 24, Math.max(-extraX - 24, tx));
    ty = Math.min(extraY + 24, Math.max(-extraY - 24, ty));
  };
  const sattSkala = (ny, ankareX, ankareY) => {
    const fore = skala;
    skala = Math.min(14, Math.max(1, ny));
    const rect = scen.getBoundingClientRect();
    const ax = (ankareX ?? rect.left + rect.width / 2) - rect.left - rect.width / 2;
    const ay = (ankareY ?? rect.top + rect.height / 2) - rect.top - rect.height / 2;
    const faktor = skala / fore;
    tx = ax - (ax - tx) * faktor;
    ty = ay - (ay - ty) * faktor;
    begransa();
    applicera();
  };

  begransa();
  applicera();

  scen.addEventListener("wheel", (ev) => {
    ev.preventDefault();
    sattSkala(skala * (ev.deltaY < 0 ? 1.12 : 1 / 1.12), ev.clientX, ev.clientY);
  }, { passive: false });

  scen.addEventListener("pointerdown", (ev) => {
    if (ev.pointerType === "mouse" && ev.button !== 0) return;
    drag = { id: ev.pointerId, x: ev.clientX, y: ev.clientY, tx, ty };
    scen.setPointerCapture?.(ev.pointerId);
  });
  scen.addEventListener("pointermove", (ev) => {
    if (!drag || drag.id !== ev.pointerId) return;
    tx = drag.tx + (ev.clientX - drag.x);
    ty = drag.ty + (ev.clientY - drag.y);
    begransa();
    applicera();
  });
  scen.addEventListener("pointerup", () => { drag = null; });
  scen.addEventListener("pointercancel", () => { drag = null; });

  scen.addEventListener("touchstart", (ev) => {
    if (ev.touches.length === 2) {
      const [a, b] = ev.touches;
      nyp = { avstand: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY), skala };
    }
  }, { passive: true });
  scen.addEventListener("touchmove", (ev) => {
    if (ev.touches.length !== 2 || !nyp) return;
    ev.preventDefault();
    const [a, b] = ev.touches;
    const avstand = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
    sattSkala(nyp.skala * (avstand / nyp.avstand), (a.clientX + b.clientX) / 2, (a.clientY + b.clientY) / 2);
  }, { passive: false });
  scen.addEventListener("touchend", () => { nyp = null; });
}

function kartEtikett(u) {
  const bas = u.typ === "bas" || String(u.id || "").startsWith("Bas");
  if (bas) {
    const delar = String(u.rubrik || u.id || "").trim().split(/\s+/);
    return delar[delar.length - 1] || String(u.id || "");
  }
  if (String(u.id || "").replace(/\s+/g, "").toUpperCase() === "OP000") {
    return String(u.rubrik || "").trim().split(/\s+/).pop() || "Sjöbo";
  }
  const nummer = String(u.id || "").replace(/^OP\s*/i, "");
  const op = nummer ? `OP ${nummer}` : String(u.id || "");
  const plats = String(u.rubrik || "").trim().split(/\s+/).pop();
  return [op, plats && plats !== u.rubrik ? plats : ""].filter(Boolean).join(" ");
}

function proj(punkt, karta) {
  const blad = state.kartduk?.aktivtBlad?.() || state.kartblad?.blad?.[0];
  if (blad) return tillProcent(punkt, blad);
  const m = karta.marginal || {};
  const u = (punkt.lon - karta.lonMin) / (karta.lonMax - karta.lonMin);
  const v = (karta.latMax - punkt.lat) / (karta.latMax - karta.latMin);
  const x = ((m.vänster || 0) + u * (karta.bredd - (m.vänster || 0) - (m.höger || 0))) / karta.bredd * 100;
  const y = ((m.topp || 0) + v * (karta.höjd - (m.topp || 0) - (m.botten || 0))) / karta.höjd * 100;
  return { x, y };
}

function ritaKonsekvenser(rot) {
  document.querySelectorAll(".konsekvenser").forEach((el) => el.remove());
  const k = state.data?.konsekvenser;
  const rader = k && synlig(k) ? (k.rader || []).filter((rad) => !["avslutad", "fullgjord", "genomford", "avtjanad", "klar", "nollstalld"].includes(String(rad.status || "").toLowerCase())) : [];
  if (!rader.length) return;
  const sektion = document.createElement("section");
  sektion.className = "konsekvenser";
  sektion.setAttribute("aria-labelledby", "konsekvenser-rubrik");
  sektion.innerHTML = '<span class="nal" aria-hidden="true">' + stiftSvg(false, "konsekvenser") + '</span><h3 id="konsekvenser-rubrik">' + escapeHtml(k.rubrik || "KONSEKVENSER") + '</h3><div class="konsekvenser-rader"></div>';
  const lista = sektion.querySelector(".konsekvenser-rader");
  for (const rad of rader) {
    const lapp = (state.data.lappar || []).find((p) => p.id === rad.lapp && synlig(p));
    const el = document.createElement(lapp ? "button" : "div");
    el.className = "konsekvens";
    if (lapp) {
      el.type = "button";
      el.setAttribute("data-oppna", lapp.id);
      el.addEventListener("click", (ev) => {
        ev.stopImmediatePropagation();
        oppna(lapp.id, "lappar");
      });
    }
    el.innerHTML = "<strong>" + escapeHtml(rad.etikett || "") + "</strong><span>" + escapeHtml(rad.korttext || rad.text || "") + "</span>";
    lista.appendChild(el);
  }
  const plats = document.getElementById("konsekvens-plats");
  sektion.classList.add("konsekvenser-filter");
  (plats || rot).appendChild(sektion);
}

window.matchMedia(SCEN_VILLKOR).addEventListener("change", () => {
  const rot = document.getElementById("tavla");
  if (rot && state.data) ritaKonsekvenser(rot);
});

async function hamtaMateriel() {
  try {
    const [flyg, forrad, bestallningar] = await Promise.all([
      fetch(`data/materiel/flygplan.json?v=20261231aa&t=${Date.now()}`, { cache: "no-store" }),
      fetch(`data/materiel/forrad.json?v=20270102u&t=${Date.now()}`, { cache: "no-store" }),
      fetch(`data/materiel/bestallningar.json?v=20270102s&t=${Date.now()}`, { cache: "no-store" }),
    ]);
    state.flygplan = flyg.ok ? await flyg.json() : null;
    state.forrad = forrad.ok ? await forrad.json() : null;
    state.bestallningar = bestallningar.ok ? await bestallningar.json() : null;
  } catch {
    state.flygplan = state.flygplan || null;
    state.forrad = state.forrad || null;
    state.bestallningar = state.bestallningar || null;
  }
}

function materielSynlig(datum) {
  if (!datum) return true;
  return String(datum) <= String(state.idag || kampanjNu().datum);
}

function flygplansregister() {
  if (!materielSynlig(state.flygplan?.datum)) return [];
  return [...(state.flygplan?.flygplan || [])].sort((a, b) => Number(a.nr) - Number(b.nr));
}

function flygbaraFranRegister() {
  const plan = flygplansregister();
  if (!plan.length) return null;
  return plan.filter((post) => String(post.status || "").toLowerCase() === "flygbar").length;
}

function verkstadPost(plan) {
  return {
    id: `verkstad-${plan.nr}`,
    typ: "verkstadskort",
    datum: state.flygplan?.datum || "",
    rubrik: `Verkstadskort ${plan.nr}`,
    avsändare: state.flygplan?.ansvarig || "Holm",
    nr: plan.nr,
  };
}

function forradPost() {
  if (!state.forrad || !materielSynlig(state.forrad.datum)) return null;
  return {
    id: "forradskort",
    typ: "forrad",
    datum: state.forrad.datum || "",
    rubrik: "Förrådsredovisning – 1. attackdivisionen",
    avsändare: "Wahlgren",
  };
}

function bestallningslista() {
  return (state.bestallningar?.bestallningar || []).filter((post) => materielSynlig(post.datum));
}

function rekvisitionPost(order) {
  return {
    id: `rekvisition-${order.nr}`,
    typ: "rekvisition",
    datum: order.datum || "",
    rubrik: `Rekvisition ${order.nr}`,
    avsändare: order.fran || "",
    nr: order.nr,
  };
}

function foljesedelPost(order) {
  return {
    id: `foljesedel-${order.nr}`,
    typ: "foljesedel",
    datum: order.beraknad_leverans || order.datum || "",
    rubrik: `Följesedel ${order.leverans_id || order.nr}`,
    avsändare: order.levererad_fran || order.till || "",
    nr: order.nr,
  };
}

function materielPoster() {
  const kort = flygplansregister().map(verkstadPost);
  const forrad = forradPost();
  const order = bestallningslista().flatMap((post) => {
    const rader = [rekvisitionPost(post)];
    if (String(post.status || "").toLowerCase() === "levererad") rader.push(foljesedelPost(post));
    return rader;
  });
  return [...kort, ...(forrad ? [forrad] : []), ...order];
}

function timText(varde) {
  const n = Number(varde);
  if (!Number.isFinite(n)) return "–";
  const decimaler = Number.isInteger(n) ? 0 : 1;
  return n.toLocaleString("sv-SE", { minimumFractionDigits: decimaler, maximumFractionDigits: decimaler });
}

function saldoText(varde, artikel) {
  const n = Number(varde);
  if (!Number.isFinite(n)) return "–";
  const decimaler = artikel === "flygbransle_m3" ? 3 : (Number.isInteger(n) ? 0 : 1);
  return n.toLocaleString("sv-SE", { minimumFractionDigits: decimaler, maximumFractionDigits: decimaler });
}

function statusEtikett(status) {
  const text = String(status || "").trim();
  if (!text) return "–";
  return text.toLocaleUpperCase("sv");
}

function historikSynlig(plan) {
  return (plan?.historik || []).filter((rad) => !rad?.date || String(rad.date) <= String(state.idag || ""));
}

function materielKortHtml() {
  return "";
}

function statusStampel(status) {
  const nyckel = String(status || "").toLowerCase();
  return {
    skickad: "SKICKAD",
    mottagen: "MOTTAGEN",
    beviljad: "BEVILJAD",
    delvis: "DELVIS BEVILJAD",
    avslagen: "AVSLAGEN",
    levererad: "LEVERERAD",
  }[nyckel] || statusEtikett(status);
}

function artikelNamn(nyckel) {
  const namn = state.forrad?.artiklar?.[nyckel]?.namn;
  if (namn) return namn;
  if (nyckel === "landstall_kontrollsats") return "Landställskontrollsats";
  return String(nyckel || "").replaceAll("_", " ");
}

function antalText(varde) {
  const n = Number(varde);
  if (!Number.isFinite(n)) return "–";
  return n.toLocaleString("sv-SE", { maximumFractionDigits: 3 });
}

function artikelEnhet(nyckel) {
  return state.forrad?.artiklar?.[nyckel]?.enhet || "";
}

function prioritetsText(varde) {
  const text = String(varde || "").trim();
  if (!text) return "–";
  return text.charAt(0).toLocaleUpperCase("sv") + text.slice(1);
}

function orderArtikelRader(order, falt) {
  return (order.artiklar || []).map((rad) => {
    const antal = rad[falt];
    const enhet = artikelEnhet(rad.artikel);
    return `<tr>
      <td>${escapeHtml(artikelNamn(rad.artikel))}</td>
      <td>${escapeHtml(saldoText(rad.antal, rad.artikel))}${enhet ? ` ${escapeHtml(enhet)}` : ""}</td>
      <td>${escapeHtml(saldoText(rad.beviljat, rad.artikel))}</td>
      <td>${escapeHtml(saldoText(falt === "levererat" ? rad.levererat : rad.beviljat, rad.artikel))}</td>
    </tr>`;
  }).join("");
}

function rekvisitionHtml(order) {
  const steg = (order.handlaggning || []).filter((rad) => materielSynlig(rad.datum)).map((rad) => `<li>${escapeHtml([rad.datum, rad.fran, rad.till, statusStampel(rad.status)].filter(Boolean).join(" · "))}</li>`).join("");
  return `<article class="rekvisitionsblankett">
    <p class="forrad-kopia">Karbonkopia</p>
    <p class="historik-huvud">Flygvapnet · F 10</p>
    <h3>Rekvisition</h3>
    <p class="rek-stampel stor">${escapeHtml(statusStampel(order.status))}</p>
    <dl class="personakt-lista">
      <div><dt>Nr</dt><dd>${escapeHtml(order.nr || "–")}</dd></div>
      <div><dt>Datum</dt><dd>${escapeHtml(order.datum || "–")}</dd></div>
      <div><dt>Från</dt><dd>${escapeHtml(order.fran || "–")}</dd></div>
      <div><dt>Till</dt><dd>${escapeHtml(order.till || "–")}</dd></div>
      <div><dt>Prioritet</dt><dd>${escapeHtml(prioritetsText(order.prioritet))}</dd></div>
      <div><dt>Beräknad leverans</dt><dd>${escapeHtml(order.beraknad_leverans || "–")}</dd></div>
    </dl>
    <table>
      <thead><tr><th>Artikel</th><th>Antal</th><th>Begärt</th><th>Beviljat</th></tr></thead>
      <tbody>${(order.artiklar || []).map((rad) => `<tr>
        <td>${escapeHtml(artikelNamn(rad.artikel))}</td>
        <td>${escapeHtml(antalText(rad.antal))}${artikelEnhet(rad.artikel) ? ` ${escapeHtml(artikelEnhet(rad.artikel))}` : ""}</td>
        <td>${escapeHtml(antalText(rad.antal))}</td>
        <td>${escapeHtml(antalText(rad.beviljat))}</td>
      </tr>`).join("")}</tbody>
    </table>
    <p class="rek-kommentar">${escapeHtml(order.kommentar || "")}</p>
    ${order.underlag ? `<p>Underlag: ${escapeHtml(order.underlag)}</p>` : ""}
    ${steg ? `<p class="historik-rubrik">Handläggning</p><ol>${steg}</ol>` : ""}
  </article>`;
}

function foljesedelHtml(order) {
  return `<article class="foljesedelblankett">
    <p class="historik-huvud">Flygvapnet · F 10</p>
    <h3>Följesedel</h3>
    <p class="rek-stampel stor">LEVERERAD</p>
    <dl class="personakt-lista">
      <div><dt>Leverans</dt><dd>${escapeHtml(order.leverans_id || "–")}</dd></div>
      <div><dt>Beställning</dt><dd>${escapeHtml(order.nr || "–")}</dd></div>
      <div><dt>Från</dt><dd>${escapeHtml(order.levererad_fran || order.till || "–")}</dd></div>
      <div><dt>Till</dt><dd>${escapeHtml(order.fran || "–")}</dd></div>
      <div><dt>Datum</dt><dd>${escapeHtml(order.beraknad_leverans || order.datum || "–")}</dd></div>
    </dl>
    <table>
      <thead><tr><th>Artikel</th><th>Levererat</th></tr></thead>
      <tbody>${(order.artiklar || []).map((rad) => `<tr>
        <td>${escapeHtml(artikelNamn(rad.artikel))}</td>
        <td>${escapeHtml(antalText(rad.levererat))}${artikelEnhet(rad.artikel) ? ` ${escapeHtml(artikelEnhet(rad.artikel))}` : ""}</td>
      </tr>`).join("")}</tbody>
    </table>
    <p class="rek-kommentar">${escapeHtml(order.kommentar || "")}</p>
    ${underskrifterHtml(order.underskrifter)}
  </article>`;
}

function underskrifterHtml(rader) {
  if (!Array.isArray(rader) || !rader.length) return "";
  return `<div class="underskrifter">${rader.map((rad) => {
    const tecken = rad.namnteckning
      ? escapeHtml(rad.namnteckning)
      : '<span class="underskrift-tom" aria-hidden="true"></span>';
    return `<div class="underskrift stil-${escapeHtml(rad.stil || "penna")}">
    <p class="underskrift-roll">${escapeHtml(rad.roll || "")}</p>
    <p class="underskrift-namnteckning">${tecken}</p>
    <p class="underskrift-namn">${escapeHtml([rad.grad, rad.namn].filter(Boolean).join(" "))}</p>
    <p>${escapeHtml(rad.befattning || "")}</p>
    <p>${escapeHtml([rad.ort, rad.datum].filter(Boolean).join(", "))}</p>
  </div>`;
  }).join("")}</div>`;
}

function visaUnderskrifter(post) {
  const block = underskrifterHtml(post?.underskrifter);
  if (!block) return;
  const kropp = document.getElementById("lasare-kropp");
  const skanning = kropp.querySelector(".tidning-sida, img.stor-bild");
  const original = Boolean(post.pdf) || /\.(webp|png|jpe?g|pdf)$/i.test(String(post.fil || ""));
  if (skanning && original) {
    const ram = document.createElement("div");
    ram.className = "lapp-skanning";
    skanning.replaceWith(ram);
    ram.appendChild(skanning);
    ram.insertAdjacentHTML("beforeend", `<div class="underskrift-overlay">${block}</div>`);
    return;
  }
  kropp.insertAdjacentHTML("beforeend", block);
}

function passaSigneradSkanning() {
  const ram = document.querySelector("#lasare .lapp-skanning");
  const img = ram?.querySelector("img");
  const scen = ram?.closest(".tidning-scen") || document.getElementById("lasare-kropp");
  if (!ram || !img || !scen) return;
  const passa = () => {
    if (!img.naturalWidth || !img.naturalHeight) return;
    const skala = Math.min(
      1,
      Math.max(0.2, (scen.clientWidth - 16) / img.naturalWidth),
      Math.max(0.2, (scen.clientHeight - 16) / img.naturalHeight),
    );
    img.style.width = `${Math.round(img.naturalWidth * skala)}px`;
    img.style.height = "auto";
  };
  if (img.complete) passa();
  else img.addEventListener("load", passa, { once: true });
}

function hittaBestallning(nr) {
  return bestallningslista().find((post) => String(post.nr) === String(nr)) || null;
}

function oppnaRekvisition(nr) {
  const order = hittaBestallning(nr);
  if (!order) return;
  const post = rekvisitionPost(order);
  state.oppen = post;
  state.oppenSektion = "materiel";
  state.tidigareFokus = document.activeElement;
  markRead(post.id);
  document.getElementById("lasare-rubrik").textContent = post.rubrik;
  document.getElementById("lasare-meta").textContent = [post.datum, statusStampel(order.status)].filter(Boolean).join(" · ");
  document.querySelector("#lasare .ark")?.classList.remove("vykort-ark");
  document.getElementById("lasare").classList.remove("tidning-lasvy", "karta-lasvy", "dagbok-lasvy", "journal-lasvy", "materiel-lasvy", "personakt-lasvy", "hylla-lasvy", "forarkort-lasvy");
  document.getElementById("lasare").classList.add("materiel-lasvy");
  visaLasareArkiv(post);
  document.getElementById("lasare-kropp").innerHTML = rekvisitionHtml(order);
  document.getElementById("lasare").hidden = false;
  document.getElementById("lasare-stang").focus();
  rita();
}

function oppnaFoljesedel(nr) {
  const order = hittaBestallning(nr);
  if (!order || String(order.status || "").toLowerCase() !== "levererad") return;
  const post = foljesedelPost(order);
  state.oppen = post;
  state.oppenSektion = "materiel";
  state.tidigareFokus = document.activeElement;
  markRead(post.id);
  document.getElementById("lasare-rubrik").textContent = post.rubrik;
  document.getElementById("lasare-meta").textContent = [post.datum, post.avsändare].filter(Boolean).join(" · ");
  document.querySelector("#lasare .ark")?.classList.remove("vykort-ark");
  document.getElementById("lasare").classList.remove("tidning-lasvy", "karta-lasvy", "dagbok-lasvy", "journal-lasvy", "materiel-lasvy", "personakt-lasvy", "hylla-lasvy", "forarkort-lasvy");
  document.getElementById("lasare").classList.add("materiel-lasvy");
  visaLasareArkiv(post);
  document.getElementById("lasare-kropp").innerHTML = foljesedelHtml(order);
  document.getElementById("lasare").hidden = false;
  document.getElementById("lasare-stang").focus();
  rita();
}

function oppnaVerkstad(nr) {
  const plan = flygplansregister().find((post) => String(post.nr) === String(nr));
  if (!plan) return;
  const post = verkstadPost(plan);
  state.oppen = post;
  state.oppenSektion = "materiel";
  state.tidigareFokus = document.activeElement;
  markRead(post.id);
  document.getElementById("lasare-rubrik").textContent = `Historikkort ${plan.nr}`;
  document.getElementById("lasare-meta").textContent = [state.flygplan?.ansvarig, state.flygplan?.datum].filter(Boolean).join(" · ");
  document.querySelector("#lasare .ark")?.classList.remove("vykort-ark");
  document.getElementById("lasare").classList.remove("tidning-lasvy", "karta-lasvy", "dagbok-lasvy", "journal-lasvy", "materiel-lasvy", "personakt-lasvy", "hylla-lasvy", "forarkort-lasvy");
  document.getElementById("lasare").classList.add("materiel-lasvy");
  visaLasareArkiv(post);
  document.getElementById("lasare-kropp").innerHTML = historikkortHtml(plan);
  document.getElementById("lasare").hidden = false;
  document.getElementById("lasare-stang").focus();
  rita();
}

function historikkortHtml(plan) {
  const rader = historikSynlig(plan).map((rad) => `<li>
    <span class="historik-datum">${escapeHtml(rad.date || "")}</span>
    <span>${escapeHtml([rad.uppdrag, rad.förare, rad.händelse].filter(Boolean).join(" · "))}</span>
  </li>`).join("") || "<li>Ingen historik införd.</li>";
  const anm = (plan.anmarkningar || []).map((rad) => `<li>${escapeHtml(rad)}</li>`).join("");
  return `<article class="historikkort">
    <p class="historik-huvud">Flygvapnet · F 10<br>Tekniska avdelningen</p>
    <h3>Historikkort – ${escapeHtml(plan.nr)}</h3>
    <p class="historik-stampel">${escapeHtml(statusEtikett(plan.status))}</p>
    <dl class="historik-data">
      <div><dt>Typ</dt><dd>${escapeHtml(plan.typ || "–")}</dd></div>
      <div><dt>Motor</dt><dd>${escapeHtml(plan.motor || "–")}</dd></div>
      <div><dt>Bas</dt><dd>${escapeHtml(String(plan.bas || "–").replace("BAS-", ""))}</dd></div>
      <div><dt>Förare</dt><dd>${escapeHtml(plan.förare || "–")}</dd></div>
      <div><dt>Gångtid</dt><dd>${escapeHtml(timText(plan.gangtid_tim))} h</dd></div>
      <div><dt>Landningar</dt><dd>${escapeHtml(saldoText(plan.landningar))}</dd></div>
      <div><dt>Senaste tillsyn</dt><dd>${escapeHtml([plan.senaste_tillsyn?.date, plan.senaste_tillsyn?.typ].filter(Boolean).join(" · ") || "–")}</dd></div>
      <div><dt>Nästa tillsyn</dt><dd>${escapeHtml(timText(plan.nasta_tillsyn_vid_tim))} h</dd></div>
    </dl>
    ${anm ? `<p class="historik-rubrik">Anmärkningar</p><ul class="historik-anm">${anm}</ul>` : ""}
    <p class="historik-rubrik">Historik</p>
    <ol class="historik-lista">${rader}</ol>
    <p class="historik-signatur">G. Holm</p>
  </article>`;
}

function forradAndring(artikel, bas) {
  const logg = (state.forrad?.logg || []).filter((rad) => (!rad.datum || String(rad.datum) <= String(state.idag || "")) && (!rad.bas || rad.bas === bas));
  return logg.reduce((sum, rad) => sum + Number(rad.förändringar?.[artikel] || 0), 0);
}

function forradCell(artikel, bas, saldo) {
  const grans = Number(state.forrad?.bristgrans_pa_aktuell_bas?.[artikel]);
  const brist = Number.isFinite(grans) && Number(saldo) <= grans;
  const delta = forradAndring(artikel, bas);
  const tidigare = Number(saldo) - delta;
  const andrad = delta !== 0 && Number.isFinite(tidigare);
  const tal = andrad
    ? `<span class="forrad-struken">${escapeHtml(saldoText(tidigare, artikel))}</span> <span class="forrad-hand">${escapeHtml(saldoText(saldo, artikel))}</span>`
    : `<span>${escapeHtml(saldoText(saldo, artikel))}</span>`;
  return `${tal}${brist ? ' <span class="forrad-brist">BRIST</span>' : ""}`;
}

function forradBlankettHtml(stor = false) {
  const data = state.forrad;
  if (!data) return "";
  const revinge = data.baser?.["BAS-REVINGE"]?.behallning || {};
  const sjobo = data.baser?.["BAS-SJOBO"]?.behallning || {};
  const rader = Object.entries(data.artiklar || {}).map(([nyckel, artikel]) => {
    const anm = artikel.anmärkning || artikel.enhet || "";
    return `<tr>
      <td>${escapeHtml(artikel.namn || nyckel)}</td>
      <td>${forradCell(nyckel, "BAS-REVINGE", revinge[nyckel])}</td>
      <td>${forradCell(nyckel, "BAS-SJOBO", sjobo[nyckel])}</td>
      <td>${escapeHtml(anm)}</td>
    </tr>`;
  }).join("");
  return `<article class="forradblankett${stor ? " stor" : ""}">
    <p class="forrad-kopia">Karbonkopia</p>
    <p class="historik-huvud">Flygvapnet · F 10</p>
    <h3>Förrådsredovisning – 1. attackdivisionen</h3>
    <p>Läge ${escapeHtml(data.datum || "")} · aktuell bas ${escapeHtml(String(data.aktuell_bas || "").replace("BAS-", ""))}</p>
    <table>
      <thead><tr><th>Artikel</th><th>Revinge</th><th>Sjöbo</th><th>Anm.</th></tr></thead>
      <tbody>${rader}</tbody>
    </table>
    <p class="forrad-fot">${escapeHtml(data.ansvar || "")}</p>
  </article>`;
}

function oppnaForrad() {
  const post = forradPost();
  if (!post) return;
  state.oppen = post;
  state.oppenSektion = "materiel";
  state.tidigareFokus = document.activeElement;
  markRead(post.id);
  document.getElementById("lasare-rubrik").textContent = post.rubrik;
  document.getElementById("lasare-meta").textContent = [post.avsändare, post.datum].filter(Boolean).join(" · ");
  document.querySelector("#lasare .ark")?.classList.remove("vykort-ark");
  document.getElementById("lasare").classList.remove("tidning-lasvy", "karta-lasvy", "dagbok-lasvy", "journal-lasvy", "materiel-lasvy", "personakt-lasvy", "hylla-lasvy", "forarkort-lasvy");
  document.getElementById("lasare").classList.add("materiel-lasvy");
  visaLasareArkiv(post);
  document.getElementById("lasare-kropp").innerHTML = forradBlankettHtml(true);
  document.getElementById("lasare").hidden = false;
  document.getElementById("lasare-stang").focus();
  rita();
}

function ritaTavla() {
  const alla = sortera(state.data.lappar || []).filter((l) => synlig(l) && matchar(l) && !arArkiverad(l));
  const rot = document.getElementById("tavla");
  const filtrerat = Boolean(state.uppdrag || state.avsandare);
  const materiel = filtrerat ? "" : `${personaktKortHtml()}${materielKortHtml()}`;
  rot.innerHTML = (materiel || alla.length)
    ? `${materiel}${tavlaLapparHtml(alla)}`
    : `<p class="tom">${filtrerat ? "Inga lappar för det filtret." : "Tavlan är tom."}</p>`;
  ritaKonsekvenser(rot);
  document.querySelectorAll("[data-oppna]").forEach((btn) => {
    btn.addEventListener("click", () => oppna(btn.dataset.oppna, "lappar"));
  });
  document.querySelectorAll("[data-verkstad]").forEach((btn) => {
    btn.addEventListener("click", () => oppnaVerkstad(btn.dataset.verkstad));
  });
  document.querySelector("[data-forrad]")?.addEventListener("click", () => oppnaForrad());
  document.querySelector("[data-personakt]")?.addEventListener("click", () => oppnaPersonakt());
  document.querySelectorAll("[data-rekvisition]").forEach((btn) => {
    btn.addEventListener("click", () => oppnaRekvisition(btn.dataset.rekvisition));
  });
  document.querySelectorAll("[data-foljesedel]").forEach((btn) => {
    btn.addEventListener("click", () => oppnaFoljesedel(btn.dataset.foljesedel));
  });
  sakraKork();
}

function ritaArkiv() {
  const hog = document.getElementById("arkiv");
  const grupper = arkivHogar();
  if (!grupper.length) {
    hog.innerHTML = "<p>Arkivet är tomt.</p>";
    return;
  }
  hog.innerHTML = grupper.map((grupp) => `<button type="button" class="arkiv-hog-knapp" data-hog="${escapeHtml(grupp.id)}" aria-label="${escapeHtml(grupp.etikett)}, ${grupp.poster.length} arkiverade">
    <span class="arkiv-hog-blad" aria-hidden="true"></span>
    <span class="arkiv-hog-antal">${grupp.poster.length}</span>
    <span class="arkiv-hog-etikett">${escapeHtml(grupp.etikett)}</span>
  </button>`).join("");
  hog.querySelectorAll("[data-hog]").forEach((btn) => {
    btn.addEventListener("click", () => oppnaHog(btn.dataset.hog));
  });
}

function ritaDcs() {
  const lank = document.getElementById("dcs-lank");
  if (!lank) return;
  const op = String(state.data?.läge?.uppdragsklocka?.op || "").trim();
  lank.href = op ? `krigsfall://starta/${op}` : "krigsfall://starta";
}

function vhsEtikett(post) {
  const [år, man, dag] = String(post.datum || "").split("-");
  const datum = år && man && dag ? `${Number(dag)}/${Number(man)} -${String(år).slice(2)}` : "";
  return [post.avsändare, post.rubrik, datum].filter(Boolean).join(" ");
}

const DYMOFARG = ["svart", "rod", "bla"];

function dymoRemsa(post, i) {
  const farg = DYMOFARG[i % DYMOFARG.length];
  const lut = i % 2 === 0 ? -2.2 : 1.7;
  return `<span class="dymo-remsa ${farg}" style="--lut:${lut}deg">${escapeHtml(vhsEtikett(post))}</span>`;
}

function vhsLadaHtml(grupp) {
  const band = grupp.poster.map((rad, i) => `<button type="button" class="vhs-band" data-vhs="${escapeHtml(rad.post.id)}" aria-label="Spela ${escapeHtml(rad.post.rubrik || "TV-inslag")}">
    <span class="vhs-etikett">${dymoRemsa(rad.post, i)}</span>
  </button>`).join("");
  return `<div class="vhs-lada" style="--antal:${grupp.poster.length}" aria-label="TV, ${grupp.poster.length} arkiverade band">
    <p class="vhs-lada-etikett">TV</p>
    <div class="vhs-rad">${band}</div>
  </div>`;
}

function kassettLadaHtml(grupp) {
  const band = grupp.poster.map((rad, i) => `<button type="button" class="kassett" data-kassett="${escapeHtml(rad.post.id)}" aria-label="Spela ${escapeHtml(rad.post.rubrik || "radioinslag")}">
    <span class="kassett-etikett">${dymoRemsa(rad.post, i)}</span>
  </button>`).join("");
  return `<div class="kassett-lada" style="--antal:${grupp.poster.length}" aria-label="Radio, ${grupp.poster.length} arkiverade kassetter">
    <p class="vhs-lada-etikett">Radio</p>
    <div class="kassett-rad">${band}</div>
  </div>`;
}

async function spelaArkivRadio(id) {
  const post = (state.data.radio || []).find((p) => p.id === id);
  if (!post) return;
  state.radioArkivId = id;
  await startaRadio(id, true, true);
  document.getElementById("radio-tillbaka").hidden = false;
  document.querySelector(".radio")?.scrollIntoView({ block: "nearest" });
}

async function spelaArkivTv(id) {
  const post = (state.data.tv || []).find((p) => p.id === id);
  if (!post) return;
  state.tvArkivId = id;
  await startaTv(id, true, true);
  document.getElementById("tv-tillbaka").hidden = false;
  document.getElementById("tv-enhet")?.scrollIntoView?.({ block: "nearest" });
  document.querySelector(".tv-enhet")?.scrollIntoView({ block: "nearest" });
}

function ritaArkiveraAllt() {
  const knapp = document.getElementById("arkivera-allt");
  knapp.hidden = !synligaOarkiverade().length;
}

function tavlaLapparHtml(alla) {
  const dag = "1987-01-08";
  const listor = alla.filter((lapp) => lapp.datum === dag && (lapp.typ === "tjänstgöringslista" || lapp.typ === "permissionslista"));
  const ovriga = alla.filter((lapp) => !listor.includes(lapp));
  const grupp = listor.length ? `<section class="dagslista" aria-label="Dagslista 8 januari 1987">
    <span class="dagslista-klammer" aria-hidden="true"></span>
    <p class="dagslista-rubrik">Dagslista 8 januari 1987</p>
    <div class="dagslista-lappar">${listor.map((lapp) => kort(lapp, false)).join("")}</div>
  </section>` : "";
  return `${grupp}${ovriga.map((lapp, i) => kort(lapp, i === 0 && !listor.length)).join("")}`;
}

function kort(lapp, nyast, arkiv = false) {
  const ny = arNy(lapp);
  const rot = rotation(lapp.id);
  const stampel = lapp.stämpel || (lapp.status === "utförd" ? "UTFÖRT" : "");
  const slitage = papperslitage(lapp);
  const tejp = slitage.tejp;
  const klass = [
    "lapp",
    tejp ? "tejpad" : "",
    slitage.hundora ? "hundora" : "",
    slitage.kaffe ? "kaffe" : "",
    slitage.veck ? "veck" : "",
    nyast ? "nyast" : "",
    ny ? "olast ny" : "",
    lapp.typ === "personlig" ? "personlig" : "",
    lapp.typ === "hemlig" ? "kuvert" : "",
    lapp.typ === "fjärrskrift" || lapp.typ === "fra-utdrag" ? "telex" : "",
    lapp.typ === "tjänstgöringslista" ? "stencil tjanst" : "",
    lapp.typ === "permissionslista" ? "permission" : "",
    lapp.typ === "väderprognos" ? "vaderblankett" : "",
    lapp.typ === "flygplansstatus" ? "verkstadskort" : "",
    lapp.typ === "sambandsschema" ? "samband" : "",
    lapp.typ === "divisionsorder" ? "divisionsorder" : "",
    lapp.typ === "spaningsfoto" ? "spaning" : "",
    arkiv || lapp.status === "utförd" ? "utford" : "",
    (state.data?.konsekvenser?.rader || []).some((rad) => rad.lapp === lapp.id) ? "konsekvenslapp" : "",
  ].filter(Boolean).join(" ");
  return `<button type="button" class="${klass}" data-oppna="${escapeHtml(lapp.id)}" style="--rot:${rot}deg;--gulning:${slitage.gulning};--notning:${slitage.notning}">
    <span class="nal" aria-hidden="true">${stiftSvg(ny, lapp.id)}</span>
    ${ny ? '<span class="nytt">NYTT</span>' : ""}
    ${tejp ? '<span class="tejp" aria-hidden="true"></span>' : ""}
    ${stampel ? `<span class="stampel">${escapeHtml(stampel)}</span>` : ""}
    <span class="lapp-avs">${escapeHtml(lapp.avsändare || "")}</span>
    <span class="lapp-datum">${escapeHtml([lapp.datum, lapp.klockslag, lapp.uppdrag].filter(Boolean).join(" · "))}</span>
    <span class="lapp-rubrik">${escapeHtml(lapp.rubrik || "")}</span>
    ${lapp.typ === "spaningsfoto" && lapp.fil ? `<img class="spaning-mini" src="${escapeHtml(lapp.fil)}" alt="">` : ""}
  </button>`;
}

function vykortSynliga() {
  return sortera(state.data.vykort || []).filter((k) => synlig(k) && matcharVykort(k) && !arArkiverad(k));
}

function matcharVykort(kort) {
  if (state.uppdrag && kort.op !== state.uppdrag) return false;
  if (state.avsandare && kort.avsändare !== state.avsandare) return false;
  return true;
}

function ritaVykort() {
  const host = document.getElementById("vykort-horn");
  const lista = document.getElementById("vykort-aldre");
  const alla = vykortSynliga();
  if (!alla.length) {
    host.innerHTML = `<div class="posthorn tomhorn"><span class="postetikett">Post</span></div>`;
    lista.hidden = true;
    lista.innerHTML = "";
    return;
  }
  const valt = alla.find((k) => k.id === state.vykortValt) || alla[0];
  state.vykortValt = valt.id;
  const aldre = alla.filter((k) => k.id !== valt.id);
  host.innerHTML = vykortHtml(valt);
  host.querySelector("[data-vykort]")?.addEventListener("click", () => oppnaVykort(valt.id));
  if (!aldre.length) {
    lista.hidden = true;
    lista.innerHTML = "";
    return;
  }
  lista.hidden = false;
  lista.innerHTML = aldre.map((kort) => `<li>
    <button type="button" data-aldre-vykort="${escapeHtml(kort.id)}">
      <span>${escapeHtml(kort.datum)}${kort.klockslag ? " " + escapeHtml(kort.klockslag) : ""} · ${escapeHtml(kort.avsändare || "Vykort")}</span>
    </button>
  </li>`).join("");
  lista.querySelectorAll("[data-aldre-vykort]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.vykortValt = btn.dataset.aldreVykort;
      ritaVykort();
    });
  });
}

function vykortHtml(kort) {
  const rot = rotation(kort.id);
  return `<button type="button" class="vykort" data-vykort="${escapeHtml(kort.id)}" style="--rot:${rot}deg" aria-label="Vykort från ${escapeHtml(kort.avsändare || "")}, framsida. Klicka för att förstora.">
    <span class="nal" aria-hidden="true">${stiftSvg(arNy(kort), kort.id)}</span>
    <span class="vykort-inre">
      <span class="vykort-sida fram"><img src="${escapeHtml(kort.fram)}" alt="Vykortets framsida"></span>
    </span>
  </button>`;
}

function oppnaVykort(id) {
  const kort = (state.data.vykort || []).find((p) => p.id === id);
  if (!kort) return;
  state.oppen = kort;
  state.oppenSektion = "vykort";
  state.vykortLasareVand = false;
  state.tidigareFokus = document.activeElement;
  markRead(id);
  document.getElementById("lasare-rubrik").textContent = `Vykort från ${kort.avsändare || "Hemifrån"}`;
  document.getElementById("lasare-meta").textContent = [kort.datum, kort.klockslag, kort.op].filter(Boolean).join(" · ");
  document.querySelector("#lasare .ark")?.classList.add("vykort-ark");
  visaLasareArkiv(kort);
  const kropp = document.getElementById("lasare-kropp");
  kropp.innerHTML = vykortLasareHtml(kort);
  document.getElementById("lasare").hidden = false;
  document.getElementById("lasare-stang").focus();
  kropp.querySelector("[data-vykort-lasare]")?.addEventListener("click", klickLasareVykort);
  rita();
}

function vykortLasareHtml(kort) {
  const rader = (kort.meddelande || []).map((rad, i) => {
    const lut = ((i % 3) - 1) * 0.7;
    const skjut = (i % 2) * 3;
    return `<span class="handrad" style="--lut:${lut}deg;--skjut:${skjut}px">${escapeHtml(rad)}</span>`;
  }).join("");
  const adress = (kort.adress || []).map((rad) => `<span>${escapeHtml(rad)}</span>`).join("");
  return `<button type="button" class="vykort vykort-stor" data-vykort-lasare aria-label="Förstorat vykort, framsida. Klicka för att vända.">
    <span class="vykort-inre">
      <span class="vykort-sida fram"><img src="${escapeHtml(kort.fram)}" alt="Vykortets framsida"></span>
      <span class="vykort-sida bak">
        <span class="vykort-papper">
          <span class="vykort-text">${rader}</span>
          <span class="vykort-adress">${adress}</span>
          <span class="vykort-frimarke" aria-hidden="true"><span>SVERIGE</span></span>
        </span>
      </span>
    </span>
  </button>`;
}

function klickLasareVykort(ev) {
  ev.stopPropagation();
  const el = ev.currentTarget;
  if (!state.vykortLasareVand) {
    state.vykortLasareVand = true;
    el.classList.add("vand");
    el.setAttribute("aria-label", "Förstorat vykort, baksida. Klicka för att lägga tillbaka.");
    return;
  }
  stang();
}

const GRADER = ["Löjtnant", "Kapten", "Major", "Överstelöjtnant"];

function loggSynlig(post) {
  if (!post?.datum) return false;
  if (String(post.datum) < "1987-01-01") return false;
  if (state.idag && String(post.datum) > String(state.idag)) return false;
  if (String(post.resultat || "").toLowerCase() === "planerat") return false;
  return true;
}

function loggTyp(post) {
  const typ = String(post?.typ || "").trim().toLowerCase();
  if (typ === "ovning" || typ === "övning") return "ovning";
  if (typ === "skarp") return "skarp";
  return /^OP\b/i.test(String(post?.op || "").trim()) ? "skarp" : "ovning";
}

function synligaLoggposter() {
  return [...(state.data.flygdagbok?.poster || [])]
    .filter(loggSynlig)
    .sort((a, b) => String(b.datum).localeCompare(String(a.datum), "sv"));
}

function skarpaLoggposter() {
  return synligaLoggposter().filter((post) => loggTyp(post) === "skarp");
}

function moNummer(varde) {
  const traff = String(varde || "").toUpperCase().replaceAll("Ö", "O").match(/M[OÖ]-?\s*0*(\d{1,2})\b/);
  return traff ? Number(traff[1]) : 0;
}

function metodChecklista() {
  const franBok = metodovningPoster()
    .map((ovning) => ({
      kod: ovning.kod || `MÖ-${String(moNummer(ovning.id) || "").padStart(2, "0")}`,
      namn: ovning.namn || "",
      nr: moNummer(ovning.kod || ovning.id),
    }))
    .filter((ovning) => ovning.nr >= 1 && ovning.nr <= 16)
    .sort((a, b) => a.nr - b.nr);
  if (franBok.length) return franBok;
  return Array.from({ length: 16 }, (_, i) => ({
    kod: `MÖ-${String(i + 1).padStart(2, "0")}`,
    namn: "",
    nr: i + 1,
  }));
}

function ovningGodkand(kod) {
  const nr = moNummer(kod);
  if (!nr) return false;
  return synligaLoggposter().some((post) => (
    loggTyp(post) === "ovning"
    && moNummer(post.op) === nr
    && String(post.resultat || "").trim().toLocaleUpperCase("sv") === "GENOMFÖRD"
  ));
}

function synligaUtmarkelser() {
  return [...(state.data.flygdagbok?.utmarkelser || [])].filter((u) => {
    if (!u?.datum) return true;
    if (String(u.datum) < "1987-01-01") return false;
    return !state.idag || String(u.datum) <= String(state.idag);
  });
}

function gradMarke(grad) {
  const antal = { Löjtnant: 2, Kapten: 3, Major: 1, Överstelöjtnant: 2 }[grad] || 2;
  const bredd = 8 + antal * 14;
  const stjarnor = Array.from({ length: antal }, (_, i) => {
    const x = 8 + i * 14;
    return `<polygon points="${x},3 ${x + 2.4},8.4 ${x + 8},8.6 ${x + 3.6},12 ${x + 5},17.4 ${x},14.2 ${x - 5},17.4 ${x - 3.6},12 ${x - 8},8.6 ${x - 2.4},8.4" fill="#d4b15a"/>`;
  }).join("");
  return `<svg viewBox="0 0 ${bredd} 22" width="${bredd}" height="22" aria-hidden="true">${stjarnor}</svg>`;
}

async function hamtaLageskarta() {
  try {
    const res = await fetch(`data/lageskarta/index.json?v=20270102q&t=${Date.now()}`, { cache: "no-store" });
    state.lageskartaIndex = res.ok ? await res.json() : null;
  } catch {
    state.lageskartaIndex = state.lageskartaIndex || null;
  }
}

function startaLageskarta() {
  state.lageskarta = skapaLageskarta({
    blad: () => state.kartblad,
    index: () => state.lageskartaIndex,
    stangKarta: () => state.kartduk?.stang(),
    lagetPer: (lage) => {
      const nu = kampanjNu();
      if (lage.datum === nu.datum) return `${nu.datumText} ${nu.klocka}`.toUpperCase();
      return lage.lagetPer;
    },
  });
  state.lageskarta.binda();
  state.lageskarta.oppnaFranHash();
}

async function hamtaKartblad() {
  try {
    const res = await fetch(`data/karta/blad.json?v=20270102k&t=${Date.now()}`, { cache: "no-store" });
    state.kartblad = res.ok ? await res.json() : null;
  } catch {
    state.kartblad = state.kartblad || null;
  }
}

function kartOverlayHtml(blad) {
  const niva = blad.nivaer[blad.nivaer.length - 1];
  const karta = state.data.karta;
  const baser = kartBaser(karta);
  const uppdrag = filtreradeKartuppdrag();
  const punkt = (p) => {
    const q = tillProcent(p, blad);
    return { x: (q.x / 100) * niva.bredd, y: (q.y / 100) * niva.hojd };
  };
  const nalar = [...baser, ...uppdrag].map((u) => {
    const p = punkt(u);
    const bas = baser.includes(u);
    return `<button type="button" class="kartnal ${bas ? "bas" : "uppdrag"}" data-kartnal="${escapeHtml(u.id)}" style="left:${p.x}px;top:${p.y}px" title="${escapeHtml(u.rubrik || u.etikett || u.id)}"><span class="kartnal-etikett">${escapeHtml(bas ? kartEtikett(u) : (u.etikett || u.id))}</span></button>`;
  }).join("");
  const linjer = [];
  uppdrag.forEach((u) => {
    const rutt = ruttForUppdrag(u);
    if (!rutt) return;
    const linje = (lista) => ruttPunkter(lista).map((p, i) => {
      const q = punkt(p);
      return `${i ? "L" : "M"} ${q.x.toFixed(1)} ${q.y.toFixed(1)}`;
    }).join(" ");
    const plan = ruttPunkter(rutt.planerad);
    if (plan.length >= 2) linjer.push(`<path class="kartrutt-plan" d="${linje(rutt.planerad)}" />`);
    if (ruttPunkter(rutt.flugen).length >= 2) linjer.push(`<path class="kartrutt-flugen" d="${linje(rutt.flugen)}" />`);
    if (state.visaRote && ruttPunkter(rutt.rotetvaa).length >= 2) linjer.push(`<path class="kartrutt-rote" d="${linje(rutt.rotetvaa)}" />`);
  });
  const bryt = uppdrag.flatMap((u) => {
    const rutt = ruttForUppdrag(u);
    return (rutt?.planerad || []).map((punktNamn) => {
      const p = punkt(punktNamn);
      return `<span class="kartbryt" style="left:${p.x}px;top:${p.y}px"><span class="kartbryt-etikett">${escapeHtml(brytpunktEtikett(punktNamn.namn))}</span></span>`;
    });
  }).join("");
  return `<svg viewBox="0 0 ${niva.bredd} ${niva.hojd}" width="${niva.bredd}" height="${niva.hojd}">${linjer.join("")}</svg>${nalar}${bryt}`;
}

function kartInfoHtml(id) {
  const post = synligaLoggposter().find((p) => kartUppdragId(p) === id) || synligaLoggposter().find((p) => String(p.op) === String(id));
  const bas = (state.data?.karta?.uppdrag || []).find((u) => u.id === id);
  if (!post && bas) {
    return `<h3>${escapeHtml(bas.rubrik || bas.id)}</h3><p>${escapeHtml(String(bas.lat))} N, ${escapeHtml(String(bas.lon))} Ö</p>`;
  }
  if (!post) return "<p>Välj en flygning eller en nål.</p>";
  const rutt = state.rutter?.[post.op];
  const bryt = (rutt?.planerad || []).map((p) => escapeHtml(p.namn)).join(" · ");
  const tid = post.flygtid_sek ? `${Math.floor(post.flygtid_sek / 60)} min ${post.flygtid_sek % 60} s` : `${post.flygtid_min || "–"} min`;
  return `<h3>${escapeHtml(post.op || "")}</h3>
    <p>${escapeHtml(post.datum || "")}</p>
    <p>${escapeHtml(post.uppdrag || "")}</p>
    <p>Flygtid ${escapeHtml(tid)}</p>
    <p>${escapeHtml(post.resultat || "")}</p>
    <p>${bryt || "Inga brytpunkter"}</p>
    <p><button type="button" data-kart-dagbok>Flygdagbok</button>
    <button type="button" data-kart-dok>Dokument</button></p>`;
}

function startaKartduk() {
  state.kartduk = skapaKartduk({
    blad: () => state.kartblad,
    overlayHtml: (blad) => kartOverlayHtml(blad),
    infoHtml: () => kartInfoHtml(state.kartVald),
    valdBbox: () => {
      const uppdrag = filtreradeKartuppdrag();
      if (uppdrag.length !== 1) return null;
      return ruttForUppdrag(uppdrag[0])?.bbox || null;
    },
    bindOverlay: (overlay) => {
      overlay.querySelectorAll("[data-kartnal]").forEach((knapp) => {
        knapp.addEventListener("click", (ev) => {
          ev.stopPropagation();
          state.kartVald = knapp.dataset.kartnal;
          state.kartduk.rita();
        });
      });
    },
    efterRita: () => {
      const filter = document.getElementById("kartduk-filter");
      if (filter) {
        filter.innerHTML = kartvalHtml();
        filter.querySelectorAll("[data-kartval]").forEach((knapp) => {
          knapp.addEventListener("click", () => {
            sparaKartval(knapp.dataset.kartval);
            const vald = filtreradeKartuppdrag();
            if (vald.length === 1) {
              state.kartVald = vald[0].id;
              const bbox = ruttForUppdrag(vald[0])?.bbox;
              if (bbox) state.kartduk.zoomaTillBbox(bbox);
            }
            state.kartduk.rita();
          });
        });
        filter.querySelector("[data-rote-val]")?.addEventListener("click", () => {
          state.visaRote = !state.visaRote;
          state.kartduk.rita();
        });
      }
      document.querySelector("[data-kart-dagbok]")?.addEventListener("click", () => oppnaFlygbok());
      document.querySelector("[data-kart-dok]")?.addEventListener("click", () => {
        const post = synligaLoggposter().find((p) => kartUppdragId(p) === state.kartVald);
        const kod = String(post?.op || "").replace("-", "");
        const lapp = (state.data?.lappar || []).find((l) => synlig(l) && String(l.uppdrag || "").replace("-", "") === kod);
        if (lapp) oppna(lapp.id, "lappar");
      });
    },
  });
  state.kartduk.binda();
  state.kartduk.oppnaFranHash();
}

async function hamtaRutter() {
  const rutter = {};
  try {
    const res = await fetch(`data/rutter/flygrutter.json?v=20270102u&t=${Date.now()}`, { cache: "no-store" });
    const lista = res.ok ? await res.json() : [];
    for (const rad of Array.isArray(lista) ? lista : []) {
      const id = String(rad?.id || "").trim();
      if (!id) continue;
      rutter[id] = {
        ...rad,
        flugen: rad.flugen_adam1 || rad.flugen || [],
        rotetvaa: rad.flugen_adam2 || rad.rotetvaa || [],
      };
    }
  } catch {
    /* Utan ruttfil ritas inga raka streck. */
  }
  state.rutter = rutter;
}

async function hamtaPersonakt() {
  try {
    const res = await fetch(`data/personakt.json?v=20270102g&t=${Date.now()}`, { cache: "no-store" });
    state.personakt = res.ok ? await res.json() : null;
  } catch {
    state.personakt = state.personakt || null;
  }
}

function personaktPost() {
  const post = state.personakt;
  if (!post?.id || !materielSynlig(post.datum)) return null;
  return post;
}

function personaktPaTavlan() {
  const post = personaktPost();
  return Boolean(post && !arArkiverad(post));
}

function personaktKortHtml() {
  if (!personaktPaTavlan()) return "";
  const post = personaktPost();
  const ny = arNy(post);
  const slitage = papperslitage(post);
  return `<button type="button" class="lapp personaktkort${ny ? " olast ny" : ""}" data-personakt style="--rot:-1.6deg;--gulning:${slitage.gulning};--notning:${slitage.notning}">
    <span class="nal" aria-hidden="true">${stiftSvg(ny, post.id)}</span>
    <span class="lapp-avs">Flygvapnet · F 10</span>
    <span class="lapp-rubrik">PERSONAKT – Lt S. Zanders, 1. attackdivisionen F 10</span>
  </button>`;
}

function ritaPersonakt() {}

function kampanjPoster() {
  return skarpaLoggposter();
}

function postSekunder(post) {
  if (post?.flygtid_sek != null && Number.isFinite(Number(post.flygtid_sek))) return Math.max(0, Number(post.flygtid_sek));
  if (post?.flygtid_min != null && Number.isFinite(Number(post.flygtid_min))) return Math.max(0, Number(post.flygtid_min) * 60);
  return 0;
}

function tidHm(sekunder) {
  const s = Math.max(0, Math.round(Number(sekunder) || 0));
  return `${Math.floor(s / 3600)}:${String(Math.floor((s % 3600) / 60)).padStart(2, "0")}`;
}

function uppgiftLost(post) {
  const text = String(post?.resultat || "").toLocaleLowerCase("sv");
  return text.includes("löst") && !text.includes("inte") && !text.includes("ej ");
}

function hardaLandningar(post) {
  if (post?.harda_landningar != null && Number.isFinite(Number(post.harda_landningar))) return Number(post.harda_landningar);
  if (post?.hard_landning === true) return 1;
  if (Number.isFinite(Number(post?.hard_landning))) return Number(post.hard_landning);
  return /hård(?:a)?\s+landning/i.test(String(post?.anteckning || "")) ? 1 : 0;
}

function morkerSekunder(post) {
  if (post?.morker_sek != null && Number.isFinite(Number(post.morker_sek))) return Number(post.morker_sek);
  if (post?.morker_min != null && Number.isFinite(Number(post.morker_min))) return Number(post.morker_min) * 60;
  if (post?.morkertid_min != null && Number.isFinite(Number(post.morkertid_min))) return Number(post.morkertid_min) * 60;
  if (post?.morkerflygtid_min != null && Number.isFinite(Number(post.morkerflygtid_min))) return Number(post.morkerflygtid_min) * 60;
  return null;
}

function personaktStatistik() {
  const poster = kampanjPoster();
  const sekunder = poster.reduce((sum, post) => sum + postSekunder(post), 0);
  const morker = poster.map(morkerSekunder);
  const harMorker = morker.some((varde) => varde != null);
  const gVarden = poster.map((post) => Number(post.max_g)).filter((varde) => Number.isFinite(varde));
  let mil = 0;
  let harRutt = false;
  poster.forEach((post) => {
    const varde = Number(state.rutter?.[post.op]?.statistik?.flugen_mil);
    if (Number.isFinite(varde)) {
      mil += varde;
      harRutt = true;
    }
  });
  return {
    uppdrag: poster.length,
    lost: poster.filter(uppgiftLost).length,
    ejLost: poster.filter((post) => !uppgiftLost(post)).length,
    sekunder,
    morkerSek: harMorker ? morker.reduce((sum, varde) => sum + (varde || 0), 0) : null,
    landningar: poster.reduce((sum, post) => sum + Number(post.landningar || 0), 0),
    harda: poster.reduce((sum, post) => sum + hardaLandningar(post), 0),
    maxG: gVarden.length ? Math.max(...gVarden) : null,
    mil: harRutt ? mil : null,
    poster,
  };
}

function flygDuglighet() {
  const sidor = journalSidor();
  let status = "";
  let datum = "";
  sidor.forEach((sida) => {
    const text = String(sida?.text || "");
    const traffar = [...text.matchAll(/FLYGDUGLIG|FLYGFÖRBUD/gi)];
    if (!traffar.length) return;
    status = traffar[traffar.length - 1][0].toLocaleUpperCase("sv");
    datum = sida.datum || "";
  });
  if (!status) return { text: "–", godkand: false, datum: "" };
  if (status === "FLYGFÖRBUD") return { text: `Flygförbud${datum ? ` från ${datum}` : ""}`, godkand: false, datum };
  return { text: `Flygduglig${datum ? ` från ${datum}` : ""}`, godkand: true, datum };
}

function aktivTillrattavisning() {
  if (registerAnmarkningar(registerForare("zanders"), "tillrättavisning").some((a) => String(a.status || "").toLowerCase() === "aktiv")) return true;
  return (state.data?.konsekvenser?.rader || []).some((rad) => String(rad.status || "").toLowerCase() === "aktiv" && /tillrättavisning/i.test(String(rad.etikett || "")));
}

function anropText(anrop) {
  const text = String(anrop || "");
  if (/adam\s*ett/i.test(text) && /frost/i.test(text)) return "Adam Ett / Frost";
  return text || "–";
}

function gradKort(grad) {
  const text = String(grad || "").trim();
  if (/^löjtnant$/i.test(text) || /^löjt\.?$/i.test(text)) return "Lt";
  if (/^kapten$/i.test(text)) return "Kn";
  if (/^major$/i.test(text)) return "Mj";
  if (/^fänrik$/i.test(text)) return "Fk";
  return text || "–";
}

function betygGrafHtml(poster) {
  const bredd = 320;
  const hojd = 128;
  const vanster = 28;
  const botten = 22;
  const topp = 10;
  const yFor = (betyg) => topp + (5 - betyg) * ((hojd - topp - botten) / 4);
  const steg = poster.length > 1 ? (bredd - vanster - 12) / (poster.length - 1) : 0;
  const punkter = poster.map((post, i) => {
    const betyg = Number(post.betyg);
    const x = vanster + (poster.length > 1 ? i * steg : (bredd - vanster) / 2);
    return { post, betyg: Number.isFinite(betyg) && betyg >= 1 && betyg <= 5 ? betyg : null, x };
  });
  const linje = punkter.filter((p) => p.betyg != null).map((p, i) => `${i ? "L" : "M"} ${p.x.toFixed(1)} ${yFor(p.betyg).toFixed(1)}`).join(" ");
  const marken = punkter.map((p) => {
    if (p.betyg == null) return `<text x="${p.x.toFixed(1)}" y="${((topp + hojd - botten) / 2).toFixed(1)}" text-anchor="middle" class="betyg-streck">–</text>`;
    return `<rect x="${(p.x - 5).toFixed(1)}" y="${yFor(p.betyg).toFixed(1)}" width="10" height="${(hojd - botten - yFor(p.betyg)).toFixed(1)}" class="betyg-stapel" /><circle cx="${p.x.toFixed(1)}" cy="${yFor(p.betyg).toFixed(1)}" r="3.2" class="betyg-punkt" />`;
  }).join("");
  const etiketter = punkter.map((p) => `<text x="${p.x.toFixed(1)}" y="${hojd - 6}" text-anchor="middle" class="betyg-op">${escapeHtml(p.post.op || "")}</text>`).join("");
  const skala = [1, 2, 3, 4, 5].map((n) => `<text x="8" y="${(yFor(n) + 3).toFixed(1)}" class="betyg-skala">${n}</text>`).join("");
  return `<svg class="betyg-graf" viewBox="0 0 ${bredd} ${hojd}" role="img" aria-label="Stålhammars bedömning per uppdrag">${skala}${linje ? `<path d="${linje}" class="betyg-linje" />` : ""}${marken}${etiketter}</svg>`;
}

function personaktSidor() {
  const akt = state.personakt || {};
  const f = registerForare(akt.forare_id || "zanders") || {};
  const bok = state.data?.flygdagbok || {};
  const stat = personaktStatistik();
  const duglig = flygDuglighet();
  const krav = [
    { text: "Minst 10 kampanjuppdrag", ok: stat.uppdrag >= 10, lage: `${stat.uppdrag} av 10` },
    { text: "Minst 25 tim kampanjflygtid", ok: stat.sekunder >= 25 * 3600, lage: `${tidHm(stat.sekunder)} av 25:00` },
    { text: "Minst 6 uppdrag med uppgiften löst", ok: stat.lost >= 6, lage: `${stat.lost} av 6` },
    { text: "Ingen aktiv tillrättavisning", ok: !aktivTillrattavisning(), lage: aktivTillrattavisning() ? "Aktiv tillrättavisning" : "Ingen aktiv" },
    { text: "Flygläkarens godkännande", ok: duglig.godkand, lage: duglig.text },
  ];
  const flyg = registerFlygningar(f);
  const sidor = [
    {
      rubrik: "Personalia",
      html: `<dl class="personakt-lista">
        <div><dt>Förare</dt><dd>${escapeHtml(f.namn || akt.namn || bok.pilot || "–")}</dd></div>
        <div><dt>Grad</dt><dd>${escapeHtml(gradKort(f.grad || akt.grad || bok.grad))}</dd></div>
        <div><dt>Division</dt><dd>${escapeHtml(f.division || akt.division || bok.forband || "–")}</dd></div>
        <div><dt>Rote och anrop</dt><dd>${escapeHtml([f.rote, f.anrop, f.personligt_anrop].filter(Boolean).join(" · ") || "–")}</dd></div>
        <div><dt>Flygduglighet</dt><dd>${escapeHtml(duglig.text)}</dd></div>
        <div><dt>Skarpa uppdrag</dt><dd>${flyg.length}</dd></div>
        <div><dt>Flygtid, skarpa uppdrag</dt><dd>${escapeHtml(registerTid(registerSekunder(f)))}</dd></div>
        <div><dt>Anmärkningar</dt><dd>${registerAnmarkningar(f, "anmärkning").length}</dd></div>
        <div><dt>Tillrättavisningar</dt><dd>${registerAnmarkningar(f, "tillrättavisning").length}</dd></div>
      </dl>`,
    },
    { rubrik: "Skarpa uppdrag", html: registerFlygHtml(f) },
    { rubrik: "Anmärkningar", html: registerAnmarkningHtml(f, "anmärkning") },
    { rubrik: "Tillrättavisningar", html: registerAnmarkningHtml(f, "tillrättavisning") },
    ...(registerAnmarkningar(f, "friskförklaring").length ? [{ rubrik: "Friskförklaring", html: registerAnmarkningHtml(f, "friskförklaring") }] : []),
    {
      rubrik: "Utmärkelser och befordran",
      html: `<p class="personakt-ingress">Utmärkelser</p>${registerTextlista([...(akt.utmarkelser || []), ...(f.utmarkelser || [])], "Inga utmärkelser.")}
        <p class="personakt-ingress">Befordringar</p>${registerTextlista([...(akt.befordringar || []), ...(f.befordringar || [])], "Inga befordringar införda.")}
        ${(akt.anteckningar || []).filter(r => !registerOvning(r)).length ? `<p class="personakt-ingress">Anteckningar</p>${registerTextlista(akt.anteckningar, "")}` : ""}
        <p class="personakt-ingress">Krav för befordran till kapten</p>
        <ul class="personakt-krav">${krav.map((rad) => `<li class="${rad.ok ? "klar" : ""}"><span class="personakt-bock">${rad.ok ? "✓" : "☐"}</span><span>${escapeHtml(rad.text)}</span><em>${escapeHtml(rad.lage)}</em></li>`).join("")}</ul>`,
    },
  ];
  return sidor;
}

function ritaPersonaktLasare() {
  const sidor = personaktSidor();
  const i = Math.max(0, Math.min(state.personaktSida || 0, sidor.length - 1));
  state.personaktSida = i;
  const scen = document.querySelector("[data-personakt-scen]");
  if (!scen) return;
  scen.innerHTML = `<article class="personakt-blad">
    <p class="personakt-huvud">Flygvapnet · F 10</p>
    <h3>PERSONAKT – ${escapeHtml(gradKort(registerForare("zanders")?.grad || "Lt"))} S. Zanders</h3>
    <p class="personakt-under">1. attackdivisionen F 10</p>
    <h4>${escapeHtml(sidor[i].rubrik)}</h4>
    ${sidor[i].html}
  </article>`;
  const raknare = document.querySelector("[data-personakt-raknare]");
  if (raknare) raknare.textContent = `Sida ${i + 1} av ${sidor.length}`;
  document.querySelectorAll("[data-personakt-steg]").forEach((knapp) => {
    const steg = Number(knapp.dataset.personaktSteg);
    knapp.disabled = steg < 0 ? i <= 0 : i >= sidor.length - 1;
  });
}

function bladdraPersonakt(steg) {
  if (state.oppen?.typ !== "personakt") return;
  const sidor = personaktSidor();
  const nasta = Math.max(0, Math.min(sidor.length - 1, (state.personaktSida || 0) + steg));
  if (nasta === state.personaktSida) return;
  state.personaktSida = nasta;
  ritaPersonaktLasare();
}

function oppnaPersonakt() {
  const post = personaktPost();
  if (!post) return;
  state.oppen = { ...post, typ: "personakt" };
  state.oppenSektion = "personakt";
  state.personaktSida = 0;
  state.tidigareFokus = document.activeElement;
  markRead(post.id);
  document.getElementById("lasare-rubrik").textContent = post.rubrik || "Tjänsteförteckning – Lt S. Zanders";
  document.getElementById("lasare-meta").textContent = [post.avsändare, post.datum].filter(Boolean).join(" · ");
  visaLasareArkiv(post);
  document.getElementById("lasare").classList.remove("tidning-lasvy", "karta-lasvy", "dagbok-lasvy", "journal-lasvy", "materiel-lasvy");
  document.getElementById("lasare").classList.add("personakt-lasvy");
  document.querySelector("#lasare .ark")?.classList.remove("vykort-ark");
  document.getElementById("lasare-kropp").innerHTML = `<div class="personakt-las">
    <button type="button" class="journal-pil vanster" data-personakt-steg="-1" aria-label="Föregående sida">‹</button>
    <div class="personakt-scen" data-personakt-scen></div>
    <button type="button" class="journal-pil hoger" data-personakt-steg="1" aria-label="Nästa sida">›</button>
    <div class="personakt-bladdring">
      <button type="button" data-personakt-steg="-1">Föregående</button>
      <span data-personakt-raknare></span>
      <button type="button" data-personakt-steg="1">Nästa</button>
    </div>
  </div>`;
  document.querySelectorAll("[data-personakt-steg]").forEach((knapp) => {
    knapp.addEventListener("click", () => bladdraPersonakt(Number(knapp.dataset.personaktSteg)));
  });
  ritaPersonaktLasare();
  document.getElementById("lasare").hidden = false;
  document.getElementById("lasare-stang").focus();
}

async function hamtaJournal() {
  const post = state.data?.journal;
  if (!post?.fil) {
    state.journal = null;
    return;
  }
      const res = await fetch(`${post.fil}?v=20270102g&t=${Date.now()}`, { cache: "no-store" });
  if (!res.ok) throw new Error("journal");
  state.journal = await res.json();
}

function journalSidor() {
  return (state.journal?.sidor || []).filter((sida) => !sida?.datum || String(sida.datum) <= String(state.idag || kampanjNu().datum));
}

function journalPaTavlan() {
  const post = state.data?.journal;
  return Boolean(post && synlig(post) && !arArkiverad(post) && journalSidor().length);
}

function ritaJournal() {
  const knapp = document.getElementById("journal-parm");
  if (!knapp) return;
  knapp.hidden = !journalPaTavlan();
}

function journalPersonaliaHtml() {
  const p = state.journal?.personalia || {};
  const rader = [
    ["Namn", p.namn],
    ["Födelsedata", p.födelsedata],
    ["Grad", p.grad],
    ["Anrop", p.anrop],
    ["Förband", p.förband],
    ["Befattning", p.befattning],
    ["Journal-nr", p["journal-nr"]],
    ["Ansvarig läkare", p["ansvarig läkare"]],
  ].filter(([, varde]) => varde);
  return `<dl class="journal-personalia">${rader.map(([etikett, varde]) => `<div><dt>${escapeHtml(etikett)}</dt><dd>${escapeHtml(varde)}</dd></div>`).join("")}</dl>`;
}

function journalBladHtml(sida, index) {
  const text = String(sida?.text || "");
  const rader = text.split("\n");
  const sista = rader.length - 1;
  const kropp = rader.map((rad, i) => {
    const hand = i === sista && /^M\.\s*Ekelund/.test(rad.trim());
    return `<span class="${hand ? "journal-hand" : ""}">${escapeHtml(rad)}</span>`;
  }).join("\n");
  return `<article class="journal-blad">
    <header class="journal-huvud">
      <p>Malmöhus läns landsting</p>
      <p>F 10 Flygläkarexpedition</p>
    </header>
    <p class="journal-marginal">${escapeHtml(sida?.datum || "")}</p>
    <h3>${escapeHtml(sida?.rubrik || "")}</h3>
    ${index === 0 ? journalPersonaliaHtml() : ""}
    <pre class="journal-text">${kropp}</pre>
  </article>`;
}

function ritaJournalLasare() {
  const scen = document.querySelector("[data-journal-scen]");
  if (!scen) return;
  const sidor = journalSidor();
  if (state.journalHel) {
    scen.innerHTML = `<div class="journal-bunt">${sidor.map((sida, i) => journalBladHtml(sida, i)).join("")}</div>`;
  } else {
    const i = Math.max(0, Math.min(state.journalSida || 0, sidor.length - 1));
    state.journalSida = i;
    scen.innerHTML = `<div class="journal-bunt">${journalBladHtml(sidor[i], i)}</div>`;
  }
  const raknare = document.querySelector("[data-journal-raknare]");
  if (raknare) raknare.textContent = state.journalHel ? `Hela journalen, ${sidor.length} blad` : `Blad ${state.journalSida + 1} av ${sidor.length}`;
  document.querySelectorAll("[data-journal-steg]").forEach((knapp) => {
    const steg = Number(knapp.dataset.journalSteg);
    knapp.disabled = state.journalHel || (steg < 0 ? state.journalSida <= 0 : state.journalSida >= sidor.length - 1);
  });
  const hel = document.querySelector("[data-journal-hel]");
  if (hel) hel.textContent = state.journalHel ? "Visa ett blad" : "Hela journalen";
  startaJournalZoom(scen, scen.querySelector(".journal-bunt"));
}

function bladdraJournal(steg) {
  if (state.oppen?.typ !== "journal" || state.journalHel) return;
  const sidor = journalSidor();
  const nasta = Math.max(0, Math.min(sidor.length - 1, (state.journalSida || 0) + steg));
  if (nasta === state.journalSida) return;
  state.journalSida = nasta;
  ritaJournalLasare();
}

function oppnaJournal() {
  const post = state.data?.journal;
  if (!post || !journalSidor().length) return;
  state.oppen = { ...post, typ: "journal" };
  state.oppenSektion = "journal";
  state.journalSida = 0;
  state.journalHel = false;
  state.tidigareFokus = document.activeElement;
  markRead(post.id);
  document.getElementById("lasare-rubrik").textContent = post.rubrik || "Patientjournal – Lt Zanders";
  document.getElementById("lasare-meta").textContent = state.journal?.forfattare || post.avsändare || "";
  visaLasareArkiv(post);
  document.getElementById("lasare").classList.add("journal-lasvy");
  document.getElementById("lasare").classList.remove("tidning-lasvy", "karta-lasvy", "dagbok-lasvy");
  document.querySelector("#lasare .ark")?.classList.remove("vykort-ark");
  document.getElementById("lasare-kropp").innerHTML = `<div class="journal-las">
    <button type="button" class="journal-pil vanster" data-journal-steg="-1" aria-label="Föregående blad">‹</button>
    <div class="journal-scen" data-journal-scen></div>
    <button type="button" class="journal-pil hoger" data-journal-steg="1" aria-label="Nästa blad">›</button>
    <div class="journal-bladdring">
      <button type="button" data-journal-steg="-1">Föregående</button>
      <span data-journal-raknare></span>
      <button type="button" data-journal-hel>Hela journalen</button>
      <button type="button" data-journal-steg="1">Nästa</button>
    </div>
  </div>`;
  document.querySelectorAll("[data-journal-steg]").forEach((knapp) => {
    knapp.addEventListener("click", () => bladdraJournal(Number(knapp.dataset.journalSteg)));
  });
  document.querySelector("[data-journal-hel]")?.addEventListener("click", () => {
    state.journalHel = !state.journalHel;
    ritaJournalLasare();
  });
  ritaJournalLasare();
  document.getElementById("lasare").hidden = false;
  document.getElementById("lasare-stang").focus();
}

function startaJournalZoom(scen, bunt) {
  if (!scen || !bunt) return;
  let skala = 1;
  let tx = 0;
  let ty = 0;
  let drag = null;
  let nyp = null;
  let flyttad = false;
  const applicera = () => { bunt.style.transform = `translate(${tx}px, ${ty}px) scale(${skala})`; };
  const sattSkala = (ny) => {
    skala = Math.min(2.6, Math.max(0.7, ny));
    applicera();
  };
  applicera();
  scen.addEventListener("wheel", (ev) => {
    ev.preventDefault();
    sattSkala(skala * (ev.deltaY < 0 ? 1.1 : 1 / 1.1));
  }, { passive: false });
  scen.addEventListener("pointerdown", (ev) => {
    if (ev.pointerType === "mouse" && ev.button !== 0) return;
    flyttad = false;
    drag = { id: ev.pointerId, x: ev.clientX, y: ev.clientY, tx, ty, sl: scen.scrollLeft, st: scen.scrollTop };
    scen.setPointerCapture?.(ev.pointerId);
  });
  scen.addEventListener("pointermove", (ev) => {
    if (!drag || drag.id !== ev.pointerId) return;
    const dx = ev.clientX - drag.x;
    const dy = ev.clientY - drag.y;
    if (Math.hypot(dx, dy) > 6) flyttad = true;
    if (skala > 1.02) {
      tx = drag.tx + dx;
      ty = drag.ty + dy;
      applicera();
    } else {
      scen.scrollLeft = drag.sl - dx;
      scen.scrollTop = drag.st - dy;
    }
  });
  scen.addEventListener("pointerup", (ev) => {
    if (!drag || drag.id !== ev.pointerId) return;
    const dx = ev.clientX - drag.x;
    const dy = ev.clientY - drag.y;
    drag = null;
    if (flyttad && Math.abs(dx) > 56 && Math.abs(dx) > Math.abs(dy) * 1.3) bladdraJournal(dx < 0 ? 1 : -1);
  });
  scen.addEventListener("pointercancel", () => { drag = null; });
  scen.addEventListener("touchstart", (ev) => {
    if (ev.touches.length === 2) {
      const [a, b] = ev.touches;
      nyp = { avstand: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY), skala };
    }
  }, { passive: true });
  scen.addEventListener("touchmove", (ev) => {
    if (ev.touches.length !== 2 || !nyp) return;
    ev.preventDefault();
    const [a, b] = ev.touches;
    sattSkala(nyp.skala * (Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) / nyp.avstand));
  }, { passive: false });
  scen.addEventListener("touchend", () => { nyp = null; });
}

async function hamtaForare() {
  try {
    const res = await fetch(`data/forare.json?v=20270102g&t=${Date.now()}`, { cache: "no-store" });
    state.forare = res.ok ? await res.json() : null;
  } catch {
    state.forare = state.forare || null;
  }
}

async function hamtaMetodovningar() {
  try {
    const res = await fetch(`data/metodovningar.json?v=20270102w&t=${Date.now()}`, { cache: "no-store" });
    state.metodovningar = res.ok ? await res.json() : null;
  } catch {
    state.metodovningar = state.metodovningar || null;
  }
}

function metodovningPoster() {
  return state.metodovningar?.ovningar || [];
}

function metodovningDatum(varde) {
  const text = String(varde || "").trim();
  const delar = text.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!delar) return text;
  const manader = ["jan", "feb", "mar", "apr", "maj", "jun", "jul", "aug", "sep", "okt", "nov", "dec"];
  return `${Number(delar[3])} ${manader[Number(delar[2]) - 1]} ${delar[1]}`;
}

function metodovningResultat(forareId, ovningId) {
  const rad = state.metodovningar?.forare?.[forareId]?.[ovningId];
  if (!rad) return "";
  if (typeof rad === "string") return rad;
  const status = String(rad.status || "").trim();
  if (status !== "GENOMFÖRD") return "";
  const datum = metodovningDatum(rad.datum);
  return datum ? `GENOMFÖRD ${datum}` : "GENOMFÖRD";
}

function metodovningListaHtml(forareId) {
  const rader = metodovningPoster().map((ovning) => {
    const lage = metodovningResultat(forareId, ovning.id);
    return `<li><span class="metod-kod">${escapeHtml(ovning.kod || "")}</span><span>${escapeHtml(ovning.namn || "")}</span><em>${escapeHtml(lage)}</em></li>`;
  }).join("");
  return `<p class="personakt-ingress">Endast GENOMFÖRD förs in, med datum. Tom rad betyder att övningen inte är genomförd.</p>
    <ul class="metod-lista">${rader || "<li>Inga övningar införda.</li>"}</ul>`;
}

function metodovningBokPost() {
  const data = state.metodovningar;
  if (!data) return null;
  return {
    id: "bok:metodovningar",
    datum: data.datum || "1987-01-01",
    sedanDagEtt: true,
    rubrik: data.rubrik,
    program: data.program,
    utfardat: data.utfardat,
    forfarande: data.forfarande,
    vader: data.vader,
    ovningar: data.ovningar,
  };
}

function bemanningGrupper() {
  const ordning = ["1. rote", "2. rote", "3. rote", "4. rote", "5. rote", "RESERV/DAGBEF"];
  const lista = state.forare?.forare || [];
  const ovriga = [...new Set(lista.map((p) => p.rote || "").filter((r) => !ordning.includes(r)))];
  return [...ordning, ...ovriga].map((rote) => ({ rote, forare: lista.filter((post) => (post.rote || "") === rote) })).filter((grupp) => grupp.forare.length);
}

function kortNamn(namn) {
  const delar = String(namn || "").trim().split(/\s+/).filter(Boolean);
  if (delar.length < 2) return delar[0] || "";
  return `${delar[0][0]}. ${delar.slice(1).join(" ")}`;
}

function roteRubrik(rote) {
  return rote === "1. rote" ? "1. rote · Adam Ett–Två" : rote;
}

function namnbrickaHtml(post) {
  const dod = String(post.status || "").toUpperCase() === "OMKOMMEN";
  return `<button type="button" class="namnbricka nyreg-bricka" data-forare="${escapeHtml(post.id)}">
    <span class="namnbricka-grad">${escapeHtml(gradKort(post.grad))}</span>
    <span class="namnbricka-namn">${dod ? "† " : ""}${escapeHtml(post.namn || "")}${dod && post.omkommen_datum ? " " + escapeHtml(post.omkommen_datum) : ""}</span>
    <span class="namnbricka-anrop">${escapeHtml(post.anrop || "")} · ${escapeHtml(registerTid(registerSekunder(post)))}</span>
  </button>`;
}

function forarregisterLista() {
  return state.forare?.forare || [];
}

function forarregisterUppslagAntal() {
  return 1 + forarregisterLista().length;
}

function forarregisterOversiktHtml(grupper) {
  const sida = (lista, sidnr) => `<article class="dagbok-sida forarregister-oversikt">
    ${sidnr === 1 ? `<p class="historik-huvud">Flygvapnet · F 10</p><h3>FÖRARREGISTER</h3><p>1. attackdivisionen, F 10 · ADAM BLÅ<br>Flygtid räknas endast från skarpa uppdrag.</p>` : `<p class="dagbok-forts">Fortsättning</p>`}
    ${lista.map((grupp) => `<section class="bemanning-rote">
      <h4>${escapeHtml(roteRubrik(grupp.rote))}</h4>
      ${grupp.forare.map(namnbrickaHtml).join("")}
    </section>`).join("")}
    <span class="dagbok-sidnr">${sidnr}</span>
  </article>`;
  return `<div class="dagbok-uppslag forarregister-uppslag">
    ${sida(grupper.slice(0, 3), 1)}
    ${sida(grupper.slice(3), 2)}
  </div>`;
}

function forarregisterForareHtml(post, sidnr) {
  const dod = String(post.status || "").toUpperCase() === "OMKOMMEN";
  const flyg = registerFlygningar(post);
  return `<div class="dagbok-uppslag dagbok-logguppslag">
    <article class="dagbok-sida dagbok-hel forarregister-sida nyreg-sida">
      <p class="historik-huvud">Flygvapnet · ${escapeHtml(post.division || "1. attackdivisionen, F 10")}</p>
      <h3>${dod ? "† " : ""}${escapeHtml(gradKort(post.grad))} ${escapeHtml(post.namn || "")}</h3>
      <dl class="personakt-lista">
        <div><dt>Grad</dt><dd>${escapeHtml(gradKort(post.grad))}</dd></div>
        <div><dt>Division</dt><dd>${escapeHtml(post.division || "1. attackdivisionen, F 10")}</dd></div>
        <div><dt>Rote</dt><dd>${escapeHtml(roteRubrik(post.rote || ""))}</dd></div>
        <div><dt>Anrop</dt><dd>${escapeHtml([post.anrop, post.personligt_anrop].filter(Boolean).join(" / ") || "–")}</dd></div>
        <div><dt>Befattning</dt><dd>${escapeHtml(post.befattning || "–")}</dd></div>
        <div><dt>Flygplan</dt><dd>${escapeHtml(post.flygplan || "–")}</dd></div>
        <div><dt>Flygtid, skarpa uppdrag</dt><dd><strong>${escapeHtml(registerTid(registerSekunder(post)))}</strong></dd></div>
        ${post.status && !["aktiv","flygduglig"].includes(String(post.status).toLowerCase()) ? `<div><dt>Status</dt><dd>${escapeHtml(String(post.status).toLowerCase())}${post.omkommen_datum ? " " + escapeHtml(post.omkommen_datum) : ""}</dd></div>` : ""}
      </dl>
      ${post.presentation ? `<p class="forarkort-text">${escapeHtml(post.presentation)}</p>` : ""}
      <button type="button" class="nyreg-knapp" data-register-oversikt>Till hela förarregistret</button>
      ${post.id === "zanders" && personaktPost() ? `<button type="button" class="nyreg-knapp" data-oppna-zanders>Öppna personakten</button>` : ""}
      <h4 class="nyreg-rubrik">Skarpa uppdrag (${flyg.length})</h4>
      ${registerFlygHtml(post)}
      <h4 class="nyreg-rubrik">Anmärkningar</h4>
      ${registerAnmarkningHtml(post, "anmärkning")}
      <h4 class="nyreg-rubrik">Tillrättavisningar</h4>
      ${registerAnmarkningHtml(post, "tillrättavisning")}
      ${registerAnmarkningar(post, "friskförklaring").length ? `<h4 class="nyreg-rubrik">Friskförklaring</h4>${registerAnmarkningHtml(post, "friskförklaring")}` : ""}
      ${(post.utmarkelser || []).some(r => !registerOvning(r)) ? `<h4 class="nyreg-rubrik">Utmärkelser</h4>${registerTextlista(post.utmarkelser, "")}` : ""}
      ${(post.befordringar || []).some(r => !registerOvning(r)) ? `<h4 class="nyreg-rubrik">Befordringar</h4>${registerTextlista(post.befordringar, "")}` : ""}
      <span class="dagbok-sidnr">${sidnr}</span>
    </article>
  </div>`;
}

function ritaForarregisterLasare() {
  const scen = document.querySelector("[data-forarregister-scen]");
  if (!scen) return;
  const lista = forarregisterLista();
  const antal = forarregisterUppslagAntal();
  const i = Math.max(0, Math.min(state.forarregisterUppslag || 0, antal - 1));
  state.forarregisterUppslag = i;
  const pilot = i === 0 ? null : lista[i - 1];
  const html = i === 0
    ? forarregisterOversiktHtml(bemanningGrupper())
    : forarregisterForareHtml(pilot, i + 2);
  scen.innerHTML = `<div class="dagbok-bok">${html}</div>`;
  const raknare = document.querySelector("[data-forarregister-raknare]");
  if (raknare) raknare.textContent = `Uppslag ${i + 1} av ${antal}`;
  document.querySelectorAll("[data-forarregister-steg]").forEach((knapp) => {
    const steg = Number(knapp.dataset.forarregisterSteg);
    knapp.disabled = steg < 0 ? i <= 0 : i >= antal - 1;
  });
  scen.querySelectorAll("[data-forare]").forEach((knapp) => {
    knapp.addEventListener("click", () => {
      const index = lista.findIndex((post) => post.id === knapp.dataset.forare);
      if (index < 0) return;
      state.forarregisterUppslag = index + 1;
      document.querySelector("[data-forarregister-scen]")?.scrollTo?.(0, 0);
      ritaForarregisterLasare();
    });
  });
  scen.querySelector("[data-register-oversikt]")?.addEventListener("click", () => {
    state.forarregisterUppslag = 0;
    ritaForarregisterLasare();
  });
  // Pekhanteringen för bläddring ska inte fånga klick på knappar i registret.
  startaDagbokZoom(scen, scen.querySelector(".dagbok-bok"), bladdraForarregister);
  visaMarkeradForare();
}

function bladdraForarregister(steg) {
  if (state.oppen?.typ !== "forarregister") return;
  const antal = forarregisterUppslagAntal();
  const nasta = Math.max(0, Math.min(antal - 1, (state.forarregisterUppslag || 0) + steg));
  if (nasta === state.forarregisterUppslag) return;
  const bok = document.querySelector("[data-forarregister-scen] .dagbok-bok");
  state.forarregisterUppslag = nasta;
  if (!bok || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    ritaForarregisterLasare();
    return;
  }
  bok.classList.add(steg > 0 ? "vander-fram" : "vander-bak");
  window.setTimeout(() => ritaForarregisterLasare(), 280);
}

function oppnaForarregister(forareId = "", opt = {}) {
  const lista = forarregisterLista();
  const index = forareId ? lista.findIndex((post) => post.id === forareId) : -1;
  const redanOppen = state.oppen?.typ === "forarregister" && !document.getElementById("lasare").hidden;
  state.oppen = { typ: "forarregister", rubrik: "Förarregister" };
  state.forarregisterUppslag = index >= 0 ? index + 1 : 0;
  state.forarregisterMarkera = index >= 0 ? forareId : "";
  state.forarregisterFranHash = Boolean(opt.franHash || forareId);
  if (redanOppen) {
    ritaForarregisterLasare();
    visaMarkeradForare();
    document.getElementById("lasare-stang").focus();
    return;
  }
  state.tidigareFokus = document.activeElement;
  state.oppenSektion = null;
  document.getElementById("lasare-rubrik").textContent = "FÖRARREGISTER – 1. att.div ADAM BLÅ";
  document.getElementById("lasare-meta").textContent = state.forare?.datum || "";
  visaLasareArkiv(null);
  document.getElementById("lasare").classList.add("dagbok-lasvy");
  document.getElementById("lasare").classList.remove("tidning-lasvy", "karta-lasvy", "materiel-lasvy", "hylla-lasvy", "forarkort-lasvy", "personakt-lasvy");
  document.querySelector("#lasare .ark")?.classList.remove("vykort-ark");
  const kropp = document.getElementById("lasare-kropp");
  const visa = () => {
    kropp.innerHTML = `<div class="dagbok-las">
      <button type="button" class="dagbok-pil vanster" data-forarregister-steg="-1" aria-label="Föregående uppslag">‹</button>
      <div class="dagbok-scen" data-forarregister-scen></div>
      <button type="button" class="dagbok-pil hoger" data-forarregister-steg="1" aria-label="Nästa uppslag">›</button>
      <div class="dagbok-bladdring">
        <button type="button" data-forarregister-steg="-1">Föregående</button>
        <span data-forarregister-raknare>Uppslag 1 av 1</span>
        <button type="button" data-forarregister-steg="1">Nästa</button>
      </div>
    </div>`;
    document.querySelectorAll("[data-forarregister-steg]").forEach((knapp) => {
      knapp.addEventListener("click", () => bladdraForarregister(Number(knapp.dataset.forarregisterSteg)));
    });
    ritaForarregisterLasare();
    visaMarkeradForare();
  };
  document.getElementById("lasare").hidden = false;
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches || opt.direkt) {
    visa();
  } else {
    kropp.innerHTML = `<div class="dagbok-oppnare" aria-hidden="true"><span class="dagbok-parm-anim"></span></div>`;
    window.setTimeout(visa, 720);
  }
  document.getElementById("lasare-stang").focus();
}

function metodovningUppslag() {
  const data = state.metodovningar || {};
  const ovningar = metodovningPoster();
  const sidor = [];
  sidor.push({
    vanster: `<p class="historik-huvud">Flygvapnet · F 10</p>
      <h3>${escapeHtml(data.rubrik || "METODÖVNINGAR VIGGEN")}</h3>
      <p>${escapeHtml(data.program || "METODÖVNINGSPROGRAM 1987")}</p>
      <dl class="personakt-lista metod-uppgifter">
        <div><dt>Utfärdat</dt><dd>${escapeHtml(data.utfardat || "1 JAN 1987")}</dd></div>
        <div><dt>Utfärdare</dt><dd>${escapeHtml(data.utfardare || "")}</dd></div>
        <div><dt>Plats</dt><dd>${escapeHtml(data.plats || "")}</dd></div>
      </dl>`,
    hoger: `<p class="historik-huvud">Flygvapnet · F 10</p>
      <h3>FÖRFARANDE</h3>
      ${(data.forfarande || []).map((rad) => `<p>${escapeHtml(rad)}</p>`).join("")}`,
  });
  if (data.vader) {
    sidor.push({
      vanster: metodovningVaderHtml(data.vader),
      hoger: "",
    });
  }
  for (let i = 0; i < ovningar.length; i += 2) {
    sidor.push({
      vanster: metodovningSidaHtml(ovningar[i]),
      hoger: ovningar[i + 1] ? metodovningSidaHtml(ovningar[i + 1]) : "",
    });
  }
  return sidor;
}

function metodovningVaderHtml(vader) {
  if (!vader) return "";
  return `<p class="historik-huvud">SMHI · Malmö</p>
    <h3>${escapeHtml(vader.rubrik || "FLYGVÄDERPROGNOS")}</h3>
    <p>${escapeHtml(vader.underrubrik || "")}</p>
    <p>${escapeHtml(vader.omrade || "")}</p>
    <p>${escapeHtml(vader.galler || "")}</p>
    ${(vader.rader || []).map((rad) => `<p>${escapeHtml(rad)}</p>`).join("")}
    <p>${escapeHtml(vader.utfardare || "")}</p>
    <p>${escapeHtml(vader.anmarkning || "")}</p>`;
}

function metodovningOrderHtml(ovning) {
  const rutt = (ovning.rutt || []).map((punkt) => {
    const delar = [
      punkt.kurs && punkt.kurs !== "—" ? `kurs ${punkt.kurs}` : "",
      punkt.avst && punkt.avst !== "—" ? `${punkt.avst} mil` : "",
      punkt.hojd ? (punkt.hojd === "valfri" ? "valfri" : `${punkt.hojd} m`) : "",
      punkt.fart ? (punkt.fart === "Start" || punkt.fart === "valfri" ? punkt.fart : `${punkt.fart} km/h`) : "",
    ].filter(Boolean).join(" · ");
    return `<li><b>${escapeHtml(punkt.pkt || "")}</b> ${escapeHtml(punkt.namn || "")}<span>${escapeHtml(punkt.koord || "")}${delar ? ` · ${escapeHtml(delar)}` : ""}</span></li>`;
  }).join("");
  return `<p class="historik-huvud">${escapeHtml(ovning.kod || "")}</p>
    <h3>${escapeHtml(ovning.namn || "")}</h3>
    <p class="metod-order-meta">${escapeHtml(ovning.bas || "")}</p>
    <p class="metod-order-meta">${escapeHtml(ovning.besattning || "")}</p>
    <p class="metod-order-meta">${escapeHtml(ovning.vader || "")}</p>
    <p class="metod-etikett">Uppgift</p>
    <p>${escapeHtml(ovning.uppgift || "")}</p>
    <p class="metod-etikett">Rutt${ovning.ruttLangd ? ` · ${escapeHtml(ovning.ruttLangd)}` : ""}</p>
    <ol class="metod-rutt">${rutt}</ol>
    <p class="metod-etikett">Last</p>
    <p>${escapeHtml(ovning.last || "")}</p>
    <p class="metod-etikett">Radio</p>
    <p>${escapeHtml(ovning.radio || "")}</p>
    <p class="metod-etikett">Mål för godkänt</p>
    ${metodovningListaRader(ovning.mal)}
    ${ovning.avslutILuften ? `<p class="metod-order-meta">${escapeHtml(ovning.avslutILuften)}</p>` : ""}
    <p class="metod-order-meta">${escapeHtml(ovning.anmarkning || "")}</p>
    ${ovning.rattelse ? `<p class="metod-rattelse">${escapeHtml(ovning.rattelse)}</p>` : ""}`;
}

function metodovningListaRader(varden) {
  const rader = (Array.isArray(varden) ? varden : [varden]).map((rad) => String(rad || "").trim()).filter(Boolean);
  if (!rader.length) return "";
  return `<ul class="metod-mal">${rader.map((rad) => `<li>${escapeHtml(rad)}</li>`).join("")}</ul>`;
}

function metodovningSidaHtml(ovning) {
  if (!ovning) return "";
  if (ovning.orderblad) return metodovningOrderHtml(ovning);
  const bryt = Array.isArray(ovning.brytpunkter) ? ovning.brytpunkter.filter(Boolean).join(" – ") : String(ovning.brytpunkter || ovning.rutt || "");
  return `<p class="historik-huvud">${escapeHtml(ovning.kod || "")}</p>
    <h3>${escapeHtml(ovning.namn || "")}</h3>
    <p class="metod-etikett">Uppgift</p>
    <p>${escapeHtml(ovning.uppgift || ovning.syfte || "")}</p>
    <p class="metod-etikett">Brytpunkter</p>
    <p>${escapeHtml(bryt)}</p>
    <p class="metod-etikett">Last</p>
    <p>${escapeHtml(ovning.last || "")}</p>
    <p class="metod-etikett">Radio</p>
    <p>${escapeHtml(ovning.radio || ovning.radioplan || "")}</p>
    <p class="metod-etikett">Mål för godkänt</p>
    ${metodovningListaRader(ovning.mal)}
    ${ovning.avslutILuften ? `<p class="metod-order-meta">${escapeHtml(ovning.avslutILuften)}</p>` : ""}
    ${ovning.rattelse ? `<p class="metod-rattelse">${escapeHtml(ovning.rattelse)}</p>` : ""}`;
}

function ritaMetodovningarLasare() {
  const scen = document.querySelector("[data-metodovningar-scen]");
  if (!scen) return;
  const sidor = metodovningUppslag();
  const i = Math.max(0, Math.min(state.metodovningarUppslag || 0, sidor.length - 1));
  state.metodovningarUppslag = i;
  const sida = sidor[i];
  scen.innerHTML = `<div class="dagbok-bok"><div class="dagbok-uppslag metod-uppslag">
    <article class="dagbok-sida metod-sida${sida.vanster.includes("metod-rutt") || sida.vanster.includes("FLYGVÄDERPROGNOS") ? " metod-order-sida" : ""}">${sida.vanster}<span class="dagbok-sidnr">${i * 2 + 1}</span></article>
    <article class="dagbok-sida metod-sida${sida.hoger.includes("metod-rutt") ? " metod-order-sida" : ""}">${sida.hoger}<span class="dagbok-sidnr">${i * 2 + 2}</span></article>
  </div></div>`;
  const raknare = document.querySelector("[data-metodovningar-raknare]");
  if (raknare) raknare.textContent = `Uppslag ${i + 1} av ${sidor.length}`;
  document.querySelectorAll("[data-metodovningar-steg]").forEach((knapp) => {
    const steg = Number(knapp.dataset.metodovningarSteg);
    knapp.disabled = steg < 0 ? i <= 0 : i >= sidor.length - 1;
  });
  startaDagbokZoom(scen, scen.querySelector(".dagbok-bok"), bladdraMetodovningar);
}

function bladdraMetodovningar(steg) {
  if (state.oppen?.typ !== "metodovningar") return;
  const antal = metodovningUppslag().length;
  const nasta = Math.max(0, Math.min(antal - 1, (state.metodovningarUppslag || 0) + steg));
  if (nasta === state.metodovningarUppslag) return;
  const bok = document.querySelector("[data-metodovningar-scen] .dagbok-bok");
  state.metodovningarUppslag = nasta;
  if (!bok || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    ritaMetodovningarLasare();
    return;
  }
  bok.classList.add(steg > 0 ? "vander-fram" : "vander-bak");
  window.setTimeout(() => ritaMetodovningarLasare(), 280);
}

function oppnaMetodovningar() {
  state.oppen = { typ: "metodovningar", rubrik: "METODÖVNINGAR VIGGEN" };
  state.metodovningarUppslag = 0;
  state.tidigareFokus = document.activeElement;
  state.oppenSektion = null;
  document.getElementById("lasare-rubrik").textContent = "METODÖVNINGAR VIGGEN";
  document.getElementById("lasare-meta").textContent = state.metodovningar?.utfardat || "1 JAN 1987";
  visaLasareArkiv(null);
  document.getElementById("lasare").classList.add("dagbok-lasvy");
  document.getElementById("lasare").classList.remove("tidning-lasvy", "karta-lasvy", "materiel-lasvy", "hylla-lasvy", "forarkort-lasvy", "personakt-lasvy");
  document.querySelector("#lasare .ark")?.classList.remove("vykort-ark");
  const kropp = document.getElementById("lasare-kropp");
  const visa = () => {
    kropp.innerHTML = `<div class="dagbok-las">
      <button type="button" class="dagbok-pil vanster" data-metodovningar-steg="-1" aria-label="Föregående uppslag">‹</button>
      <div class="dagbok-scen" data-metodovningar-scen></div>
      <button type="button" class="dagbok-pil hoger" data-metodovningar-steg="1" aria-label="Nästa uppslag">›</button>
      <div class="dagbok-bladdring">
        <button type="button" data-metodovningar-steg="-1">Föregående</button>
        <span data-metodovningar-raknare>Uppslag 1 av 1</span>
        <button type="button" data-metodovningar-steg="1">Nästa</button>
      </div>
    </div>`;
    document.querySelectorAll("[data-metodovningar-steg]").forEach((knapp) => {
      knapp.addEventListener("click", () => bladdraMetodovningar(Number(knapp.dataset.metodovningarSteg)));
    });
    ritaMetodovningarLasare();
  };
  document.getElementById("lasare").hidden = false;
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    visa();
  } else {
    kropp.innerHTML = `<div class="dagbok-oppnare" aria-hidden="true"><span class="dagbok-parm-anim"></span></div>`;
    window.setTimeout(visa, 720);
  }
  document.getElementById("lasare-stang").focus();
}

async function hamtaResultat() {
  try {
    const res = await fetch(`data/resultat.json?v=20261231aa&t=${Date.now()}`, { cache: "no-store" });
    state.resultat = res.ok ? await res.json() : null;
  } catch {
    state.resultat = state.resultat || null;
  }
}

function parmDokument() {
  const rader = [];
  const forrad = forradPost();
  if (forrad && !arArkiverad(forrad)) rader.push({ post: forrad, slag: "forrad" });
  bestallningslista().forEach((order) => {
    const rek = rekvisitionPost(order);
    if (!arArkiverad(rek)) rader.push({ post: rek, slag: "rekvisition", nr: order.nr });
    if (String(order.status || "").toLowerCase() === "levererad") {
      const sedel = foljesedelPost(order);
      if (!arArkiverad(sedel)) rader.push({ post: sedel, slag: "foljesedel", nr: order.nr });
    }
  });
  return rader;
}

function ritaBokhylla() {
  const hylla = document.getElementById("bokhylla-hylla");
  if (!hylla) return;
  const rygg = (id, klass, etikett, undre) => `<button type="button" class="bokrygg ${klass}${bokArNy(id) ? " ny" : ""}" data-bok="${id}" aria-haspopup="dialog" aria-label="Öppna ${escapeHtml(etikett)}">
    ${bokArNy(id) ? '<span class="bokflagga" aria-hidden="true"></span>' : ""}
    <span class="bokrygg-etikett">${escapeHtml(etikett)}</span>
    <span class="bokrygg-undre">${escapeHtml(undre)}</span>
  </button>`;
  hylla.innerHTML = `<div class="bokhylla-plan ovre">
    ${rygg("flygdagbok", "flygdagbok", "FLYGDAGBOK", "Lt S. Zanders")}
    ${rygg("forarregister", "forarregister", "FÖRARREGISTER – 1. att.div ADAM BLÅ", "")}
    ${rygg("metodovningar", "metodovningar", "METODÖVNINGAR VIGGEN", "1 JAN 1987")}
    ${rygg("resultatbok", "resultatbok", "RESULTATBOK", "1. attackdiv F 10")}
  </div>
  <div class="bokhylla-plan nedre">
    ${rygg("flygplansbok", "flygplansbok", "FLYGPLANSBOK", "AJS 37")}
    ${rygg("parm", "parm", "REKVISITIONER & FÖLJESEDLAR", "")}
    ${rygg("bildarkiv", "flygplansbok bildarkiv", "BILDARKIV", "Spaningsbilder")}
  </div>`;
  hylla.querySelectorAll("[data-bok]").forEach((knapp) => {
    knapp.addEventListener("click", () => draUtBok(knapp));
  });
}

function draUtBok(knapp) {
  const id = knapp?.dataset?.bok;
  const oppna = () => {
    if (id === "flygdagbok") oppnaFlygbok();
    else if (id === "resultatbok") oppnaResultatbok();
    else if (id === "flygplansbok") oppnaFlygplansbok();
    else if (id === "parm") oppnaParm();
    else if (id === "forarregister") oppnaForarregister();
    else if (id === "metodovningar") oppnaMetodovningar();
    else if (id === "bildarkiv") oppnaBildarkiv();
    if (id) {
      markeraSett(`bok:${id}`);
      ritaBokhylla();
    }
  };
  if (!knapp || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    oppna();
    return;
  }
  knapp.classList.add("utdragen");
  window.setTimeout(() => {
    knapp.classList.remove("utdragen");
    oppna();
  }, 220);
}

function resultatTal(varde) {
  if (varde == null || varde === "") return "–";
  if (typeof varde === "number") return varde.toLocaleString("sv-SE");
  return String(varde);
}

function resultatRad(etikett, varde, obekraftad = false) {
  const mark = obekraftad && Number(varde) > 0 ? " obekr." : "";
  return `<tr><th>${escapeHtml(etikett)}</th><td>${escapeHtml(resultatTal(varde) + mark)}</td></tr>`;
}

function resultatGrupp(rubrik) {
  return `<tr class="resultat-grupp"><th colspan="2">${escapeHtml(rubrik)}</th></tr>`;
}

function resultatTabellHtml(data) {
  const d = data || {};
  const luft = d.luftfartyg_nedskjutna || {};
  const fartyg = d.fartyg || {};
  const mark = d.markmal_forstorda || {};
  const luftvarn = d.luftvarn_radar_nedkampade || {};
  const industri = d.industri_infrastruktur || {};
  const vapen = d.vapen_fallda || {};
  const ident = d.identifierade || {};
  const skador = d.egna_skador || {};
  const vada = d.vadabekampning || {};
  const obekr = d.obekraftade || {};
  const under = (namn, post) => [
    resultatRad(`${namn}, förstörda`, post?.forstorda),
    resultatRad(`${namn}, skadade`, post?.skadade),
  ].join("");
  const rader = [
    resultatRad("Uppdrag flugna", d.uppdrag_flugna),
    resultatRad("Uppdrag lösta", d.uppdrag_losta),
    resultatRad("Flygtid", d.flygtid),
    resultatRad("Landningar", d.landningar),
    resultatGrupp("Luftfartyg nedskjutna"),
    resultatRad("Totalt", luft.totalt),
    resultatRad("Flygplan", luft.flygplan),
    resultatRad("Helikoptrar", luft.helikoptrar),
    resultatRad("Delade", luft.delade ?? d.delade),
    resultatGrupp("Fartyg"),
    resultatRad("Sänkta", fartyg.sankta),
    resultatRad("Skadade", fartyg.skadade),
    resultatGrupp("Markmål förstörda"),
    resultatRad("Totalt", mark.totalt),
    resultatRad("Fordon", mark.fordon),
    resultatRad("Stridsvagnar", mark.stridsvagnar),
    resultatRad("Artilleri", mark.artilleri),
    resultatRad("Övriga", mark.ovriga),
    resultatGrupp("Luftvärn och radar nedkämpade"),
    resultatRad("Totalt", luftvarn.totalt),
    resultatRad("Luftvärn", luftvarn.luftvarn),
    resultatRad("Radar", luftvarn.radar),
    resultatGrupp("Industri och infrastruktur"),
    resultatRad("Förstörda", industri.forstorda),
    resultatRad("Skadade", industri.skadade),
    under("Hamnar", industri.hamnar),
    under("Broar", industri.broar),
    under("Depåer", industri.depaer),
    under("Fabriker", industri.fabriker),
    under("Övriga", industri.ovriga),
    resultatGrupp("Vapen"),
    resultatRad("Fällda totalt", vapen.totalt),
    resultatRad("Robot", vapen.robot),
    resultatRad("Bomb", vapen.bomb),
    resultatRad("Raket", vapen.raket),
    resultatRad("Akan", vapen.akan),
    resultatRad("Övrigt", vapen.ovrigt),
    resultatRad("Akansalvor", vapen.akan_salvor),
    resultatRad("Vapen med träff", d.vapen_med_traff),
    resultatRad("Träff-%", d.traffprocent == null ? null : `${resultatTal(d.traffprocent)} %`),
    resultatGrupp("Spaning"),
    resultatRad("Spaningsbilder tagna", d.spaningsbilder_tagna),
    resultatRad("Spaningsbilder godkända", d.spaningsbilder_godkanda),
    resultatRad("Identifierade, totalt", ident.totalt),
    resultatRad("Identifierade fartyg", ident.fartyg),
    resultatRad("Identifierade flyg", ident.flyg),
    resultatRad("Identifierade, övriga", ident.ospecificerade),
    resultatRad("SKUGGA-anmälningar", d.skugga_anmalningar),
    resultatRad("ELINT-sändare kartlagda", d.elint_sandare),
    resultatRad("Radarvarningar", d.radarvarningar),
    resultatGrupp("Egna skador"),
    resultatRad("Flygplan skadat", skador.flygplan_skadat),
    resultatRad("Hårda landningar", skador.harda_landningar),
    resultatRad("Haveri", skador.haveri),
    resultatRad("Förare skadad", skador.forare_skadad),
    resultatRad("Förare omkommen", skador.forare_dod),
    resultatGrupp("Vådabekämpning"),
    resultatRad("Totalt", vada.totalt),
    resultatRad("Förstörda", vada.forstorda),
    resultatRad("Skadade", vada.skadade),
    resultatGrupp("Obekräftade bekämpningar"),
    resultatRad("Totalt", obekr.totalt, true),
    resultatRad("Förstörda", obekr.forstorda, true),
    resultatRad("Skadade", obekr.skadade, true),
  ].join("");
  return `<table class="resultat-tabell"><tbody>${rader}</tbody></table>`;
}

function forarRubrik(forare) {
  const delar = String(forare?.namn || "").trim().split(/\s+/).filter(Boolean);
  const initial = delar[0] ? `${delar[0][0]}.` : "";
  const efter = delar.slice(1).join(" ");
  const namn = [gradKort(forare?.grad), initial, efter].filter(Boolean).join(" ");
  return [namn, forare?.anrop].filter(Boolean).join(" · ");
}

function resultatUppslag() {
  const data = state.resultat || {};
  const sidor = (data.forare || []).map((forare) => ({
    rubrik: forarRubrik(forare),
    html: resultatTabellHtml(forare.totalt),
  }));
  sidor.push({ rubrik: data.division?.namn ? `Divisionens summa · ${data.division.namn}` : "Divisionens summa", html: resultatTabellHtml(data.division?.totalt || data.division) });
  const uppdrag = Array.isArray(data.uppdrag) && data.uppdrag.length
    ? data.uppdrag
    : [...new Set((data.forare || []).flatMap((forare) => (forare.per_uppdrag || []).map((rad) => rad.uppdrag).filter(Boolean)))].map((op) => ({ uppdrag: op }));
  uppdrag.forEach((post) => {
    const op = post.uppdrag;
    const block = (data.forare || []).map((forare) => {
      const rad = (forare.per_uppdrag || []).find((rad) => rad.uppdrag === op);
      if (!rad) return "";
      const anm = (rad.anmarkningar || []).map((text) => `<li>${escapeHtml(text)}</li>`).join("");
      return `<section><h4>${escapeHtml([forarRubrik(forare), rad.datum].filter(Boolean).join(" · "))}</h4>${resultatTabellHtml(rad)}${anm ? `<ul class="resultat-anm">${anm}</ul>` : ""}</section>`;
    }).join("");
    sidor.push({ rubrik: [op, post.namn, post.datum].filter(Boolean).join(" · "), html: block || "<p>Inga siffror införda.</p>" });
  });
  return sidor.length ? sidor : [{ rubrik: "Resultatbok", html: "<p>Inga resultat införda.</p>" }];
}

function ritaResultatLasare() {
  const sidor = resultatUppslag();
  const i = Math.max(0, Math.min(state.resultatUppslag || 0, sidor.length - 1));
  state.resultatUppslag = i;
  const scen = document.querySelector("[data-resultat-scen]");
  if (!scen) return;
  scen.innerHTML = `<article class="resultat-blad">
    <p class="historik-huvud">Flygvapnet · F 10</p>
    <h3>RESULTATBOK – 1. attackdivisionen</h3>
    <p>Uppdaterad ${escapeHtml(state.resultat?.uppdaterad || "–")}</p>
    <h4>${escapeHtml(sidor[i].rubrik)}</h4>
    ${sidor[i].html}
  </article>`;
  const raknare = document.querySelector("[data-resultat-raknare]");
  if (raknare) raknare.textContent = `Uppslag ${i + 1} av ${sidor.length}`;
  document.querySelectorAll("[data-resultat-steg]").forEach((knapp) => {
    const steg = Number(knapp.dataset.resultatSteg);
    knapp.disabled = steg < 0 ? i <= 0 : i >= sidor.length - 1;
  });
  startaJournalZoom(scen, scen.querySelector(".resultat-blad"));
}

function bladdraResultat(steg) {
  if (state.oppen?.typ !== "resultatbok") return;
  const sidor = resultatUppslag();
  const nasta = Math.max(0, Math.min(sidor.length - 1, (state.resultatUppslag || 0) + steg));
  if (nasta === state.resultatUppslag) return;
  state.resultatUppslag = nasta;
  ritaResultatLasare();
}

function oppnaHyllbok(typ, rubrik, meta, html) {
  state.oppen = { typ, rubrik };
  state.oppenSektion = null;
  state.tidigareFokus = document.activeElement;
  document.getElementById("lasare-rubrik").textContent = rubrik;
  document.getElementById("lasare-meta").textContent = meta;
  visaLasareArkiv(null);
  document.getElementById("lasare").classList.remove("tidning-lasvy", "karta-lasvy", "dagbok-lasvy", "journal-lasvy", "materiel-lasvy", "personakt-lasvy", "hylla-lasvy", "forarkort-lasvy");
  document.getElementById("lasare").classList.add("hylla-lasvy");
  document.querySelector("#lasare .ark")?.classList.remove("vykort-ark");
  document.getElementById("lasare-kropp").innerHTML = html;
  document.getElementById("lasare").hidden = false;
  document.getElementById("lasare-stang").focus();
}

function oppnaResultatbok() {
  state.resultatUppslag = 0;
  oppnaHyllbok("resultatbok", "Resultatbok – 1. attackdivisionen F 10", state.resultat?.uppdaterad || "", `<div class="dagbok-las">
    <button type="button" class="dagbok-pil vanster" data-resultat-steg="-1" aria-label="Föregående uppslag">‹</button>
    <div class="resultat-scen" data-resultat-scen></div>
    <button type="button" class="dagbok-pil hoger" data-resultat-steg="1" aria-label="Nästa uppslag">›</button>
    <div class="dagbok-bladdring">
      <button type="button" data-resultat-steg="-1">Föregående</button>
      <span data-resultat-raknare></span>
      <button type="button" data-resultat-steg="1">Nästa</button>
    </div>
  </div>`);
  document.querySelectorAll("[data-resultat-steg]").forEach((knapp) => {
    knapp.addEventListener("click", () => bladdraResultat(Number(knapp.dataset.resultatSteg)));
  });
  ritaResultatLasare();
}

function ritaFlygplansbok() {
  const plan = flygplansregister();
  const i = Math.max(0, Math.min(state.flygplansbokSida || 0, Math.max(0, plan.length - 1)));
  state.flygplansbokSida = i;
  const vald = plan[i];
  const flikar = plan.map((post, index) => `<button type="button" class="flygplansflik${index === i ? " vald" : ""}" data-flygplansflik="${index}">${escapeHtml(post.nr)}</button>`).join("");
  const scen = document.querySelector("[data-flygplansbok-scen]");
  if (!scen) return;
  scen.innerHTML = `<div class="flygplansbok-uppslag">
    <nav class="flygplansflikar" aria-label="Flygplansindivider">${flikar}</nav>
    <div class="flygplansbok-blad">${vald ? historikkortHtml(vald) : "<p>Inga flygplan införda.</p>"}</div>
  </div>`;
  scen.querySelectorAll("[data-flygplansflik]").forEach((knapp) => {
    knapp.addEventListener("click", () => {
      state.flygplansbokSida = Number(knapp.dataset.flygplansflik);
      ritaFlygplansbok();
    });
  });
  const raknare = document.querySelector("[data-flygplansbok-raknare]");
  if (raknare) raknare.textContent = vald ? `${vald.nr} · ${i + 1} av ${plan.length}` : "Inga flygplan";
  startaJournalZoom(scen, scen.querySelector(".flygplansbok-uppslag"));
}

function bladdraFlygplansbok(steg) {
  if (state.oppen?.typ !== "flygplansbok") return;
  const antal = flygplansregister().length;
  const nasta = Math.max(0, Math.min(antal - 1, (state.flygplansbokSida || 0) + steg));
  if (nasta === state.flygplansbokSida) return;
  state.flygplansbokSida = nasta;
  ritaFlygplansbok();
}

function oppnaFlygplansbok(nr) {
  const plan = flygplansregister();
  const index = nr ? plan.findIndex((post) => String(post.nr) === String(nr)) : 0;
  state.flygplansbokSida = index >= 0 ? index : 0;
  oppnaHyllbok("flygplansbok", "Flygplansbok – AJS 37, 1. att.div", state.flygplan?.ansvarig || "", `<div class="dagbok-las">
    <button type="button" class="dagbok-pil vanster" data-flygplansbok-steg="-1" aria-label="Föregående flygplan">‹</button>
    <div class="resultat-scen" data-flygplansbok-scen></div>
    <button type="button" class="dagbok-pil hoger" data-flygplansbok-steg="1" aria-label="Nästa flygplan">›</button>
    <div class="dagbok-bladdring">
      <button type="button" data-flygplansbok-steg="-1">Föregående</button>
      <span data-flygplansbok-raknare></span>
      <button type="button" data-flygplansbok-steg="1">Nästa</button>
    </div>
  </div>`);
  document.querySelectorAll("[data-flygplansbok-steg]").forEach((knapp) => {
    knapp.addEventListener("click", () => bladdraFlygplansbok(Number(knapp.dataset.flygplansbokSteg)));
  });
  ritaFlygplansbok();
}

function oppnaParm() {
  const rader = parmDokument();
  const lista = rader.length ? rader.map((rad) => `<li>
    <button type="button" data-parm-oppna="${escapeHtml(rad.post.id)}">${escapeHtml(rad.post.rubrik)}</button>
    <button type="button" data-parm-arkiv="${escapeHtml(rad.post.id)}">Arkivera</button>
  </li>`).join("") : "<li>Pärmen är tom.</li>";
  oppnaHyllbok("parm", "Pärm – Rekvisitioner & följesedlar", "1. attackdivisionen", `<div class="parm-las">
    <p>Förrådsredovisning, rekvisitioner och följesedlar.</p>
    <ul class="parm-lista">${lista}</ul>
  </div>`);
  document.querySelectorAll("[data-parm-oppna]").forEach((knapp) => {
    knapp.addEventListener("click", () => oppnaParmDokument(knapp.dataset.parmOppna));
  });
  document.querySelectorAll("[data-parm-arkiv]").forEach((knapp) => {
    knapp.addEventListener("click", () => {
      sattArkiv(knapp.dataset.parmArkiv, true);
      oppnaParm();
      rita();
    });
  });
}

function oppnaParmDokument(id) {
  if (id === "forradskort") oppnaForrad();
  else if (String(id).startsWith("rekvisition-")) oppnaRekvisition(String(id).slice("rekvisition-".length));
  else if (String(id).startsWith("foljesedel-")) oppnaFoljesedel(String(id).slice("foljesedel-".length));
}

function ritaFlygbok() {
  const bok = state.data.flygdagbok || {};
  const knapp = document.getElementById("flygbok");
  if (!knapp) return;
  document.getElementById("flygbok-marke").innerHTML = gradMarke(bok.grad || "Löjtnant");
  const namn = document.getElementById("flygbok-namn");
  if (namn) namn.textContent = dagbokParmNamn(bok);
  knapp.setAttribute("aria-label", `Öppna flygdagbok, ${bok.grad || "Löjtnant"}`);
}

function dagbokParmNamn(bok) {
  const efternamn = String(bok?.pilot || "Zanders").trim().split(/\s+/).pop() || "Zanders";
  const grad = bok?.grad === "Löjtnant" || !bok?.grad ? "Lt" : String(bok.grad);
  return `${grad} ${efternamn}`;
}

function loggFlygtid(post) {
  if (post?.flygtid_sek != null && Number.isFinite(Number(post.flygtid_sek))) {
    const sek = Math.max(0, Math.round(Number(post.flygtid_sek)));
    return `${Math.floor(sek / 60)}:${String(sek % 60).padStart(2, "0")}`;
  }
  if (post?.flygtid_min != null) return `${post.flygtid_min} min`;
  return "";
}

function dagbokRader() {
  return [...synligaLoggposter()].sort((a, b) => {
    const datum = String(a.datum).localeCompare(String(b.datum), "sv");
    if (datum) return datum;
    return String(a.op || "").localeCompare(String(b.op || ""), "sv", { numeric: true });
  });
}

function dagbokSektioner() {
  const rader = dagbokRader();
  return [
    { rubrik: "ÖVNINGSFLYGNINGAR", rader: rader.filter((post) => loggTyp(post) === "ovning") },
    { rubrik: "SKARPA UPPDRAG", rader: rader.filter((post) => loggTyp(post) === "skarp") },
  ];
}

function dagbokLoggsidor() {
  const sidor = [];
  dagbokSektioner().forEach((sektion) => {
    const antal = Math.max(1, Math.ceil(sektion.rader.length / 6));
    for (let i = 0; i < antal; i++) sidor.push({ rubrik: sektion.rubrik, rader: sektion.rader, sidaIndex: i });
  });
  return sidor;
}

function dagbokUppslagAntal() {
  return 2 + dagbokLoggsidor().length;
}

function dagbokChecklistaHtml() {
  const rader = metodChecklista();
  const godkanda = rader.filter((ovning) => ovningGodkand(ovning.kod)).length;
  const lista = rader.map((ovning) => {
    const godkand = ovningGodkand(ovning.kod);
    return `<li class="${godkand ? "godkand" : ""}">
      <span class="dagbok-ruta" aria-hidden="true">${godkand ? "✓" : ""}</span>
      <span class="dagbok-check-kod">${escapeHtml(ovning.kod)}</span>
      <span class="dagbok-check-namn">${escapeHtml(ovning.namn)}${godkand ? ` <span class="dagbok-check-status">GODKÄND</span>` : ""}</span>
    </li>`;
  }).join("");
  return `<div class="dagbok-checklista">
    <h3 class="dagbok-sektion">CHECKLISTA</h3>
    <p class="dagbok-check-rakning">${godkanda}/${rader.length} godkända</p>
    <ul>${lista}</ul>
  </div>`;
}

function dagbokLoggsida(sida) {
  const start = sida.sidaIndex * 6;
  const del = sida.rader.slice(start, start + 6);
  const tomText = sida.rubrik === "SKARPA UPPDRAG" ? "Inga skarpa uppdrag införda." : "Inga övningsflygningar införda.";
  const raderHtml = del.length ? del.map((p) => `<tr${p === dagbokMarkerad ? ' class="dagbok-markerad"' : ""}>
      <td>${escapeHtml(p.datum || "")}</td>
      <td>${escapeHtml(p.individ || p.flygplan || "")}</td>
      <td>${escapeHtml([p.op, p.uppdrag].filter(Boolean).join(" "))}${dagbokBilderHtml(p)}${dagbokRapportHtml(p)}</td>
      <td>${escapeHtml(p.start || p.bas || "")}</td>
      <td>${escapeHtml(p.landning || p.bas || "")}</td>
      <td>${escapeHtml(loggFlygtid(p))}</td>
      <td>${escapeHtml(String(p.landningar ?? ""))}</td>
      <td>${escapeHtml([p.resultat, p.anteckning].filter(Boolean).join(" · "))}</td>
    </tr>`).join("") : `<tr><td colspan="8">${tomText}</td></tr>`;
  const tomma = Math.max(0, 6 - Math.max(del.length, del.length ? 0 : 1));
  const linjer = Array.from({ length: tomma }, () => `<tr class="tom">${"<td></td>".repeat(8)}</tr>`).join("");
  const fortsatt = sida.sidaIndex > 0 ? " · forts." : "";
  return `<h3 class="dagbok-sektion">${escapeHtml(sida.rubrik)}${fortsatt}</h3>
    <table class="dagbok-tabell">
    <thead><tr><th>Datum</th><th>Flygplan/nr</th><th>Uppdrag</th><th>Start</th><th>Landning</th><th>Flygtid</th><th>Landningar</th><th>Anmärkning</th></tr></thead>
    <tbody>${raderHtml}${linjer}</tbody>
  </table>`;
}

function dagbokIdentitetHtml(bok, poster) {
  const skarpa = poster.filter((post) => loggTyp(post) === "skarp");
  const ovningar = poster.filter((post) => loggTyp(post) === "ovning");
  const minuter = skarpa.reduce((sum, p) => sum + Number(p.flygtid_min || 0), 0);
  const totalSekunder = skarpa.reduce((sum, p) => sum + (p.flygtid_sek != null ? Number(p.flygtid_sek) : Number(p.flygtid_min || 0) * 60), 0);
  const totalMinuter = Math.floor(totalSekunder / 60);
  const totalTid = `${Math.floor(totalMinuter / 60)}:${String(totalMinuter % 60).padStart(2, "0")}`;
  const landningar = skarpa.reduce((sum, p) => sum + Number(p.landningar || 0), 0);
  const utmarkelser = synligaUtmarkelser();
  const medaljer = utmarkelser.length
    ? utmarkelser.map((u) => `<li><strong>${escapeHtml(u.namn || u.rubrik || "Utmärkelse")}</strong> ${escapeHtml([u.datum, u.motivering || u.anteckning].filter(Boolean).join(" · "))}</li>`).join("")
    : "<li>Inga utmärkelser införda.</li>";
  return `<div class="dagbok-identitet">
    <p class="dagbok-stampl">FLYGVAPNET</p>
    <h3>Flygdagbok</h3>
    <p>${escapeHtml(bok.pilot || "")}</p>
    <p>${escapeHtml(bok.anrop || "")}</p>
    <p>${escapeHtml(bok.forband || "")}</p>
    <p class="gradrad">${gradMarke(bok.grad || "Löjtnant")} <strong>${escapeHtml(bok.grad || "Löjtnant")}</strong></p>
    <p>Nästa grad: ${escapeHtml(bok.nasta_grad || "–")}</p>
    <p>Flygtid ${escapeHtml(totalTid)} · Uppdrag ${skarpa.length} · Landningar ${landningar}</p>
    <p>Flygtimmar ${(minuter / 60).toFixed(1).replace(".", ",")}</p>
    <p>Övningsflygningar ${ovningar.length}</p>
    <h4>Utmärkelser</h4>
    <ul>${medaljer}</ul>
  </div>`;
}

function dagbokUppslagHtml() {
  const bok = state.data.flygdagbok || {};
  const rader = dagbokRader();
  const loggsidor = dagbokLoggsidor();
  const antal = dagbokUppslagAntal();
  const i = Math.max(0, Math.min(state.dagbokUppslag || 0, antal - 1));
  state.dagbokUppslag = i;
  if (i === 0) {
    return `<div class="dagbok-uppslag">
      <article class="dagbok-sida">${dagbokIdentitetHtml(bok, rader)}<span class="dagbok-sidnr">1</span></article>
      <article class="dagbok-sida"><p class="dagbok-forts">Flygningar införs på följande uppslag.</p>${dagbokOversiktBilderHtml()}<span class="dagbok-sidnr">2</span></article>
    </div>`;
  }
  if (i === 1) {
    return `<div class="dagbok-uppslag dagbok-logguppslag">
      <article class="dagbok-sida dagbok-hel dagbok-check-sida">${dagbokChecklistaHtml()}<span class="dagbok-sidnr">3</span></article>
    </div>`;
  }
  return `<div class="dagbok-uppslag dagbok-logguppslag">
    <article class="dagbok-sida dagbok-hel">${dagbokLoggsida(loggsidor[i - 2])}<span class="dagbok-sidnr">${i + 2}</span></article>
  </div>`;
}

function ritaDagbokLasare() {
  const scen = document.querySelector("[data-dagbok-scen]");
  if (!scen) return;
  scen.innerHTML = `<div class="dagbok-bok">${dagbokUppslagHtml()}</div>`;
  const antal = dagbokUppslagAntal();
  const raknare = document.querySelector("[data-dagbok-raknare]");
  if (raknare) raknare.textContent = `Uppslag ${state.dagbokUppslag + 1} av ${antal}`;
  document.querySelectorAll("[data-dagbok-steg]").forEach((knapp) => {
    const steg = Number(knapp.dataset.dagbokSteg);
    knapp.disabled = steg < 0 ? state.dagbokUppslag <= 0 : state.dagbokUppslag >= antal - 1;
  });
  startaDagbokZoom(scen, scen.querySelector(".dagbok-bok"));
}

function bladdraDagbok(steg) {
  if (state.oppen?.typ !== "flygdagbok") return;
  const antal = dagbokUppslagAntal();
  const nasta = Math.max(0, Math.min(antal - 1, (state.dagbokUppslag || 0) + steg));
  if (nasta === state.dagbokUppslag) return;
  const bok = document.querySelector(".dagbok-bok");
  state.dagbokUppslag = nasta;
  if (!bok || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    ritaDagbokLasare();
    return;
  }
  bok.classList.add(steg > 0 ? "vander-fram" : "vander-bak");
  window.setTimeout(() => ritaDagbokLasare(), 280);
}

function startaDagbokZoom(scen, bok, bladdra = bladdraDagbok) {
  if (!scen || !bok) return;
  let skala = 1;
  let tx = 0;
  let ty = 0;
  let drag = null;
  let nyp = null;
  let flyttad = false;
  const applicera = () => { bok.style.transform = `translate(${tx}px, ${ty}px) scale(${skala})`; };
  const sattSkala = (ny) => {
    skala = Math.min(2.8, Math.max(1, ny));
    if (skala === 1) { tx = 0; ty = 0; }
    applicera();
  };
  applicera();
  scen.addEventListener("wheel", (ev) => {
    ev.preventDefault();
    sattSkala(skala * (ev.deltaY < 0 ? 1.1 : 1 / 1.1));
  }, { passive: false });
  scen.addEventListener("pointerdown", (ev) => {
    if (ev.pointerType === "mouse" && ev.button !== 0) return;
    flyttad = false;
    drag = { id: ev.pointerId, x: ev.clientX, y: ev.clientY, tx, ty };
    scen.setPointerCapture?.(ev.pointerId);
  });
  scen.addEventListener("pointermove", (ev) => {
    if (!drag || drag.id !== ev.pointerId || skala === 1) return;
    const dx = ev.clientX - drag.x;
    const dy = ev.clientY - drag.y;
    if (Math.hypot(dx, dy) > 6) flyttad = true;
    tx = drag.tx + dx;
    ty = drag.ty + dy;
    applicera();
  });
  scen.addEventListener("pointerup", (ev) => {
    if (!drag || drag.id !== ev.pointerId) return;
    const dx = ev.clientX - drag.x;
    drag = null;
    if (!flyttad && Math.abs(dx) > 56) bladdra(dx < 0 ? 1 : -1);
  });
  scen.addEventListener("pointercancel", () => { drag = null; });
  scen.addEventListener("touchstart", (ev) => {
    if (ev.touches.length === 2) {
      const [a, b] = ev.touches;
      nyp = { avstand: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY), skala };
    }
  }, { passive: true });
  scen.addEventListener("touchmove", (ev) => {
    if (ev.touches.length !== 2 || !nyp) return;
    ev.preventDefault();
    const [a, b] = ev.touches;
    sattSkala(nyp.skala * (Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) / nyp.avstand));
  }, { passive: false });
  scen.addEventListener("touchend", () => { nyp = null; });
}

function oppnaViggenplansch() {
  state.oppen = { typ: "plansch", id: "viggen-plansch", rubrik: "Viggenplansch" };
  state.oppenSektion = null;
  state.tidigareFokus = document.activeElement;
  document.getElementById("lasare-rubrik").textContent = "SAAB 37 Viggen";
  document.getElementById("lasare-meta").textContent = "Flygvapnet";
  visaLasareArkiv(null);
  document.querySelector("#lasare .ark")?.classList.remove("vykort-ark");
  document.getElementById("lasare-kropp").innerHTML = `<img class="stor-bild" src="assets/viggen-plansch.jpg" alt="SAAB 37 Viggen, Flygvapnet">`;
  document.getElementById("lasare").hidden = false;
  document.getElementById("lasare-stang").focus();
}

function oppnaFoto() {
  state.oppen = { typ: "foto", id: "madeleine", rubrik: "Privat foto" };
  state.oppenSektion = null;
  state.tidigareFokus = document.activeElement;
  document.getElementById("lasare-rubrik").textContent = "Privat foto";
  document.getElementById("lasare-meta").textContent = "";
  visaLasareArkiv(null);
  document.querySelector("#lasare .ark")?.classList.remove("vykort-ark");
  document.getElementById("lasare-kropp").innerHTML = `<button type="button" class="foto-stor" data-stang-foto aria-label="Stäng fotot">
    <img src="assets/madeleine.jpg" alt="Privat foto">
  </button>`;
  document.getElementById("lasare").hidden = false;
  document.getElementById("lasare-stang").focus();
  document.querySelector("[data-stang-foto]")?.addEventListener("click", stang);
}

function oppnaFlygbok() {
  const bok = state.data.flygdagbok || {};
  state.oppen = { typ: "flygdagbok", rubrik: "Flygdagbok" };
  state.dagbokUppslag = dagbokStartUppslag;
  if (!dagbokStartUppslag) dagbokMarkerad = null;
  dagbokStartUppslag = 0;
  state.tidigareFokus = document.activeElement;
  state.oppenSektion = null;
  document.getElementById("lasare-rubrik").textContent = "Flygdagbok";
  document.getElementById("lasare-meta").textContent = [bok.pilot, bok.anrop, bok.forband].filter(Boolean).join(" · ");
  visaLasareArkiv(null);
  document.getElementById("lasare").classList.add("dagbok-lasvy");
  document.getElementById("lasare").classList.remove("tidning-lasvy", "karta-lasvy", "materiel-lasvy", "hylla-lasvy", "forarkort-lasvy");
  document.querySelector("#lasare .ark")?.classList.remove("vykort-ark");
  const kropp = document.getElementById("lasare-kropp");
  const visa = () => {
    kropp.innerHTML = `<div class="dagbok-las">
      <button type="button" class="dagbok-pil vanster" data-dagbok-steg="-1" aria-label="Föregående uppslag">‹</button>
      <div class="dagbok-scen" data-dagbok-scen></div>
      <button type="button" class="dagbok-pil hoger" data-dagbok-steg="1" aria-label="Nästa uppslag">›</button>
      <div class="dagbok-bladdring">
        <button type="button" data-dagbok-steg="-1">Föregående</button>
        <span data-dagbok-raknare>Uppslag 1 av 1</span>
        <button type="button" data-dagbok-steg="1">Nästa</button>
      </div>
    </div>`;
    document.querySelectorAll("[data-dagbok-steg]").forEach((knapp) => {
      knapp.addEventListener("click", () => bladdraDagbok(Number(knapp.dataset.dagbokSteg)));
    });
    ritaDagbokLasare();
  };
  document.getElementById("lasare").hidden = false;
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    visa();
  } else {
    kropp.innerHTML = `<div class="dagbok-oppnare" aria-hidden="true"><span class="dagbok-parm-anim"></span></div>`;
    window.setTimeout(visa, 720);
  }
  document.getElementById("lasare-stang").focus();
}

function ritaTv() {
  const lista = sortera(state.data.tv || []).filter((post) => synlig(post) && !arArkiverad(post));
  const ul = document.getElementById("tv-lista");
  const visaLista = lista.length !== 1;
  ul.hidden = lista.length === 1;
  ul.innerHTML = !lista.length ? "<li>Inga inslag.</li>" : visaLista ? lista.map((post) => `<li>
    <button type="button" data-tv="${escapeHtml(post.id)}">
      <span>${escapeHtml(post.datum)} · ${escapeHtml(post.rubrik)}</span>
      ${arNy(post) ? '<span class="nal nal-lista" aria-hidden="true">' + stiftSvg(true, post.id) + "</span>" : ""}
    </button>
  </li>`).join("") : "";
  ul.querySelectorAll("[data-tv]").forEach((btn) => {
    btn.addEventListener("click", () => startaTv(btn.dataset.tv, true));
  });
  const arkivPost = state.tvArkivId ? (state.data.tv || []).find((p) => p.id === state.tvArkivId && arArkiverad(p)) : null;
  const visa = arkivPost || lista.find((p) => p.id === state.tvId) || lista[0];
  const arkivKnapp = document.getElementById("tv-arkivera");
  const tillbaka = document.getElementById("tv-tillbaka");
  const nytt = document.getElementById("tv-nytt");
  if (nytt) {
    const nyttTv = lista.some((post) => arNy(post));
    nytt.hidden = !nyttTv;
  }
  if (visa) {
    document.getElementById("tv-nu").textContent = [visa.datum, visa.rubrik, visa.reporter].filter(Boolean).join(" · ");
    document.getElementById("tv-spela").disabled = !lista.length;
    const video = document.getElementById("tv-video");
    if (video.paused && !video.getAttribute("src")) {
      video.hidden = true;
      document.getElementById("tv-plats").hidden = true;
      document.getElementById("tv-vinjett").hidden = true;
    }
    arkivKnapp.hidden = Boolean(arkivPost) || !lista.length;
    tillbaka.hidden = !arkivPost;
  } else {
    document.getElementById("tv-nu").textContent = "";
    document.getElementById("tv-spela").disabled = true;
    arkivKnapp.hidden = true;
    tillbaka.hidden = true;
    const video = document.getElementById("tv-video");
    video.pause();
    video.hidden = true;
    video.removeAttribute("src");
    visaPlatshallare({ rubrik: "Inga inslag på tavlan" });
  }
  stallTvLage();
}

async function startaTv(id, franKlick = false, franArkiv = false) {
  const post = (state.data.tv || []).find((p) => p.id === id);
  if (!post || (arArkiverad(post) && !franArkiv)) return;
  if (!franArkiv) state.tvArkivId = null;
  state.tvId = id;
  markRead(id);
  uppdateraRadio();
  const video = document.getElementById("tv-video");
  const vinjett = document.getElementById("tv-vinjett");
  const plats = document.getElementById("tv-plats");
  plats.hidden = true;
  vinjett.hidden = false;
  document.getElementById("tv-nu").textContent = [post.datum, post.rubrik, post.reporter].filter(Boolean).join(" · ");
  const nytt = document.getElementById("tv-nytt");
  if (nytt) nytt.hidden = true;
  video.hidden = false;
  if (video.getAttribute("src") !== post.fil) video.src = post.fil;
  const playing = franKlick ? video.play() : Promise.resolve();
  await paus(1400);
  vinjett.hidden = true;
  try {
    await playing;
  } catch {
    visaPlatshallare(post);
  }
  if (video.error) visaPlatshallare(post);
  stallTvLage();
  ritaTvLista();
  uppdateraRadio();
}

function ritaRadio() {
  const lista = sortera(state.data.radio || []).filter((post) => synlig(post) && !arArkiverad(post));
  const ul = document.getElementById("radio-lista");
  const knapp = document.getElementById("radio-spela");
  const nu = document.getElementById("radio-nu");
  const ljud = document.getElementById("radio-ljud");
  const arkivKnapp = document.getElementById("radio-arkivera");
  const tillbaka = document.getElementById("radio-tillbaka");
  const arkivPost = state.radioArkivId ? (state.data.radio || []).find((p) => p.id === state.radioArkivId && arArkiverad(p)) : null;
  knapp.disabled = !lista.length;
  arkivKnapp.hidden = !lista.length || Boolean(arkivPost);
  tillbaka.hidden = !arkivPost;
  if (!lista.length && !arkivPost) {
    const fanns = (state.data.radio || []).some(synlig);
    ul.hidden = false;
    ul.innerHTML = fanns ? "<li>Inga sändningar på tavlan</li>" : "<li>Inga sändningar än</li>";
    nu.textContent = fanns ? "Inga sändningar på tavlan" : "Inga sändningar än";
    ljud.pause();
    ljud.hidden = true;
    ljud.removeAttribute("src");
    stallRadioLage();
    return;
  }
  if (!lista.length && arkivPost) {
    ul.hidden = true;
    ul.innerHTML = "";
    nu.textContent = `${arkivPost.datum}${arkivPost.klockslag ? " " + arkivPost.klockslag : ""} · ${arkivPost.rubrik}`;
    if (arkivPost.fil) {
      ljud.hidden = false;
      if (ljud.getAttribute("src") !== arkivPost.fil) ljud.src = arkivPost.fil;
    }
    return;
  }
  ul.hidden = lista.length === 1;
  ul.innerHTML = lista.length === 1 ? "" : lista.map((post) => `<li>
    <button type="button" data-radio="${escapeHtml(post.id)}">
      <span>${escapeHtml(post.datum)}${post.klockslag ? " " + escapeHtml(post.klockslag) : ""} · ${escapeHtml(post.rubrik)}</span>
      ${arNy(post) ? '<span class="nal nal-lista" aria-hidden="true">' + stiftSvg(true, post.id) + "</span>" : ""}
    </button>
  </li>`).join("");
  ul.querySelectorAll("[data-radio]").forEach((btn) => {
    btn.addEventListener("click", () => startaRadio(btn.dataset.radio, true));
  });
  const visa = arkivPost || lista.find((p) => p.id === state.radioId) || lista[0];
  nu.textContent = `${visa.datum}${visa.klockslag ? " " + visa.klockslag : ""} · ${visa.rubrik}`;
  if (visa.fil) {
    ljud.hidden = false;
    if (ljud.getAttribute("src") !== visa.fil) ljud.src = visa.fil;
  } else {
    ljud.hidden = true;
  }
  ritaRadioLista();
  stallRadioLage();
}

async function startaRadio(id, franKlick = false, franArkiv = false) {
  const post = (state.data.radio || []).find((p) => p.id === id);
  if (!post || (arArkiverad(post) && !franArkiv)) return;
  if (!franArkiv) state.radioArkivId = null;
  state.radioId = id;
  markRead(id);
  uppdateraRadio();
  const ljud = document.getElementById("radio-ljud");
  document.getElementById("radio-nu").textContent = `${post.datum}${post.klockslag ? " " + post.klockslag : ""} · ${post.rubrik}`;
  if (!post.fil) {
    ljud.hidden = true;
    ritaRadio();
    return;
  }
  ljud.hidden = false;
  if (ljud.getAttribute("src") !== post.fil) ljud.src = post.fil;
  if (franKlick) {
    try {
      await ljud.play();
    } catch {
      document.getElementById("radio-nu").textContent = `${post.rubrik} · filen saknas`;
    }
  }
  ritaRadio();
  stallRadioLage();
}

let radioMalFrekvens = 88;
let radioInstalldTimer = null;

function hittaRadiokanal(namn) {
  const kanaler = state.data?.radiokanaler?.kanaler || {};
  const nyckel = String(namn || "").trim().toLowerCase();
  if (!nyckel) return null;
  for (const [id, kanal] of Object.entries(kanaler)) {
    const namnLista = [id, kanal?.namn, ...(kanal?.alias || [])].map((varde) => String(varde || "").trim().toLowerCase());
    if (namnLista.includes(nyckel)) return { id, ...kanal };
  }
  return null;
}

function radioKanalForPost(post) {
  const standard = state.data?.radiokanaler?.standard || "Radio Malmöhus";
  const vald = String(post?.kanal || "").trim();
  return hittaRadiokanal(vald || standard) || hittaRadiokanal(standard);
}

function radioVisareLage(frekvens) {
  const skala = state.data?.radiokanaler?.skala || {};
  const min = Number(skala.min) || 88;
  const max = Number(skala.max) || 108;
  const varde = Math.min(max, Math.max(min, Number(frekvens) || min));
  return `calc(8px + (100% - 16px) * ${(varde - min) / (max - min)})`;
}

function stallRadioLage() {
  const apparat = document.getElementById("radio-apparat");
  const ljud = document.getElementById("radio-ljud");
  const visare = document.getElementById("radio-visare");
  if (!apparat || !ljud || !visare) return;
  const spelar = !ljud.paused && !ljud.ended && Boolean(state.radioId || state.radioArkivId);
  apparat.classList.toggle("spelar", spelar);
  const id = state.radioArkivId || state.radioId;
  const post = id ? (state.data.radio || []).find((rad) => rad.id === id) : null;
  const kanal = post ? radioKanalForPost(post) : null;
  const frekvens = kanal && Number.isFinite(Number(kanal.frekvens)) ? Number(kanal.frekvens) : 88;
  const bytt = frekvens !== radioMalFrekvens;
  radioMalFrekvens = frekvens;
  visare.style.left = radioVisareLage(frekvens);
  visare.dataset.frekvens = String(frekvens);
  const forval = kanal?.forval ? String(kanal.forval) : "";
  apparat.querySelectorAll("[data-forval]").forEach((knapp) => {
    knapp.classList.toggle("ned", knapp.dataset.forval === forval);
  });
  if (!kanal) {
    clearTimeout(radioInstalldTimer);
    apparat.classList.remove("staller", "installd");
    return;
  }
  if (!bytt) {
    if (!apparat.classList.contains("staller")) apparat.classList.add("installd");
    return;
  }
  apparat.classList.add("staller");
  apparat.classList.remove("installd");
  spelaRadioBrus();
  clearTimeout(radioInstalldTimer);
  radioInstalldTimer = setTimeout(() => {
    apparat.classList.remove("staller");
    apparat.classList.add("installd");
  }, 1000);
}

function stallTvLage() {
  const skarm = document.getElementById("tv-skarm");
  const video = document.getElementById("tv-video");
  const vhf = document.getElementById("tv-vhf");
  const uhf = document.getElementById("tv-uhf");
  if (!skarm || !video) return;
  const plats = document.getElementById("tv-plats");
  const vinjett = document.getElementById("tv-vinjett");
  const spelar = !video.paused && !video.ended && !video.hidden;
  const visarBild = spelar || (plats && !plats.hidden) || (vinjett && !vinjett.hidden);
  skarm.classList.toggle("av", !visarBild);
  const lista = sortera(state.data?.tv || []).filter((post) => synlig(post));
  const id = state.tvArkivId || state.tvId;
  const index = Math.max(0, lista.findIndex((post) => post.id === id));
  if (vhf) vhf.style.setProperty("--vrid", `${index * 28}deg`);
  if (uhf) uhf.style.setProperty("--vrid", `${index * 18}deg`);
}

function ritaRadioLista() {
  document.querySelectorAll("[data-radio]").forEach((btn) => {
    btn.classList.toggle("vald", btn.dataset.radio === state.radioId);
    if (!arNy((state.data.radio || []).find((post) => post.id === btn.dataset.radio))) btn.querySelector(".nal-lista")?.remove();
  });
}

function ritaTvLista() {
  document.querySelectorAll("[data-tv]").forEach((btn) => {
    btn.classList.toggle("vald", btn.dataset.tv === state.tvId);
    if (!arNy((state.data.tv || []).find((post) => post.id === btn.dataset.tv))) btn.querySelector(".nal-lista")?.remove();
  });
}

function visaPlatshallare(post, baraOmTom = false) {
  const video = document.getElementById("tv-video");
  const plats = document.getElementById("tv-plats");
  if (baraOmTom && video.getAttribute("src")) return;
  video.hidden = true;
  plats.hidden = false;
  document.getElementById("tv-plats-rubrik").textContent = post?.rubrik || "Inget inslag";
}

function ritaTidning() {
  const lista = sortera(state.data.tidningar || []).filter((post) => synlig(post) && !arArkiverad(post));
  const senaste = lista[0];
  const knapp = document.getElementById("tidning-senaste");
  if (!senaste) {
    const fanns = (state.data.tidningar || []).some(synlig);
    knapp.textContent = fanns ? "Inga tidningar på tavlan" : "Nästa nummer kommer efter första flygningen";
    knapp.classList.add("tidning-vantar");
    knapp.disabled = true;
    knapp.onclick = null;
    document.getElementById("tidning-lista").hidden = false;
    document.getElementById("tidning-lista").innerHTML = "";
    return;
  }
  knapp.disabled = false;
  knapp.classList.remove("tidning-vantar");
  knapp.innerHTML = `<span class="kp-mast">KVÄLLSPOSTEN</span>
    <span class="kp-datum">${escapeHtml(senaste.datum)}</span>
    <strong>${escapeHtml(senaste.rubrik)}</strong>
    ${arNy(senaste) ? '<span class="nal nal-lista" aria-hidden="true">' + stiftSvg(true, senaste.id) + "</span>" : ""}`;
  knapp.onclick = () => oppna(senaste.id, "tidningar");
  const ul = document.getElementById("tidning-lista");
  ul.hidden = lista.length === 1;
  ul.innerHTML = lista.length === 1 ? "" : lista.map((post) => `<li>
    <button type="button" data-tidning="${escapeHtml(post.id)}">
      <span>${escapeHtml(post.datum)} · ${escapeHtml(post.rubrik)}</span>
      ${arNy(post) ? '<span class="nal nal-lista" aria-hidden="true">' + stiftSvg(true, post.id) + "</span>" : ""}
    </button>
  </li>`).join("");
  ul.querySelectorAll("[data-tidning]").forEach((btn) => {
    btn.addEventListener("click", () => oppna(btn.dataset.tidning, "tidningar"));
  });
}

async function oppna(id, sektion) {
  const post = (state.data[sektion] || []).find((p) => p.id === id);
  if (!post) return;
  state.oppen = post;
  state.oppenSektion = sektion;
  state.tidningSida = 0;
  state.tidigareFokus = document.activeElement;
  markRead(id);
  document.getElementById("lasare-rubrik").textContent = post.rubrik;
  document.getElementById("lasare-meta").textContent = [post.avsändare, post.datum, post.uppdrag].filter(Boolean).join(" · ");
  document.querySelector("#lasare .ark")?.classList.remove("vykort-ark");
  document.getElementById("lasare").classList.toggle("tidning-lasvy", sektion === "tidningar" || (Array.isArray(post.sidor) && post.sidor.length > 0));
  document.getElementById("lasare").classList.remove("karta-lasvy", "dagbok-lasvy", "journal-lasvy", "materiel-lasvy");
  visaLasareArkiv(post);
  const kropp = document.getElementById("lasare-kropp");
  kropp.innerHTML = "<p>Öppnar…</p>";
  document.getElementById("lasare").hidden = false;
  document.getElementById("lasare-stang").focus();
  try {
    kropp.innerHTML = await innehall(post);
    visaUnderskrifter(post);
    bindTidning();
    passaSigneradSkanning();
  } catch {
    kropp.innerHTML = "<p>Innehållet kunde inte öppnas.</p>";
  }
  rita();
}

async function innehall(post) {
  if (post.typ === "bild") {
    return `<img class="stor-bild" src="${escapeHtml(post.fil)}" alt="${escapeHtml(post.rubrik)}">`;
  }
  if (post.typ === "pdf") {
    return `<iframe class="pdf" src="${escapeHtml(post.fil)}" title="${escapeHtml(post.rubrik)}"></iframe>
      <p><a href="${escapeHtml(post.fil)}" download>Ladda ned PDF</a></p>`;
  }
  if (Array.isArray(post.sidor) && post.sidor.length) {
    return dokumentSidor(post);
  }
  if (post.typ === "spaningsfoto") {
    const bild = post.fil ? `<figure class="spaningsfoto"><img src="${escapeHtml(post.fil)}" alt="${escapeHtml(post.rubrik)}"><span class="horn nv"></span><span class="horn no"></span><span class="horn sv"></span><span class="horn so"></span></figure>` : "";
    const caption = post.text || (post.textfil ? await fetchText(post.textfil) : "");
    return `${bild}<div class="pappersark">${caption ? renderMarkdown(caption) : ""}</div>`;
  }
  if (post.fil && /\.(webp|png|jpe?g)$/i.test(post.fil) && post.typ !== "spaningsfoto" && post.typ !== "bild") {
    const pdf = post.pdf ? `<p><a href="${escapeHtml(post.pdf)}" download>Ladda ned PDF</a></p>` : "";
    return `<img class="stor-bild" src="${escapeHtml(post.fil)}" alt="${escapeHtml(post.rubrik)}">${pdf}`;
  }
  const råtext = post.text || (post.fil ? await fetchText(post.fil) : "");
  const text = post.typ === "flygplansstatus" ? sorteraVerkstadsindivider(råtext) : råtext;
  if (post.typ === "fjärrskrift" || post.typ === "fra-utdrag") {
    return `<div class="telexblad"><p class="stampel stor">HEMLIG</p><pre>${escapeHtml(text.trim())}</pre></div>`;
  }
  const klasser = {
    tidning: "tidningsark",
    hemlig: "hemligt-ark",
    "tjänstgöringslista": "stencilark tjanstark",
    permissionslista: "permissionsark",
    "väderprognos": "vaderark",
    flygplansstatus: "verkstadsark",
    sambandsschema: "sambandsark",
  };
  const klass = klasser[post.typ] || (post.typ === "hemlig" ? "hemligt-ark" : "pappersark");
  const stamp = post.typ === "hemlig" ? '<p class="stampel stor">HEMLIGT</p>'
    : post.typ === "sambandsschema" ? '<p class="stampel stor">HEMLIG</p>'
    : post.status === "utförd" ? '<p class="stampel stor">KVITTERAS</p>' : "";
  return `${stamp}<div class="${klass}">${renderMarkdown(text)}</div>`;
}

function sorteraVerkstadsindivider(text) {
  const rader = String(text).replace(/\r\n/g, "\n").split("\n");
  const ut = [];
  for (let i = 0; i < rader.length; i++) {
    const huvud = rader[i];
    const skilj = rader[i + 1];
    if (!(huvud.trim().startsWith("|") && skilj && /^\s*\|?\s*:?-{3,}/.test(skilj))) {
      ut.push(huvud);
      continue;
    }
    const kolumner = huvud.replace(/^\|/, "").replace(/\|$/, "").split("|").map((c) => c.trim());
    const individ = kolumner.findIndex((c) => /^individ$/i.test(c));
    ut.push(huvud, skilj);
    i += 1;
    const kropp = [];
    while (i + 1 < rader.length && rader[i + 1].trim().startsWith("|")) {
      i += 1;
      kropp.push(rader[i]);
    }
    if (individ < 0) {
      ut.push(...kropp);
      continue;
    }
    kropp.sort((a, b) => {
      const nummer = (rad) => {
        const cell = rad.replace(/^\|/, "").replace(/\|$/, "").split("|")[individ] || "";
        const tal = Number(String(cell).replace(/[^\d]/g, ""));
        return Number.isFinite(tal) ? tal : Number.POSITIVE_INFINITY;
      };
      return nummer(a) - nummer(b);
    });
    ut.push(...kropp);
  }
  return ut.join("\n");
}

function dokumentSidor(post) {
  const stamp = post.typ === "divisionsorder" || post.stämpel === "HEMLIG" || post.stämpel === "HEMLIGT"
    ? '<p class="stampel stor">HEMLIG</p>' : "";
  const pdf = post.pdf && post.typ !== "tidning" ? `<p><a href="${escapeHtml(post.pdf)}" download>Ladda ned PDF</a></p>` : "";
  return `${stamp}${tidningssidor(post)}${pdf}`;
}

function tidningssidor(post) {
  const sidor = post.sidor;
  const i = Math.max(0, Math.min(state.tidningSida, sidor.length - 1));
  state.tidningSida = i;
  if (post.typ === "tidning" || state.oppenSektion === "tidningar" || (Array.isArray(post.sidor) && post.sidor.length)) {
    const pdf = post.pdf ? `<a class="tidning-pdf" href="${escapeHtml(post.pdf)}" download>Ladda ned PDF</a>` : "";
    return `<div class="tidning-las">
      <button type="button" class="tidning-pil vanster" data-sida="-1"${i === 0 ? " disabled" : ""} aria-label="Föregående sida">‹</button>
      <div class="tidning-scen" data-tidning-scen>
        <img class="tidning-sida" src="${escapeHtml(sidor[i])}" alt="${escapeHtml(post.rubrik)}, sida ${i + 1}" draggable="false">
      </div>
      <button type="button" class="tidning-pil hoger" data-sida="1"${i === sidor.length - 1 ? " disabled" : ""} aria-label="Nästa sida">›</button>
      <div class="tidning-bladdring">
        <button type="button" data-sida="-1"${i === 0 ? " disabled" : ""}>Föregående</button>
        <span>Sida ${i + 1} av ${sidor.length}</span>
        ${pdf}
        <button type="button" data-sida="1"${i === sidor.length - 1 ? " disabled" : ""}>Nästa</button>
      </div>
    </div>`;
  }
  return `<div class="tidningsblad">
    <img class="stor-bild" src="${escapeHtml(sidor[i])}" alt="${escapeHtml(post.rubrik)}, sida ${i + 1}">
    <div class="tidning-bladdring">
      <button type="button" data-sida="-1"${i === 0 ? " disabled" : ""}>Föregående</button>
      <span>Sida ${i + 1} av ${sidor.length}</span>
      <button type="button" data-sida="1"${i === sidor.length - 1 ? " disabled" : ""}>Nästa</button>
    </div>
  </div>`;
}

function bladdraTidning(steg) {
  const post = state.oppen;
  if (!post || !Array.isArray(post.sidor) || !post.sidor.length) return;
  const nasta = state.tidningSida + steg;
  if (nasta < 0 || nasta >= post.sidor.length) return;
  state.tidningSida = nasta;
  const kropp = document.getElementById("lasare-kropp");
  kropp.innerHTML = dokumentSidor(post);
  visaUnderskrifter(post);
  bindTidning();
  passaSigneradSkanning();
}

const TIDNING_BROD_PX = 11;
const TIDNING_LASBAR_PX = 17;

function bindTidning() {
  document.querySelectorAll("[data-sida]").forEach((btn) => {
    btn.addEventListener("click", () => bladdraTidning(Number(btn.dataset.sida)));
  });
  const scen = document.querySelector("[data-tidning-scen]");
  const bild = scen?.querySelector(".tidning-sida");
  if (!scen || !bild) return;
  const starta = () => startaTidningszoom(scen, bild);
  if (bild.complete && bild.naturalWidth) starta();
  else bild.addEventListener("load", starta, { once: true });
}

function startaTidningszoom(scen, bild) {
  const lasbar = TIDNING_LASBAR_PX / TIDNING_BROD_PX;
  const arTidning = state.oppen?.typ === "tidning" || state.oppenSektion === "tidningar";
  let skala = arTidning ? lasbar : Math.min(1, Math.max(0.2, (scen.clientWidth - 12) / bild.naturalWidth));
  let drag = null;
  let nyp = null;
  let flyttad = false;

  const sattSkala = (ny, ankareX, ankareY) => {
    const fore = skala;
    skala = Math.min(4.2, Math.max(0.35, ny));
    const rect = scen.getBoundingClientRect();
    const x = (ankareX ?? rect.left + rect.width / 2) - rect.left + scen.scrollLeft;
    const y = (ankareY ?? rect.top + rect.height / 2) - rect.top + scen.scrollTop;
    bild.style.width = `${Math.round(bild.naturalWidth * skala)}px`;
    const faktor = skala / fore;
    scen.scrollLeft = x * faktor - ((ankareX ?? rect.left + rect.width / 2) - rect.left);
    scen.scrollTop = y * faktor - ((ankareY ?? rect.top + rect.height / 2) - rect.top);
  };

  bild.style.width = `${Math.round(bild.naturalWidth * skala)}px`;
  scen.scrollLeft = Math.max(0, (bild.offsetWidth - scen.clientWidth) / 2);
  scen.scrollTop = 0;

  scen.addEventListener("wheel", (ev) => {
    ev.preventDefault();
    const riktning = ev.deltaY < 0 ? 1.12 : 1 / 1.12;
    sattSkala(skala * riktning, ev.clientX, ev.clientY);
  }, { passive: false });

  scen.addEventListener("pointerdown", (ev) => {
    if (ev.pointerType === "mouse" && ev.button !== 0) return;
    flyttad = false;
    drag = { id: ev.pointerId, x: ev.clientX, y: ev.clientY, sl: scen.scrollLeft, st: scen.scrollTop };
    scen.setPointerCapture?.(ev.pointerId);
  });
  scen.addEventListener("pointermove", (ev) => {
    if (!drag || drag.id !== ev.pointerId) return;
    const dx = ev.clientX - drag.x;
    const dy = ev.clientY - drag.y;
    if (Math.hypot(dx, dy) > 6) flyttad = true;
    scen.scrollLeft = drag.sl - dx;
    scen.scrollTop = drag.st - dy;
  });
  scen.addEventListener("pointerup", (ev) => {
    if (!drag || drag.id !== ev.pointerId) return;
    const dx = ev.clientX - drag.x;
    const dy = ev.clientY - drag.y;
    drag = null;
    if (!flyttad) {
      if (skala > lasbar + 0.05) sattSkala(lasbar, ev.clientX, ev.clientY);
      else sattSkala(skala * 1.55, ev.clientX, ev.clientY);
      return;
    }
    if (Math.abs(dx) > 56 && Math.abs(dx) > Math.abs(dy) * 1.3) bladdraTidning(dx < 0 ? 1 : -1);
  });
  scen.addEventListener("pointercancel", () => { drag = null; });

  scen.addEventListener("touchstart", (ev) => {
    if (ev.touches.length === 2) {
      const [a, b] = ev.touches;
      nyp = { avstand: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY), skala };
    }
  }, { passive: true });
  scen.addEventListener("touchmove", (ev) => {
    if (ev.touches.length !== 2 || !nyp) return;
    ev.preventDefault();
    const [a, b] = ev.touches;
    const avstand = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
    const mittX = (a.clientX + b.clientX) / 2;
    const mittY = (a.clientY + b.clientY) / 2;
    sattSkala(nyp.skala * (avstand / nyp.avstand), mittX, mittY);
  }, { passive: false });
  scen.addEventListener("touchend", () => { nyp = null; });
}

function stang() {
  const ark = document.querySelector("#lasare .ark");
  if (ark) {
    ark.style.transition = "";
    ark.style.transform = "";
    ark.style.opacity = "";
  }
  document.getElementById("lasare").hidden = true;
  document.getElementById("lasare").classList.remove("tidning-lasvy", "karta-lasvy", "dagbok-lasvy", "journal-lasvy", "materiel-lasvy", "personakt-lasvy", "hylla-lasvy", "forarkort-lasvy");
  ark?.classList.remove("vykort-ark");
  visaLasareArkiv(null);
  state.oppen = null;
  state.oppenSektion = null;
  state.vykortLasareVand = false;
  state.forarregisterFranHash = false;
  state.forarregisterMarkera = "";
  if (/^#forare\//.test(location.hash)) {
    history.replaceState(null, "", `${location.pathname}${location.search}`);
  }
  state.tidigareFokus?.focus?.();
  rita();
}

function synlig(post) {
  if (post?.ersatt) return false;
  const datum = kampanjNu().datum;
  if (!post?.datum) return true;
  return String(post.datum) <= datum || Boolean(post.visaFran && String(post.visaFran) <= datum);
}

function matchar(post) {
  if (state.uppdrag && post.uppdrag !== state.uppdrag) return false;
  if (state.avsandare && post.avsändare !== state.avsandare) return false;
  return true;
}

function sortera(lista) {
  return [...lista].sort((a, b) => {
    const datum = String(b.datum || "").localeCompare(String(a.datum || ""), "sv");
    if (datum) return datum;
    const klocka = String(b.klockslag || "").localeCompare(String(a.klockslag || ""), "sv");
    if (klocka) return klocka;
    const ordning = Number(b.ordning || 0) - Number(a.ordning || 0);
    if (ordning) return ordning;
    const order = Number(String(b.stämpel || "") === "ORDER") - Number(String(a.stämpel || "") === "ORDER");
    if (order) return order;
    return String(a.id).localeCompare(String(b.id), "sv");
  });
}

function unique(varden) {
  return [...new Set(varden.filter(Boolean))].sort((a, b) => a.localeCompare(b, "sv"));
}

function rotation(id) {
  let n = 0;
  for (const ch of String(id)) n = (n * 33 + ch.charCodeAt(0)) % 97;
  return ((n % 9) - 4) * 0.55;
}

function harNyttInslag() {
  const olast = (post) => synlig(post) && !arArkiverad(post) && arNy(post);
  const tv = (state.data.tv || []).some(olast);
  const radio = (state.data.radio || []).some(olast);
  return tv || radio;
}

function uppdateraRadio() {
  if (!harNyttInslag()) {
    document.getElementById("radio-text").textContent = "Inget nytt inslag.";
    return;
  }
  document.getElementById("radio-text").textContent = state.radio
    ? "Nytt inslag har kommit."
    : "Nytt inslag har kommit. Ljudet är av tills du slår på radion.";
}

function markRead(id) {
  markeraSett(id);
  if (state.lasta.has(id)) return;
  state.lasta.add(id);
  localStorage.setItem(STORE, JSON.stringify([...state.lasta]));
}

function hashText(text) {
  let n = 2166136261;
  for (const ch of String(text)) n = Math.imul(n ^ ch.charCodeAt(0), 16777619);
  return n >>> 0;
}

function postStampel(post) {
  if (!post) return "";
  if (post.andrad) return String(post.andrad);
  return hashText(JSON.stringify(post)).toString(16);
}

function kampanjdagar(datum) {
  const start = Date.parse(String(datum || ""));
  const slut = Date.parse(String(state.idag || ""));
  if (!Number.isFinite(start) || !Number.isFinite(slut)) return 0;
  return Math.max(0, Math.round((slut - start) / 86400000));
}

function papperslitage(post) {
  const dagar = kampanjdagar(post?.datum);
  const n = hashText(post?.id || "");
  return {
    gulning: Math.min(46, dagar * 4),
    notning: Math.min(40, dagar * 3),
    tejp: n % 7 === 0,
    hundora: n % 11 === 0,
    kaffe: n % 13 === 0,
    veck: n % 9 === 0,
  };
}

function inomSenasteDygnet(post) {
  const dagar = kampanjdagar(post?.datum || state.idag);
  return dagar <= 1;
}

function allaSettPoster() {
  const poster = [];
  const lagg = (post, id = post?.id) => { if (id) poster.push({ id, post }); };
  (state.data?.lappar || []).forEach((post) => lagg(post));
  (state.data?.vykort || []).forEach((post) => lagg(post));
  (state.data?.tidningar || []).forEach((post) => lagg(post));
  (state.data?.tv || []).forEach((post) => lagg(post));
  (state.data?.radio || []).forEach((post) => lagg(post));
  if (state.personakt?.id) lagg(state.personakt);
  if (state.journal?.id) lagg(state.journal);
  lagg(state.data?.flygdagbok, "bok:flygdagbok");
  lagg(state.resultat, "bok:resultatbok");
  lagg(state.forare, "bok:forarregister");
  lagg(metodovningBokPost(), "bok:metodovningar");
  lagg(state.flygplan, "bok:flygplansbok");
  lagg({ id: "bok:parm", bestallningar: state.bestallningar, forrad: state.forrad }, "bok:parm");
  return poster;
}

function loadSett() {
  try {
    const raw = JSON.parse(localStorage.getItem(SETT) || "null");
    return raw && typeof raw === "object" && raw.poster && typeof raw.poster === "object" ? raw.poster : null;
  } catch {
    return null;
  }
}

function saveSett() {
  localStorage.setItem(SETT, JSON.stringify({ poster: state.sett || {} }));
}

function forberedSett() {
  const sparat = loadSett();
  if (sparat) {
    state.sett = sparat;
    let andrad = false;
    for (const rad of allaSettPoster()) {
      if (!rad.post?.sedanDagEtt) continue;
      const stampel = postStampel(rad.post);
      if (state.sett[rad.id] === stampel) continue;
      state.sett[rad.id] = stampel;
      andrad = true;
    }
    if (andrad) saveSett();
    return;
  }
  state.sett = {};
  for (const rad of allaSettPoster()) {
    if (!inomSenasteDygnet(rad.post)) state.sett[rad.id] = postStampel(rad.post);
  }
  saveSett();
}

function arNy(post, id = post?.id) {
  if (!post || !id || !state.sett) return false;
  return state.sett[id] !== postStampel(post);
}

function bokArNy(id) {
  const rad = allaSettPoster().find((post) => post.id === `bok:${id}`);
  return rad ? arNy(rad.post, rad.id) : false;
}

function markeraSett(id) {
  if (!id || !state.sett) return;
  const rad = allaSettPoster().find((post) => post.id === id || post.post?.id === id);
  const nyckel = rad?.id || id;
  const stampel = postStampel(rad?.post || { id });
  if (state.sett[nyckel] === stampel) return;
  state.sett[nyckel] = stampel;
  saveSett();
}

function markeraAlltLast() {
  if (!state.sett) state.sett = {};
  for (const rad of allaSettPoster()) state.sett[rad.id] = postStampel(rad.post);
  saveSett();
  ritaAllt();
}

function loadRead() {
  try {
    const raw = JSON.parse(localStorage.getItem(STORE) || "[]");
    return new Set(Array.isArray(raw) ? raw : []);
  } catch {
    return new Set();
  }
}

function arkivFranVarde(raw) {
  if (Array.isArray(raw)) {
    return Object.fromEntries(raw.filter(Boolean).map((id) => [String(id), true]));
  }
  if (!raw || typeof raw !== "object") return {};
  const ut = {};
  for (const [id, varde] of Object.entries(raw)) {
    if (varde === true || varde === "true" || varde === 1) ut[id] = true;
    else if (varde === false || varde === "false" || varde === 0) ut[id] = false;
  }
  return ut;
}

function loadArkiv() {
  const samlat = {};
  for (const nyckel of [ARKIV, ...ARKIV_ALDRE]) {
    try {
      const text = localStorage.getItem(nyckel);
      if (!text) continue;
      Object.assign(samlat, arkivFranVarde(JSON.parse(text)));
    } catch {
      /* Hoppa över en trasig arkivnyckel och behåll det som redan lästs. */
    }
  }
  return samlat;
}

function saveArkiv() {
  localStorage.setItem(ARKIV, JSON.stringify(state.arkiv));
}

function dataArkiverad(post) {
  return post?.arkiverad === true || post?.status === "utförd" || post?.status === "fullgjord";
}

function lasDataArkiv() {
  let andrad = false;
  for (const sektion of ["lappar", "tidningar", "tv", "radio", "vykort", "journal", "materiel", "personakt"]) {
    for (const post of journalPoster(sektion)) {
      if (!post?.id || !dataArkiverad(post)) continue;
      if (Object.prototype.hasOwnProperty.call(state.arkiv, post.id)) continue;
      state.arkiv[post.id] = true;
      andrad = true;
    }
  }
  if (andrad || ARKIV_ALDRE.some((nyckel) => localStorage.getItem(nyckel))) saveArkiv();
}

function arArkiverad(post) {
  if (!post?.id) return false;
  if (post.ersatt) return true;
  if (Object.prototype.hasOwnProperty.call(state.arkiv, post.id)) return Boolean(state.arkiv[post.id]);
  return dataArkiverad(post);
}

function sattArkiv(id, arkiverad) {
  state.arkiv[id] = Boolean(arkiverad);
  saveArkiv();
}

function sattUppPaTavlan(id, sektion) {
  if (!id) return;
  sattArkiv(id, false);
  if (sektion === "vykort") state.vykortValt = id;
  if (state.oppen) stang();
  rita();
}

function hogFor(post, sektion) {
  if (sektion === "vykort") return "vykort";
  if (post?.typ) return String(post.typ);
  if (sektion === "tidningar") return "tidning";
  if (sektion === "tv") return "video";
  if (sektion === "radio") return "radio";
  if (sektion === "journal") return "journal";
  return sektion || "text";
}

function typEtikett(typ) {
  if (TYPETIKETT[typ]) return TYPETIKETT[typ];
  const text = String(typ || "Dokument").replace(/[-_]+/g, " ");
  return text.charAt(0).toLocaleUpperCase("sv") + text.slice(1);
}

function arkivHogar() {
  const grupper = new Map();
  const media = { id: "tv-radio", etikett: "TV / RADIO", poster: [] };
  for (const rad of arkiveradePoster()) {
    if (rad.sektion === "tv" || rad.sektion === "radio") {
      media.poster.push(rad);
      continue;
    }
    const id = hogFor(rad.post, rad.sektion);
    if (!grupper.has(id)) grupper.set(id, { id, etikett: typEtikett(id), poster: [] });
    grupper.get(id).poster.push(rad);
  }
  return [media, fstUndHog(), lageskartaHog(), ...[...grupper.values()].sort((a, b) => a.etikett.localeCompare(b.etikett, "sv"))];
}

function arFstUnd(post) {
  const text = JSON.stringify(post || {});
  if (/Fst\/Und/i.test(text)) return true;
  if (/veckorapport/i.test(text)) return true;
  if (/kryptotelex|telex/i.test(text) && /Ahlstr[oö]m/i.test(text)) return true;
  if (/f[oö]ljesedel/i.test(String(post?.rubrik || "") + String(post?.id || "")) && /spaningsfilm/i.test(String(post?.rubrik || "") + String(post?.id || ""))) return true;
  return false;
}

function fstUndPoster() {
  return (state.data?.lappar || [])
    .filter((post) => arFstUnd(post) && (synlig(post) || post.ersatt || post.arkiverad))
    .sort((a, b) => {
      const datum = String(a.datum || "").localeCompare(String(b.datum || ""), "sv");
      if (datum) return datum;
      return String(a.klockslag || "").localeCompare(String(b.klockslag || ""), "sv");
    })
    .map((post) => ({ post, sektion: "lappar" }));
}

function fstUndHog() {
  return { id: "fst-und", etikett: "FST/UND", poster: fstUndPoster() };
}

function lageskartaHog() {
  const idag = kampanjNu().datum;
  const poster = (state.lageskartaIndex?.drag || [])
    .filter((drag) => drag.datum < idag)
    .map((drag) => ({ post: { id: drag.id, datum: drag.datum, rubrik: drag.rubrik }, sektion: "lageskarta" }));
  return { id: "lageskarta", etikett: "LÄGESKARTOR", poster };
}

function arkiverbaraRader() {
  const rader = [];
  for (const sektion of ["lappar", "tidningar", "tv", "radio", "vykort", "journal", "materiel", "personakt"]) {
    for (const post of journalPoster(sektion)) rader.push({ post, sektion });
  }
  return rader;
}

function journalPoster(sektion) {
  if (sektion === "materiel") return materielPoster();
  if (sektion === "personakt") return personaktPost() ? [personaktPost()] : [];
  if (sektion !== "journal") return state.data?.[sektion] || [];
  return state.data?.journal ? [state.data.journal] : [];
}

function synligaOarkiverade() {
  return arkiverbaraRader().filter((rad) => synlig(rad.post) && !arArkiverad(rad.post));
}

function arkiveradePoster() {
  return arkiverbaraRader()
    .filter((rad) => (synlig(rad.post) || rad.post?.ersatt) && arArkiverad(rad.post))
    .sort((a, b) => sortera([a.post, b.post])[0] === a.post ? -1 : 1);
}

function visaLasareArkiv(post) {
  const knapp = document.getElementById("lasare-arkiv");
  if (!post?.id || post.typ === "flygdagbok" || post.typ === "arkivhog" || post.typ === "foto" || post.typ === "karta") {
    knapp.hidden = true;
    return;
  }
  knapp.hidden = false;
  knapp.textContent = arArkiverad(post) ? "Sätt upp på tavlan igen" : "Arkivera";
}

function oppnaHog(hogId) {
  const grupp = arkivHogar().find((hog) => hog.id === hogId);
  const poster = grupp?.poster || [];
  if (!grupp) return;
  if (!poster.length && hogId !== "tv-radio" && hogId !== "fst-und" && hogId !== "lageskarta") return;
  state.oppen = { typ: "arkivhog", id: hogId, rubrik: grupp.etikett };
  state.oppenSektion = null;
  state.tidigareFokus = document.activeElement;
  document.getElementById("lasare-rubrik").textContent = grupp.etikett;
  document.getElementById("lasare-meta").textContent = `${poster.length} i arkivet`;
  document.querySelector("#lasare .ark")?.classList.remove("vykort-ark");
  visaLasareArkiv(null);
  document.getElementById("lasare-kropp").innerHTML = poster.length ? `<ul class="arkiv-lista">${poster.map((rad) => `<li class="arkiv-rad">
    <button type="button" data-arkiv-post="${escapeHtml(rad.post.id)}" data-arkiv-sektion="${escapeHtml(rad.sektion)}">
      <span>${escapeHtml([rad.sektion === "tv" ? "TV" : rad.sektion === "radio" ? "Radio" : "", rad.post.datum, rad.post.klockslag].filter(Boolean).join(" "))} · ${escapeHtml(rad.post.rubrik || rad.post.avsändare || rad.post.id)}${rad.post.ersatt ? " · ersatt" : ""}</span>
    </button>
    ${(hogId === "fst-und" && !arArkiverad(rad.post)) || hogId === "lageskarta" ? "" : `<button type="button" class="arkiv-satt-upp" data-satt-upp="${escapeHtml(rad.post.id)}" data-arkiv-sektion="${escapeHtml(rad.sektion)}">Sätt upp på tavlan igen</button>`}
  </li>`).join("")}</ul>` : "<p>Inga arkiverade TV- eller radioinslag.</p>";
  document.getElementById("lasare").hidden = false;
  document.getElementById("lasare-stang").focus();
  document.querySelectorAll("[data-arkiv-post]").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (btn.dataset.arkivSektion === "lageskarta") {
        stang();
        state.lageskarta?.oppna(btn.dataset.arkivPost);
        return;
      }
      oppnaArkivpost(btn.dataset.arkivPost, btn.dataset.arkivSektion);
    });
  });
  document.querySelectorAll("[data-satt-upp]").forEach((btn) => {
    btn.addEventListener("click", () => sattUppPaTavlan(btn.dataset.sattUpp, btn.dataset.arkivSektion));
  });
}

function oppnaArkivpost(id, sektion) {
  if (sektion === "vykort") {
    oppnaVykort(id);
    return;
  }
  if (sektion === "journal") {
    oppnaJournal();
    return;
  }
  if (sektion === "personakt") {
    oppnaPersonakt();
    return;
  }
  if (sektion === "materiel") {
    if (String(id).startsWith("verkstad-")) oppnaVerkstad(String(id).slice("verkstad-".length));
    else if (String(id).startsWith("rekvisition-")) oppnaRekvisition(String(id).slice("rekvisition-".length));
    else if (String(id).startsWith("foljesedel-")) oppnaFoljesedel(String(id).slice("foljesedel-".length));
    else oppnaForrad();
    return;
  }
  if (sektion === "tv" || sektion === "radio") {
    oppnaMedia(id, sektion);
    return;
  }
  oppna(id, sektion);
}

function oppnaMedia(id, sektion) {
  const post = (state.data[sektion] || []).find((p) => p.id === id);
  if (!post) return;
  state.oppen = post;
  state.oppenSektion = sektion;
  state.tidigareFokus = document.activeElement;
  markRead(id);
  document.getElementById("lasare-rubrik").textContent = post.rubrik;
  document.getElementById("lasare-meta").textContent = [post.avsändare, post.datum, post.klockslag].filter(Boolean).join(" · ");
  document.querySelector("#lasare .ark")?.classList.remove("vykort-ark");
  visaLasareArkiv(post);
  const kropp = document.getElementById("lasare-kropp");
  if (sektion === "tv" && post.fil) {
    kropp.innerHTML = `<video class="stor-bild" src="${escapeHtml(post.fil)}" controls playsinline></video>`;
  } else if (sektion === "radio" && post.fil) {
    kropp.innerHTML = `<audio src="${escapeHtml(post.fil)}" controls></audio>`;
  } else {
    kropp.innerHTML = "<p>Inslaget saknar fil.</p>";
  }
  document.getElementById("lasare").hidden = false;
  document.getElementById("lasare-stang").focus();
  rita();
}

async function klickLasareArkiv() {
  const post = state.oppen;
  if (!post?.id || post.typ === "flygdagbok" || post.typ === "arkivhog" || post.typ === "foto" || post.typ === "karta") return;
  if (arArkiverad(post)) {
    sattUppPaTavlan(post.id, state.oppenSektion);
    return;
  }
  await arkiveraMedRorelse(post.id);
}

async function arkiveraMedRorelse(id) {
  const ark = document.querySelector("#lasare .ark");
  const mal = document.getElementById("arkiv");
  if (ark && mal && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    const fran = ark.getBoundingClientRect();
    const till = mal.getBoundingClientRect();
    const dx = (till.left + till.width / 2) - (fran.left + fran.width / 2);
    const dy = (till.top + till.height / 2) - (fran.top + fran.height / 2);
    ark.style.transition = "transform .45s ease, opacity .45s ease";
    ark.style.transform = `translate(${dx}px, ${dy}px) scale(.14)`;
    ark.style.opacity = "0";
    await paus(460);
  }
  sattArkiv(id, true);
  stang();
  rita();
}

function arkiveraMedia(sektion) {
  const lista = sortera(state.data[sektion] || []).filter((post) => synlig(post) && !arArkiverad(post));
  const id = sektion === "tv" ? state.tvId : state.radioId;
  const post = lista.find((p) => p.id === id) || lista[0];
  if (!post) return;
  sattArkiv(post.id, true);
  if (sektion === "tv") state.tvId = null;
  else state.radioId = null;
  rita();
}

function fragaArkiveraAllt() {
  if (!synligaOarkiverade().length) return;
  document.getElementById("arkiv-bekrafta").hidden = false;
  document.getElementById("arkiv-bekrafta-ja").focus();
}

function stangBekrafta() {
  document.getElementById("arkiv-bekrafta").hidden = true;
}

function arkiveraAllt() {
  for (const rad of synligaOarkiverade()) sattArkiv(rad.post.id, true);
  state.tvId = null;
  state.radioId = null;
  if (state.oppen) stang();
  rita();
}

function loadSound() {
  try {
    return JSON.parse(localStorage.getItem(SOUND) || "{}");
  } catch {
    return {};
  }
}

function saveSound() {
  localStorage.setItem(SOUND, JSON.stringify({ radio: state.radio }));
}

function stiftSvg(ny, id = "") {
  const farger = [
    ["#f7f4ee", "#b9b3a8", "#ffffff"],
    ["#e0bc45", "#8a6a14", "#f6e7a4"],
    ["#3d6eaa", "#1c3d66", "#8fb4de"],
    ["#3e7d48", "#1d4524", "#8fbf96"],
    ["#2c2c2c", "#0c0c0c", "#6a6a6a"],
  ];
  const vald = ny ? ["#d1322a", "#7a1814", "#f0a39c"] : farger[hashText(id) % farger.length];
  return `<svg viewBox="0 0 28 34" width="22" height="26">
    <ellipse cx="14" cy="30" rx="8" ry="2.4" fill="rgba(28,14,6,.38)"/>
    <rect x="12.2" y="14" width="3.4" height="13" rx="1.2" fill="#9aa1a8"/>
    <rect x="12.6" y="14" width="1.1" height="13" fill="#e6eaee"/>
    <circle cx="14" cy="12.2" r="8.4" fill="${vald[1]}"/>
    <circle cx="14" cy="11.2" r="7.5" fill="${vald[0]}"/>
    <circle cx="14" cy="11.2" r="7.5" fill="url(#stiftglans)" opacity=".0"/>
    <ellipse cx="11.1" cy="8.3" rx="2.8" ry="1.9" fill="${vald[2]}" opacity=".78"/>
    <ellipse cx="16.4" cy="13.6" rx="2.2" ry="1.3" fill="rgba(0,0,0,.16)"/>
  </svg>`;
}

function hamtaLjudCtx() {
  const Ctor = window.AudioContext || window.webkitAudioContext;
  if (!Ctor) return null;
  if (!ljudCtx || ljudCtx.state === "closed") {
    try {
      ljudCtx = new Ctor();
    } catch {
      ljudCtx = null;
    }
  }
  return ljudCtx;
}

function lasUppLjud() {
  const ctx = hamtaLjudCtx();
  if (!ctx) return;
  const fortsatt = () => {
    ljudLastUpp = ctx.state === "running";
    if (signalVantar && state.radio && harNyttInslag()) {
      signalVantar = false;
      spelaSignal();
    }
  };
  if (ctx.state === "suspended") {
    ctx.resume().then(fortsatt).catch(() => {});
    return;
  }
  fortsatt();
}

function spelaSignal() {
  if (!state.radio) return;
  if (!ljudLastUpp) {
    signalVantar = true;
    return;
  }
  const ctx = hamtaLjudCtx();
  if (!ctx) return;
  if (ctx.state !== "running") {
    signalVantar = true;
    lasUppLjud();
    return;
  }
  try {
    ton(660, 0.12, "sine", 0.05);
    setTimeout(() => ton(880, 0.16, "sine", 0.05), 140);
    setTimeout(() => ton(660, 0.2, "sine", 0.04), 320);
  } catch {
    signalVantar = true;
  }
}

function spelaRadioBrus() {
  if (!state.radio) return;
  const ctx = hamtaLjudCtx();
  if (!ctx || ctx.state !== "running") return;
  try {
    const langd = Math.floor(ctx.sampleRate * 1);
    const buffer = ctx.createBuffer(1, langd, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < langd; i++) data[i] = (Math.random() * 2 - 1) * 0.18;
    const brus = ctx.createBufferSource();
    const gain = ctx.createGain();
    brus.buffer = buffer;
    gain.gain.setValueAtTime(0.05, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 1);
    brus.connect(gain).connect(ctx.destination);
    brus.start();
  } catch {
    /* brus är frivilligt */
  }
}

function ton(freq, tid, typ, vol) {
  const ctx = hamtaLjudCtx();
  if (!ctx || ctx.state !== "running") {
    signalVantar = true;
    return;
  }
  try {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = typ;
    osc.frequency.value = freq;
    gain.gain.value = vol;
    osc.connect(gain).connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + tid);
  } catch {
    signalVantar = true;
  }
}

function paus(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function filFinns(url) {
  try {
    const res = await fetch(url, { method: "HEAD" });
    return res.ok;
  } catch {
    return false;
  }
}

async function fetchText(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(url);
  return res.text();
}

// ---------- Nytt förarregister och bildarkiv ----------

function arkivKod(varde) {
  const s = String(varde || "").toUpperCase().replaceAll("Ö", "O");
  const m = s.match(/(?:^|[^A-Z])(MO|OP)[-_ ]?0*(\d{1,3})([A-Z]?)(?=$|[^A-Z0-9])/);
  if (!m) return s.trim();
  return m[1] === "MO"
    ? "MÖ-" + m[2].padStart(2, "0")
    : "OP-" + m[2].padStart(3, "0") + m[3];
}

function registerSynligt(datum) {
  if (!datum) return true;
  return String(datum) >= "1987-01-01" && (!state.idag || String(datum) <= String(state.idag));
}

function registerOvning(rad) {
  if (typeof rad === "string") return /(?:^|[^A-Z])M[ÖO][-_ ]?\d|metod[öo]vning/i.test(rad);
  const kod = String(rad?.uppdrag || rad?.op || "");
  return /^(?:ovning|övning|metodövning|metodovning)$/i.test(String(rad?.typ || ""))
    || /^M[ÖO][-_ ]?\d/i.test(kod);
}

function registerTid(sek) {
  const s = Math.max(0, Math.round(Number(sek) || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  if (!h && !m) return r + " s";
  if (!h) return m + " min" + (r ? " " + r + " s" : "");
  return h + " tim " + String(m).padStart(2, "0") + " min";
}

function registerFlygningar(forare) {
  if (!forare) return [];
  const lista = [];
  const lagg = (rad) => {
    if (!rad || registerOvning(rad) || !arkivKod(rad.uppdrag).startsWith("OP-") || !registerSynligt(rad.datum)) return;
    const i = lista.findIndex((x) => {
      if (x.session && rad.session) return x.session === rad.session;
      return arkivKod(x.uppdrag) === arkivKod(rad.uppdrag);
    });
    if (i >= 0) lista[i] = { ...lista[i], ...Object.fromEntries(Object.entries(rad).filter(([, v]) => v !== undefined && v !== null && v !== "")) };
    else lista.push({ ...rad });
  };
  (forare.skarpa_uppdrag || []).forEach(lagg);
  const resultat = (state.resultat?.forare || []).find((f) => f.id === forare.id);
  (resultat?.per_uppdrag || []).forEach((u) => {
    if (!Number(u.uppdrag_flugna ?? 1)) return;
    lagg({ uppdrag: u.uppdrag, datum: u.datum, flygtid_sek: u.flygtid_sek, ungefarlig: false });
  });
  skarpaLoggposter().forEach((p) => {
    if (registerOvning(p)) return;
    const bas = { uppdrag: p.op, datum: p.datum, session: p.session_id, resultat: p.resultat || "" };
    if (forare.id === "zanders") {
      lagg({ ...bas, flygtid_sek: postSekunder(p), ungefarlig: false });
      return;
    }
    const del = (Array.isArray(p.deltagare) ? p.deltagare : []).find((d) => (typeof d === "string" ? d : d?.id) === forare.id);
    if (del) {
      const sek = typeof del === "object" ? (del.flygtid_sek ?? (del.flygtid_min != null ? Number(del.flygtid_min) * 60 : null)) : null;
      lagg({ ...bas, ...(sek != null ? { flygtid_sek: Number(sek), ungefarlig: false } : {}) });
    }
  });
  return lista.sort((a, b) => String(a.datum || "").localeCompare(String(b.datum || ""), "sv")
    || String(a.uppdrag || "").localeCompare(String(b.uppdrag || ""), "sv", { numeric: true }));
}

function registerSekunder(forare) {
  return registerFlygningar(forare).reduce((sum, f) => sum + Math.max(0, Number(f.flygtid_sek) || 0), 0);
}

function registerAnmarkningar(forare, typ) {
  return (forare?.anmarkningar || []).filter((a) => a && !registerOvning(a) && registerSynligt(a.datum)
    && (!typ || String(a.typ || "anmärkning").toLowerCase() === typ));
}

function registerTidText(f) {
  if (f.flygtid_sek == null) return "Tid saknas";
  return (f.ungefarlig ? "ca " : "") + registerTid(f.flygtid_sek);
}

function registerFlygHtml(forare) {
  const flyg = registerFlygningar(forare);
  if (!flyg.length) return "<p>Inga skarpa uppdrag införda.</p>";
  return `<ul class="nyreg-lista">${flyg.map((f) => {
    const post = skarpaLoggposter().find((p) => (f.session && p.session_id === f.session) || arkivKod(p.op) === arkivKod(f.uppdrag));
    return `<li><div class="nyreg-rad"><strong>${escapeHtml(f.uppdrag || "")}</strong><span>${escapeHtml(f.datum || "")}</span><span>${escapeHtml(registerTidText(f))}</span></div>
      ${f.resultat ? `<div>${escapeHtml(f.resultat)}</div>` : ""}
      ${forare.id === "zanders" && post ? dagbokBilderHtml(post) : ""}
    </li>`;
  }).join("")}</ul>`;
}

function registerAnmarkningHtml(forare, typ) {
  const rader = registerAnmarkningar(forare, typ);
  if (!rader.length) return `<p>${typ === "tillrättavisning" ? "Inga tillrättavisningar införda." : typ === "friskförklaring" ? "Ingen friskförklaring införd." : "Inga anmärkningar införda."}</p>`;
  return `<ul class="nyreg-lista">${rader.map((a) => `<li class="${typ === "tillrättavisning" ? "nyreg-tillratta" : ""}">
    <div class="nyreg-rad"><strong>${escapeHtml([a.datum, a.uppdrag].filter(Boolean).join(" · "))}</strong>${a.status === "aktiv" ? "<span>Aktiv</span>" : a.status === "avslutad" ? "<span>Avslutad</span>" : a.status === "fullgjord" ? "<span>Fullgjord</span>" : ""}</div>
    <div>${escapeHtml(a.text || "")}</div>
    ${a.av ? `<small>${escapeHtml(a.av)}</small>` : ""}
  </li>`).join("")}</ul>`;
}

function registerTextlista(rader, tom) {
  const synliga = (rader || []).filter((r) => r && !registerOvning(r) && (typeof r === "string" || registerSynligt(r.datum)));
  if (!synliga.length) return `<p>${escapeHtml(tom)}</p>`;
  return `<ul class="nyreg-lista">${synliga.map((r) => `<li>${escapeHtml(typeof r === "string" ? r : [r.datum, r.text || r.namn || ""].filter(Boolean).join(" · "))}</li>`).join("")}</ul>`;
}

function registerForare(id) {
  return (state.forare?.forare || []).find((f) => f.id === id) || null;
}

const FORAR_GRADER = {
  lt: ["Lt", "Löjtnant"],
  löjtnant: ["Lt", "Löjtnant"],
  fk: ["Fk", "Fänrik"],
  fänrik: ["Fk", "Fänrik"],
  kn: ["Kn", "Kapten"],
  kapten: ["Kn", "Kapten"],
  mj: ["Mj", "Major"],
  major: ["Mj", "Major"],
  övlt: ["Övlt", "Överstelöjtnant"],
  överstelöjtnant: ["Övlt", "Överstelöjtnant"],
};

let forarObs = null;
let forarLankKo = 0;
let forarMarkerar = false;

function forarOrdtecken(ch) {
  return Boolean(ch) && /[\p{L}\p{N}]/u.test(ch);
}

function forarHashId() {
  const traff = /^#forare\/([A-Za-z0-9_-]+)$/.exec(location.hash);
  return traff ? traff[1] : "";
}

function forarAliaslista() {
  const lista = state.forare?.forare || [];
  const efternamnAntal = new Map();
  lista.forEach((post) => {
    const efternamn = String(post.namn || "").trim().split(/\s+/).filter(Boolean).slice(1).join(" ");
    if (!efternamn) return;
    const nyckel = efternamn.toLocaleLowerCase("sv");
    efternamnAntal.set(nyckel, (efternamnAntal.get(nyckel) || 0) + 1);
  });
  const kandidater = [];
  const lagg = (text, id) => {
    const varde = String(text || "").trim();
    if (varde.length < 3 || !id) return;
    kandidater.push({ text: varde, id, nyckel: varde.toLocaleLowerCase("sv") });
  };
  lista.forEach((post) => {
    const namn = String(post.namn || "").trim();
    const delar = namn.split(/\s+/).filter(Boolean);
    const fornamn = delar[0] || "";
    const efternamn = delar.slice(1).join(" ");
    const initial = fornamn ? `${fornamn[0]}.` : "";
    const gradNyckel = String(post.grad || "").trim().toLocaleLowerCase("sv");
    const grader = FORAR_GRADER[gradNyckel] || (post.grad ? [gradKort(post.grad), String(post.grad).trim()] : []);
    lagg(namn, post.id);
    if (efternamn && efternamnAntal.get(efternamn.toLocaleLowerCase("sv")) === 1) lagg(efternamn, post.id);
    if (initial && efternamn) lagg(`${initial} ${efternamn}`, post.id);
    grader.filter(Boolean).forEach((grad) => {
      if (!efternamn || grad === "–") return;
      lagg(`${grad} ${efternamn}`, post.id);
      lagg(`${grad}. ${efternamn}`, post.id);
      if (initial) lagg(`${grad} ${initial} ${efternamn}`, post.id);
    });
    lagg(post.anrop, post.id);
    lagg(post.personligt_anrop, post.id);
  });
  const agare = new Map();
  kandidater.forEach((alias) => {
    const tidigare = agare.get(alias.nyckel);
    if (!tidigare) agare.set(alias.nyckel, alias);
    else if (tidigare.id !== alias.id) agare.set(alias.nyckel, { ...alias, id: "" });
  });
  return [...agare.values()].filter((alias) => alias.id).sort((a, b) => b.nyckel.length - a.nyckel.length || a.nyckel.localeCompare(b.nyckel, "sv"));
}

function forarTraffar(text, aliaslista) {
  const lower = text.toLocaleLowerCase("sv");
  const traffar = [];
  aliaslista.forEach((alias) => {
    let fran = 0;
    while (fran <= lower.length - alias.nyckel.length) {
      const start = lower.indexOf(alias.nyckel, fran);
      if (start < 0) break;
      let slut = start + alias.nyckel.length;
      const fore = start === 0 ? "" : text[start - 1];
      let efter = slut >= text.length ? "" : text[slut];
      if (!forarOrdtecken(fore) && (efter === "s" || efter === "S") && !forarOrdtecken(text[slut + 1] || "")) {
        slut += 1;
        efter = slut >= text.length ? "" : text[slut];
      }
      const ledig = !traffar.some((traff) => start < traff.slut && slut > traff.start);
      if (ledig && !forarOrdtecken(fore) && !forarOrdtecken(efter)) traffar.push({ start, slut, id: alias.id });
      fran = start + 1;
    }
  });
  return traffar.sort((a, b) => a.start - b.start);
}

function forarlankElement(id, text, iKnapp) {
  const post = registerForare(id);
  const el = document.createElement(iKnapp ? "span" : "a");
  el.className = "forarlank";
  el.dataset.forareId = id;
  el.title = post ? `Öppna ${post.namn} i förarregistret` : "Öppna förarregistret";
  if (iKnapp) {
    el.setAttribute("role", "link");
    el.tabIndex = 0;
  } else {
    el.href = `#forare/${id}`;
  }
  el.textContent = text;
  return el;
}

function markeraForarnamn(rot) {
  if (!rot || !(state.forare?.forare || []).length) return;
  const aliaslista = forarAliaslista();
  if (!aliaslista.length) return;
  const visa = [];
  const walker = document.createTreeWalker(rot, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      const text = node.nodeValue || "";
      if (!text.trim()) return NodeFilter.FILTER_REJECT;
      const parent = node.parentElement;
      if (!parent) return NodeFilter.FILTER_REJECT;
      if (parent.closest("script, style, textarea, select, option, .forarlank, .namnbricka, .skip")) return NodeFilter.FILTER_REJECT;
      return NodeFilter.FILTER_ACCEPT;
    },
  });
  while (walker.nextNode()) visa.push(walker.currentNode);
  visa.forEach((node) => {
    const text = node.nodeValue || "";
    const traffar = forarTraffar(text, aliaslista);
    if (!traffar.length || !node.parentNode) return;
    const iKnapp = Boolean(node.parentElement?.closest("button, a"));
    const frag = document.createDocumentFragment();
    let sist = 0;
    traffar.forEach((traff) => {
      if (traff.start > sist) frag.appendChild(document.createTextNode(text.slice(sist, traff.start)));
      frag.appendChild(forarlankElement(traff.id, text.slice(traff.start, traff.slut), iKnapp));
      sist = traff.slut;
    });
    if (sist < text.length) frag.appendChild(document.createTextNode(text.slice(sist)));
    node.parentNode.replaceChild(frag, node);
  });
}

function schemalaggForarlankar() {
  if (forarLankKo || forarMarkerar) return;
  forarLankKo = window.requestAnimationFrame(() => {
    forarLankKo = 0;
    forarMarkerar = true;
    forarObs?.disconnect();
    try {
      markeraForarnamn(document.body);
    } finally {
      forarMarkerar = false;
      forarObs?.observe(document.body, { childList: true, subtree: true });
    }
  });
}

function startaForarlankar() {
  markeraForarnamn(document.body);
  if (forarObs) return;
  forarObs = new MutationObserver(() => schemalaggForarlankar());
  forarObs.observe(document.body, { childList: true, subtree: true });
}

function visaMarkeradForare() {
  const id = state.forarregisterMarkera;
  if (!id || state.oppen?.typ !== "forarregister") return;
  const lista = forarregisterLista();
  const index = lista.findIndex((post) => post.id === id);
  if (index < 0 || state.forarregisterUppslag !== index + 1) return;
  const sida = document.querySelector(".forarregister-sida");
  if (!sida) return;
  sida.classList.add("forare-markerad");
  const mal = sida.querySelector("h3") || sida;
  mal.scrollIntoView({ block: "nearest", inline: "nearest" });
  const scen = document.querySelector("[data-forarregister-scen]");
  if (scen && mal) {
    const scenRect = scen.getBoundingClientRect();
    const malRect = mal.getBoundingClientRect();
    if (malRect.top < scenRect.top + 4 || malRect.bottom > scenRect.bottom - 4) {
      scen.scrollTop += malRect.top - scenRect.top - 8;
    }
  }
}

function aktiveraForarlank(id) {
  if (!registerForare(id)) return;
  const hash = `#forare/${id}`;
  if (location.hash !== hash) history.pushState({ forare: id }, "", hash);
  oppnaForarregister(id, { franHash: true, direkt: true });
}

function vidForarlankKlick(ev) {
  const lank = ev.target.closest?.(".forarlank");
  if (!lank) return;
  ev.preventDefault();
  ev.stopPropagation();
  aktiveraForarlank(lank.dataset.forareId);
}

function vidForarlankTangent(ev) {
  if (ev.key !== "Enter" && ev.key !== " ") return;
  const lank = ev.target.closest?.(".forarlank");
  if (!lank || ev.target !== lank) return;
  ev.preventDefault();
  ev.stopPropagation();
  aktiveraForarlank(lank.dataset.forareId);
}

function oppnaForareFranAdress() {
  const id = forarHashId();
  if (id && registerForare(id)) {
    if (state.oppen?.typ === "forarregister" && state.forarregisterMarkera === id && !document.getElementById("lasare").hidden) {
      visaMarkeradForare();
      return;
    }
    oppnaForarregister(id, { franHash: true, direkt: true });
    return;
  }
  if (!id && state.oppen?.typ === "forarregister" && state.forarregisterFranHash) stang();
}

async function hamtaBildarkiv() {
  try {
    const res = await fetch(`data/bildarkiv.json?v=20270102u&t=${Date.now()}`, { cache: "no-store" });
    if (res.ok) state.bildarkiv = await res.json();
    else state.bildarkiv = state.bildarkiv || { flygningar: [] };
  } catch {
    state.bildarkiv = state.bildarkiv || { flygningar: [] };
  }
}

function synligaAlbum() {
  return (state.bildarkiv?.flygningar || []).filter((a) => a && Array.isArray(a.bilder) && a.bilder.length && registerSynligt(a.datum));
}

function albumForDagbok(post) {
  if (!post) return [];
  const kod = arkivKod(post.op);
  const poster = synligaLoggposter();
  const sammaUppdrag = poster.filter((p) => arkivKod(p.op) === kod);
  return synligaAlbum().filter((a) => {
    if (arkivKod(a.op) !== kod) return false;
    const exakt = sammaUppdrag.find((p) => p.session_id && p.session_id === a.session);
    if (exakt === post) return true;
    if (exakt) return false;
    const sammaDag = sammaUppdrag.filter((p) => String(p.datum || "") === String(a.datum || ""));
    if (sammaDag.length) {
      const utanSession = sammaDag.find((p) => !p.session_id);
      return (utanSession || sammaDag[sammaDag.length - 1]) === post;
    }
    return sammaUppdrag.length === 1;
  });
}

function dagbokForAlbum(album) {
  return synligaLoggposter().find((p) => albumForDagbok(p).some((a) => a.id === album.id)) || null;
}

function albumAntal(album) {
  return album.reduce((n, a) => n + (a.bilder?.length || 0), 0);
}

function dagbokBilderHtml(post) {
  const album = albumForDagbok(post);
  if (!album.length) return "";
  return `<button type="button" class="nyreg-knapp dagbok-bilder" data-dagbok-bilder="${escapeHtml(album[0].id)}">Spaningsbilder (${albumAntal(album)})</button>`;
}

function albumRapport(album) {
  const id = String(album?.rapport || "");
  if (!id) return null;
  return (state.data?.lappar || []).find((post) => post.id === id && synlig(post)) || null;
}

function dagbokRapportHtml(post) {
  const rapport = albumForDagbok(post).map(albumRapport).find(Boolean);
  if (!rapport) return "";
  return `<button type="button" class="nyreg-knapp dagbok-bilder" data-oppna-rapport="${escapeHtml(rapport.id)}">Bildtolkningsrapport</button>`;
}

const bildvy = { album: [], index: [], valt: -1, sida: "fram", forstora: false, fokus: null };

function bildDialog() {
  let d = document.getElementById("bildarkiv-dialog");
  if (d) return d;
  d = document.createElement("dialog");
  d.id = "bildarkiv-dialog";
  d.setAttribute("aria-labelledby", "bildarkiv-rubrik");
  document.body.appendChild(d);
  d.addEventListener("click", (ev) => {
    const knapp = ev.target.closest("[data-ba]");
    if (!knapp) return;
    const atgard = knapp.dataset.ba;
    if (atgard === "stang") d.close();
    else if (atgard === "alla") { bildvy.album = []; bildvy.valt = -1; ritaBildarkiv(true); }
    else if (atgard === "album") { visaAlbum(knapp.dataset.id); }
    else if (atgard === "bild") {
      bildvy.valt = Number(knapp.dataset.index);
      const b = bildvy.index[bildvy.valt];
      bildvy.sida = b?.bild.fram ? "fram" : "bild";
      bildvy.forstora = false;
      ritaBildarkiv(true);
    }
    else if (atgard === "galleri") { bildvy.valt = -1; ritaBildarkiv(true); }
    else if (atgard === "steg") stegBildarkiv(Number(knapp.dataset.steg));
    else if (atgard === "sida") { bildvy.sida = knapp.dataset.sida; bildvy.forstora = false; ritaBildarkiv(false); }
    else if (atgard === "vand") {
      const b = bildvy.index[bildvy.valt]?.bild;
      if (b?.bak) { bildvy.sida = bildvy.sida === "bak" ? (b.fram ? "fram" : "bild") : "bak"; bildvy.forstora = false; ritaBildarkiv(false); }
    }
    else if (atgard === "zoom") { bildvy.forstora = !bildvy.forstora; ritaBildarkiv(false); }
    else if (atgard === "dagbok") {
      const post = bildvy.album[0] ? dagbokForAlbum(bildvy.album[0]) : null;
      if (post) {
        bildvy.fokus = null;
        d.close();
        oppnaDagbokPaPost(post);
      }
    }
    else if (atgard === "rapport") {
      const id = knapp.dataset.id;
      if (id) {
        bildvy.fokus = null;
        d.close();
        oppna(id, "lappar");
      }
    }
  });
  d.addEventListener("close", () => {
    if (d.open) return;
    d.innerHTML = "";
    if (bildvy.fokus?.isConnected) bildvy.fokus.focus({ preventScroll: true });
    bildvy.fokus = null;
  });
  window.addEventListener("keydown", (ev) => {
    if (!d.open) return;
    if (ev.key === "Escape") {
      ev.preventDefault();
      d.close();
    } else if (ev.key === "ArrowRight" || ev.key === "ArrowLeft") {
      if (bildvy.valt >= 0) {
        ev.preventDefault();
        stegBildarkiv(ev.key === "ArrowRight" ? 1 : -1);
      }
    } else return;
    ev.stopImmediatePropagation();
  }, true);
  return d;
}

function stegBildarkiv(steg) {
  const nasta = bildvy.valt + steg;
  if (nasta < 0 || nasta >= bildvy.index.length) return;
  bildvy.valt = nasta;
  const b = bildvy.index[nasta].bild;
  if (!b[bildvy.sida]) bildvy.sida = b.fram ? "fram" : "bild";
  bildvy.forstora = false;
  ritaBildarkiv(true);
}

function visaAlbum(id) {
  const val = synligaAlbum().filter((a) => a.id === id);
  const post = val[0] ? dagbokForAlbum(val[0]) : null;
  bildvy.album = post ? albumForDagbok(post) : val;
  bildvy.valt = -1;
  bildvy.forstora = false;
  ritaBildarkiv(true);
}

function oppnaBildarkiv(id = "") {
  const d = bildDialog();
  if (!d.open) bildvy.fokus = document.activeElement;
  bildvy.album = [];
  bildvy.valt = -1;
  bildvy.forstora = false;
  if (!d.open) d.showModal();
  if (id) visaAlbum(id);
  else ritaBildarkiv(true);
}

function bildSokvag(s) {
  const v = String(s || "");
  if (!v.startsWith("assets/anslagstavla/bildarkiv/") || v.includes("..")) return "";
  return escapeHtml(v.includes("?") ? v : `${v}?v=20270102v`);
}

function ritaBildarkiv(topp = false) {
  const d = bildDialog();
  const album = bildvy.album || [];
  const gammalTopp = d.querySelector(".ba-kropp")?.scrollTop || 0;
  bildvy.index = album.flatMap((a) => a.bilder.map((bild) => ({ album: a, bild })));
  let titel = "BILDARKIV – SPANINGSBILDER";
  let meta = albumAntal(synligaAlbum()) + " bilder";
  let nav = "";
  let html = "";

  if (!album.length) {
    const grupper = [];
    synligaAlbum().slice().reverse().forEach((a) => {
      const post = dagbokForAlbum(a);
      const nyckel = post ? posterNyckel(post) : a.id;
      let g = grupper.find((x) => x.nyckel === nyckel);
      if (!g) { g = { nyckel, post, album: [] }; grupper.push(g); }
      g.album.push(a);
    });
    [["skarp", "SKARPA UPPDRAG"], ["ovning", "ÖVNINGSFLYGNINGAR"]].forEach(([typ, rubrik]) => {
      const del = grupper.filter((g) => (g.album[0].typ === "ovning" ? "ovning" : "skarp") === typ);
      html += `<h3 class="ba-sektion">${rubrik}</h3>`;
      if (!del.length) { html += "<p>Inga bilder införda.</p>"; return; }
      html += `<div class="ba-rutnat">${del.map((g) => {
        const a = g.album[g.album.length - 1];
        const b = a.bilder[Math.floor(a.bilder.length / 2)];
        return `<button type="button" class="ba-kort" data-ba="album" data-id="${escapeHtml(a.id)}">
          <img src="${bildSokvag(b.miniatyr || b.bild)}" alt="" loading="lazy" decoding="async">
          <span><strong>${escapeHtml(a.op)} · ${escapeHtml(g.post?.datum || a.datum || "")}</strong><br>${escapeHtml(g.post?.uppdrag || a.titel || "")}<br><small>${albumAntal(g.album)} bilder</small></span>
        </button>`;
      }).join("")}</div>`;
    });
  } else if (bildvy.valt < 0) {
    const a = album[0];
    const post = dagbokForAlbum(a);
    titel = a.op + " – SPANINGSBILDER";
    meta = [post?.datum || a.datum, post?.uppdrag || a.titel, bildvy.index.length + " bilder"].filter(Boolean).join(" · ");
    const rapport = album.map(albumRapport).find(Boolean);
    nav = `<button type="button" data-ba="alla">Alla flygningar</button>${post ? `<button type="button" data-ba="dagbok">Till flygdagbokens post</button>` : ""}${rapport ? `<button type="button" data-ba="rapport" data-id="${escapeHtml(rapport.id)}">Bildtolkningsrapport</button>` : ""}`;
    let i = 0;
    album.forEach((flyg, nr) => {
      if (album.length > 1) html += `<h3 class="ba-sektion">${escapeHtml(flyg.op)} · ${escapeHtml(flyg.datum)} · flygning ${nr + 1} av ${album.length} · ${flyg.bilder.length} bilder</h3>`;
      if (flyg.bilder.some((b) => !b.bak)) html += "<p class=\"ba-not\">Bilder från tiden före spaningskorten, eller bilder som saknar kort, visas som fotografier.</p>";
      html += `<div class="ba-rutnat">${flyg.bilder.map((b) => {
        const index = i++;
        return `<button type="button" class="ba-kort" data-ba="bild" data-index="${index}">
          <img src="${bildSokvag(b.miniatyr || b.bild)}" alt="${escapeHtml(flyg.op + ", bild " + b.nr)}" loading="lazy" decoding="async">
          <span><strong>Bild ${escapeHtml(String(b.nr))}</strong>${b.tid ? " · kl. " + escapeHtml(b.tid) : ""}${b.bedomning ? `<br><small>${escapeHtml(b.bedomning)}</small>` : ""}</span>
        </button>`;
      }).join("")}</div>`;
    });
  } else {
    const { album: a, bild: b } = bildvy.index[bildvy.valt];
    const sida = bildvy.sida;
    const src = b[sida] || b.bild;
    const namn = { fram: "Spaningskortets framsida", bak: "Spaningskortets baksida", bild: "Fotografi" }[sida] || "Fotografi";
    titel = a.op + " – BILD " + b.nr;
    meta = [a.datum, b.tid ? "kl. " + b.tid : "", b.kamera, b.hojd_m != null ? b.hojd_m + " m" : "", b.fart_kmh != null ? b.fart_kmh + " km/h" : ""].filter(Boolean).join(" · ");
    nav = `<button type="button" data-ba="galleri">Tillbaka till flygningen</button>${dagbokForAlbum(a) ? `<button type="button" data-ba="dagbok">Till flygdagbokens post</button>` : ""}`;
    const flikar = [["fram", "Framsida"], ["bak", "Baksida"], ["bild", "Fotografi"]].filter(([k]) => b[k]);
    html = `<div class="ba-verktyg">
      ${flikar.map(([k, t]) => `<button type="button" data-ba="sida" data-sida="${k}" aria-pressed="${sida === k}">${t}</button>`).join("")}
      ${b.bak ? `<button type="button" data-ba="vand">Vänd kortet</button>` : ""}
      <button type="button" data-ba="zoom" aria-pressed="${bildvy.forstora}">${bildvy.forstora ? "Anpassa till skärmen" : "Förstora"}</button>
    </div>
    <div class="ba-visning ${bildvy.forstora ? "forstorad" : ""}">
      <img src="${bildSokvag(src)}" alt="${escapeHtml(a.op + ", bild " + b.nr + ". " + namn)}">
    </div>
    ${b.bedomning ? `<p class="ba-bedomning"><strong>Stålhammars bedömning:</strong> ${escapeHtml(b.bedomning)}</p>` : ""}
    <div class="ba-bladdra">
      <button type="button" data-ba="steg" data-steg="-1" ${bildvy.valt <= 0 ? "disabled" : ""}>‹ Föregående bild</button>
      <span>${bildvy.valt + 1} av ${bildvy.index.length}</span>
      <button type="button" data-ba="steg" data-steg="1" ${bildvy.valt >= bildvy.index.length - 1 ? "disabled" : ""}>Nästa bild ›</button>
    </div>`;
  }

  d.innerHTML = `<header class="ba-huvud">
    <div><h2 id="bildarkiv-rubrik">${escapeHtml(titel)}</h2><p>${escapeHtml(meta)}</p></div>
    <button type="button" data-ba="stang">Stäng</button>
  </header>
  ${nav ? `<nav class="ba-nav" aria-label="Bildarkiv">${nav}</nav>` : ""}
  <div class="ba-kropp">${html}</div>`;
  d.querySelector(".ba-kropp").scrollTop = topp ? 0 : gammalTopp;
}

function posterNyckel(post) {
  const i = synligaLoggposter().indexOf(post);
  return "dagbok-" + i;
}

let dagbokStartUppslag = 0;
let dagbokMarkerad = null;

function oppnaDagbokPaPost(post) {
  const sidor = dagbokLoggsidor();
  const i = sidor.findIndex((s) => s.rader.slice(s.sidaIndex * 6, s.sidaIndex * 6 + 6).includes(post));
  dagbokStartUppslag = i >= 0 ? i + 2 : 0;
  dagbokMarkerad = post;
  oppnaFlygbok();
}

document.addEventListener("click", (ev) => {
  const dagbok = ev.target.closest("[data-dagbok-bilder]");
  if (dagbok) {
    oppnaBildarkiv(dagbok.dataset.dagbokBilder);
    return;
  }
  if (ev.target.closest("[data-oppna-bildarkiv]")) {
    oppnaBildarkiv();
    return;
  }
  const rapport = ev.target.closest("[data-oppna-rapport]");
  if (rapport) {
    oppna(rapport.dataset.oppnaRapport, "lappar");
    return;
  }
  if (ev.target.closest("[data-oppna-zanders]") && personaktPost()) oppnaPersonakt();
});

// Dagbokens pekhantering ska inte ta över klick på bildknapparna.
document.addEventListener("pointerdown", (ev) => {
  if (ev.target.closest?.(".dagbok-bilder, [data-oppna-bildarkiv], [data-oppna-rapport], [data-oppna-zanders]")) ev.stopPropagation();
}, true);


async function hamtaDivision() {
  try {
    const res = await fetch(`data/division.json?v=20270102v&t=${Date.now()}`, { cache: "no-store" });
    state.division = res.ok ? await res.json() : null;
  } catch {
    state.division = state.division || null;
  }
}

function ritaDivision() {
  const lista = document.getElementById("division-loggar");
  if (!lista) return;
  const loggar = [...(state.division?.loggar || [])].sort((a, b) => String(b.datum || "").localeCompare(String(a.datum || ""), "sv"));
  lista.innerHTML = loggar.map((logg) => `<li><button type="button" data-division-logg="${escapeHtml(logg.id)}">${escapeHtml(logg.rubrik || logg.id)}</button></li>`).join("") || "<li>Ingen divisionslogg införd.</li>";
  lista.querySelectorAll("[data-division-logg]").forEach((knapp) => {
    knapp.addEventListener("click", () => oppnaDivision(knapp.dataset.divisionLogg));
  });
}

async function oppnaDivision(id) {
  const data = state.division || {};
  const post = id === "piloter" ? data.piloter : (data.loggar || []).find((logg) => logg.id === id);
  if (!post?.fil) return;
  oppnaHyllbok("division", post.rubrik || "DIVISIONEN", post.datum || "", "<p>Öppnar…</p>");
  try {
    const res = await fetch(`${post.fil}?v=20270102v&t=${Date.now()}`, { cache: "no-store" });
    if (!res.ok) throw new Error("division");
    const html = await res.text();
    const ram = document.createElement("iframe");
    ram.className = "division-ram-sida";
    ram.title = post.rubrik || "DIVISIONEN";
    ram.setAttribute("sandbox", "");
    ram.srcdoc = html;
    const skal = document.createElement("div");
    skal.className = "division-ram";
    skal.appendChild(ram);
    document.getElementById("lasare-kropp").replaceChildren(skal);
  } catch {
    document.getElementById("lasare-kropp").innerHTML = "<p>Handlingen kunde inte öppnas.</p>";
  }
}

function dagbokOversiktBilderHtml() {
  const poster = dagbokRader().filter((p) => albumForDagbok(p).length);
  return `<div class="dagbok-bildoversikt">
    <h3 class="dagbok-sektion">SPANINGSBILDER</h3>
    ${poster.map((p) => `<div class="dagbok-bildrad"><span>${escapeHtml(p.op || "")} · ${escapeHtml(p.datum || "")}</span><span>${dagbokBilderHtml(p)}${dagbokRapportHtml(p)}</span></div>`).join("")}
    <button type="button" class="nyreg-knapp dagbok-bilder" data-oppna-bildarkiv>Öppna hela bildarkivet</button>
  </div>`;
}
