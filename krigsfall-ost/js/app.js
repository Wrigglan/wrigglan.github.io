import { escapeHtml, renderMarkdown } from "./markdown.js";

const STORE = "krigsfall-ost-anslag";
const SOUND = "krigsfall-ost-ljud";

const state = {
  data: null,
  lasta: loadRead(),
  uppdrag: "",
  avsandare: "",
  tvId: null,
  radioId: null,
  tidningSida: 0,
  vykortVanda: new Set(),
  vykortValt: null,
  oppen: null,
  tidigareFokus: null,
  radio: true,
};

let ljudCtx = null;
let signalVantar = false;
let ljudLastUpp = false;

init().catch(() => {
  document.getElementById("tavla").textContent = "Anslagstavlan kunde inte laddas.";
});

const SCEN_BREDD = 1920;
const SCEN_HOJD = 1080;
const SCEN_VILLKOR = "(min-width: 1024px) and (orientation: landscape) and (not (pointer: coarse))";

function passaScen() {
  if (!window.matchMedia(SCEN_VILLKOR).matches) {
    document.documentElement.style.removeProperty("--scen-skala");
    return;
  }
  const skala = Math.min(window.innerWidth / SCEN_BREDD, window.innerHeight / SCEN_HOJD);
  document.documentElement.style.setProperty("--scen-skala", String(skala));
}

passaScen();
window.addEventListener("resize", passaScen);
window.matchMedia(SCEN_VILLKOR).addEventListener("change", passaScen);

async function init() {
  const res = await fetch("data/anslagstavla.json");
  if (!res.ok) throw new Error("data");
  state.data = await res.json();
  state.radio = ljudPaFranStart();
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
  if (state.radio && harNyttInslag()) spelaSignal();
  uppdateraRadio();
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
    const senaste = sortera(state.data.tv || []).filter(synlig)[0];
    if (senaste) startaTv(senaste.id, true);
  });
  document.getElementById("radio-spela").addEventListener("click", () => {
    const senaste = sortera(state.data.radio || []).filter(synlig)[0];
    if (senaste) startaRadio(senaste.id, true);
  });
  document.getElementById("flygbok").addEventListener("click", oppnaFlygbok);
  document.getElementById("lasare-stang").addEventListener("click", stang);
  document.querySelector("[data-stang]").addEventListener("click", stang);
  document.addEventListener("keydown", (ev) => {
    if (ev.key === "Escape" && state.oppen) stang();
    if (!state.oppen || !Array.isArray(state.oppen.sidor) || !state.oppen.sidor.length) return;
    if (ev.key === "ArrowRight") bladdraTidning(1);
    if (ev.key === "ArrowLeft") bladdraTidning(-1);
  });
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
  ritaFlygbok();
  ritaTv();
  ritaRadio();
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
    <figcaption>Bas och uppdrag</figcaption>`;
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
  const tejp = Math.abs(rotation(lapp.id)) > 1.2;
  const klass = [
    "lapp",
    tejp ? "tejpad" : "",
    nyast ? "nyast" : "",
    olast ? "olast ny" : "",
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
  ].filter(Boolean).join(" ");
  return `<button type="button" class="${klass}" data-oppna="${escapeHtml(lapp.id)}" style="--rot:${rot}deg">
    <span class="nal" aria-hidden="true">${stiftSvg(olast)}</span>
    ${olast ? '<span class="nytt">NYTT</span>' : ""}
    ${tejp ? '<span class="tejp" aria-hidden="true"></span>' : ""}
    ${stampel ? `<span class="stampel">${escapeHtml(stampel)}</span>` : ""}
    <span class="lapp-avs">${escapeHtml(lapp.avsändare || "")}</span>
    <span class="lapp-datum">${escapeHtml([lapp.datum, lapp.klockslag, lapp.uppdrag].filter(Boolean).join(" · "))}</span>
    <span class="lapp-rubrik">${escapeHtml(lapp.rubrik || "")}</span>
    ${lapp.typ === "spaningsfoto" && lapp.fil ? `<img class="spaning-mini" src="${escapeHtml(lapp.fil)}" alt="">` : ""}
  </button>`;
}

function vykortSynliga() {
  return sortera(state.data.vykort || []).filter((k) => synlig(k) && matcharVykort(k));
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
  host.querySelector("[data-vykort]")?.addEventListener("click", () => vandVykort(valt.id));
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
  const vand = state.vykortVanda.has(kort.id);
  const rot = rotation(kort.id);
  return `<button type="button" class="vykort${vand ? " vand" : ""}" data-vykort="${escapeHtml(kort.id)}" style="--rot:${rot}deg" aria-pressed="${vand}" aria-label="Vykort från ${escapeHtml(kort.avsändare || "")}, ${vand ? "baksida" : "framsida"}. Klicka för att vända.">
    <span class="nal" aria-hidden="true">${stiftSvg(!state.lasta.has(kort.id))}</span>
    <span class="vykort-inre">
      <span class="vykort-sida fram"><img src="${escapeHtml(kort.fram)}" alt="Vykortets framsida"></span>
      <span class="vykort-sida bak"><img src="${escapeHtml(kort.bak)}" alt="Vykortets baksida"></span>
    </span>
  </button>`;
}

function vandVykort(id) {
  if (state.vykortVanda.has(id)) state.vykortVanda.delete(id);
  else state.vykortVanda.add(id);
  markRead(id);
  const el = document.querySelector(`[data-vykort="${CSS.escape(id)}"]`);
  if (!el) {
    ritaVykort();
    return;
  }
  el.classList.toggle("vand", state.vykortVanda.has(id));
  el.setAttribute("aria-pressed", String(state.vykortVanda.has(id)));
}

const GRADER = ["Löjtnant", "Kapten", "Major", "Överstelöjtnant"];

function loggSynlig(post) {
  if (!post?.datum) return false;
  if (String(post.datum) < "1987-01-01") return false;
  if (state.idag && String(post.datum) > String(state.idag)) return false;
  if (String(post.resultat || "").toLowerCase() === "planerat") return false;
  return true;
}

function synligaLoggposter() {
  return [...(state.data.flygdagbok?.poster || [])]
    .filter(loggSynlig)
    .sort((a, b) => String(b.datum).localeCompare(String(a.datum), "sv"));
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

function ritaFlygbok() {
  const bok = state.data.flygdagbok || {};
  const knapp = document.getElementById("flygbok");
  if (!knapp) return;
  document.getElementById("flygbok-marke").innerHTML = gradMarke(bok.grad || "Löjtnant");
  knapp.setAttribute("aria-label", `Öppna flygdagbok, ${bok.grad || "Löjtnant"}`);
}

function oppnaFlygbok() {
  const bok = state.data.flygdagbok || {};
  const poster = synligaLoggposter();
  const utmarkelser = synligaUtmarkelser();
  const minuter = poster.reduce((sum, p) => sum + Number(p.flygtid_min || 0), 0);
  const timmar = (minuter / 60).toFixed(1);
  state.oppen = { typ: "flygdagbok", rubrik: "Flygdagbok" };
  state.tidigareFokus = document.activeElement;
  document.getElementById("lasare-rubrik").textContent = "Flygdagbok / Tjänstebok";
  document.getElementById("lasare-meta").textContent = [bok.pilot, bok.anrop, bok.forband].filter(Boolean).join(" · ");
  const grader = GRADER.map((g) => `<li class="${g === bok.grad ? "nu" : ""}">${escapeHtml(g)}</li>`).join("");
  const rader = poster.length ? poster.map((p) => `<tr>
      <td>${escapeHtml(p.datum || "")}</td>
      <td>${escapeHtml(p.op || "")}</td>
      <td>${escapeHtml(p.individ || "")}</td>
      <td>${escapeHtml(p.uppdrag || "")}</td>
      <td>${escapeHtml(String(p.flygtid_min ?? ""))}</td>
      <td>${escapeHtml([p.resultat, p.anteckning].filter(Boolean).join(" · "))}</td>
    </tr>`).join("") : `<tr><td colspan="6">Inga genomförda flygningar införda.</td></tr>`;
  const medaljer = utmarkelser.length ? utmarkelser.map((u) => `<li>
      <strong>${escapeHtml(u.namn || u.rubrik || "Utmärkelse")}</strong>
      <span>${escapeHtml([u.datum, u.motivering || u.anteckning].filter(Boolean).join(" · "))}</span>
    </li>`).join("") : "<li>Inga utmärkelser införda.</li>";
  document.getElementById("lasare-kropp").innerHTML = `<div class="liggare">
    <section>
      <h3>Grad och befattning</h3>
      <p class="gradrad">${gradMarke(bok.grad || "Löjtnant")} <strong>${escapeHtml(bok.grad || "Löjtnant")}</strong></p>
      <p>Nästa grad: ${escapeHtml(bok.nasta_grad || "–")}</p>
      <ol class="gradstege">${grader}</ol>
      <p>Flygtimmar: ${escapeHtml(timmar)} · Uppdrag: ${poster.length}</p>
    </section>
    <section>
      <h3>Utmärkelser och omnämnanden</h3>
      <ul class="utmarkelser">${medaljer}</ul>
    </section>
    <section>
      <h3>Flygdagbok</h3>
      <div class="logg-rulla">
        <table>
          <thead><tr><th>Datum</th><th>OP</th><th>Individ</th><th>Uppdrag</th><th>Min</th><th>Resultat</th></tr></thead>
          <tbody>${rader}</tbody>
        </table>
      </div>
    </section>
  </div>`;
  document.getElementById("lasare").hidden = false;
  document.getElementById("lasare-stang").focus();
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
  uppdateraRadio();
}

function ritaRadio() {
  const lista = sortera(state.data.radio || []).filter(synlig);
  const ul = document.getElementById("radio-lista");
  const knapp = document.getElementById("radio-spela");
  const nu = document.getElementById("radio-nu");
  const ljud = document.getElementById("radio-ljud");
  knapp.disabled = !lista.length;
  if (!lista.length) {
    ul.innerHTML = "<li>Inga sändningar än</li>";
    nu.textContent = "Inga sändningar än";
    ljud.hidden = true;
    ljud.removeAttribute("src");
    return;
  }
  ul.innerHTML = lista.map((post) => `<li>
    <button type="button" data-radio="${escapeHtml(post.id)}">
      <span>${escapeHtml(post.datum)}${post.klockslag ? " " + escapeHtml(post.klockslag) : ""} · ${escapeHtml(post.rubrik)}</span>
      ${state.lasta.has(post.id) ? "" : '<span class="prick">Oläst</span>'}
    </button>
  </li>`).join("");
  ul.querySelectorAll("[data-radio]").forEach((btn) => {
    btn.addEventListener("click", () => startaRadio(btn.dataset.radio, true));
  });
  const visa = lista.find((p) => p.id === state.radioId) || lista[0];
  nu.textContent = `${visa.datum}${visa.klockslag ? " " + visa.klockslag : ""} · ${visa.rubrik}`;
  if (visa.fil) {
    ljud.hidden = false;
    if (ljud.getAttribute("src") !== visa.fil) ljud.src = visa.fil;
  } else {
    ljud.hidden = true;
  }
  ritaRadioLista();
}

async function startaRadio(id, franKlick = false) {
  const post = (state.data.radio || []).find((p) => p.id === id);
  if (!post) return;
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
}

function ritaRadioLista() {
  document.querySelectorAll("[data-radio]").forEach((btn) => {
    btn.classList.toggle("vald", btn.dataset.radio === state.radioId);
    if (state.lasta.has(btn.dataset.radio)) btn.querySelector(".prick")?.remove();
  });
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
    knapp.textContent = "Nästa nummer kommer efter första flygningen";
    knapp.classList.add("tidning-vantar");
    knapp.disabled = true;
    knapp.onclick = null;
    document.getElementById("tidning-lista").innerHTML = "";
    return;
  }
  knapp.disabled = false;
  knapp.classList.remove("tidning-vantar");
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
  state.tidningSida = 0;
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
    bindTidning();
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
  const text = post.text || (post.fil ? await fetchText(post.fil) : "");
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

function dokumentSidor(post) {
  const stamp = post.typ === "divisionsorder" || post.stämpel === "HEMLIG" || post.stämpel === "HEMLIGT"
    ? '<p class="stampel stor">HEMLIG</p>' : "";
  const pdf = post.pdf ? `<p><a href="${escapeHtml(post.pdf)}" download>Ladda ned PDF</a></p>` : "";
  return `${stamp}${tidningssidor(post)}${pdf}`;
}

function tidningssidor(post) {
  const sidor = post.sidor;
  const i = Math.max(0, Math.min(state.tidningSida, sidor.length - 1));
  state.tidningSida = i;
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
  bindTidning();
}

function bindTidning() {
  document.querySelectorAll("[data-sida]").forEach((btn) => {
    btn.addEventListener("click", () => bladdraTidning(Number(btn.dataset.sida)));
  });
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
  const olast = (post) => synlig(post) && !state.lasta.has(post.id) && String(post.datum) === String(state.idag);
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
