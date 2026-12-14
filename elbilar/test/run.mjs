import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { explainMethod, normalizeProfile, rangeUsed, scoreCar } from "../js/score.js";
import { diffSummary, missingModelMessage } from "../js/format.js";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const data = JSON.parse(readFileSync(join(root, "data/cars.json"), "utf8"));
let failed = 0;

function check(cond, msg) {
  if (!cond) {
    failed++;
    console.error("FAIL", msg);
  }
}

const REQUIRED = [
  "id", "make", "model", "variant", "name", "yearFrom", "yearTo", "onSale2026",
  "body", "seats", "seatsMax", "wltpKm", "wltpKmTeh", "consumptionKwh100",
  "batteryKwh", "batteryEstimated", "dcKw", "dc10to80Min", "acKw", "drive",
  "powerKw", "powerPs", "zeroTo100", "bootL", "frunkL", "towKg", "lengthMm",
  "heightMm", "clearanceMm", "heatPump", "carplay", "androidAuto", "isofix",
  "ncapStars", "ncapYear", "batteryWarrantyYears", "batteryWarrantyKm",
  "priceSekMin", "priceSekMax", "realRangeKm", "realRangeColdKm", "sources",
];

check(Array.isArray(data.cars), "cars array");
check(data.cars.length >= 40, "at least 40 cars, got " + data.cars.length);
check(data.retrieved === "2026-12-14", "retrieved date");

const ids = new Set();
for (const car of data.cars) {
  const where = car.id || car.name;
  for (const key of REQUIRED) check(Object.prototype.hasOwnProperty.call(car, key), where + " missing " + key);
  check(car.id && !ids.has(car.id), "duplicate " + car.id);
  ids.add(car.id);
  check(car.yearFrom >= 2010 && car.yearFrom <= 2026, where + " yearFrom " + car.yearFrom);
  check(car.yearTo == null || (car.yearTo >= car.yearFrom && car.yearTo <= 2026 && car.yearTo >= 2018), where + " yearTo");
  check(car.yearTo == null || car.yearTo >= 2018, where + " overlaps 2018");
  check(["std", "option", "no", null].includes(car.heatPump), where + " heat " + car.heatPump);
  check(["FWD", "RWD", "AWD", null].includes(car.drive), where + " drive");
  check([null, "yes", "no"].includes(car.carplay), where + " carplay");
  check([null, "yes", "no"].includes(car.androidAuto), where + " android");
  check(typeof car.body === "string" && car.body.length > 0, where + " body");
  check(Array.isArray(car.sources) && car.sources.length > 0 && String(car.sources[0].url).startsWith("https://"), where + " source");
  const ranges = [
    ["wltpKm", car.wltpKm, 80, 950],
    ["wltpKmTeh", car.wltpKmTeh, 80, 950],
    ["batteryKwh", car.batteryKwh, 10, 150],
    ["consumptionKwh100", car.consumptionKwh100, 8, 40],
    ["dcKw", car.dcKw, 10, 500],
    ["dc10to80Min", car.dc10to80Min, 5, 120],
    ["acKw", car.acKw, 1.4, 43],
    ["powerKw", car.powerKw, 15, 900],
    ["powerPs", car.powerPs, 20, 1200],
    ["zeroTo100", car.zeroTo100, 1.5, 30],
    ["bootL", car.bootL, 40, 6000],
    ["frunkL", car.frunkL, 0, 800],
    ["towKg", car.towKg, 0, 4000],
    ["lengthMm", car.lengthMm, 2400, 6000],
    ["heightMm", car.heightMm, 1100, 2300],
    ["clearanceMm", car.clearanceMm, 80, 400],
    ["seats", car.seats, 2, 9],
    ["seatsMax", car.seatsMax, 2, 9],
    ["isofix", car.isofix, 0, 6],
    ["ncapStars", car.ncapStars, 0, 5],
    ["ncapYear", car.ncapYear, 2011, 2026],
    ["batteryWarrantyYears", car.batteryWarrantyYears, 2, 15],
    ["batteryWarrantyKm", car.batteryWarrantyKm, 20000, 2000000],
    ["realRangeKm", car.realRangeKm, 50, 900],
    ["realRangeColdKm", car.realRangeColdKm, 40, 800],
    ["priceSekMin", car.priceSekMin, 50000, 5000000],
  ];
  for (const [name, value, min, max] of ranges) {
    if (value == null) continue;
    check(typeof value === "number" && value >= min && value <= max, `${where} ${name}=${value} outside ${min}-${max}`);
  }
}

const m3 = data.cars.find((car) => car.id === "evdb-1138");
const born = data.cars.find((car) => car.id === "evdb-1516");
check(m3 && m3.heatPump === "no" && m3.wltpKm === 560 && m3.yearFrom <= 2020 && m3.yearTo >= 2020, "Model 3 LR AWD 2020");
check(born && born.batteryKwh === 58 && born.wltpKm === 427 && born.yearFrom <= 2022 && born.yearTo >= 2022 && born.drive === "RWD", "Cupra Born 58 kWh 2022");

const profile = normalizeProfile({
  household: "smabarn",
  role: "andra",
  milPerYear: 1200,
  charging: "box",
  longTrips: 4,
  towKg: 0,
  climate: "soder",
  priorities: ["plats"],
});
const a = scoreCar(m3, profile);
const b = scoreCar(born, profile);
check(a.score >= 0 && a.score <= 100 && b.score >= 0 && b.score <= 100, "scores in range");
check(a.criteria.reduce((sum, item) => sum + item.weight, 0) === 100, "weights sum 100");
check(a.criteria.every((item) => item.reason && item.score >= 0 && item.score <= 10), "reasons present");
check(a.criteria.some((item) => item.id === "plats"), "space is scored");
check(!a.criteria.some((item) => item.id === "pris"), "price omitted without sek price");
check(rangeUsed(m3, profile).kind !== "schablon", "real range used when present");

const heavy = scoreCar(born, { ...profile, towKg: 1200 });
const heavyM3 = scoreCar(m3, { ...profile, towKg: 1200 });
const dragBorn = heavy.criteria.find((item) => item.id === "drag");
const dragM3 = heavyM3.criteria.find((item) => item.id === "drag");
check(dragBorn.score < dragM3.score, "towing need lowers the car that cannot tow");

const plain = scoreCar(m3, { ...profile, priorities: [] });
const ranged = scoreCar(m3, { ...profile, priorities: ["rackvidd"] });
const wPlain = plain.criteria.find((item) => item.id === "rackvidd").weight;
const wRange = ranged.criteria.find((item) => item.id === "rackvidd").weight;
check(wRange > wPlain, "range priority increases range weight");

const north = scoreCar(m3, { ...profile, climate: "norr" });
const south = scoreCar(m3, { ...profile, climate: "soder" });
check(north.criteria.find((item) => item.id === "vinter").score < south.criteria.find((item) => item.id === "vinter").score, "no heat pump scores lower in the north");

const priced = scoreCar({ ...m3, priceSekMin: 500000 }, { ...profile, budgetSek: 300000 });
check(priced.criteria.some((item) => item.id === "pris" && item.score < 5), "over budget lowers price score");

const lines = diffSummary([m3, born]);
check(lines.some((line) => line.includes("560") && line.includes("427")), "diff mentions both WLTP figures");
check(missingModelMessage("cyberturbo", []).includes("finns inte"), "missing model message");
check(missingModelMessage("", ["x"]).includes("inbyggda databasen"), "default missing line");
check(explainMethod(profile).some((line) => line.toLowerCase().includes("schablon")), "method mentions the fallback");

const withBudgetNote = scoreCar(m3, { ...profile, budgetSek: 400000, priorities: ["pris"] });
check(withBudgetNote.notes.some((note) => note.toLowerCase().includes("nypris")), "missing price is explained");

if (failed) {
  console.error(failed + " failed");
  process.exit(1);
}
console.log("ok", data.cars.length, "cars");
