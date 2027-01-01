#!/usr/bin/env python3
"""Förrendera operationskartans blad. Visningen läser bara de färdiga rutorna."""

import json
import math
from pathlib import Path

import numpy as np
import shapefile
from PIL import Image, ImageDraw, ImageFont

Image.MAX_IMAGE_PIXELS = None
from pyproj import CRS, Transformer

ROT = Path(__file__).resolve().parents[2]
KALLA = Path("/tmp/kartdata")
UT = ROT / "assets" / "karta"
RUTA = 512

BLAD = {
    "germanycw": {
        "namn": "GermanyCW",
        "lonMin": 3.5,
        "lonMax": 19.5,
        "latMin": 47.8,
        "latMax": 58.2,
        "lat1": 49.5,
        "lat2": 56.5,
        "lat0": 53.0,
        "lon0": 11.5,
        "nivaer": 4,
        "bredd0": 1024,
        "start": {"lonMin": 11.6, "lonMax": 16.4, "latMin": 54.4, "latMax": 56.5},
    },
    "kola": {
        "namn": "Kola",
        "lonMin": 8.0,
        "lonMax": 42.0,
        "latMin": 64.2,
        "latMax": 72.2,
        "lat1": 66.0,
        "lat2": 71.0,
        "lat0": 68.0,
        "lon0": 24.0,
        "nivaer": 3,
        "bredd0": 1024,
        "start": {"lonMin": 12.0, "lonMax": 32.0, "latMin": 65.5, "latMax": 71.2},
    },
}

NAMN_1980 = {
    "Gdańsk": "Danzig",
    "Gdansk": "Danzig",
    "Kaliningrad": "Königsberg",
    "København": "Köpenhamn",
    "Copenhagen": "Köpenhamn",
    "Göteborg": "Göteborg",
}

ORTER = {
    "germanycw": [
        "Köpenhamn", "Malmö", "Kristianstad", "Karlskrona", "Göteborg", "Oslo",
        "Berlin", "Hamburg", "Kiel", "Lübeck", "Rostock", "Danzig", "Stettin",
        "Warszawa", "Praha", "Amsterdam", "Bremen", "Hannover", "Szczecin",
    ],
    "kola": [
        "Kiruna", "Luleå", "Boden", "Narvik", "Tromsø", "Bodø", "Rovaniemi",
        "Murmansk", "Petsamo", "Kirkenes",
    ],
}

HAV = {
    "germanycw": [
        ("ÖSTERSJÖN", 55.4, 15.6),
        ("SKAGERRAK", 57.7, 9.2),
        ("KATTEGATT", 56.9, 11.6),
        ("ÖRESUND", 55.85, 12.75),
    ],
    "kola": [
        ("BARENTS HAV", 71.4, 32.0),
        ("NORSKA HAVET", 68.5, 12.5),
        ("BOTTENVIKEN", 65.2, 23.2),
    ],
}

LANDSKAP = {
    "germanycw": [("RÜGEN", 54.42, 13.40), ("BORNHOLM", 55.13, 14.92), ("SKÅNE", 55.95, 13.55)],
    "kola": [("NORRBOTTEN", 67.2, 20.5), ("KOLAHALVÖN", 67.8, 35.5)],
}


def crs_for(blad):
    return CRS.from_proj4(
        f"+proj=lcc +lat_1={blad['lat1']} +lat_2={blad['lat2']} "
        f"+lat_0={blad['lat0']} +lon_0={blad['lon0']} +datum=WGS84 +units=m +no_defs"
    )


def klipp_ring(ring, bbox):
    pad = 1.5
    vanster, nere, hoger, uppe = bbox[0] - pad, bbox[1] - pad, bbox[2] + pad, bbox[3] + pad
    ut = []
    for i, punkt in enumerate(ring):
        inne = vanster <= punkt[0] <= hoger and nere <= punkt[1] <= uppe
        granne = False
        if i:
            p = ring[i - 1]
            granne = vanster <= p[0] <= hoger and nere <= p[1] <= uppe
        if i + 1 < len(ring):
            p = ring[i + 1]
            granne = granne or (vanster <= p[0] <= hoger and nere <= p[1] <= uppe)
        if inne or granne:
            ut.append(punkt)
        elif ut and ut[-1] is not None:
            ut.append(None)
    delar, aktuell = [], []
    for punkt in ut:
        if punkt is None:
            if len(aktuell) >= 2:
                delar.append(aktuell)
            aktuell = []
        else:
            aktuell.append(punkt)
    if len(aktuell) >= 2:
        delar.append(aktuell)
    return delar


def las_ringar(sokvag, bbox):
    lasare = shapefile.Reader(str(sokvag))
    ringar = []
    for form in lasare.shapes():
        if form.bbox[2] < bbox[0] or form.bbox[0] > bbox[2] or form.bbox[3] < bbox[1] or form.bbox[1] > bbox[3]:
            continue
        delar = list(form.parts) + [len(form.points)]
        for i in range(len(delar) - 1):
            ring = form.points[delar[i]:delar[i + 1]]
            if len(ring) >= 2:
                ringar.extend(klipp_ring(ring, bbox))
    return ringar


def projicera(ringar, fram):
    ut = []
    for ring in ringar:
        lon = [p[0] for p in ring]
        lat = [p[1] for p in ring]
        xs, ys = fram.transform(lon, lat)
        ut.append(list(zip(xs, ys)))
    return ut


def till_pixel(punkter, xmin, ymax, skala):
    return [((x - xmin) * skala, (ymax - y) * skala) for x, y in punkter]


def rita_linjer(rit, ringar, xmin, ymax, skala, farg, bredd):
    for ring in ringar:
        pix = till_pixel(ring, xmin, ymax, skala)
        if len(pix) >= 2:
            rit.line(pix, fill=farg, width=bredd)


def rita_ytor(rit, ringar, xmin, ymax, skala, farg):
    for ring in ringar:
        pix = till_pixel(ring, xmin, ymax, skala)
        if len(pix) >= 3:
            rit.polygon(pix, fill=farg)


def terrang(blad, fram_inv, bredd, hojd, xmin, ymax, skala):
    bild = Image.new("RGB", (bredd, hojd), "#c5d0c4")
    sr = Image.open(KALLA / "ne_sr" / "SR_HR.tif")
    sr = sr.convert("L")
    # SR_HR täcker världen, 0.025 grader ungefär. Läs geotransform.
    tfw = (KALLA / "ne_sr" / "SR_HR.tfw").read_text().split()
    dx, _, _, dy, x0, y0 = map(float, tfw)
    relief = np.array(sr)
    djup = None
    etopo = KALLA / "etopo60.tif"
    if etopo.exists() and etopo.stat().st_size > 400_000_000:
        djupbild = Image.open(etopo)
        djup = np.array(djupbild)
        # ETOPO 60s: lon -180..180, lat 90..-90
    xs = xmin + (np.arange(bredd) + 0.5) / skala
    ys = ymax - (np.arange(hojd) + 0.5) / skala
    xx, yy = np.meshgrid(xs, ys)
    lon, lat = fram_inv.transform(xx, yy)
    col = np.clip(((lon - x0) / dx).astype(np.int32), 0, relief.shape[1] - 1)
    row = np.clip(((y0 - lat) / -dy).astype(np.int32), 0, relief.shape[0] - 1)
    skugga = relief[row, col].astype(np.float32) / 255.0
    land = np.zeros((hojd, bredd), dtype=np.float32)
    hav = np.zeros((hojd, bredd), dtype=np.float32)
    if djup is not None:
        dcol = np.clip(((lon + 180) * 60).astype(np.int32), 0, djup.shape[1] - 1)
        drow = np.clip(((90 - lat) * 60).astype(np.int32), 0, djup.shape[0] - 1)
        z = djup[drow, dcol].astype(np.float32)
        hav = np.clip(-z / 400.0, 0, 1)
        land = (z >= 0).astype(np.float32)
    bas = np.zeros((hojd, bredd, 3), dtype=np.uint8)
    # papperston
    bas[..., 0] = 214
    bas[..., 1] = 198
    bas[..., 2] = 164
    ton = (0.72 + 0.28 * skugga)[..., None]
    bas = np.clip(bas * ton, 0, 255).astype(np.uint8)
    if djup is not None:
        sjö = np.array([126, 158, 168], dtype=np.float32)
        djupfarg = np.array([78, 112, 128], dtype=np.float32)
        vatten = sjö * (1 - hav[..., None]) + djupfarg * hav[..., None]
        mask = land < 0.5
        bas[mask] = vatten[mask].astype(np.uint8)
    return Image.fromarray(bas, "RGB"), lon, lat, djup is not None


def konturer(rit, djup_finns, lon, lat, skala_unused=None):
    if not djup_finns:
        return
    # konturer ritas i anropet via numpy-mask, se rita_djup
    return


def rita_djup(bild, lon, lat):
    etopo = KALLA / "etopo60.tif"
    if not etopo.exists() or etopo.stat().st_size < 400_000_000:
        return bild
    djup = np.array(Image.open(etopo))
    dcol = np.clip(((lon + 180) * 60).astype(np.int32), 0, djup.shape[1] - 1)
    drow = np.clip(((90 - lat) * 60).astype(np.int32), 0, djup.shape[0] - 1)
    z = djup[drow, dcol]
    rit = ImageDraw.Draw(bild)
    for niva, farg in ((-20, "#5e8492"), (-50, "#4e7382"), (-100, "#3f6272"), (-200, "#345464")):
        under = z < niva
        kant = under.copy()
        kant[:, 1:] &= ~under[:, :-1]
        kant[1:, :] |= under[1:, :] & ~under[:-1, :]
        ys, xs = np.nonzero(kant)
        for x, y in zip(xs, ys):
            rit.point((int(x), int(y)), fill=farg)
    return bild


def textfont(storlek):
    for sok in (
        "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
        "/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf",
    ):
        if Path(sok).exists():
            return ImageFont.truetype(sok, storlek)
    return ImageFont.load_default()


def ortnamn(blad_id, bbox):
    lasare = shapefile.Reader(str(KALLA / "ne_10m_places" / "ne_10m_populated_places"))
    onskade = set(ORTER[blad_id])
    funna = []
    for rec in lasare.records():
        d = rec.as_dict()
        namn = NAMN_1980.get(d.get("NAME_SV") or d.get("NAME"), d.get("NAME_SV") or d.get("NAME"))
        if namn == "Gdańsk":
            namn = "Danzig"
        if namn not in onskade and d.get("NAME") not in onskade:
            continue
        lat, lon = float(d["LATITUDE"]), float(d["LONGITUDE"])
        if not (bbox[0] <= lon <= bbox[2] and bbox[1] <= lat <= bbox[3]):
            continue
        funna.append((namn if namn in onskade else d.get("NAME"), lon, lat))
    # Szczecin heter Stettin i 1980-talets svenska bruk.
    return [("Stettin" if n == "Szczecin" else n, lon, lat) for n, lon, lat in funna]


def rendera_blad(blad_id):
    blad = BLAD[blad_id]
    crs = crs_for(blad)
    fram = Transformer.from_crs(CRS("WGS84"), crs, always_xy=True)
    bak = Transformer.from_crs(crs, CRS("WGS84"), always_xy=True)
    bbox = (blad["lonMin"], blad["latMin"], blad["lonMax"], blad["latMax"])
    horn = [
        fram.transform(lon, lat)
        for lon in (blad["lonMin"], blad["lonMax"])
        for lat in (blad["latMin"], blad["latMax"])
    ]
    # kanterna bågnar i Lambert, så ta ytterlägen längs kanterna
    for i in range(21):
        t = i / 20
        for lon, lat in (
            (blad["lonMin"] + t * (blad["lonMax"] - blad["lonMin"]), blad["latMin"]),
            (blad["lonMin"] + t * (blad["lonMax"] - blad["lonMin"]), blad["latMax"]),
            (blad["lonMin"], blad["latMin"] + t * (blad["latMax"] - blad["latMin"])),
            (blad["lonMax"], blad["latMin"] + t * (blad["latMax"] - blad["latMin"])),
        ):
            horn.append(fram.transform(lon, lat))
    xmin = min(p[0] for p in horn)
    xmax = max(p[0] for p in horn)
    ymin = min(p[1] for p in horn)
    ymax = max(p[1] for p in horn)

    print(blad_id, "läser kust", flush=True)
    kust = projicera(las_ringar(KALLA / "GSHHS_shp" / "f" / "GSHHS_f_L1.shp", bbox), fram)
    sjoar_kust = projicera(las_ringar(KALLA / "GSHHS_shp" / "f" / "GSHHS_f_L2.shp", bbox), fram)
    sjoar = projicera(las_ringar(KALLA / "ne_10m_lakes" / "ne_10m_lakes.shp", bbox), fram)
    floder = projicera(las_ringar(KALLA / "ne_10m_rivers" / "ne_10m_rivers_lake_centerlines.shp", bbox), fram)
    granser = projicera(las_ringar(KALLA / "ne_10m_admin" / "ne_10m_admin_0_boundary_lines_land.shp", bbox), fram)
    orter = ortnamn(blad_id, bbox)

    bredd = blad["bredd0"] * (2 ** (blad["nivaer"] - 1))
    skala = bredd / (xmax - xmin)
    hojd = int(math.ceil((ymax - ymin) * skala))
    print(blad_id, "raster", bredd, hojd, flush=True)
    bild, lon, lat, har_djup = terrang(blad, bak, bredd, hojd, xmin, ymax, skala)
    mask = Image.new("L", (bredd, hojd), 0)
    mrit = ImageDraw.Draw(mask)
    rita_ytor(mrit, kust, xmin, ymax, skala, 255)
    rita_ytor(mrit, sjoar_kust, xmin, ymax, skala, 0)
    rita_ytor(mrit, sjoar, xmin, ymax, skala, 0)
    land = Image.new("RGB", (bredd, hojd), "#d8c7a2")
    bild = Image.composite(land, bild, mask)
    # behåll reliefens skugga på land
    relief = terrang(blad, bak, bredd, hojd, xmin, ymax, skala)[0]
    bild = Image.blend(bild, relief, 0.28)
    bild = rita_djup(bild, lon, lat)
    rit = ImageDraw.Draw(bild)
    rita_linjer(rit, floder, xmin, ymax, skala, "#4d7384", 2)
    rita_linjer(rit, granser, xmin, ymax, skala, "#6a5340", 2)
    rita_linjer(rit, kust, xmin, ymax, skala, "#3e3428", 2)

    # gradnät
    font_grad = textfont(max(14, bredd // 180))
    for lon_streck in range(math.ceil(blad["lonMin"]), math.floor(blad["lonMax"]) + 1):
        punkter = [fram.transform(lon_streck, blad["latMin"] + t * (blad["latMax"] - blad["latMin"]) / 40) for t in range(41)]
        rit.line(till_pixel(punkter, xmin, ymax, skala), fill="#7d6a52", width=1)
        x, y = till_pixel([fram.transform(lon_streck, blad["latMax"])], xmin, ymax, skala)[0]
        rit.text((x + 4, 6), f"{lon_streck}°Ö", fill="#3a3228", font=font_grad)
    for lat_streck in range(math.ceil(blad["latMin"]), math.floor(blad["latMax"]) + 1):
        punkter = [fram.transform(blad["lonMin"] + t * (blad["lonMax"] - blad["lonMin"]) / 40, lat_streck) for t in range(41)]
        rit.line(till_pixel(punkter, xmin, ymax, skala), fill="#7d6a52", width=1)
        x, y = till_pixel([fram.transform(blad["lonMin"], lat_streck)], xmin, ymax, skala)[0]
        rit.text((6, y + 2), f"{lat_streck}°N", fill="#3a3228", font=font_grad)

    font_ort = textfont(max(16, bredd // 140))
    font_hav = textfont(max(18, bredd // 110))
    for namn, lon_o, lat_o in orter:
        x, y = till_pixel([fram.transform(lon_o, lat_o)], xmin, ymax, skala)[0]
        rit.ellipse((x - 3, y - 3, x + 3, y + 3), fill="#3a3228")
        rit.text((x + 6, y - 8), namn, fill="#2a241c", font=font_ort)
    for namn, lat_o, lon_o in HAV[blad_id] + LANDSKAP[blad_id]:
        if not (blad["lonMin"] <= lon_o <= blad["lonMax"] and blad["latMin"] <= lat_o <= blad["latMax"]):
            continue
        x, y = till_pixel([fram.transform(lon_o, lat_o)], xmin, ymax, skala)[0]
        rit.text((x, y), namn, fill="#3d4c52", font=font_hav)

    mapp = UT / blad_id
    mapp.mkdir(parents=True, exist_ok=True)
    niva_info = []
    for niva in range(blad["nivaer"]):
        faktor = 2 ** (blad["nivaer"] - 1 - niva)
        nb, nh = math.ceil(bredd / faktor), math.ceil(hojd / faktor)
        niva_bild = bild if faktor == 1 else bild.resize((nb, nh), Image.Resampling.LANCZOS)
        kolumner = math.ceil(nb / RUTA)
        rader = math.ceil(nh / RUTA)
        for rad in range(rader):
            for kol in range(kolumner):
                ruta = niva_bild.crop((kol * RUTA, rad * RUTA, min(nb, (kol + 1) * RUTA), min(nh, (rad + 1) * RUTA)))
                if ruta.size != (RUTA, RUTA):
                    duk = Image.new("RGB", (RUTA, RUTA), "#c5d0c4")
                    duk.paste(ruta, (0, 0))
                    ruta = duk
                katalog = mapp / str(niva)
                katalog.mkdir(exist_ok=True)
                ruta.save(katalog / f"{kol}_{rad}.webp", "WEBP", quality=82, method=4)
        niva_info.append({"niva": niva, "bredd": nb, "hojd": nh, "kolumner": kolumner, "rader": rader})
        print(blad_id, "nivå", niva, nb, nh, flush=True)

    return {
        "id": blad_id,
        "namn": blad["namn"],
        "projektion": "lcc",
        "lat1": blad["lat1"],
        "lat2": blad["lat2"],
        "lat0": blad["lat0"],
        "lon0": blad["lon0"],
        "lonMin": blad["lonMin"],
        "lonMax": blad["lonMax"],
        "latMin": blad["latMin"],
        "latMax": blad["latMax"],
        "xmin": xmin,
        "xmax": xmax,
        "ymin": ymin,
        "ymax": ymax,
        "ruta": RUTA,
        "nivaer": niva_info,
        "start": blad["start"],
        "kalla": "GSHHG full upplösning, Natural Earth 10m, ETOPO 2022",
    }


def main():
    UT.mkdir(parents=True, exist_ok=True)
    blad = [rendera_blad(namn) for namn in ("germanycw", "kola")]
    (ROT / "data" / "karta").mkdir(parents=True, exist_ok=True)
    (ROT / "data" / "karta" / "blad.json").write_text(json.dumps({"blad": blad}, ensure_ascii=False, indent=2), encoding="utf-8")
    print("klart", flush=True)


if __name__ == "__main__":
    main()
