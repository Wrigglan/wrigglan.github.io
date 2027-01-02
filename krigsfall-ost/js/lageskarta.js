import { tillProcent } from "./projektion.js?v=20270102k";

export function skapaLageskarta(api) {
  const rot = document.getElementById("lageduk");
  const scen = document.getElementById("lageduk-scen");
  const lager = document.getElementById("lageduk-lager");
  const overlay = document.getElementById("lageduk-overlay");
  let blad = null;
  let lage = null;
  let skala = 1;
  let ox = 0;
  let oy = 0;
  let drag = null;

  function varldsMatt() {
    const niva = blad.nivaer[blad.nivaer.length - 1];
    return { bredd: niva.bredd, hojd: niva.hojd, niva: niva.niva };
  }

  function punkt(p) {
    const q = tillProcent(p, blad);
    const matt = varldsMatt();
    return { x: (q.x / 100) * matt.bredd, y: (q.y / 100) * matt.hojd };
  }

  function sattStartvy() {
    if (!blad || !scen || !lage) return;
    const matt = varldsMatt();
    const a = tillProcent({ lat: lage.start.latMax, lon: lage.start.lonMin }, blad);
    const b = tillProcent({ lat: lage.start.latMin, lon: lage.start.lonMax }, blad);
    const vb = Math.max(8, b.x - a.x) / 100 * matt.bredd;
    const vh = Math.max(8, b.y - a.y) / 100 * matt.hojd;
    skala = Math.min(scen.clientWidth / vb, scen.clientHeight / vh) * 0.92;
    const cx = ((a.x + b.x) / 2) / 100 * matt.bredd;
    const cy = ((a.y + b.y) / 2) / 100 * matt.hojd;
    ox = scen.clientWidth / 2 - cx * skala;
    oy = scen.clientHeight / 2 - cy * skala;
  }

  function milTillPixlar(mil, lat) {
    const a = punkt({ lat, lon: 14 });
    const b = punkt({ lat: lat + (mil * 10) / 111.32, lon: 14 });
    return Math.abs(a.y - b.y);
  }

  function overlayHtml() {
    const matt = varldsMatt();
    const zoner = (lage.zoner || []).map((zon) => {
      const p = punkt(zon);
      const r = zon.radieMil ? milTillPixlar(zon.radieMil, zon.lat) : 0;
      const cirkel = r ? `<circle cx="${p.x}" cy="${p.y}" r="${r}" class="lage-zon ${zon.typ}" />` : "";
      return `${cirkel}<text x="${p.x + 8}" y="${p.y - 8}" class="lage-text egen">${zon.namn}</text>`;
    }).join("");
    const is = (lage.islage || []).map((post) => {
      const p = punkt(post);
      return `<text x="${p.x}" y="${p.y}" class="lage-is">${post.namn}</text>`;
    }).join("");
    const baser = (lage.baser || []).map((bas) => {
      const p = punkt(bas);
      return `<g class="lage-bas" transform="translate(${p.x} ${p.y})">
        <rect x="-11" y="-8" width="22" height="16" />
        <path d="M-11 0 H11 M0 -8 V8" />
        <text x="14" y="-2">${bas.namn}</text>
        <text x="14" y="12" class="lage-beredskap">${bas.beredskap}</text>
      </g>`;
    }).join("");
    const fiende = (lage.fiende || []).map((post) => {
      const p = punkt(post);
      return `<g class="lage-fiende" transform="translate(${p.x} ${p.y})">
        <path d="M0 -10 L10 0 L0 10 L-10 0 Z" />
        <text x="14" y="-2">${post.namn}</text>
        <text x="14" y="12">${post.tid} · ${post.sakerhet}</text>
      </g>`;
    }).join("");
    return `<svg viewBox="0 0 ${matt.bredd} ${matt.hojd}" width="${matt.bredd}" height="${matt.hojd}">${zoner}${is}${baser}${fiende}</svg>`;
  }

  function ritaRutor() {
    if (!blad || !lager || !scen) return;
    const matt = varldsMatt();
    const mal = Math.max(0, Math.min(blad.nivaer.length - 1, Math.round(Math.log2(Math.max(skala, 0.15) * (2 ** matt.niva)))));
    const niva = blad.nivaer[mal];
    const faktor = matt.bredd / niva.bredd;
    lager.innerHTML = "";
    lager.style.width = `${matt.bredd}px`;
    lager.style.height = `${matt.hojd}px`;
    lager.style.transform = `translate(${ox}px, ${oy}px) scale(${skala})`;
    for (let rad = 0; rad < niva.rader; rad++) {
      for (let kol = 0; kol < niva.kolumner; kol++) {
        const img = document.createElement("img");
        img.src = `assets/karta/${blad.id}/${niva.niva}/${kol}_${rad}.webp`;
        img.alt = "";
        img.draggable = false;
        img.style.left = `${kol * blad.ruta * faktor}px`;
        img.style.top = `${rad * blad.ruta * faktor}px`;
        img.style.width = `${blad.ruta * faktor}px`;
        img.style.height = `${blad.ruta * faktor}px`;
        lager.appendChild(img);
      }
    }
    overlay.style.width = `${matt.bredd}px`;
    overlay.style.height = `${matt.hojd}px`;
    overlay.style.transform = `translate(${ox}px, ${oy}px) scale(${skala})`;
    overlay.innerHTML = overlayHtml();
    const stock = document.getElementById("lageduk-skala");
    if (stock) {
      const meterPerPixel = ((blad.xmax - blad.xmin) / matt.bredd) / skala;
      stock.style.width = `${Math.max(24, 50000 / meterPerPixel)}px`;
      stock.textContent = "5 mil";
    }
  }

  function visaPanel() {
    const panel = document.getElementById("lageduk-info");
    if (!panel || !lage) return;
    const stampel = api.lagetPer?.(lage) || lage.lagetPer;
    const fiende = (lage.fiende || []).map((post) => `<li><b>${post.namn}</b> · ${post.tid} · ${post.sakerhet}<br>${post.text}</li>`).join("");
    const is = (lage.islage || []).map((post) => `<li>${post.namn}: ${post.text}</li>`).join("");
    panel.innerHTML = `<p class="lage-stampel">LÄGET PER ${stampel}</p>
      <h3>Lägesorientering</h3>
      <p>${lage.orientering}</p>
      <p class="lage-signatur">${lage.signatur}</p>
      <h3>Isläge</h3>
      <ul>${is || "<li>Isläget är inte redovisat för detta drag.</li>"}</ul>
      <h3>Rapporterad verksamhet</h3>
      <ul>${fiende || "<li>Ingen rapporterad verksamhet.</li>"}</ul>`;
  }

  async function ladda(dragId) {
    const index = api.index();
    const post = (index?.drag || []).find((d) => d.id === dragId) || (index?.drag || []).find((d) => d.id === index.aktuell);
    if (!post) return;
    const res = await fetch(`${post.fil}?t=${Date.now()}`, { cache: "no-store" });
    lage = res.ok ? await res.json() : null;
    blad = (api.blad()?.blad || []).find((b) => b.id === (lage?.blad || "germanycw"));
  }

  async function oppna(dragId) {
    if (!rot) return;
    api.stangKarta?.();
    await ladda(dragId);
    if (!lage || !blad) return;
    rot.hidden = false;
    rot.classList.remove("upprullad");
    rot.classList.add("nedrullad");
    document.body.classList.add("kartduk-oppen");
    const hash = dragId && dragId !== api.index()?.aktuell ? `#lageskarta/${dragId}` : "#lageskarta";
    if (location.hash !== hash) history.replaceState(null, "", `${location.pathname}${location.search}${hash}`);
    requestAnimationFrame(() => {
      sattStartvy();
      ritaRutor();
      visaPanel();
    });
  }

  function stang() {
    if (!rot || rot.hidden) return;
    rot.classList.remove("nedrullad");
    rot.classList.add("upprullad");
    if (!document.getElementById("kartduk") || document.getElementById("kartduk").hidden) {
      document.body.classList.remove("kartduk-oppen");
    }
    if (/^#lageskarta/.test(location.hash)) history.replaceState(null, "", `${location.pathname}${location.search}`);
    window.setTimeout(() => {
      if (rot.classList.contains("upprullad")) rot.hidden = true;
    }, 520);
  }

  function binda() {
    document.getElementById("lagekarta-oppna")?.addEventListener("click", () => oppna());
    document.getElementById("lageduk-handtag")?.addEventListener("click", stang);
    document.getElementById("lageduk-stang")?.addEventListener("click", stang);
    document.getElementById("lageduk-in")?.addEventListener("click", () => { skala = Math.min(8, skala * 1.25); ritaRutor(); });
    document.getElementById("lageduk-ut")?.addEventListener("click", () => { skala = Math.max(0.15, skala / 1.25); ritaRutor(); });
    scen?.addEventListener("wheel", (ev) => {
      ev.preventDefault();
      const fore = skala;
      skala = Math.min(8, Math.max(0.15, skala * (ev.deltaY < 0 ? 1.12 : 1 / 1.12)));
      const rect = scen.getBoundingClientRect();
      const x = ev.clientX - rect.left;
      const y = ev.clientY - rect.top;
      ox = x - (x - ox) * (skala / fore);
      oy = y - (y - oy) * (skala / fore);
      ritaRutor();
    }, { passive: false });
    scen?.addEventListener("pointerdown", (ev) => {
      drag = { x: ev.clientX, y: ev.clientY, ox, oy };
      scen.setPointerCapture?.(ev.pointerId);
    });
    scen?.addEventListener("pointermove", (ev) => {
      if (!drag) return;
      ox = drag.ox + (ev.clientX - drag.x);
      oy = drag.oy + (ev.clientY - drag.y);
      ritaRutor();
    });
    scen?.addEventListener("pointerup", () => { drag = null; });
    window.addEventListener("hashchange", () => {
      const traff = /^#lageskarta(?:\/([0-9-]+))?$/.exec(location.hash);
      if (traff) oppna(traff[1]);
    });
  }

  return {
    binda,
    oppna,
    stang,
    oppnaFranHash() {
      const traff = /^#lageskarta(?:\/([0-9-]+))?$/.exec(location.hash);
      if (traff) oppna(traff[1]);
    },
  };
}
