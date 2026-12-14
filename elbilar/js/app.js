import { explainMethod, normalizeProfile, scoreCar } from "./score.js";
import { ROWS, bestIds, diffSummary, fitText, fold, label, missingModelMessage, shortLabel, years } from "./format.js";

const state = {
  meta: null,
  cars: [],
  slots: [
    blankSlot(),
    blankSlot(),
  ],
};

function blankSlot() {
  return { carId: null, open: false, query: "", make: null, model: null };
}

function el(tag, attrs, children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs || {})) {
    if (value == null) continue;
    if (key === "class") node.className = value;
    else if (key === "text") node.textContent = value;
    else node.setAttribute(key, value);
  }
  for (const child of children || []) node.append(child);
  return node;
}

function carById(id) {
  return state.cars.find((car) => car.id === id) || null;
}

function makes() {
  return [...new Set(state.cars.map((car) => car.make))].sort((a, b) => a.localeCompare(b, "sv"));
}

function modelsFor(make) {
  return [...new Set(state.cars.filter((car) => car.make === make).map((car) => car.model))]
    .sort((a, b) => a.localeCompare(b, "sv"));
}

function variantsFor(make, model) {
  return state.cars
    .filter((car) => car.make === make && car.model === model)
    .sort((a, b) => a.yearFrom - b.yearFrom || a.variant.localeCompare(b.variant, "sv") || a.id.localeCompare(b.id));
}

function haystack(car) {
  const raw = [car.make, car.model, car.variant, car.name, car.body, car.yearFrom, car.yearTo, car.batteryKwh].join(" ");
  const folded = fold(raw);
  return `${folded} ${folded.replace(/\s+/g, "")}`;
}

function search(query) {
  const q = fold(query).trim();
  if (!q) return [];
  const compact = q.replace(/\s+/g, "");
  return state.cars.filter((car) => {
    const hay = haystack(car);
    return hay.includes(q) || hay.includes(compact);
  }).slice(0, 40);
}

function readProfile() {
  const form = document.getElementById("profile");
  const value = (key) => [...form.querySelectorAll(`[data-key="${key}"] button[aria-pressed="true"]`)].map((btn) => btn.dataset.value);
  const one = (key, fallback) => value(key)[0] || fallback;
  const budget = document.getElementById("budget").value.trim();
  return normalizeProfile({
    household: one("household", "par"),
    role: one("role", "huvud"),
    charging: one("charging", "box"),
    climate: one("climate", "soder"),
    priorities: value("priorities"),
    milPerYear: document.getElementById("mil").value,
    longTrips: document.getElementById("trips").value,
    towKg: document.getElementById("tow").value,
    budgetSek: budget,
  });
}

function writeProfile(profile) {
  const form = document.getElementById("profile");
  for (const group of form.querySelectorAll("[data-key]")) {
    const many = group.dataset.key === "priorities";
    for (const button of group.querySelectorAll("button")) {
      const on = many ? profile.priorities.includes(button.dataset.value) : button.dataset.value === profile[group.dataset.key];
      button.setAttribute("aria-pressed", on ? "true" : "false");
    }
  }
  document.getElementById("mil").value = profile.milPerYear;
  document.getElementById("trips").value = profile.longTrips;
  document.getElementById("tow").value = profile.towKg;
  document.getElementById("budget").value = profile.budgetSek ?? "";
}

function readUrl() {
  const params = new URLSearchParams(location.search);
  const ids = (params.get("b") || "").split(",").map((id) => id.trim()).filter(Boolean).slice(0, 4);
  state.slots = (ids.length ? ids : [null, null]).map((id) => ({ ...blankSlot(), carId: id }));
  if (state.slots.length < 2) state.slots.push(blankSlot());
  const priorities = (params.get("q") || "").split(",").map((item) => item.trim()).filter(Boolean);
  const budget = params.get("p");
  writeProfile(normalizeProfile({
    household: params.get("h") || undefined,
    role: params.get("o") || undefined,
    charging: params.get("l") || undefined,
    climate: params.get("k") || undefined,
    milPerYear: params.has("m") ? params.get("m") : undefined,
    longTrips: params.has("r") ? params.get("r") : undefined,
    towKg: params.has("d") ? params.get("d") : undefined,
    budgetSek: budget || undefined,
    priorities,
  }));
}

function writeUrl() {
  const profile = readProfile();
  const params = new URLSearchParams();
  const ids = state.slots.map((slot) => slot.carId).filter(Boolean);
  if (ids.length) params.set("b", ids.join(","));
  params.set("h", profile.household);
  params.set("o", profile.role);
  params.set("m", String(profile.milPerYear));
  params.set("l", profile.charging);
  params.set("r", String(profile.longTrips));
  params.set("d", String(profile.towKg));
  params.set("k", profile.climate);
  if (profile.budgetSek) params.set("p", String(profile.budgetSek));
  if (profile.priorities.length) params.set("q", profile.priorities.join(","));
  const next = `${location.pathname}?${params.toString()}`;
  history.replaceState(null, "", next);
}

function renderSlots() {
  const root = document.getElementById("slots");
  root.replaceChildren();
  state.slots.forEach((slot, index) => {
    const car = carById(slot.carId);
    const box = el("article", { class: "slot" });
    const head = el("header", {}, [
      el("b", { text: `Bil ${index + 1}` }),
    ]);
    if (state.slots.length > 1) {
      head.append(el("button", { type: "button", class: "small ghost", "data-remove": String(index), text: "Ta bort" }));
    }
    box.append(head);
    if (car) {
      box.append(el("h3", { text: `${car.make} ${car.model}` }));
      box.append(el("p", { text: `${car.variant || "Grundvariant"} · ${years(car)} · ${car.batteryKwh != null ? `${car.batteryKwh} kWh` : "batteri saknas"}` }));
      box.append(el("button", { type: "button", "data-toggle": String(index), text: slot.open ? "Stäng väljaren" : "Byt bil" }));
    } else {
      box.append(el("h3", { text: "Ingen bil vald" }));
      box.append(el("button", { type: "button", class: "primary", "data-toggle": String(index), text: slot.open ? "Stäng väljaren" : "Välj bil" }));
    }
    if (slot.open) box.append(renderPicker(slot, index));
    root.append(box);
  });
  document.getElementById("add-slot").disabled = state.slots.length >= 4;
}

function renderPicker(slot, index) {
  const wrap = el("div", { class: "picker" });
  const input = el("input", {
    type: "search",
    placeholder: "Sök märke, modell eller variant",
    "aria-label": `Sök bil ${index + 1}`,
    value: slot.query,
  });
  input.addEventListener("input", () => {
    state.slots[index].query = input.value;
    state.slots[index].make = null;
    state.slots[index].model = null;
    renderSlots();
    const next = document.querySelector(`#slots article:nth-child(${index + 1}) input`);
    if (next) {
      next.focus();
      const pos = next.value.length;
      next.setSelectionRange(pos, pos);
    }
  });
  wrap.append(input);

  const hits = slot.query.trim() ? search(slot.query) : null;
  wrap.append(el("p", { class: "miss", text: missingModelMessage(slot.query, hits || makes()) }));

  const list = el("div", { class: "choices" });
  if (hits) {
    if (!hits.length) list.append(el("p", { class: "hint", text: "Inga bilar att visa." }));
    for (const car of hits) {
      list.append(choiceButton(label(car), `${car.body || ""} · ${car.drive || ""}`.trim(), () => choose(index, car.id)));
    }
  } else if (!slot.make) {
    for (const make of makes()) {
      const count = state.cars.filter((car) => car.make === make).length;
      list.append(choiceButton(make, `${count} varianter`, () => {
        state.slots[index].make = make;
        renderSlots();
      }));
    }
  } else if (!slot.model) {
    list.append(choiceButton("Tillbaka till märken", "", () => {
      state.slots[index].make = null;
      renderSlots();
    }));
    for (const model of modelsFor(slot.make)) {
      const count = variantsFor(slot.make, model).length;
      list.append(choiceButton(model, `${count} varianter`, () => {
        state.slots[index].model = model;
        renderSlots();
      }));
    }
  } else {
    list.append(choiceButton("Tillbaka till modeller", "", () => {
      state.slots[index].model = null;
      renderSlots();
    }));
    for (const car of variantsFor(slot.make, slot.model)) {
      const bits = [years(car)];
      if (car.batteryKwh != null) bits.push(`${car.batteryKwh} kWh`);
      if (car.wltpKm != null) bits.push(`WLTP ${car.wltpKm} km`);
      list.append(choiceButton(car.variant || "Grundvariant", bits.join(" · "), () => choose(index, car.id)));
    }
  }
  wrap.append(list);
  return wrap;
}

function choiceButton(title, detail, onClick) {
  const button = el("button", { type: "button", class: "choice" });
  button.append(document.createTextNode(title));
  if (detail) button.append(el("small", { text: detail }));
  button.addEventListener("click", onClick);
  return button;
}

function choose(index, id) {
  state.slots[index].carId = id;
  state.slots[index].open = false;
  state.slots[index].query = "";
  renderSlots();
  renderResults();
  writeUrl();
}

function renderResults() {
  const root = document.getElementById("results");
  const selected = state.slots.map((slot) => carById(slot.carId)).filter(Boolean);
  const unknown = state.slots.map((slot) => slot.carId).filter((id) => id && !carById(id));
  root.replaceChildren();
  if (unknown.length) {
    root.append(el("p", { class: "miss", text: "En bil i länken finns inte i databasen och har hoppats över." }));
  }
  if (selected.length < 2) {
    root.append(el("p", { class: "hint", text: "Välj minst två bilar så visas tabellen, skillnaderna och matchpoängen." }));
    renderSources(selected);
    return;
  }
  const profile = readProfile();
  const scored = selected.map((car) => ({ car, result: scoreCar(car, profile) }));

  root.append(el("h3", { text: "Specifikationer" }));
  root.append(el("p", { class: "hint", text: "Grön markering är bästa värdet i raden när det går att säga vad som är bättre. Lika värden markeras inte. «Uppgift saknas» betyder att källan inte anger siffran." }));
  root.append(renderTable(selected));

  root.append(el("h3", { text: "Skillnaderna" }));
  const list = el("ul", { class: "diff" });
  for (const line of diffSummary(selected)) list.append(el("li", { text: line }));
  root.append(list);

  root.append(el("h3", { text: "Passar dig som" }));
  const grid = el("div", { class: "score-grid" });
  for (const item of scored) grid.append(renderScore(item.car, item.result, profile));
  root.append(grid);

  root.append(el("h3", { text: "Så räknas poängen" }));
  const method = el("ul", { class: "diff" });
  for (const line of explainMethod(profile)) method.append(el("li", { text: line }));
  root.append(method);
  renderSources(selected);
}

function renderTable(cars) {
  const wrap = el("div", { class: "table-wrap" });
  const table = el("table", { class: "cmp" });
  const head = el("tr", {}, [el("th", { text: "Uppgift" })]);
  for (const car of cars) head.append(el("th", { text: label(car) }));
  table.append(el("thead", {}, [head]));
  const body = el("tbody");
  for (const row of ROWS) {
    const winners = new Set(bestIds(cars, row));
    const tr = el("tr");
    tr.append(el("th", { text: row.label, scope: "row" }));
    for (const car of cars) {
      const td = el("td", { text: row.text(car) });
      if (winners.has(car.id)) td.classList.add("best");
      tr.append(td);
    }
    body.append(tr);
  }
  table.append(body);
  wrap.append(table);
  return wrap;
}

function renderScore(car, result, profile) {
  const card = el("article", { class: "score-card" });
  card.append(el("h3", { text: shortLabel(car) }));
  card.append(el("p", { class: "hint", text: years(car) }));
  const score = el("strong", {}, [
    document.createTextNode(result.score == null ? "–" : String(result.score)),
    el("span", { text: " / 100" }),
  ]);
  card.append(score);
  card.append(el("p", { class: "fit", text: fitText(car, profile, result) }));
  const ul = el("ul", { class: "criteria" });
  for (const item of result.criteria) {
    const li = el("li");
    li.append(el("div", {}, [
      el("b", { text: `${item.label}: ${item.score} av 10` }),
      document.createTextNode(" "),
      el("span", { class: "weight", text: `vikt ${item.weight} %` }),
    ]));
    li.append(el("div", { text: item.reason }));
    ul.append(li);
  }
  card.append(ul);
  if (result.notes.length) {
    const notes = el("div", { class: "notes" });
    for (const note of result.notes) notes.append(el("p", { text: note }));
    card.append(notes);
  }
  if (car.heatPumpNote) card.append(el("p", { class: "notes", text: car.heatPumpNote }));
  if (car.isofixNote) card.append(el("p", { class: "notes", text: car.isofixNote }));
  return card;
}

function renderSources(cars) {
  const meta = document.getElementById("kalla-meta");
  meta.textContent = state.meta?.note || "";
  const list = document.getElementById("kalla-bilar");
  list.replaceChildren();
  for (const car of cars) {
    const li = el("li");
    li.append(document.createTextNode(`${label(car)}: `));
    const link = el("a", { href: car.sourceUrl, text: car.sourceUrl });
    link.target = "_blank";
    link.rel = "noreferrer";
    li.append(link);
    const note = car.sources?.[0]?.note;
    if (note) li.append(document.createTextNode(` ${note}`));
    list.append(li);
  }
}

function setTheme(theme) {
  document.documentElement.dataset.theme = theme;
  localStorage.setItem("elbilar-theme", theme);
  document.getElementById("theme").textContent = theme === "dark" ? "Ljust läge" : "Mörkt läge";
  document.querySelector('meta[name="theme-color"]').setAttribute("content", theme === "dark" ? "#070708" : "#f4f2ee");
}

function bind() {
  document.getElementById("slots").addEventListener("click", (event) => {
    const toggle = event.target.closest("[data-toggle]");
    const remove = event.target.closest("[data-remove]");
    if (toggle) {
      const index = Number(toggle.dataset.toggle);
      state.slots[index].open = !state.slots[index].open;
      renderSlots();
      if (state.slots[index].open) {
        const input = document.querySelector(`#slots article:nth-child(${index + 1}) input`);
        if (input) input.focus();
      }
    }
    if (remove) {
      state.slots.splice(Number(remove.dataset.remove), 1);
      if (!state.slots.length) state.slots.push(blankSlot());
      renderSlots();
      renderResults();
      writeUrl();
    }
  });
  document.getElementById("add-slot").addEventListener("click", () => {
    if (state.slots.length >= 4) return;
    const slot = blankSlot();
    slot.open = true;
    state.slots.push(slot);
    renderSlots();
    writeUrl();
  });
  document.getElementById("profile").addEventListener("click", (event) => {
    const button = event.target.closest("button");
    if (!button) return;
    const group = button.closest("[data-key]");
    if (!group) return;
    if (group.dataset.key === "priorities") {
      const on = button.getAttribute("aria-pressed") === "true";
      button.setAttribute("aria-pressed", on ? "false" : "true");
    } else {
      for (const peer of group.querySelectorAll("button")) peer.setAttribute("aria-pressed", "false");
      button.setAttribute("aria-pressed", "true");
    }
    renderResults();
    writeUrl();
  });
  for (const id of ["mil", "trips", "tow", "budget"]) {
    document.getElementById(id).addEventListener("input", () => {
      renderResults();
      writeUrl();
    });
  }
  document.getElementById("theme").addEventListener("click", () => {
    setTheme(document.documentElement.dataset.theme === "dark" ? "light" : "dark");
  });
  document.getElementById("share").addEventListener("click", async () => {
    writeUrl();
    const button = document.getElementById("share");
    try {
      await navigator.clipboard.writeText(location.href);
      button.textContent = "Länken är kopierad";
    } catch (error) {
      button.textContent = "Kopiera från adressfältet";
    }
    setTimeout(() => { button.textContent = "Kopiera länk"; }, 1800);
  });
}

async function main() {
  bind();
  setTheme(document.documentElement.dataset.theme || "dark");
  const response = await fetch("data/cars.json");
  const data = await response.json();
  state.meta = data;
  state.cars = data.cars;
  readUrl();
  renderSlots();
  renderResults();
}

main().catch((error) => {
  document.getElementById("results").append(el("p", { class: "miss", text: "Databasen gick inte att läsa. Öppna sidan via webbservern." }));
  console.error(error);
});
