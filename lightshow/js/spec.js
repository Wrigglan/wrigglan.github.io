// Channel map from Tesla's xLights project (teslamotors/light-show, 200-channel controller).
// Indexes are 0-based. xLights channel 1 is index 0.
// Ramp bytes are floor(255 * percent / 100), the values xLights writes and that a Juniper test confirmed.
// Closure bytes match Tesla's own example FSEQ: 25% open, 50% dance, 75% close, 100% stop.

export const STEP_MS = 20;
export const CHANNELS = 200;

export const ON = 255;
export const OPEN = 63;
export const DANCE = 127;
export const CLOSE = 191;
export const STOP = 255;
export const RAMP_ON_500 = 178;
export const RAMP_OFF_500 = 25;

export const STYLES = {
  lugn: {
    id: "lugn",
    name: "Lugn",
    hold: 35,
    gap: 18,
    ramps: true,
    density: 0.5,
    alternate: false,
    useSub: false,
    chase: false,
    closureCycles: 1,
  },
  party: {
    id: "party",
    name: "Party",
    hold: 25,
    gap: 12,
    ramps: false,
    density: 0.88,
    alternate: true,
    useSub: false,
    chase: true,
    closureCycles: 2,
  },
  max: {
    id: "max",
    name: "Max",
    hold: 15,
    gap: 10,
    ramps: false,
    density: 1,
    alternate: true,
    useSub: true,
    chase: true,
    closureCycles: 4,
  },
};

const CH = {
  outer: [0, 1],
  inner: [2, 3],
  sig: [4, 5],
  ch4: [6, 7],
  ch5: [8, 9],
  ch6: [10, 11],
  ch4l: [6],
  ch4r: [7],
  ch5l: [8],
  ch5r: [9],
  ch6l: [10],
  turn: [12, 13],
  fog: [14, 15],
  aux: [16, 17],
  marker: [18, 19],
  repeater: [20, 21],
  rearTurn: [22, 23],
  brake: [24],
  tail: [25, 26],
  reverse: [27],
  rearFog: [28],
  plate: [29],
  falconL: [30],
  falconR: [31],
  doorL: [32],
  doorR: [33],
  mirrorL: [34],
  mirrorR: [35],
  winLF: [36],
  winLR: [37],
  winRF: [38],
  winRR: [39],
  lift: [40],
  handleLF: [41],
  handleLR: [42],
  handleRF: [43],
  handleRR: [44],
  charge: [45],
};

function range(start, count) {
  const out = [];
  for (let i = 0; i < count; i++) out.push(start + i);
  return out;
}

function lamp(id, label, channels, kind, role, group, extra = {}) {
  return {
    id, label, channels, kind, role, group,
    defaultOn: extra.defaultOn !== false,
    split: !!extra.split,
    phase: extra.phase ?? null,
    hint: extra.hint || "",
  };
}

function closure(id, label, channels, limit, openMs, closeMs, dance, hint) {
  return {
    id, label, channels,
    kind: "closure",
    role: "closure",
    group: "closure",
    defaultOn: false,
    split: false,
    phase: null,
    limit, openMs, closeMs, dance,
    danceMs: dance ? 8000 : 0,
    hint: hint || "",
  };
}

const RGB = {
  display: [175, 176, 177],
  rearR: [178, 179, 180],
  frontR: [181, 182, 183],
  frontC: [184, 185, 186],
  frontL: [187, 188, 189],
  rearL: [190, 191, 192],
};

function interior(accent) {
  const list = [
    lamp("rgb-display", "Skärm fram", RGB.display, "rgb", "rgb", "interior", {
      hint: "Mittre skärmen. Den lyser upp hela kupén och syns utifrån.",
    }),
  ];
  if (accent) {
    list.push(
      lamp("rgb-fl", "Accent fram vänster", RGB.frontL, "rgb", "rgb", "interior"),
      lamp("rgb-fc", "Accent fram mitten", RGB.frontC, "rgb", "rgb", "interior"),
      lamp("rgb-fr", "Accent fram höger", RGB.frontR, "rgb", "rgb", "interior"),
      lamp("rgb-rl", "Accent bak vänster", RGB.rearL, "rgb", "rgb", "interior"),
      lamp("rgb-rr", "Accent bak höger", RGB.rearR, "rgb", "rgb", "interior"),
    );
  }
  return list;
}

function windows() {
  return [
    closure("win-lf", "Fönster fram vänster", CH.winLF, 6, 4000, 4000, true, "Öppnas, stängs inte under showen så musiken hörs."),
    closure("win-rf", "Fönster fram höger", CH.winRF, 6, 4000, 4000, true),
    closure("win-lr", "Fönster bak vänster", CH.winLR, 6, 4000, 4000, true),
    closure("win-rr", "Fönster bak höger", CH.winRR, 6, 4000, 4000, true),
  ];
}

function mirrors() {
  return [
    closure("mirror-l", "Backspegel vänster", CH.mirrorL, 20, 2000, 2000, false, "Fälls in och ut. Dans finns inte."),
    closure("mirror-r", "Backspegel höger", CH.mirrorR, 20, 2000, 2000, false),
  ];
}

function charge() {
  return [closure("charge", "Laddlucka", CH.charge, 3, 2000, 2000, true, "Dans är regnbåge i lysdioden. Luckan stängs av bilen efter två minuter.")];
}

function handles() {
  return [
    closure("handle-lf", "Dörrhandtag fram vänster", CH.handleLF, 20, 2000, 2000, false),
    closure("handle-rf", "Dörrhandtag fram höger", CH.handleRF, 20, 2000, 2000, false),
    closure("handle-lr", "Dörrhandtag bak vänster", CH.handleLR, 20, 2000, 2000, false),
    closure("handle-rr", "Dörrhandtag bak höger", CH.handleRR, 20, 2000, 2000, false),
  ];
}

const FRONT_BAR = range(46, 60);
const REAR_BAR = range(110, 52);
const OFFROAD = range(166, 6);

function bars(which) {
  const list = [];
  if (which.front) {
    list.push(lamp("front-bar", "Ljuslist fram", FRONT_BAR, "level", "bar", "bar", {
      hint: "60 lysdioder, kanal 47–106. Ljusstyrka 0–255, vitt.",
    }));
  }
  if (which.rear) {
    list.push(lamp("rear-bar", "Ljuslist bak", REAR_BAR, "level", "bar", "bar", {
      hint: "52 lysdioder, kanal 111–162. Ljusstyrka 0–255, rött.",
    }));
  }
  if (which.offroad) {
    list.push(lamp("offroad", "Offroad-ljuslist", OFFROAD, "level", "bar", "bar", {
      defaultOn: false,
      hint: "Tillval på Cybertruck, sex segment, kanal 167–172. Av som standard.",
    }));
  }
  return list;
}

const parkHint = "På Model 3 och Y tänds positionsljus och sidomarkörer tillsammans. Sidomarkörer sitter bara på bilar för Nordamerika och är av som standard.";
const fogHint = "Dimljus fram saknas på Model 3 Standard Range+.";
const rearFogHint = "Bakre dimljus finns i Europa och på nordamerikansk Model X, inte på övriga bilar i Nordamerika.";
const ch46Hint = "På Model 3 och Y är kanal 4, 5 och 6 ett enda ljus. Ramp-tiden styrs av kanal 4. Alla sex kanaler skrivs likadant så att ljuset hinner släckas mellan blinken.";

function family3Y(opts) {
  const lights = [
    lamp("outer", "Yttre helljus", CH.outer, "ramp", "bass", "front", {
      split: true,
      hint: "Ramp på LED-reflektor. På projektorlampor blir allt över 50 % bara av eller på.",
    }),
    lamp("inner", "Inre helljus", CH.inner, "ramp", "bass", "front", { split: true }),
    lamp("signature", "Signatur", CH.sig, "ramp", "mid", "front", {
      split: true,
      defaultOn: opts.signature !== false,
      hint: opts.signatureHint || "Ramp på Model 3 och Y.",
    }),
    lamp("ch46", "Kanal 4–6", CH.ch4.concat(CH.ch5, CH.ch6), "ramp", "bass", "front", {
      hint: opts.ch46Hint || ch46Hint,
    }),
    lamp("turn", "Blinkers fram", CH.turn, "ramp", "mid", "front", { split: true }),
    lamp("fog", "Dimljus fram", CH.fog, "bool", "bass", "front", { split: true, hint: fogHint }),
    lamp("aux", "Positionsljus", CH.aux, "bool", "high", "front", { hint: parkHint }),
    lamp("marker", "Sidomarkörer", CH.marker, "bool", "high", "front", {
      defaultOn: false,
      hint: "Bara Nordamerika. På Model 3/Y tänds de tillsammans med positionsljusen.",
    }),
    lamp("repeater", "Sidoblinkers", CH.repeater, "bool", "mid", "front", { split: true }),
    lamp("rear-turn", "Blinkers bak", CH.rearTurn, "bool", "mid", "rear", { split: true }),
    lamp("tail", "Bakljus", CH.tail, "bool", "mid", "rear", { split: true }),
    lamp("brake", "Bromsljus", CH.brake, "bool", "mid", "rear"),
    lamp("reverse", "Backljus", CH.reverse, "bool", "high", "rear"),
    lamp("rear-fog", "Dimljus bak", CH.rearFog, "bool", "mid", "rear", { hint: rearFogHint }),
    lamp("plate", "Skyltlykta", CH.plate, "bool", "high", "rear", {
      hint: "På Model 3 byggd före oktober 2020 gör skyltkanalen inget. Bakljusen styrs då tillsammans.",
    }),
  ];
  return lights;
}

function juniperLights() {
  return [
    lamp("outer", "Yttre helljus", CH.outer, "ramp", "bass", "front", { split: true }),
    lamp("inner", "Inre helljus", CH.inner, "ramp", "bass", "front", {
      split: true,
      hint: "Nedre vita lamporna på Juniper.",
    }),
    lamp("signature", "Signatur", CH.sig, "ramp", "mid", "front", {
      split: true,
      hint: "Kanalen finns i specen för Model 3/Y. På Juniper är ljuslisten det som syns mest.",
    }),
    lamp("ch4-l", "Yttre ljuslist vänster", CH.ch4l, "ramp", "bass", "front", {
      phase: 0,
      hint: "Kanal 4 vänster. På testad Juniper styr den yttre vita listen, med fade.",
    }),
    lamp("ch4-r", "Yttre ljuslist höger", CH.ch4r, "ramp", "bass", "front", {
      phase: 1,
      hint: "Kanal 4 höger. Oberoende av vänster på testad Juniper.",
    }),
    lamp("ch5", "Kanal 5", CH.ch5, "ramp", "bass", "front", {
      defaultOn: false,
      hint: "Hopslagen med kanal 4 och 6 på Model 3/Y. Av som standard så att listen hinner släckas.",
    }),
    lamp("ch6", "Mittre ljuslist", [10, 11], "ramp", "bass", "front", {
      hint: "Kanal 11 och 12. På testad Juniper tänder endera hela mittre listen. Båda skrivs likadant.",
    }),
    lamp("turn", "Blinkers fram", CH.turn, "ramp", "mid", "front", { split: true, hint: "Yttre gula lampor." }),
    lamp("fog", "Dimljus fram", CH.fog, "bool", "bass", "front", { split: true }),
    lamp("aux", "Positionsljus", CH.aux, "bool", "high", "front", { hint: parkHint }),
    lamp("marker", "Sidomarkörer", CH.marker, "bool", "high", "front", { defaultOn: false, hint: "Bara Nordamerika." }),
    lamp("repeater", "Sidoblinkers", CH.repeater, "bool", "mid", "front", { split: true }),
    lamp("rear-turn", "Blinkers bak", CH.rearTurn, "bool", "mid", "rear", { split: true }),
    lamp("tail", "Bakljus", CH.tail, "bool", "mid", "rear", {
      split: true,
      hint: "Klassiska bakljuskanaler. Tänds tillsammans med ljuslisten bak.",
    }),
    lamp("brake", "Bromsljus", CH.brake, "bool", "mid", "rear"),
    lamp("reverse", "Backljus", CH.reverse, "bool", "high", "rear"),
    lamp("rear-fog", "Dimljus bak", CH.rearFog, "bool", "mid", "rear", { hint: rearFogHint }),
    lamp("plate", "Skyltlykta", CH.plate, "bool", "high", "rear"),
    ...bars({ front: true, rear: true }),
  ];
}

function sOrXLights(frontTurnKind) {
  return [
    lamp("outer", "Yttre helljus", CH.outer, "ramp", "bass", "front", {
      split: true,
      hint: "Ramp på LED-reflektor. På projektorlampor blir allt över 50 % bara av eller på.",
    }),
    lamp("inner", "Inre helljus", CH.inner, "ramp", "bass", "front", { split: true }),
    lamp("signature", "Signatur", CH.sig, "bool", "mid", "front", { split: true, hint: "Av eller på direkt på Model S och X." }),
    lamp("ch4", "Kanal 4", CH.ch4, "ramp", "bass", "front", {
      split: true,
      hint: "Egen av/på. Ramp-tiden för kanal 4, 5 och 6 styrs av kanal 4.",
    }),
    lamp("ch5", "Kanal 5", CH.ch5, "ramp", "mid", "front", { split: true }),
    lamp("ch6", "Kanal 6", CH.ch6, "ramp", "high", "front", { split: true }),
    lamp("turn", "Blinkers fram", CH.turn, frontTurnKind, "mid", "front", { split: true }),
    lamp("fog", "Dimljus fram", CH.fog, "bool", "bass", "front", { split: true }),
    lamp("aux", "Positionsljus", CH.aux, "bool", "high", "front", {
      split: true,
      hint: "Vänster och höger är skilda. Sidomarkör på samma sida tänds tillsammans med positionsljuset.",
    }),
    lamp("marker", "Sidomarkörer", CH.marker, "bool", "high", "front", { defaultOn: false, split: true, hint: "Bara Nordamerika." }),
    lamp("repeater", "Sidoblinkers", CH.repeater, "bool", "mid", "front", { split: true }),
    lamp("rear-turn", "Blinkers bak", CH.rearTurn, "bool", "mid", "rear", { split: true }),
    lamp("tail", "Bakljus", CH.tail, "bool", "mid", "rear", { split: true }),
    lamp("brake", "Bromsljus", CH.brake, "bool", "mid", "rear"),
    lamp("reverse", "Backljus", CH.reverse, "bool", "high", "rear"),
    lamp("rear-fog", "Dimljus bak", CH.rearFog, "bool", "mid", "rear", { hint: rearFogHint }),
    lamp("plate", "Skyltlykta", CH.plate, "bool", "high", "rear"),
  ];
}

function cyberLights() {
  return [
    lamp("outer", "Yttre helljus", CH.outer, "ramp", "bass", "front", { split: true }),
    lamp("inner", "Inre helljus", CH.inner, "ramp", "bass", "front", { split: true }),
    lamp("turn", "Blinkers fram", CH.turn, "ramp", "mid", "front", { split: true }),
    lamp("marker", "Sidomarkör fram", CH.marker, "ramp", "high", "front", { split: true }),
    lamp("fog", "Dimljus fram", CH.fog, "bool", "bass", "front", {
      defaultOn: false,
      split: true,
      hint: "Kanalen finns. Cybertruck använder i första hand ljuslisterna.",
    }),
    lamp("aux", "Frunklampa", CH.aux, "bool", "high", "front", { hint: "Styrs via positionsljus-kanalen." }),
    lamp("repeater", "Sidomarkör bak", CH.repeater, "bool", "mid", "front", {
      split: true,
      hint: "Bakre sidomarkörer styrs via sidoblinkers-kanalen.",
    }),
    lamp("rear-turn", "Blinkers bak", CH.rearTurn, "level", "mid", "rear", {
      defaultOn: false,
      split: true,
      hint: "Teslas spec säger att bakre blinkers är avstängda på Cybertruck. Av som standard.",
    }),
    lamp("tail", "Backningsljus", CH.tail, "bool", "high", "rear", {
      split: true,
      hint: "Backljusen styrs via bakljuskanalerna, vänster och höger för sig.",
    }),
    lamp("brake", "Bromsljus", CH.brake, "level", "mid", "rear", { hint: "Full ljusstyrka, inte bara av/på." }),
    lamp("reverse", "Flakljus", CH.reverse, "bool", "bass", "rear", {
      hint: "Flakljusen styrs via backljus-kanalen och rampar alltid cirka 500 ms.",
    }),
    lamp("rear-fog", "Dimljus bak", CH.rearFog, "bool", "mid", "rear", { hint: rearFogHint }),
    lamp("plate", "Skyltlykta", CH.plate, "bool", "high", "rear"),
    ...bars({ front: true, rear: true, offroad: true }),
  ];
}

const closuresY = [
  ...mirrors(),
  ...windows(),
  closure("lift", "Baklucka", CH.lift, 6, 14000, 4000, true, "Bara bilar med elbaklucka. Öppning tar cirka 14 sekunder."),
  ...charge(),
];

export const CARS = [
  {
    id: "modely-juniper",
    name: "Model Y Juniper",
    years: "2025+",
    shape: "juniper",
    linkPark: true,
    blurb: "Egen modell, skild från äldre Model Y. Ljuslist fram och ljuslist bak ritas och skrivs som i xLights (kanal 47–106 och 111–162). På en testad Juniper styrdes mittlisten av kanal 6 och de yttre listerna av kanal 4, medan kanal 47–106 inte syntes. Båda skrivs, så listen följer musiken oavsett vilket.",
    controls: [
      ...juniperLights(),
      ...interior(true),
      ...closuresY,
    ],
  },
  {
    id: "modely",
    name: "Model Y",
    years: "före Juniper",
    shape: "y",
    linkPark: true,
    blurb: "Äldre Model Y enligt Teslas tabell för Model 3/Y. Separata strålkastare, ingen ljuslist med egna lysdioder. Kanal 4–6 är ett ljus. Elbaklucka finns på de flesta.",
    controls: [
      ...family3Y({}),
      ...interior(false),
      ...closuresY,
    ],
  },
  {
    id: "model3-highland",
    name: "Model 3 Highland",
    years: "2024+",
    shape: "highland",
    linkPark: true,
    blurb: "Tesla har ingen egen kanalrad för Highland. Samma Model 3/Y-kanaler som originalet, men förhandsvisningen visar ljusbandet fram (kanal 4–6) och den sammanhängande baklampan. Signaturkanalen gör enligt ägarrapporter inget på Highland och är av. Accentljus i kupén är på.",
    controls: [
      ...family3Y({
        signature: false,
        signatureHint: "Av som standard. På Highland rapporteras att signaturkanalen inte tänder någon lampa.",
        ch46Hint: "Ljusbandet under strålkastarna. Kanal 4, 5 och 6 är ett uttag och bandet är inte uppdelat i segment.",
      }),
      ...interior(true),
      ...closuresY,
    ],
  },
  {
    id: "model3",
    name: "Model 3",
    years: "före Highland",
    shape: "model3",
    linkPark: true,
    blurb: "Original-Model 3. Separata strålkastare och signatur. Dimljus fram saknas på Standard Range+. Baklucka bara om bilen har elbaklucka. Skyltlyktan gör inget på bilar byggda före oktober 2020.",
    controls: [
      ...family3Y({}),
      ...interior(false),
      ...closuresY,
    ],
  },
  {
    id: "models",
    name: "Model S",
    years: "2021+",
    shape: "s",
    linkPark: false,
    blurb: "Helljus kan rampa. Signatur och blinkers fram är av/på. Kanal 4, 5 och 6 styrs var för sig, men ramp-tiden tas från kanal 4. Dörrhandtag finns. Ingen falkdörr och ingen ljuslist.",
    controls: [
      ...sOrXLights("bool"),
      ...interior(true),
      ...mirrors(),
      ...windows(),
      closure("lift", "Baklucka", CH.lift, 6, 14000, 4000, true),
      ...charge(),
      ...handles(),
    ],
  },
  {
    id: "modelx",
    name: "Model X",
    years: "2021+",
    shape: "x",
    linkPark: false,
    blurb: "Samma lampor som Model S, plus framdörrar och falcondörrar. Dörrhandtag finns inte. Falcondörrar tar cirka 20 sekunder att öppna och används sparsamt.",
    controls: [
      ...sOrXLights("bool"),
      ...interior(true),
      ...mirrors(),
      ...windows(),
      closure("lift", "Baklucka", CH.lift, 6, 14000, 4000, true),
      ...charge(),
      closure("door-l", "Framdörr vänster", CH.doorL, 6, 22000, 3000, false, "Öppning tar cirka 22 sekunder. Dans finns inte."),
      closure("door-r", "Framdörr höger", CH.doorR, 6, 22000, 3000, false),
      closure("falcon-l", "Falcondörr vänster", CH.falconL, 6, 20000, 8000, true, "Öppning tar cirka 20 sekunder."),
      closure("falcon-r", "Falcondörr höger", CH.falconR, 6, 20000, 8000, true),
    ],
  },
  {
    id: "cybertruck",
    name: "Cybertruck",
    years: "",
    shape: "cyber",
    linkPark: false,
    blurb: "Ljuslist fram (60 dioder), ljuslist bak (52) och tillvals-offroadlist. Bromsljuset har full ljusstyrka. Tonneau-kåpan finns inte i Teslas spec och kan inte styras. Frunken styrs via bakluckekanalen.",
    controls: [
      ...cyberLights(),
      ...interior(true),
      ...mirrors(),
      ...windows(),
      closure("lift", "Frunk", CH.lift, 6, 14000, 4000, true, "Elfrunken styrs via bakluckekanalen."),
      ...charge(),
    ],
  },
];

export function carById(id) {
  return CARS.find((c) => c.id === id) || CARS[0];
}

export function defaultEnabled(car) {
  const on = new Set();
  for (const c of car.controls) if (c.defaultOn) on.add(c.id);
  return on;
}

export const GROUPS = [
  { id: "front", title: "Fram" },
  { id: "rear", title: "Bak" },
  { id: "bar", title: "Ljuslister" },
  { id: "interior", title: "Kupé" },
  { id: "closure", title: "Rörelser" },
];
