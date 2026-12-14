// Öppen poängsättning. Ingen dold modell: samma regler visas i gränssnittet.
// Schablonerna används bara när källan saknar verklig räckvidd, och bara i poängen.

export const SCHABLON_WLTP = { norr: 0.7, soder: 0.8 };

const HOUSEHOLDS = new Set(["ensam", "par", "smabarn", "tonaringar", "hund"]);
const PRIORITIES = new Set(["rackvidd", "pris", "plats", "komfort", "prestanda", "teknik", "andrahand"]);

const SPACE = {
  ensam: { seats: 2, boot: 250, isofix: 0 },
  par: { seats: 4, boot: 360, isofix: 0 },
  smabarn: { seats: 5, boot: 420, isofix: 2 },
  tonaringar: { seats: 5, boot: 480, isofix: 1 },
  hund: { seats: 4, boot: 500, isofix: 0 },
};

function num(value, fallback) {
  if (value == null || value === "") return fallback;
  const n = typeof value === "number" ? value : Number(String(value).replace(",", "."));
  return Number.isFinite(n) ? n : fallback;
}

function clamp(n, min, max) {
  return Math.min(max, Math.max(min, n));
}

function avg(list) {
  return list.reduce((sum, n) => sum + n, 0) / list.length;
}

function sv(n, digits = 0) {
  if (n == null || Number.isNaN(n)) return "–";
  return new Intl.NumberFormat("sv-SE", {
    maximumFractionDigits: digits,
    minimumFractionDigits: digits,
  }).format(n);
}

export function normalizeProfile(input = {}) {
  const household = HOUSEHOLDS.has(input.household) ? input.household : "par";
  const charging = ["box", "shared", "none"].includes(input.charging) ? input.charging : "box";
  const climate = input.climate === "norr" ? "norr" : "soder";
  const role = input.role === "andra" ? "andra" : "huvud";
  const priorities = [];
  for (const item of input.priorities || []) {
    if (PRIORITIES.has(item) && !priorities.includes(item)) priorities.push(item);
  }
  let budget = input.budgetSek == null || input.budgetSek === "" ? null : num(input.budgetSek, null);
  if (budget != null && budget <= 0) budget = null;
  return {
    household,
    charging,
    climate,
    role,
    milPerYear: clamp(Math.round(num(input.milPerYear, 1500)), 0, 20000),
    longTrips: clamp(Math.round(num(input.longTrips, 4)), 0, 80),
    towKg: clamp(Math.round(num(input.towKg, 0)), 0, 4000),
    budgetSek: budget == null ? null : Math.round(budget),
    priorities,
  };
}

export function rangeTargetKm(profile) {
  const daily = (profile.milPerYear * 10) / 220;
  const homeFactor = profile.charging === "box" ? 2.2 : profile.charging === "shared" ? 3.2 : 4.2;
  let target = Math.max(120, daily * homeFactor);
  if (profile.longTrips >= 1) target = Math.max(target, profile.role === "andra" ? 220 : 300);
  if (profile.longTrips >= 6) target = Math.max(target, profile.role === "andra" ? 280 : 380);
  if (profile.climate === "norr") target *= 1.05;
  if (profile.role === "andra") target *= 0.85;
  return Math.round(target);
}

// Räckvidd som poängen använder. kind är "kall", "evdb" eller "schablon".
export function rangeUsed(car, profile) {
  if (profile.climate === "norr" && car.realRangeColdKm != null) {
    return { km: car.realRangeColdKm, kind: "kall" };
  }
  if (profile.climate === "soder" && car.realRangeKm != null) {
    return { km: car.realRangeKm, kind: "evdb" };
  }
  if (profile.climate === "norr" && car.realRangeKm != null && car.realRangeColdKm == null) {
    return { km: car.realRangeKm, kind: "evdb" };
  }
  if (car.wltpKm != null) {
    const factor = SCHABLON_WLTP[profile.climate];
    return { km: Math.round(car.wltpKm * factor), kind: "schablon", factor };
  }
  return { km: null, kind: "saknas" };
}

function rangeCriterion(car, profile) {
  const target = rangeTargetKm(profile);
  const used = rangeUsed(car, profile);
  if (used.km == null) return null;
  const ratio = used.km / target;
  const score = clamp((ratio / 1.15) * 10, 0, 10);
  const need = `Behovet i räkningen är cirka ${sv(target)} km (${sv(profile.milPerYear)} mil/år, ${profile.role === "andra" ? "andrabil" : "huvudbil"}, ${profile.longTrips} långresor).`;
  let reason;
  if (used.kind === "kall") {
    reason = `${need} EV Database anger ${sv(used.km)} km kombinerat vid −10 °C med värme. Det är deras uppskattning, inte ett vintertest av just den här bilen.`;
  } else if (used.kind === "evdb") {
    reason = `${need} EV Database anger ${sv(used.km)} km verklig räckvidd i blandad körning. Siffran är deras uppskattning. Kallväderssiffran saknas, så den används inte.`;
  } else {
    const pct = Math.round(used.factor * 100);
    reason = `${need} Verklig räckvidd saknas hos källan. Poängen använder därför ${pct} % av WLTP, ${sv(used.km)} km av ${sv(car.wltpKm)} km, som schablon för ${profile.climate === "norr" ? "norr" : "söder"}. Det är ingen mätning på den här bilen.`;
  }
  const fitHigh = "Räckvidden täcker behovet i räkningen.";
  const fitLow = "Räckvidden räcker knappt till det behov räkningen landar på.";
  return { id: "rackvidd", label: "Räckvidd", score, reason, fitHigh, fitLow };
}

function chargeCriterion(car, profile) {
  const scores = [];
  const bits = [];
  if (profile.charging === "none") {
    bits.push("Utan laddning hemma väger snabbladdning tyngre.");
  } else if (car.acKw == null) {
    bits.push("AC-laddeffekt saknas och ingår inte.");
  } else if (profile.charging === "box") {
    const score = car.acKw >= 11 ? 10 : car.acKw >= 7.4 ? 8 : car.acKw >= 3.6 ? 6 : 4;
    scores.push(score);
    bits.push(`AC ${sv(car.acKw, 1)} kW mot en egen laddbox.`);
  } else {
    const score = car.acKw >= 7.4 ? 8 : car.acKw >= 3.6 ? 7 : 5;
    scores.push(score);
    bits.push(`AC ${sv(car.acKw, 1)} kW. Gemensam laddning är ofta trögare än en egen box.`);
  }
  const dcMatters = profile.charging === "none" || profile.longTrips >= 2 || profile.role === "huvud";
  if (dcMatters) {
    if (car.dcKw == null) {
      bits.push("Maximal DC-effekt saknas och ingår inte.");
    } else {
      const score = car.dcKw >= 200 ? 10 : car.dcKw >= 150 ? 9 : car.dcKw >= 100 ? 7.5 : car.dcKw >= 70 ? 6 : car.dcKw > 0 ? 4 : 1;
      scores.push(score);
      bits.push(`DC upp till ${sv(car.dcKw)} kW.`);
    }
    if (car.dc10to80Min == null) {
      bits.push("Tid för 10–80 % saknas och ingår inte.");
    } else {
      const t = car.dc10to80Min;
      const score = t <= 20 ? 10 : t <= 28 ? 8.5 : t <= 35 ? 7 : t <= 45 ? 5 : 3;
      scores.push(score);
      bits.push(`10–80 % tar ${sv(t)} minuter hos källan, vid en tillräckligt stark stolpe.`);
    }
  }
  if (!scores.length) return null;
  return {
    id: "laddning",
    label: "Laddning",
    score: avg(scores),
    reason: bits.join(" "),
    fitHigh: "Laddningen passar hur bilen skulle användas.",
    fitLow: "Laddningen är en svag punkt för det här upplägget.",
  };
}

function spaceCriterion(car, profile) {
  const need = SPACE[profile.household];
  const scores = [];
  const bits = [];
  if (car.seats == null) {
    bits.push("Antal sittplatser saknas.");
  } else {
    let score = car.seats >= need.seats ? 10 : clamp((car.seats / need.seats) * 8, 0, 8);
    if (profile.household === "tonaringar" && car.seats >= 7) score = 10;
    scores.push(score);
    bits.push(`${sv(car.seats)} sittplatser. Räkningen siktar på minst ${sv(need.seats)}.`);
    if (profile.household === "tonaringar" && car.seats >= 7) bits.push("Sju platser ger full pott för tonåringar.");
  }
  if (car.bootL == null) {
    bits.push("Bagagevolym saknas.");
  } else {
    const score = car.bootL >= need.boot ? 10 : clamp((car.bootL / need.boot) * 10, 0, 10);
    scores.push(score);
    bits.push(`${sv(car.bootL)} liter bagage mot ungefär ${sv(need.boot)} liter i den här situationen.`);
  }
  if (need.isofix > 0) {
    if (car.isofix == null) {
      bits.push(car.isofixNote || "Antal ISOFIX-platser saknas, så det ingår inte i poängen.");
    } else {
      const score = car.isofix >= need.isofix ? 10 : car.isofix === 1 ? 6 : 2;
      scores.push(score);
      bits.push(`ISOFIX på ${sv(car.isofix)} platser. Räkningen vill ha minst ${sv(need.isofix)}.`);
    }
  }
  if (profile.household === "hund" && car.heightMm != null) {
    const score = car.heightMm >= 1600 ? 10 : car.heightMm >= 1500 ? 7 : 5;
    scores.push(score);
    bits.push(`Höjd ${sv(car.heightMm)} mm. En högre bil är lättare att lasta en hund i. Det är en grov tolkning av höjden, inte ett lasttest.`);
  }
  if (!scores.length) return null;
  return {
    id: "plats",
    label: "Plats",
    score: avg(scores),
    reason: bits.join(" "),
    fitHigh: "Utrymmet räcker till hushållet i räkningen.",
    fitLow: "Utrymmet är knappt för hushållet i räkningen.",
  };
}

function towCriterion(car, profile) {
  if (profile.towKg <= 0) {
    return {
      id: "drag",
      label: "Drag",
      score: 8,
      reason: "Inget dragbehov är angivet, så dragvikten påverkar lite och ingen bil straffas för låg dragvikt.",
      fitHigh: "Dragbehovet är noll.",
      fitLow: "",
    };
  }
  if (car.towKg == null) {
    return {
      id: "drag",
      label: "Drag",
      score: 4,
      reason: `Behovet är ${sv(profile.towKg)} kg, men bromsad dragvikt saknas i källan. Poängen sätts under mitten i stället för att gissa.`,
      fitHigh: "",
      fitLow: "Dragvikten är okänd.",
    };
  }
  if (car.towKg >= profile.towKg) {
    return {
      id: "drag",
      label: "Drag",
      score: 10,
      reason: `Får dra ${sv(car.towKg)} kg. Behovet är ${sv(profile.towKg)} kg.`,
      fitHigh: "Dragvikten täcker behovet.",
      fitLow: "",
    };
  }
  if (car.towKg >= profile.towKg * 0.8) {
    return {
      id: "drag",
      label: "Drag",
      score: 5,
      reason: `Får dra ${sv(car.towKg)} kg, strax under behovet ${sv(profile.towKg)} kg.`,
      fitHigh: "",
      fitLow: "Dragvikten ligger strax under behovet.",
    };
  }
  return {
    id: "drag",
    label: "Drag",
    score: car.towKg === 0 ? 1 : 2,
    reason: `Får dra ${sv(car.towKg)} kg. Det räcker inte till ${sv(profile.towKg)} kg.`,
    fitHigh: "",
    fitLow: "Dragvikten räcker inte.",
  };
}

function winterCriterion(car, profile) {
  let score;
  let reason;
  if (car.heatPump === "std") {
    score = profile.climate === "norr" ? 10 : 8.5;
    reason = "Värmepump ingår enligt källan.";
  } else if (car.heatPump === "option") {
    score = 6;
    reason = "Värmepump finns som tillval. Källan säger inte att just den här bilen har den, så poängen ligger kring mitten.";
  } else if (car.heatPump === "no") {
    score = profile.climate === "norr" ? 3 : 6;
    reason = profile.climate === "norr"
      ? "Ingen värmepump. I norr drar det ner vinterpoängen tydligt."
      : "Ingen värmepump. I söder är avdraget mindre än i norr.";
  } else {
    score = 5;
    reason = car.heatPumpNote || "Uppgift om värmepump saknas. Vinterpoängen sätts till 5 av 10.";
  }
  if (profile.climate === "norr" && car.drive === "AWD") {
    score = Math.min(10, score + 0.8);
    reason += " Fyrhjulsdrift ger ett litet plus i norr. Det är ingen säkerhetsbedömning.";
  }
  return {
    id: "vinter",
    label: "Vinter",
    score,
    reason,
    fitHigh: "Kupévärme och drivning ser rimliga ut för klimatet du valt.",
    fitLow: "Kallkörning är en svag punkt med det du angett.",
  };
}

function priceCriterion(car, profile) {
  if (profile.budgetSek == null || car.priceSekMin == null) return null;
  const ratio = car.priceSekMin / profile.budgetSek;
  const score = ratio <= 1 ? 10 : ratio <= 1.08 ? 7 : ratio <= 1.2 ? 4 : 1;
  const high = car.priceSekMax != null && car.priceSekMax !== car.priceSekMin ? `–${sv(car.priceSekMax)}` : "";
  return {
    id: "pris",
    label: "Pris",
    score,
    reason: `Lägsta kända nypris ${sv(car.priceSekMin)}${high} kr mot budgeten ${sv(profile.budgetSek)} kr.`,
    fitHigh: "Nypriset ryms i budgeten.",
    fitLow: "Nypriset ligger över budgeten.",
  };
}

function performanceCriterion(car) {
  if (car.zeroTo100 == null && car.powerKw == null) return null;
  if (car.zeroTo100 != null) {
    const z = car.zeroTo100;
    const score = z <= 3.5 ? 10 : z <= 5 ? 8.5 : z <= 6.5 ? 7 : z <= 8.5 ? 5.5 : z <= 11 ? 4 : 3;
    return {
      id: "prestanda",
      label: "Prestanda",
      score,
      reason: `0–100 km/h på ${sv(z, 1)} sekunder${car.powerPs != null ? `, ${sv(car.powerPs)} hk` : ""}.`,
      fitHigh: "Accelerationen är kvick.",
      fitLow: "Accelerationen är lugn.",
    };
  }
  const kw = car.powerKw;
  const score = kw >= 300 ? 9 : kw >= 200 ? 7.5 : kw >= 120 ? 6 : 4;
  return {
    id: "prestanda",
    label: "Prestanda",
    score,
    reason: `0–100 saknas. Poängen bygger bara på effekten, ${sv(kw)} kW.`,
    fitHigh: "Effekten är hög.",
    fitLow: "Effekten är modest och 0–100 saknas.",
  };
}

function techCriterion(car) {
  if (car.carplay == null && car.androidAuto == null) return null;
  const yes = (car.carplay === "yes" ? 1 : 0) + (car.androidAuto === "yes" ? 1 : 0);
  const no = car.carplay === "no" && car.androidAuto === "no";
  const score = yes === 2 ? 10 : yes === 1 ? 7 : no ? 2 : 5;
  const bit = (label, value) => {
    if (value === "yes") return `${label} finns`;
    if (value === "no") return `${label} finns inte`;
    return `${label} saknas i källan`;
  };
  return {
    id: "teknik",
    label: "Teknik",
    score,
    reason: `${bit("CarPlay", car.carplay)}. ${bit("Android Auto", car.androidAuto)}.`,
    fitHigh: "Telefonintegrationen finns.",
    fitLow: "CarPlay och Android Auto saknas.",
  };
}

function percentSplit(weights) {
  const sum = weights.reduce((total, n) => total + n, 0);
  const raw = weights.map((w) => (w / sum) * 100);
  const base = raw.map((n) => Math.floor(n));
  let left = 100 - base.reduce((total, n) => total + n, 0);
  const order = raw
    .map((n, index) => ({ index, frac: n - Math.floor(n) }))
    .sort((a, b) => b.frac - a.frac || a.index - b.index);
  for (let i = 0; i < left; i++) base[order[i].index] += 1;
  return base;
}

export function explainMethod(profileInput) {
  const profile = normalizeProfile(profileInput);
  const target = rangeTargetKm(profile);
  const who = {
    ensam: "ensamhushåll",
    par: "par",
    smabarn: "småbarnsfamilj",
    tonaringar: "familj med tonåringar",
    hund: "hushåll med hund",
  }[profile.household];
  const lines = [
    "Slutpoängen är 0–100. Varje del är 0–10 och multipliceras med sin vikt. Saknas underlaget tas delen bort och resten skalas om så att vikterna blir 100 %.",
    `Räckviddsbehovet i den här profilen är cirka ${sv(target)} km. Det kommer från ${sv(profile.milPerYear)} mil per år, ${profile.longTrips} långresor, ${profile.role === "andra" ? "andrabil" : "huvudbil"} och ${profile.charging === "box" ? "egen laddbox" : profile.charging === "shared" ? "gemensam laddning" : "ingen laddning hemma"}.`,
    profile.climate === "norr"
      ? "I norr används EV Databases kombinerade räckvidd vid −10 °C när den finns. Annars deras vanliga verkliga räckvidd, och om båda saknas 70 % av WLTP som schablon."
      : "I söder används EV Databases verkliga räckvidd när den finns. Saknas den används 80 % av WLTP som schablon. Schablonen är inte en mätning.",
    `Plats jämförs med ett ${who}: minst ${SPACE[profile.household].seats} sittplatser och ungefär ${SPACE[profile.household].boot} liter bagage${SPACE[profile.household].isofix ? `, minst ${SPACE[profile.household].isofix} ISOFIX` : ""}.`,
    profile.towKg > 0
      ? `Drag väger tyngre eftersom behovet är ${sv(profile.towKg)} kg.`
      : "Utan dragbehov får drag låg vikt, och bilar straffas inte för att de drar lite.",
    profile.climate === "norr"
      ? "Vinter väger tyngre i norr. Värmepump som standard ger högst delpoäng, tillval mitten, ingen värmepump lägst. Fyrhjulsdrift ger ett litet plus, inte ett säkerhetsbetyg."
      : "Vinter väger mindre i söder. Saknad värmepump dras av, men mindre än i norr.",
    "Pris ingår bara när både budget och ett verifierat nypris i kronor finns. Annars visas priset inte i poängen.",
    "Komfort har inget eget betyg. Väljer du komfort ökar vikten på värmepump och utrymme.",
    "Andrahandsvärde har inga siffror i databasen och blir därför aldrig en delpoäng.",
    "CarPlay ingår bara om källan faktiskt anger det. Saknas uppgiften hoppas teknikdelen över.",
  ];
  if (profile.priorities.length) {
    lines.push(`Valda prioriteringar som höjer vikt: ${profile.priorities.join(", ")}.`);
  }
  return lines;
}

export function scoreCar(car, profileInput) {
  const profile = normalizeProfile(profileInput);
  const notes = [];
  const raw = [];

  const add = (criterion, weight) => {
    if (!criterion || weight <= 0) return;
    raw.push({ ...criterion, weight });
  };

  let wRange = 24;
  let wCharge = 16;
  let wSpace = 16;
  let wTow = profile.towKg > 0 ? 18 : 4;
  let wWinter = profile.climate === "norr" ? 16 : 8;
  let wPerf = 6;
  let wPrice = 0;
  let wTech = 0;

  if (profile.role === "andra") {
    wRange *= 0.75;
    wCharge *= 0.9;
  } else {
    wRange *= 1.1;
    wWinter *= 1.05;
    wCharge *= 1.05;
  }
  if (profile.household === "ensam") wSpace *= 0.7;
  if (["smabarn", "tonaringar", "hund"].includes(profile.household)) wSpace *= 1.45;

  if (profile.priorities.includes("rackvidd")) wRange += 14;
  if (profile.priorities.includes("plats")) wSpace += 14;
  if (profile.priorities.includes("prestanda")) wPerf += 12;
  if (profile.priorities.includes("komfort")) {
    wWinter += 8;
    wSpace += 6;
    notes.push("Komfort mäts inte. Prioriteringen ökar vikten på värmepump och utrymme, som är de närmaste uppgifterna i databasen.");
  }
  if (profile.priorities.includes("andrahand")) {
    notes.push("Andrahandsvärde poängsätts inte. Databasen har inga restvärden, försäkringspremier eller servicekostnader.");
  }

  const price = priceCriterion(car, profile);
  if (profile.budgetSek != null && car.priceSekMin == null) {
    notes.push("Budgeten påverkar inte poängen. Det finns inget verifierat nypris i kronor för den här bilen.");
  }
  if (profile.priorities.includes("pris")) {
    if (price) wPrice = 14;
    else if (profile.budgetSek == null) notes.push("Pris är prioriterat men ingen budget är ifylld, så pris får ingen vikt.");
    else notes.push("Pris är prioriterat, men utan nypris i kronor går det inte att räkna.");
  } else if (price) {
    wPrice = 12;
  }

  const tech = techCriterion(car);
  if (profile.priorities.includes("teknik")) {
    if (tech) wTech = 16;
    else notes.push("Teknik och CarPlay ingår inte i poängen. Källan anger varken CarPlay eller Android Auto för den här bilen.");
  } else if (tech) {
    wTech = 6;
  }

  add(rangeCriterion(car, profile), wRange);
  add(chargeCriterion(car, profile), wCharge);
  add(spaceCriterion(car, profile), wSpace);
  add(towCriterion(car, profile), wTow);
  add(winterCriterion(car, profile), wWinter);
  add(price, wPrice);
  add(performanceCriterion(car), wPerf);
  add(tech, wTech);

  if (!raw.length) {
    return { score: null, criteria: [], notes: notes.concat("För lite uppgifter för en poäng."), profile };
  }

  const percents = percentSplit(raw.map((item) => item.weight));
  const criteria = raw.map((item, index) => {
    const score = clamp(Math.round(item.score), 0, 10);
    return {
      id: item.id,
      label: item.label,
      weight: percents[index],
      score,
      reason: item.reason,
      fitHigh: item.fitHigh,
      fitLow: item.fitLow,
    };
  });
  const score = clamp(
    Math.round(criteria.reduce((sum, item) => sum + (item.weight * item.score) / 10, 0)),
    0,
    100,
  );
  return { score, criteria, notes, profile };
}

export function scoreCars(cars, profileInput) {
  return cars.map((car) => ({ car, result: scoreCar(car, profileInput) }));
}
