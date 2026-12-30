import { Reader, loadReadIds, categoryLabel } from "./reader.js";
import { BarracksScene, webglAvailable, deviceIsWeak, projectPin, pinClass } from "./scene.js";
import { escapeHtml } from "./markdown.js";
import { senasteUtgivning, tidningsPoster, tooltipText } from "./tidning.js";

const CATS = ["order", "efterflygning", "must", "tidning", "brev", "telefon"];

const state = {
  manifest: null,
  lage: null,
  karta: null,
  readIds: loadReadIds(),
  reader: null,
  scene: null,
  mode: "3d",
};

init().catch((err) => {
  document.getElementById("loader").textContent = "Logementet kunde inte laddas.";
  console.error(err);
});

async function init() {
  const [manifest, lage, karta] = await Promise.all([
    fetchJson("data/manifest.json"),
    fetchJson("data/lagesbild_sv.json"),
    fetchJson("data/karta.json"),
  ]);
  state.manifest = manifest;
  state.lage = lage;
  state.karta = karta;
  state.tidning = senasteUtgivning(manifest, lage.spelvarldsdatum || manifest.spelvarldsdatum);
  state.poster = [...(manifest.poster || []), ...tidningsPoster(manifest, lage.spelvarldsdatum || manifest.spelvarldsdatum)];
  const tips = Object.fromEntries((manifest.foremal || []).map((item) => [item.id, item.text]));
  if (state.tidning) tips.tidning = tooltipText(state.tidning);

  state.reader = new Reader({
    posts: state.poster,
    readIds: state.readIds,
    onChange: refreshUnread,
  });

  const want2d = !webglAvailable() || deviceIsWeak() || new URLSearchParams(location.search).has("2d");
  buildFallback();
  bindHud();

  if (!want2d) {
    try {
      state.scene = new BarracksScene(document.getElementById("scene-canvas"), {
        lage,
        tidning: state.tidning,
        onCategory: (key) => openCategory(key),
        onPin: (pin) => showPin(pin),
        onMapReady: () => state.scene.setPins(lage.poster || [], karta),
        onProgress: (value) => setLoadProgress(value),
        onReady: () => finishLoad(),
        onHover: (tip, x, y) => showTip(tip, x, y),
        tips,
      });
      setMode("3d");
    } catch (err) {
      console.error(err);
      setMode("2d");
    }
  } else {
    setMode("2d");
  }

  refreshUnread();
  if (state.mode === "2d" || !state.scene) finishLoad();
  else setTimeout(finishLoad, 8000);

  const fokus = new URLSearchParams(location.search).get("fokus");
  if (fokus && state.scene && state.mode === "3d") {
    const lockerViews = new Set(["locker", "plagg", "lockerOpen", "doorClosed", "doorInner", "doorLower", "doorSide", "doorPhoto"]);
    if (lockerViews.has(fokus)) {
      state.scene.lockerOpen = fokus !== "doorClosed";
      if (state.scene.lockerOpen) {
        if (state.scene.doorPivot) state.scene.doorPivot.rotation.y = state.scene.doorOpenAngle;
        if (state.scene.doorPivotB) state.scene.doorPivotB.rotation.y = -state.scene.doorOpenAngle;
      }
      state.scene.focus(fokus === "locker" ? "lockerOpen" : fokus === "doorClosed" ? "locker" : fokus, true);
    } else state.scene.focus(fokus, true);
  }
  const oppna = new URLSearchParams(location.search).get("oppna");
  if (oppna) openCategory(oppna);
}

function showTip(tip, x, y) {
  const el = document.getElementById("tip");
  const text = tip && state.scene?.hooks?.tips?.[tip];
  if (!text) {
    el.classList.remove("open");
    return;
  }
  el.textContent = text;
  el.style.left = `${Math.min(window.innerWidth - 250, x + 14)}px`;
  el.style.top = `${Math.min(window.innerHeight - 48, y + 14)}px`;
  el.classList.add("open");
}

function bindStick() {
  const stick = document.getElementById("stick");
  const knob = document.getElementById("stick-knob");
  if (!stick) return;
  const set = (ev) => {
    const rect = stick.getBoundingClientRect();
    const x = Math.max(-1, Math.min(1, (ev.clientX - rect.left - rect.width / 2) / 40));
    const y = Math.max(-1, Math.min(1, (ev.clientY - rect.top - rect.height / 2) / 40));
    knob.style.transform = `translate(${x * 22}px, ${y * 22}px)`;
    if (state.scene) state.scene.moveAxis = { x, y };
  };
  stick.addEventListener("pointerdown", (ev) => {
    stick.setPointerCapture(ev.pointerId);
    set(ev);
  });
  stick.addEventListener("pointermove", (ev) => {
    if (ev.buttons) set(ev);
  });
  const clear = () => {
    knob.style.transform = "";
    if (state.scene) state.scene.moveAxis = { x: 0, y: 0 };
  };
  stick.addEventListener("pointerup", clear);
  stick.addEventListener("pointercancel", clear);
}

function bindHud() {
  bindStick();
  document.addEventListener("pointerlockchange", () => {
    document.getElementById("crosshair")?.classList.toggle("on", document.pointerLockElement === document.getElementById("scene-canvas"));
  });
  document.getElementById("btn-view").addEventListener("click", () => {
    setMode(state.mode === "3d" ? "2d" : "3d");
  });
  document.querySelectorAll("[data-focus]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const focus = btn.dataset.focus;
      if (state.mode !== "3d" || !state.scene) {
        setMode("2d");
        document.getElementById(`panel-${focus}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
        return;
      }
      if (focus === "locker") state.scene.toggleLocker();
      else state.scene.focus(focus === "bed" ? "bed" : focus);
    });
  });
}

function setLoadProgress(value) {
  const bar = document.getElementById("loader-bar");
  if (bar) bar.style.width = `${Math.round(Math.min(1, value) * 100)}%`;
}

function finishLoad() {
  document.getElementById("loader")?.classList.add("done");
}

function setMode(mode) {
  if (mode === "3d" && !state.scene) {
    if (!webglAvailable()) mode = "2d";
    else {
      try {
        state.scene = new BarracksScene(document.getElementById("scene-canvas"), {
          lage: state.lage,
          tidning: state.tidning,
          onCategory: (key) => openCategory(key),
          onPin: (pin) => showPin(pin),
          onMapReady: () => state.scene.setPins(state.lage.poster || [], state.karta),
          tips: Object.fromEntries((state.manifest.foremal || []).map((item) => [item.id, item.id === "tidning" && state.tidning ? tooltipText(state.tidning) : item.text])),
          onHover: (tip, x, y) => showTip(tip, x, y),
        });
        refreshUnread();
      } catch {
        mode = "2d";
      }
    }
  }
  state.mode = mode;
  const fallback = document.getElementById("fallback");
  const canvas = document.getElementById("scene-canvas");
  const btn = document.getElementById("btn-view");
  if (mode === "2d") {
    fallback.classList.add("active");
    canvas.classList.add("hidden");
    state.scene?.setActive(false);
    btn.textContent = "3D-vy";
    btn.setAttribute("aria-pressed", "true");
  } else {
    fallback.classList.remove("active");
    canvas.classList.remove("hidden");
    state.scene?.setActive(true);
    btn.textContent = "2D-vy";
    btn.setAttribute("aria-pressed", "false");
  }
}

function openCategory(key) {
  if (key === "dagbok") state.reader.openDiary();
  else state.reader.openCategory(key);
}

function refreshUnread() {
  const unread = {};
  for (const cat of CATS) {
    unread[cat] = (state.poster || []).some((p) => p.kategori === cat && !state.readIds.has(p.id));
  }
  state.scene?.setUnread(unread);
  document.querySelectorAll("[data-unread]").forEach((el) => {
    el.classList.toggle("unread-dot", !!unread[el.dataset.unread]);
  });
}

function buildFallback() {
  const root = document.getElementById("fallback");
  const posts = state.poster || [];
  const buttons = [
    ["order", "Ordermapp ORDER"],
    ["efterflygning", "Efter flygning"],
    ["must", "MUST-kuvert"],
    ["tidning", "Kvällsposten"],
    ["brev", "Brev och lappar"],
    ["telefon", "Telefon"],
    ["dagbok", "Dagboken"],
  ].map(([key, label]) => {
    const unreadAttr = key === "dagbok" ? "" : ` data-unread="${key}"`;
    return `<button type="button" data-open-cat="${key}"${unreadAttr}>${label}</button>`;
  }).join("");

  const pins = (state.lage.poster || []).map((pin) => {
    const uv = projectPin(pin.lon, pin.lat, state.karta);
    return `<button type="button" class="pin ${pinClass(pin.sida)}" style="left:${(uv.u * 100).toFixed(2)}%;top:${(uv.v * 100).toFixed(2)}%" data-pin="${escapeHtml(pin.id)}" title="${escapeHtml(pin.namn)}" aria-label="${escapeHtml(pin.namn)}"></button>`;
  }).join("");

  root.innerHTML = `
    <div class="room2d">
      <section class="panel" id="panel-desk">
        <h2>Skrivbordet</h2>
        <p>Nyårsdagen 1987. Handlingarna ligger i högar, nyast överst.</p>
        <p>${escapeHtml(state.tidning ? `${tooltipText(state.tidning)} ${state.tidning.rubrik}.` : "Kvällsposten.")}</p>
        <div class="grid-btns">${buttons}</div>
      </section>
      <section class="panel" id="panel-map">
        <h2>Kartbordet</h2>
        <div class="map2d-wrap">
          <img src="${escapeHtml(state.karta.bild)}" alt="Karta över södra Östersjön">
          ${pins}
        </div>
        <div class="note-slip">
          <strong>${escapeHtml(state.lage.spelvarldsdatum)}</strong><br>
          ${escapeHtml(state.lage.beredskapsniva)}<br>
          ${escapeHtml(state.lage.sammanfattning || "")}
        </div>
      </section>
      <section class="panel" id="panel-locker">
        <h2>Militärskåpet</h2>
        <p>Grönt plåtskåp. Uniform, G-dräkt och hjälm.</p>
        <div id="locker-photo"></div>
      </section>
      <p class="note-slip">${posts.length} handlingar i logementet. Kartunderlag: Natural Earth.</p>
    </div>`;

  root.querySelectorAll("[data-open-cat]").forEach((btn) => {
    btn.addEventListener("click", () => openCategory(btn.dataset.openCat));
  });
  root.querySelectorAll("[data-pin]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const pin = state.lage.poster.find((p) => p.id === btn.dataset.pin);
      if (pin) showPin(pin);
    });
  });
  mountLockerPhoto(document.getElementById("locker-photo"));
}

function mountLockerPhoto(host) {
  const img = new Image();
  img.alt = "";
  img.onload = () => {
    host.innerHTML = `<div class="photo-print" style="position:relative;display:inline-block;background:#e7e0d0;padding:10px 10px 16px;box-shadow:0 2px 0 #0003">
      <img src="assets/madeleine.jpg" alt="" style="display:block;width:min(240px,70vw);height:auto">
      <span style="position:absolute;left:4px;top:4px;width:28px;height:12px;background:#e6d7a2cc;transform:rotate(-18deg)"></span>
      <span style="position:absolute;right:4px;top:4px;width:28px;height:12px;background:#e6d7a2cc;transform:rotate(16deg)"></span>
      <span style="position:absolute;left:4px;bottom:8px;width:28px;height:12px;background:#e6d7a2cc;transform:rotate(14deg)"></span>
      <span style="position:absolute;right:4px;bottom:8px;width:28px;height:12px;background:#e6d7a2cc;transform:rotate(-12deg)"></span>
    </div>`;
  };
  img.onerror = () => {
    host.innerHTML = `<div class="photo-missing">foto saknas</div>`;
  };
  img.src = "assets/madeleine.jpg";
}

function showPin(pin) {
  const card = document.getElementById("pin-card");
  card.classList.add("open");
  card.innerHTML = `
    <h3>${escapeHtml(pin.namn)}</h3>
    <p>${escapeHtml(pin.typ || "")} · ${escapeHtml(pin.sida || "")}</p>
    <p>${escapeHtml(pin.notering || "")}</p>
    ${pin.osakerhet ? `<p>Osäkerhet: ${escapeHtml(pin.osakerhet)}</p>` : ""}
    ${pin.kalla ? `<p>Källa: ${escapeHtml(pin.kalla)}</p>` : ""}
    <button type="button" id="pin-close">Stäng</button>`;
  card.querySelector("#pin-close").onclick = () => card.classList.remove("open");
}

async function fetchJson(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(url);
  return res.json();
}
