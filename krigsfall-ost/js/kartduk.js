import { tillProcent } from "./projektion.js?v=20270102k";

export function skapaKartduk(api) {
  const rot = document.getElementById("kartduk");
  const duk = document.getElementById("kartduk-duk");
  const scen = document.getElementById("kartduk-scen");
  const lager = document.getElementById("kartduk-lager");
  const info = document.getElementById("kartduk-info");
  let blad = null;
  let bladId = "germanycw";
  let skala = 1;
  let ox = 0;
  let oy = 0;
  let drag = null;

  function aktivtBlad() {
    return (api.blad()?.blad || []).find((b) => b.id === bladId) || api.blad()?.blad?.[0];
  }

  function varldsMatt() {
    const niva = blad.nivaer[blad.nivaer.length - 1];
    return { bredd: niva.bredd, hojd: niva.hojd, niva: niva.niva };
  }

  function sattStartvy() {
    blad = aktivtBlad();
    if (!blad || !scen) return;
    const matt = varldsMatt();
    const a = tillProcent({ lat: blad.start.latMax, lon: blad.start.lonMin }, blad);
    const b = tillProcent({ lat: blad.start.latMin, lon: blad.start.lonMax }, blad);
    const vb = Math.max(8, b.x - a.x) / 100 * matt.bredd;
    const vh = Math.max(8, b.y - a.y) / 100 * matt.hojd;
    skala = Math.min(scen.clientWidth / vb, scen.clientHeight / vh) * 0.92;
    const cx = ((a.x + b.x) / 2) / 100 * matt.bredd;
    const cy = ((a.y + b.y) / 2) / 100 * matt.hojd;
    ox = scen.clientWidth / 2 - cx * skala;
    oy = scen.clientHeight / 2 - cy * skala;
  }

  function zoomaTillBbox(bbox) {
    if (!bbox || !blad || !scen) return;
    const matt = varldsMatt();
    const a = tillProcent({ lat: bbox.latMax, lon: bbox.lonMin }, blad);
    const b = tillProcent({ lat: bbox.latMin, lon: bbox.lonMax }, blad);
    const vb = Math.max(4, b.x - a.x) / 100 * matt.bredd;
    const vh = Math.max(4, b.y - a.y) / 100 * matt.hojd;
    skala = Math.min(8, Math.max(0.2, Math.min(scen.clientWidth / vb, scen.clientHeight / vh) * 0.86));
    const cx = ((a.x + b.x) / 2) / 100 * matt.bredd;
    const cy = ((a.y + b.y) / 2) / 100 * matt.hojd;
    ox = scen.clientWidth / 2 - cx * skala;
    oy = scen.clientHeight / 2 - cy * skala;
  }

  function ritaRutor() {
    if (!blad || !lager) return;
    const matt = varldsMatt();
    const mal = Math.max(0, Math.min(blad.nivaer.length - 1, Math.round(Math.log2(Math.max(skala, 0.15) * (2 ** matt.niva)))));
    const niva = blad.nivaer[mal];
    const faktor = matt.bredd / niva.bredd;
    lager.innerHTML = "";
    lager.style.width = `${matt.bredd}px`;
    lager.style.height = `${matt.hojd}px`;
    lager.style.transform = `translate(${ox}px, ${oy}px) scale(${skala})`;
    const vanster = (-ox) / skala;
    const topp = (-oy) / skala;
    const hoger = vanster + scen.clientWidth / skala;
    const botten = topp + scen.clientHeight / skala;
    for (let rad = 0; rad < niva.rader; rad++) {
      for (let kol = 0; kol < niva.kolumner; kol++) {
        const x = kol * blad.ruta * faktor;
        const y = rad * blad.ruta * faktor;
        const w = blad.ruta * faktor;
        if (x + w < vanster || x > hoger || y + w < topp || y > botten) continue;
        const img = document.createElement("img");
        img.src = `assets/karta/${blad.id}/${niva.niva}/${kol}_${rad}.webp`;
        img.alt = "";
        img.draggable = false;
        img.style.left = `${x}px`;
        img.style.top = `${y}px`;
        img.style.width = `${w}px`;
        img.style.height = `${w}px`;
        lager.appendChild(img);
      }
    }
    const overlay = document.getElementById("kartduk-overlay");
    if (overlay) {
      overlay.style.width = `${matt.bredd}px`;
      overlay.style.height = `${matt.hojd}px`;
      overlay.style.transform = `translate(${ox}px, ${oy}px) scale(${skala})`;
      overlay.innerHTML = api.overlayHtml(blad);
      api.bindOverlay?.(overlay);
      api.efterRita?.();
    }
    uppdateraSkalstock();
  }

  function uppdateraSkalstock() {
    const stock = document.getElementById("kartduk-skala");
    const pil = document.getElementById("kartduk-nord");
    if (!blad || !stock) return;
    const matt = varldsMatt();
    const meterPerPixel = ((blad.xmax - blad.xmin) / matt.bredd) / skala;
    const mil = 5;
    const px = (mil * 10000) / meterPerPixel;
    stock.style.width = `${Math.max(24, px)}px`;
    stock.textContent = `${mil} mil`;
    if (pil) {
      const mitt = tillProcent({ lat: (blad.latMin + blad.latMax) / 2, lon: blad.lon0 }, blad);
      pil.style.transform = "rotate(0deg)";
      pil.title = `Nordpil vid medelmeridianen ${blad.lon0}° Ö`;
      void mitt;
    }
  }

  function visaInfo(text) {
    if (info) info.innerHTML = text || "<p>Välj en flygning eller en nål.</p>";
  }

  function oppna() {
    if (!rot) return;
    rot.hidden = false;
    rot.classList.remove("upprullad");
    rot.classList.add("nedrullad");
    document.body.classList.add("kartduk-oppen");
    if (location.hash !== "#karta") history.replaceState(null, "", `${location.pathname}${location.search}#karta`);
    requestAnimationFrame(() => {
      sattStartvy();
      const vald = api.valdBbox?.();
      if (vald) zoomaTillBbox(vald);
      ritaRutor();
      visaInfo(api.infoHtml?.());
    });
  }

  function stang() {
    if (!rot || rot.hidden) return;
    rot.classList.remove("nedrullad");
    rot.classList.add("upprullad");
    document.body.classList.remove("kartduk-oppen");
    if (location.hash === "#karta") history.replaceState(null, "", `${location.pathname}${location.search}`);
    window.setTimeout(() => {
      if (rot.classList.contains("upprullad")) rot.hidden = true;
    }, 520);
  }

  function binda() {
    document.getElementById("karta-oppna")?.addEventListener("click", oppna);
    document.getElementById("kartduk-handtag")?.addEventListener("click", stang);
    document.getElementById("kartduk-stang")?.addEventListener("click", stang);
    document.getElementById("kartduk-in")?.addEventListener("click", () => { skala = Math.min(8, skala * 1.25); ritaRutor(); });
    document.getElementById("kartduk-ut")?.addEventListener("click", () => { skala = Math.max(0.15, skala / 1.25); ritaRutor(); });
    document.querySelectorAll("[data-kartblad]").forEach((knapp) => {
      knapp.addEventListener("click", () => {
        bladId = knapp.dataset.kartblad;
        document.querySelectorAll("[data-kartblad]").forEach((b) => b.classList.toggle("vald", b === knapp));
        sattStartvy();
        ritaRutor();
      });
    });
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
    let nyp = null;
    scen?.addEventListener("touchstart", (ev) => {
      if (ev.touches.length === 2) {
        const [a, b] = ev.touches;
        nyp = { avstand: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY), skala };
      }
    }, { passive: true });
    scen?.addEventListener("touchmove", (ev) => {
      if (ev.touches.length !== 2 || !nyp) return;
      ev.preventDefault();
      const [a, b] = ev.touches;
      skala = Math.min(8, Math.max(0.15, nyp.skala * (Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) / nyp.avstand)));
      ritaRutor();
    }, { passive: false });
    document.addEventListener("keydown", (ev) => {
      if (ev.key === "Escape" && rot && !rot.hidden) {
        ev.stopPropagation();
        stang();
      }
    });
    window.addEventListener("hashchange", () => {
      if (location.hash === "#karta") oppna();
    });
  }

  return {
    binda,
    oppna,
    stang,
    rita() {
      if (rot && !rot.hidden) {
        ritaRutor();
        visaInfo(api.infoHtml?.());
      }
    },
    zoomaTillBbox,
    aktivtBlad,
    procent: (punkt) => tillProcent(punkt, aktivtBlad()),
    oppnaFranHash() {
      if (location.hash === "#karta") oppna();
    },
  };
}
