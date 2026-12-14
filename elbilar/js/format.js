// Texter och tabellrader. Allt är mallar över siffrorna, ingen fri gissning.

export function sv(n, digits = 0) {
  if (n == null || Number.isNaN(Number(n))) return null;
  return new Intl.NumberFormat("sv-SE", {
    maximumFractionDigits: digits,
    minimumFractionDigits: digits,
  }).format(Number(n));
}

export function years(car) {
  if (car.yearTo == null) return `${car.yearFrom}–`;
  if (car.yearTo === car.yearFrom) return String(car.yearFrom);
  return `${car.yearFrom}–${car.yearTo}`;
}

export function label(car) {
  const variant = car.variant ? ` ${car.variant}` : "";
  return `${car.make} ${car.model}${variant} (${years(car)})`;
}

export function shortLabel(car) {
  const variant = car.variant ? ` ${car.variant}` : "";
  return `${car.model}${variant}`;
}

const DRIVE = { FWD: "fram", RWD: "bak", AWD: "fyrhjulsdrift" };

export function driveLabel(car) {
  return DRIVE[car.drive] || null;
}

export function heatLabel(car) {
  if (car.heatPump === "std") return "standard";
  if (car.heatPump === "option") return "tillval";
  if (car.heatPump === "no") return "nej";
  return null;
}

function saknas() {
  return "uppgift saknas";
}

function span(low, high, unit, digits = 0) {
  if (low == null && high == null) return saknas();
  if (low == null) return `${sv(high, digits)} ${unit}`;
  if (high == null || high === low) return `${sv(low, digits)} ${unit}`;
  const a = Math.min(low, high);
  const b = Math.max(low, high);
  return `${sv(a, digits)}–${sv(b, digits)} ${unit}`;
}

export const ROWS = [
  { id: "body", label: "Kaross", better: "none", text: (c) => c.body || saknas() },
  { id: "years", label: "Till salu", better: "none", text: (c) => (c.onSale2026 ? `${years(c)} (ny 2026)` : years(c)) },
  { id: "seats", label: "Sittplatser", better: "high", value: (c) => c.seats, text: (c) => {
    if (c.seats == null) return saknas();
    if (c.seatsMax != null && c.seatsMax > c.seats) return `${sv(c.seats)}, upp till ${sv(c.seatsMax)}`;
    return sv(c.seats);
  } },
  { id: "wltp", label: "WLTP", better: "high", value: (c) => c.wltpKm, text: (c) => c.wltpKm == null ? saknas() : span(c.wltpKmTeh, c.wltpKm, "km") },
  { id: "real", label: "Verklig räckvidd", better: "high", value: (c) => c.realRangeKm, text: (c) => c.realRangeKm == null ? saknas() : `${sv(c.realRangeKm)} km` },
  { id: "cold", label: "Kyla −10 °C", better: "high", value: (c) => c.realRangeColdKm, text: (c) => c.realRangeColdKm == null ? saknas() : `${sv(c.realRangeColdKm)} km` },
  { id: "battery", label: "Batteri, användbart", better: "high", value: (c) => c.batteryKwh, text: (c) => {
    if (c.batteryKwh == null) return saknas();
    const star = c.batteryEstimated ? "*" : "";
    return `${sv(c.batteryKwh, 1)} kWh${star}`;
  } },
  { id: "use", label: "Förbrukning WLTP", better: "low", value: (c) => c.consumptionKwh100, text: (c) => c.consumptionKwh100 == null ? saknas() : span(c.consumptionKwh100Teh, c.consumptionKwh100, "kWh/100 km", 1) },
  { id: "dc", label: "Max DC", better: "high", value: (c) => c.dcKw, text: (c) => c.dcKw == null ? saknas() : `${sv(c.dcKw)} kW` },
  { id: "t1080", label: "10–80 %", better: "low", value: (c) => c.dc10to80Min, text: (c) => c.dc10to80Min == null ? saknas() : `${sv(c.dc10to80Min)} min` },
  { id: "ac", label: "AC", better: "high", value: (c) => c.acKw, text: (c) => c.acKw == null ? saknas() : `${sv(c.acKw, 1)} kW` },
  { id: "drive", label: "Drivning", better: "none", text: (c) => driveLabel(c) || saknas() },
  { id: "power", label: "Effekt", better: "high", value: (c) => c.powerPs ?? c.powerKw, text: (c) => {
    if (c.powerPs == null && c.powerKw == null) return saknas();
    if (c.powerPs != null && c.powerKw != null) return `${sv(c.powerPs)} hk (${sv(c.powerKw, c.powerKw % 1 ? 1 : 0)} kW)`;
    if (c.powerPs != null) return `${sv(c.powerPs)} hk`;
    return `${sv(c.powerKw, 1)} kW`;
  } },
  { id: "zero", label: "0–100 km/h", better: "low", value: (c) => c.zeroTo100, text: (c) => c.zeroTo100 == null ? saknas() : `${sv(c.zeroTo100, 1)} s` },
  { id: "boot", label: "Bagage", better: "high", value: (c) => c.bootL, text: (c) => c.bootL == null ? saknas() : `${sv(c.bootL)} l` },
  { id: "frunk", label: "Frunk", better: "high", value: (c) => c.frunkL, text: (c) => c.frunkL == null ? saknas() : `${sv(c.frunkL)} l` },
  { id: "tow", label: "Dragvikt, bromsad", better: "high", value: (c) => c.towKg, text: (c) => c.towKg == null ? saknas() : `${sv(c.towKg)} kg` },
  { id: "length", label: "Längd", better: "none", text: (c) => c.lengthMm == null ? saknas() : `${sv(c.lengthMm)} mm` },
  { id: "height", label: "Höjd", better: "none", text: (c) => c.heightMm == null ? saknas() : `${sv(c.heightMm)} mm` },
  { id: "clear", label: "Markfrigång", better: "none", text: (c) => c.clearanceMm == null ? saknas() : `${sv(c.clearanceMm)} mm` },
  { id: "heat", label: "Värmepump", better: "high", value: (c) => c.heatPump === "std" ? 3 : c.heatPump === "option" ? 2 : c.heatPump === "no" ? 1 : null, text: (c) => heatLabel(c) || saknas() },
  { id: "carplay", label: "CarPlay", better: "high", value: (c) => c.carplay === "yes" ? 2 : c.carplay === "no" ? 1 : null, text: (c) => c.carplay === "yes" ? "ja" : c.carplay === "no" ? "nej" : saknas() },
  { id: "android", label: "Android Auto", better: "high", value: (c) => c.androidAuto === "yes" ? 2 : c.androidAuto === "no" ? 1 : null, text: (c) => c.androidAuto === "yes" ? "ja" : c.androidAuto === "no" ? "nej" : saknas() },
  { id: "isofix", label: "ISOFIX", better: "high", value: (c) => c.isofix, text: (c) => c.isofix == null ? saknas() : `${sv(c.isofix)} platser` },
  { id: "ncap", label: "Euro NCAP", better: "high", value: (c) => c.ncapStars, text: (c) => {
    if (c.ncapStars == null) return saknas();
    const stars = sv(c.ncapStars, c.ncapStars % 1 ? 1 : 0);
    return c.ncapYear ? `${stars} stjärnor, ${c.ncapYear}` : `${stars} stjärnor`;
  } },
  { id: "warranty", label: "Batterigaranti", better: "high", value: (c) => c.batteryWarrantyYears == null ? null : c.batteryWarrantyYears * 1000000 + (c.batteryWarrantyKm || 0), text: (c) => {
    if (c.batteryWarrantyYears == null && c.batteryWarrantyKm == null) return saknas();
    const bits = [];
    if (c.batteryWarrantyYears != null) bits.push(`${sv(c.batteryWarrantyYears)} år`);
    if (c.batteryWarrantyKm != null) bits.push(`${sv(c.batteryWarrantyKm)} km`);
    return bits.join(" / ");
  } },
  { id: "price", label: "Nypris 2026", better: "low", value: (c) => c.priceSekMin, text: (c) => {
    if (c.priceSekMin == null) return saknas();
    if (c.priceSekMax != null && c.priceSekMax !== c.priceSekMin) return `${sv(c.priceSekMin)}–${sv(c.priceSekMax)} kr`;
    return `${sv(c.priceSekMin)} kr`;
  } },
];

export function bestIds(cars, row) {
  if (!row.value || row.better === "none") return [];
  const vals = cars.map((car) => row.value(car));
  const nums = vals.filter((v) => v != null && !Number.isNaN(v));
  if (nums.length < 2) return [];
  const target = row.better === "high" ? Math.max(...nums) : Math.min(...nums);
  if (nums.every((n) => n === target)) return [];
  return cars.filter((car, i) => vals[i] === target).map((car) => car.id);
}

function gapLine(cars, pick, unit, digits, better, intro) {
  const known = cars.filter((car) => pick(car) != null);
  if (known.length < 2) return null;
  const values = known.map(pick);
  const hi = Math.max(...values);
  const lo = Math.min(...values);
  if (hi === lo) return null;
  const best = known.find((car) => pick(car) === (better === "low" ? lo : hi));
  const worst = known.find((car) => pick(car) === (better === "low" ? hi : lo));
  const diff = Math.abs(hi - lo);
  return `${intro} ${shortLabel(best)} har ${sv(pick(best), digits)} ${unit}, ${shortLabel(worst)} har ${sv(pick(worst), digits)} ${unit}. Skillnaden är ${sv(diff, digits)} ${unit}.`;
}

export function diffSummary(cars) {
  if (cars.length < 2) return [];
  const lines = [];
  const heats = new Set(cars.map((car) => heatLabel(car) || "uppgift saknas"));
  if (heats.size > 1) {
    lines.push(`Värmepump: ${cars.map((car) => `${shortLabel(car)} ${heatLabel(car) || "uppgift saknas"}${car.heatPumpNote ? ". " + car.heatPumpNote : ""}`).join(". ")}.`);
  }
  const drives = new Set(cars.map((car) => car.drive).filter(Boolean));
  if (drives.size > 1) {
    lines.push(`Drivning: ${cars.map((car) => `${shortLabel(car)} ${driveLabel(car) || "uppgift saknas"}`).join(", ")}.`);
  }
  const wltpBits = cars.filter((car) => car.wltpKm != null);
  if (wltpBits.length >= 2) {
    const best = wltpBits.reduce((a, b) => (a.wltpKm >= b.wltpKm ? a : b));
    const worst = wltpBits.reduce((a, b) => (a.wltpKm <= b.wltpKm ? a : b));
    if (best.wltpKm !== worst.wltpKm) {
      const spanOf = (car) => (car.wltpKmTeh != null && car.wltpKmTeh !== car.wltpKm
        ? `, spann ${sv(Math.min(car.wltpKm, car.wltpKmTeh))}–${sv(car.wltpKm)} km`
        : "");
      lines.push(`WLTP jämförs på den högre siffran, lättaste testvikten. ${shortLabel(best)} har ${sv(best.wltpKm)} km${spanOf(best)}. ${shortLabel(worst)} har ${sv(worst.wltpKm)} km${spanOf(worst)}.`);
    }
  }
  const cold = gapLine(cars, (c) => c.realRangeColdKm, "km", 0, "high", "EV Databases uppskattning i kyla, −10 °C.");
  if (cold) lines.push(cold);
  const use = gapLine(cars, (c) => c.consumptionKwh100, "kWh/100 km", 1, "low", "WLTP-förbrukning, inklusive laddförluster.");
  if (use) lines.push(use);
  const boot = gapLine(cars, (c) => c.bootL, "liter", 0, "high", "Bagage med sätena uppe.");
  if (boot) lines.push(boot);
  const dc = gapLine(cars, (c) => c.dcKw, "kW", 0, "high", "Högsta DC-effekt.");
  if (dc) lines.push(dc);
  const charge = gapLine(cars, (c) => c.dc10to80Min, "minuter", 0, "low", "Tid 10–80 % hos källan.");
  if (charge) lines.push(charge);
  const zero = gapLine(cars, (c) => c.zeroTo100, "sekunder", 1, "low", "Acceleration 0–100.");
  if (zero) lines.push(zero);
  const tow = gapLine(cars, (c) => c.towKg, "kg", 0, "high", "Bromsad dragvikt.");
  if (tow) lines.push(tow);

  if (!lines.length) lines.push("Specifikationerna ligger nära varandra i de fält där båda har uppgifter.");
  return lines.slice(0, 10);
}

const WHO = {
  ensam: "ett ensamhushåll",
  par: "ett par",
  smabarn: "en småbarnsfamilj",
  tonaringar: "en familj med tonåringar",
  hund: "ett hushåll med hund",
};

export function fitText(car, profile, result) {
  const role = profile.role === "andra" ? "andrabil" : "huvudbil";
  const charge = profile.charging === "box" ? "med egen laddbox" : profile.charging === "shared" ? "med gemensam laddning" : "utan laddning hemma";
  const climate = profile.climate === "norr" ? "i kallare klimat" : "i mildare klimat";
  const strong = result.criteria.filter((item) => item.score >= 8 && item.fitHigh).slice(0, 2).map((item) => item.fitHigh);
  const weak = result.criteria.filter((item) => item.score <= 4 && item.fitLow).slice(0, 2).map((item) => item.fitLow);
  let text = `${label(car)} passar dig som ${role} för ${WHO[profile.household] || "hushållet"}, ${charge}, ${climate}.`;
  if (strong.length) text += ` Det som talar för bilen: ${strong.join(" ")}`;
  if (weak.length) text += ` Det som talar emot: ${weak.join(" ")}`;
  if (result.score == null) text += " Det finns för lite underlag för en poäng.";
  else text += ` Matchningen är ${result.score} av 100, med vikterna under.`;
  return text;
}

export function missingModelMessage(query, hits) {
  const q = (query || "").trim();
  if (q && hits.length === 0) {
    return `Ingen träff på "${q}". Den modellen finns inte i databasen. Vi lägger inte till bilar utan källa.`;
  }
  return "Hittar du inte bilen finns den inte med. Listan är bara den inbyggda databasen.";
}

export function fold(value) {
  return String(value || "")
    .toLowerCase()
    .replaceAll("š", "s")
    .replaceAll("ë", "e")
    .replaceAll("é", "e")
    .replaceAll("ü", "u")
    .replaceAll("á", "a")
    .replaceAll("ö", "o")
    .replaceAll("ä", "a")
    .replaceAll("å", "a");
}
