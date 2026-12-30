import { escapeHtml, renderMarkdown } from "./markdown.js";

const STORE = "krigsfall-ost-anslag";
const SOUND = "krigsfall-ost-ljud";

const state = {
  data: null,
  lasta: loadRead(),
  uppdrag: "",
  avsandare: "",
  tvId: null,
  oppen: null,
  tidigareFokus: null,
  radio: false,
};

init().catch(() => {
  document.getElementById("tavla").textContent = "Anslagstavlan kunde inte laddas.";
});

async function init() {
  const res = await fetch("data/anslagstavla.json");
  if (!res.ok) throw new Error("data");
  state.data = await res.json();
  const ljud = loadSound();
  state.radio = !!ljud.radio;
  document.getElementById("ljud-radio").checked = state.radio;
  const lage = state.data.läge || {};
  document.body.className = `ljus-${lage.tid || "dag"}`;
  state.idag = lage.datum || state.data.datum || "";
  document.getElementById("underrad").textContent = `${state.data.plats || ""} · ${state.idag}`;
  fyllFilter();
  ritaLage();
  ritaArmatur();
  ritaKlocka();
  ritaAlmanacka();
  ritaKarta();
  rita();
  bind();
  if (state.radio && harNyttTv()) spelaSignal();
  uppdateraRadio();
}

function bind() {
  document.getElementById("filter-uppdrag").addEventListener("change", (ev) => {
    state.uppdrag = ev.target.value;
    ritaTavla();
  });
  document.getElementById("filter-avsandare").addEventListener("change", (ev) => {
    state.avsandare = ev.target.value;
    ritaTavla();
  });
  document.getElementById("ljud-radio").addEventListener("change", (ev) => {
    state.radio = ev.target.checked;
    saveSound();
    if (state.radio && harNyttTv()) spelaSignal();
  });
  document.getElementById("tv-spela").addEventListener("click", () => {
    const senaste = sortera(state.data.tv || [])[0];
    if (senaste) startaTv(senaste.id, true);
  });
  document.getElementById("lasare-stang").addEventListener("click", stang);
  document.querySelector("[data-stang]").addEventListener("click", stang);
  document.addEventListener("keydown", (ev) => {
    if (ev.key === "Escape" && state.oppen) stang();
  });
}

function fyllFilter() {
  const poster = (state.data.lappar || []).filter(synlig);
  fyllSelect("filter-uppdrag", unique(poster.map((p) => p.uppdrag)));
  fyllSelect("filter-avsandare", unique(poster.map((p) => p.avsändare)));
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
  ritaTv();
  ritaTidning();
}

const BEREDSKAPSNIVAER = [
  { id: "GRUNDBEREDSKAP", etikett: "GRUNDBEREDSKAP", farg: "gron" },
  { id: "LYSTRING", etikett: "LYSTRING", farg: "gul" },
  { id: "GIVAKT", etikett: "GIVAKT", farg: "orange" },
  { id: "PARTIELL MOBILISERING", etikett: "PARTIELL MOB", farg: "rod" },
  { id: "ALLMÄN MOBILISERING", etikett: "ALLMÄN MOB", farg: "rod", blink: true },
];

function ritaArmatur() {
  const b = state.data.läge?.beredskap && typeof state.data.läge.beredskap === "object" ? state.data.läge.beredskap : {};
  const aktuell = String(b.krigsmakten || "").toUpperCase();
  const start = [b.division, b.divisionTid].filter(Boolean).join(" ");
  const lampor = BEREDSKAPSNIVAER.map((niva) => {
    const tänd = aktuell === niva.id || aktuell.startsWith(niva.etikett);
    return `<div class="lampa ${niva.farg}${tänd ? " tand" : ""}${tänd && niva.blink ? " blink" : ""}">
      <span class="glas" aria-hidden="true"></span>
      <span class="dymo">${escapeHtml(niva.etikett)}</span>
    </div>`;
  }).join("");
  document.getElementById("armatur").innerHTML = `
    <div class="skena">${lampor}</div>
    <div class="startskylt"><span>STARTBEREDSKAP</span><strong>${escapeHtml(start || "–")}</strong></div>`;
  const tänd = BEREDSKAPSNIVAER.find((niva) => aktuell === niva.id || aktuell.startsWith(niva.etikett));
  document.getElementById("armatur").dataset.glod = tänd ? tänd.farg : "";
}

function ritaLage() {
  const lage = state.data.läge || {};
  const b = lage.beredskap && typeof lage.beredskap === "object" ? lage.beredskap : {};
  const krig = [b.krigsmakten, b.krigsmaktenTid ? `(${b.krigsmaktenTid})` : ""].filter(Boolean).join(" ");
  const div = [b.division, b.divisionTid].filter(Boolean).join(" ");
  document.getElementById("lage").innerHTML = `
    <p class="lage-rubrik">LÄGE</p>
    <p>${escapeHtml(lage.datum || "")}</p>
    <p>${escapeHtml(krig || String(lage.beredskap || ""))}</p>
    <p>${escapeHtml(div)}</p>
    <p>INCIDENTBEREDSKAP: ${escapeHtml(b.incident || "")}</p>
    <p>${escapeHtml(lage.väder || "")}</p>
    <p>Flygbara Viggen: ${escapeHtml(String(lage.viggen ?? "–"))}</p>`;
}

function ritaKlocka() {
  const [h, m] = String(state.data.läge?.klocka || "07:40").split(":").map(Number);
  const tim = ((h % 12) + m / 60) * 30;
  const min = m * 6;
  document.getElementById("visare-tim").style.transform = `rotate(${tim}deg)`;
  document.getElementById("visare-min").style.transform = `rotate(${min}deg)`;
  document.getElementById("klocka").setAttribute("aria-label", `Klockan ${state.data.läge?.klocka || ""}`);
}

function ritaAlmanacka() {
  const datum = state.idag || state.data.läge?.datum || state.data.datum || "";
  const [y, man, dag] = datum.split("-").map(Number);
  const manader = ["JANUARI", "FEBRUARI", "MARS", "APRIL", "MAJ", "JUNI", "JULI", "AUGUSTI", "SEPTEMBER", "OKTOBER", "NOVEMBER", "DECEMBER"];
  const senaste = state.data.läge?.senasteUppdrag || "";
  const forsta = new Date(Date.UTC(y, man - 1, 1)).getUTCDay();
  const start = (forsta + 6) % 7;
  const dagar = new Date(Date.UTC(y, man, 0)).getUTCDate();
  let celler = ["M", "T", "O", "T", "F", "L", "S"].map((d) => `<span class="vecka">${d}</span>`).join("");
  for (let i = 0; i < start; i++) celler += "<span></span>";
  for (let d = 1; d <= dagar; d++) {
    const klass = d === dag ? "idag" : "";
    celler += `<span class="${klass}">${d}</span>`;
  }
  document.getElementById("almanacka").innerHTML = `
    <p>${manader[(man || 1) - 1]} ${y}</p>
    <div class="rutnat">${celler}</div>
    <p class="inringat">${escapeHtml(senaste)} inringat</p>`;
}

function ritaKarta() {
  const karta = state.data.karta;
  const host = document.getElementById("karta-mini");
  if (!karta) {
    host.hidden = true;
    return;
  }
  const uppdrag = (karta.uppdrag || []).filter((u) => u.spelat && synlig(u));
  const nalar = uppdrag.map((u) => {
    const p = proj(u, karta);
    return `<span class="kartnal" style="left:${p.x}%;top:${p.y}%" title="${escapeHtml(u.id)}"></span>`;
  }).join("");
  const snoren = uppdrag.slice(1).map((u, i) => {
    const a = proj(uppdrag[i], karta);
    const b = proj(u, karta);
    return `<line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" />`;
  }).join("");
  host.innerHTML = `
    <img src="${escapeHtml(karta.bild)}" alt="Karta över Skåne och södra Östersjön" loading="lazy" decoding="async">
    <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">${snoren}</svg>
    ${nalar}
    <figcaption>Flugna uppdrag</figcaption>`;
}

function proj(punkt, karta) {
  const m = karta.marginal || {};
  const u = (punkt.lon - karta.lonMin) / (karta.lonMax - karta.lonMin);
  const v = (karta.latMax - punkt.lat) / (karta.latMax - karta.latMin);
  const x = ((m.vänster || 0) + u * (karta.bredd - (m.vänster || 0) - (m.höger || 0))) / karta.bredd * 100;
  const y = ((m.topp || 0) + v * (karta.höjd - (m.topp || 0) - (m.botten || 0))) / karta.höjd * 100;
  return { x, y };
}

function ritaTavla() {
  const alla = sortera(state.data.lappar || []).filter((l) => synlig(l) && matchar(l));
  const aktiva = alla.filter((l) => l.status !== "utförd");
  const arkiv = alla.filter((l) => l.status === "utförd");
  const rot = document.getElementById("tavla");
  rot.innerHTML = aktiva.length ? aktiva.map((lapp, i) => kort(lapp, i === 0)).join("") : `<p class="tom">Inga lappar för det filtret.</p>`;
  document.getElementById("arkiv").innerHTML = arkiv.map((lapp) => kort(lapp, false, true)).join("") || "<p>Arkivet är tomt.</p>";
  document.querySelectorAll("[data-oppna]").forEach((btn) => {
    btn.addEventListener("click", () => oppna(btn.dataset.oppna, "lappar"));
  });
}

function kort(lapp, nyast, arkiv = false) {
  const olast = !state.lasta.has(lapp.id);
  const rot = rotation(lapp.id);
  const stampel = lapp.stämpel || (lapp.status === "utförd" ? "UTFÖRT" : "");
  const klass = [
    "lapp",
    nyast ? "nyast" : "",
    olast ? "olast ny" : "",
    lapp.typ === "personlig" ? "personlig" : "",
    lapp.typ === "hemlig" ? "kuvert" : "",
    lapp.typ === "fjärrskrift" ? "telex" : "",
    arkiv || lapp.status === "utförd" ? "utford" : "",
  ].filter(Boolean).join(" ");
  return `<button type="button" class="${klass}" data-oppna="${escapeHtml(lapp.id)}" style="--rot:${rot}deg">
    <span class="nal" aria-hidden="true">${stiftSvg(olast)}</span>
    ${olast ? '<span class="nytt">NYTT</span>' : ""}
    ${stampel ? `<span class="stampel">${escapeHtml(stampel)}</span>` : ""}
    <span class="lapp-avs">${escapeHtml(lapp.avsändare || "")}</span>
    <span class="lapp-datum">${escapeHtml(lapp.datum || "")} · ${escapeHtml(lapp.uppdrag || "")}</span>
    <span class="lapp-rubrik">${escapeHtml(lapp.rubrik || "")}</span>
  </button>`;
}

function ritaTv() {
  const lista = sortera(state.data.tv || []).filter(synlig);
  const ul = document.getElementById("tv-lista");
  ul.innerHTML = lista.map((post) => `<li>
    <button type="button" data-tv="${escapeHtml(post.id)}">
      <span>${escapeHtml(post.datum)} · ${escapeHtml(post.rubrik)}</span>
      ${state.lasta.has(post.id) ? "" : '<span class="prick">Oläst</span>'}
    </button>
  </li>`).join("") || "<li>Inga inslag.</li>";
  ul.querySelectorAll("[data-tv]").forEach((btn) => {
    btn.addEventListener("click", () => startaTv(btn.dataset.tv, true));
  });
  const visa = lista.find((p) => p.id === state.tvId) || lista[0];
  if (visa) {
    document.getElementById("tv-nu").textContent = `${visa.datum} · ${visa.rubrik}`;
    visaPlatshallare(visa, true);
  }
}

async function startaTv(id, franKlick = false) {
  const post = (state.data.tv || []).find((p) => p.id === id);
  if (!post) return;
  state.tvId = id;
  markRead(id);
  uppdateraRadio();
  const video = document.getElementById("tv-video");
  const vinjett = document.getElementById("tv-vinjett");
  const plats = document.getElementById("tv-plats");
  plats.hidden = true;
  vinjett.hidden = false;
  document.getElementById("tv-nu").textContent = `${post.datum} · ${post.rubrik}`;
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
  ritaTvLista();
}

function ritaTvLista() {
  document.querySelectorAll("[data-tv]").forEach((btn) => {
    btn.classList.toggle("vald", btn.dataset.tv === state.tvId);
    if (state.lasta.has(btn.dataset.tv)) btn.querySelector(".prick")?.remove();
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
  const lista = sortera(state.data.tidningar || []).filter(synlig);
  const senaste = lista[0];
  const knapp = document.getElementById("tidning-senaste");
  if (!senaste) {
    knapp.textContent = "Ingen tidning ännu.";
    knapp.onclick = null;
    document.getElementById("tidning-lista").innerHTML = "";
    return;
  }
  knapp.innerHTML = `<span class="kp-mast">KVÄLLSPOSTEN</span>
    <span class="kp-datum">${escapeHtml(senaste.datum)}</span>
    <strong>${escapeHtml(senaste.rubrik)}</strong>
    ${state.lasta.has(senaste.id) ? "" : '<span class="nytt">NYTT</span>'}`;
  knapp.onclick = () => oppna(senaste.id, "tidningar");
  const ul = document.getElementById("tidning-lista");
  ul.innerHTML = lista.map((post) => `<li>
    <button type="button" data-tidning="${escapeHtml(post.id)}">
      <span>${escapeHtml(post.datum)} · ${escapeHtml(post.rubrik)}</span>
      ${state.lasta.has(post.id) ? "" : '<span class="prick">Oläst</span>'}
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
  state.tidigareFokus = document.activeElement;
  markRead(id);
  document.getElementById("lasare-rubrik").textContent = post.rubrik;
  document.getElementById("lasare-meta").textContent = [post.avsändare, post.datum, post.uppdrag].filter(Boolean).join(" · ");
  const kropp = document.getElementById("lasare-kropp");
  kropp.innerHTML = "<p>Öppnar…</p>";
  document.getElementById("lasare").hidden = false;
  document.getElementById("lasare-stang").focus();
  try {
    kropp.innerHTML = await innehall(post);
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
  const text = post.text || (post.fil ? await fetchText(post.fil) : "");
  if (post.typ === "fjärrskrift") {
    return `<div class="telexblad"><p class="stampel stor">HEMLIG</p><pre>${escapeHtml(text.trim())}</pre></div>`;
  }
  const klass = post.typ === "tidning" ? "tidningsark" : post.typ === "hemlig" ? "hemligt-ark" : "pappersark";
  const stamp = post.typ === "hemlig" ? '<p class="stampel stor">HEMLIGT</p>' : "";
  return `${stamp}<div class="${klass}">${renderMarkdown(text)}</div>`;
}

function stang() {
  document.getElementById("lasare").hidden = true;
  state.oppen = null;
  state.tidigareFokus?.focus?.();
}

function synlig(post) {
  if (!state.idag || !post?.datum) return true;
  return String(post.datum) <= String(state.idag);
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

function harNyttTv() {
  return (state.data.tv || []).some((p) => !state.lasta.has(p.id));
}

function uppdateraRadio() {
  document.getElementById("radio-text").textContent = harNyttTv()
    ? "Nytt inslag har kommit. Ljudet är av tills du slår på radion."
    : "Inget nytt inslag.";
}

function markRead(id) {
  if (state.lasta.has(id)) return;
  state.lasta.add(id);
  localStorage.setItem(STORE, JSON.stringify([...state.lasta]));
}

function loadRead() {
  try {
    const raw = JSON.parse(localStorage.getItem(STORE) || "[]");
    return new Set(Array.isArray(raw) ? raw : []);
  } catch {
    return new Set();
  }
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

function stiftSvg(olast) {
  const farg = olast ? "#d4a017" : "#c4332a";
  const mork = olast ? "#8a6410" : "#7a1814";
  return `<svg viewBox="0 0 28 34" width="22" height="26">
    <ellipse cx="14" cy="30" rx="8" ry="2.4" fill="rgba(28,14,6,.38)"/>
    <rect x="12.2" y="14" width="3.4" height="13" rx="1.2" fill="#9aa1a8"/>
    <rect x="12.6" y="14" width="1.1" height="13" fill="#e6eaee"/>
    <circle cx="14" cy="12" r="8.2" fill="${mork}"/>
    <circle cx="14" cy="11.2" r="7.4" fill="${farg}"/>
    <ellipse cx="11.2" cy="8.4" rx="2.6" ry="1.8" fill="rgba(255,255,255,.62)"/>
  </svg>`;
}

function spelaSignal() {
  ton(660, 0.12, "sine", 0.05);
  setTimeout(() => ton(880, 0.16, "sine", 0.05), 140);
  setTimeout(() => ton(660, 0.2, "sine", 0.04), 320);
}

function ton(freq, tid, typ, vol) {
  const ctx = new (window.AudioContext || window.webkitAudioContext)();
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = typ;
  osc.frequency.value = freq;
  gain.gain.value = vol;
  osc.connect(gain).connect(ctx.destination);
  osc.start();
  osc.stop(ctx.currentTime + tid);
  osc.onended = () => ctx.close();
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
