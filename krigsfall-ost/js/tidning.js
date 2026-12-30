const MANADER = [
  "januari", "februari", "mars", "april", "maj", "juni",
  "juli", "augusti", "september", "oktober", "november", "december",
];

export function synligaUtgivningar(manifest, kampanjdatum) {
  const lista = Array.isArray(manifest?.tidning?.utgivningar) ? manifest.tidning.utgivningar : [];
  return lista
    .filter((u) => u?.datum && (!kampanjdatum || u.datum <= kampanjdatum))
    .sort((a, b) => String(a.datum).localeCompare(String(b.datum), "sv"));
}

export function senasteUtgivning(manifest, kampanjdatum) {
  const lista = synligaUtgivningar(manifest, kampanjdatum);
  return lista[lista.length - 1] || null;
}

export function tidningsPoster(manifest, kampanjdatum) {
  return synligaUtgivningar(manifest, kampanjdatum).map((utgivning) => ({
    id: `tidning-${utgivning.datum}`,
    kategori: "tidning",
    titel: `Kvällsposten ${utgivning.datum}`,
    spelvarldsdatum: utgivning.datum,
    publicerad: utgivning.datum,
    typ: "utgivning",
    utgivning,
  }));
}

export function tooltipText(utgivning) {
  if (!utgivning?.datum) return "Kvällsposten.";
  return `Kvällsposten, ${langtDatum(utgivning.datum)}.`;
}

export function langtDatum(iso) {
  const [y, m, d] = String(iso || "").split("-").map(Number);
  if (!y || !m || !d) return iso || "";
  return `${d} ${MANADER[m - 1]} ${y}`;
}

export function datumrad(utgivning) {
  const dag = String(utgivning?.veckodag || "").toUpperCase();
  const datum = langtDatum(utgivning?.datum).toUpperCase();
  return [dag ? `${dag}EN` : "", datum ? `DEN ${datum}` : ""].filter(Boolean).join(" ");
}

export function ritaForsida(utgivning) {
  const canvas = document.createElement("canvas");
  canvas.width = 1200;
  canvas.height = 1680;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#f4efe2";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.fillStyle = "#1a1a1a";
  ctx.fillRect(0, 0, 1200, 54);
  ctx.fillStyle = "#f2d24a";
  ctx.font = "bold 22px sans-serif";
  ctx.fillText("EXTRA NYÅRSDAG", 28, 36);
  ctx.textAlign = "right";
  ctx.fillText("MALMÖ – SKÅNE", 1172, 36);
  ctx.textAlign = "left";

  ctx.fillStyle = "#c41212";
  ctx.fillRect(0, 54, 1200, 118);
  ctx.fillStyle = "#fff";
  ctx.font = "bold 92px sans-serif";
  ctx.fillText("KVÄLLSPOSTEN", 28, 140);

  ctx.fillStyle = "#1a1a1a";
  ctx.fillRect(0, 172, 1200, 42);
  ctx.fillStyle = "#f4efe2";
  ctx.font = "bold 22px sans-serif";
  ctx.fillText(datumrad(utgivning), 28, 200);
  ctx.textAlign = "right";
  ctx.fillText(String(utgivning?.upplaga || "NYÅRSDAGEN").toUpperCase(), 1172, 200);
  ctx.textAlign = "left";

  ctx.fillStyle = "#f2d24a";
  ctx.fillRect(0, 214, 1200, 56);
  ctx.fillStyle = "#1a1a1a";
  ctx.font = "bold 22px sans-serif";
  wrapLines(ctx, String(utgivning?.underrubrik || "").toUpperCase(), 28, 248, 1144, 26);

  ctx.fillStyle = "#111";
  ctx.font = "bold 64px sans-serif";
  wrapLines(ctx, String(utgivning?.rubrik || "").toUpperCase(), 28, 330, 1144, 70);

  ctx.fillStyle = "#222";
  ctx.font = "28px sans-serif";
  let y = wrapLines(ctx, utgivning?.ingress || "", 28, 500, 1144, 36);

  y += 28;
  ctx.strokeStyle = "#1a1a1a";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(28, y);
  ctx.lineTo(1172, y);
  ctx.stroke();
  y += 36;

  const colW = 540;
  const leftX = 28;
  const rightX = 632;
  ctx.font = "24px sans-serif";
  ctx.fillStyle = "#1c1914";
  const stycken = Array.isArray(utgivning?.brodtext) ? utgivning.brodtext : [];
  let leftY = y;
  let rightY = y;
  stycken.forEach((stycke, i) => {
    if (i % 2 === 0) leftY = wrapLines(ctx, stycke, leftX, leftY, colW, 32) + 22;
    else rightY = wrapLines(ctx, stycke, rightX, rightY, colW, 32) + 22;
  });

  const boxY = Math.min(Math.max(leftY, rightY) + 18, 1288);
  ctx.fillStyle = "#f2d24a";
  ctx.fillRect(28, boxY, 1144, 250);
  ctx.fillStyle = "#1a1a1a";
  ctx.font = "bold 26px sans-serif";
  ctx.fillText("I DAG I SKÅNE", 48, boxY + 40);
  ctx.font = "24px sans-serif";
  let ny = boxY + 78;
  for (const notis of utgivning?.notiser || []) {
    ny = wrapLines(ctx, `• ${notis}`, 48, ny, 1100, 32) + 8;
  }

  ctx.fillStyle = "#1a1a1a";
  ctx.fillRect(0, 1608, 1200, 72);
  ctx.fillStyle = "#f2d24a";
  ctx.font = "bold 22px sans-serif";
  ctx.fillText(utgivning?.sidfot || "KVÄLLSPOSTEN", 28, 1652);
  return canvas;
}

export function utgivningHtml(utgivning) {
  const stycken = (utgivning?.brodtext || []).map((p) => `<p>${escapeText(p)}</p>`).join("");
  const notiser = (utgivning?.notiser || []).map((n) => `<li>${escapeText(n)}</li>`).join("");
  return `<article class="kvallspost">
    <p class="kp-kicker">Kvällsposten · ${escapeText(utgivning?.upplaga || "")}</p>
    <h1>KVÄLLSPOSTEN</h1>
    <p class="kp-datum">${escapeText(datumrad(utgivning))}</p>
    <p class="kp-under">${escapeText(utgivning?.underrubrik || "")}</p>
    <h2>${escapeText(utgivning?.rubrik || "")}</h2>
    <p class="kp-ingress">${escapeText(utgivning?.ingress || "")}</p>
    ${stycken}
    <h3>I dag i Skåne</h3>
    <ul>${notiser}</ul>
    <p class="kp-fot">${escapeText(utgivning?.sidfot || "")}</p>
  </article>`;
}

function wrapLines(ctx, text, x, y, max, lh) {
  const words = String(text || "").split(/\s+/).filter(Boolean);
  let line = "";
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > max && line) {
      ctx.fillText(line, x, y);
      line = word;
      y += lh;
    } else line = test;
  }
  if (line) {
    ctx.fillText(line, x, y);
    y += lh;
  }
  return y;
}

function escapeText(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}
