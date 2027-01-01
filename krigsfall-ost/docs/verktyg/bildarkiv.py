#!/usr/bin/env python3
"""För in spaningsbilder från DCS-KrigsfallOst-AAR till anslagstavlans bildarkiv.

Kör på boxen:
  python3 bildarkiv.py PAKET.zip [FLER.zip ...] --tavla /sökväg/till/repo/krigsfall-ost

Källan kan vara en ZIP, hela AAR-mappen (archive/ och test/), eller en enskild
AAR-session. Skriptet är inkrementellt: redan införda oförändrade bilder hoppas
över, ändrade spaningskort uppdateras och befintliga bilder tas aldrig bort.
Det publicerar ingenting. Bara styrda fält skrivs till tavlan.
"""
import shutil
import argparse, hashlib, io, json, os, re, sys, tempfile, zipfile
from pathlib import Path
from PIL import Image, ImageOps

IMG = {".jpg", ".jpeg", ".png", ".webp"}

def read_json(p):
    try:
        d = json.loads(Path(p).read_text(encoding="utf-8-sig"))
        return d if isinstance(d, dict) else {}
    except (OSError, ValueError):
        return {}

def write_json(p, d):
    p = Path(p)
    p.parent.mkdir(parents=True, exist_ok=True)
    tmp = p.with_name(p.name + ".tmp")
    tmp.write_text(json.dumps(d, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    os.replace(tmp, p)

def mission_code(text):
    s = str(text or "").upper().replace("Ö", "O")
    m = re.search(r"(?:^|[^A-Z])(M[O]|OP)[-_ ]?0*(\d{1,3})([A-Z]?)(?=$|[^A-Z0-9])", s)
    if not m:
        return ""
    kind, num, suffix = m.groups()
    if kind == "MO":
        return f"MÖ-{int(num):02d}"
    return f"OP-{int(num):03d}{suffix}"

def slug(s):
    return re.sub(r"[^a-z0-9]+", "-", str(s).lower().replace("ö", "o")).strip("-")

def mil(text):
    def conv(m):
        v = float(m.group(1).replace(",", ".")) / 10
        return (f"{v:.2f}".rstrip("0").rstrip(".") if v else "0").replace(".", ",") + " mil"
    return re.sub(r"(\d+(?:[.,]\d+)?)\s?km(?![/\w])", conv, str(text or ""))

def clean(text):
    s = str(text or "")
    if re.search(r"krigsm[aä]t|grundber[aä]ttelse|slutvillkor", s, re.I):
        return ""
    return mil(s)

def num(v):
    try:
        return round(float(v)) if v is not None else None
    except (TypeError, ValueError):
        return None

def digest(paths):
    h = hashlib.sha256()
    for p in paths:
        if p is None:
            h.update(b"-")
        else:
            h.update(hashlib.sha256(p.read_bytes()).digest())
    return h.hexdigest()[:20]

def inside(base, rel):
    """Resolve a relative image reference without leaving the session folder."""
    if not rel or not isinstance(rel, str):
        return None
    p = (base / rel.replace("\\", os.sep)).resolve()
    return p if p.is_file() else None

def sessions(src):
    src = Path(src)
    if (src / "photos").is_dir():
        return [src]
    out = []
    for sub in ("archive", "test"):
        d = src / sub
        if d.is_dir():
            out += [p for p in sorted(d.iterdir()) if p.is_dir() and (p / "photos").is_dir()]
    return out

def save_web(src, dest, size, quality):
    dest.parent.mkdir(parents=True, exist_ok=True)
    with Image.open(src) as im:
        im = ImageOps.exif_transpose(im).convert("RGB")
        im.thumbnail((size, size), Image.Resampling.LANCZOS)
        im.save(dest, "WEBP", quality=quality, method=4)

def collect(sess, code):
    photos = sess / "photos"
    cards = {}
    hk = photos / "handkamera"
    card_dir = hk / "spaningskort"
    items = []
    if hk.is_dir():
        mains = []
        for p in sorted(hk.iterdir()):
            if p.is_file() and p.suffix.lower() in IMG and not p.stem.endswith("_original"):
                mains.append(p)
        if card_dir.is_dir():
            for c in sorted(card_dir.glob("*_bildprotokoll.json")):
                d = read_json(c)
                key = c.name[:-len("_bildprotokoll.json")]
                cards[key] = (c, d)
                ref = inside(card_dir, d.get("bild"))
                if ref and ref.parent == hk.resolve():
                    cards[ref.stem] = (c, d)
        for p in mains:
            meta_p = p.with_suffix(".json")
            meta = read_json(meta_p)
            c, d = cards.get(p.stem, (None, {}))
            front = back = None
            if card_dir.is_dir():
                front = inside(card_dir, d.get("framsida")) or inside(card_dir, p.stem + "_framsida.jpg")
                back = inside(card_dir, d.get("baksida")) or inside(card_dir, p.stem + "_baksida.png")
            # Never publish files outside this session.
            for name, val in (("front", front), ("back", back)):
                if val and sess.resolve() not in val.resolve().parents:
                    if name == "front": front = None
                    else: back = None
            items.append(dict(photo=p, meta=meta, card=d, front=front, back=back, camera="Handkamera 101B"))
    # OP-001 och äldre uppdrag före handkameran sparade bilderna direkt i photos/.
    if not hk.is_dir():
        for p in sorted(photos.iterdir()):
            if p.is_file() and p.suffix.lower() in IMG:
                items.append(dict(photo=p, meta=read_json(p.with_suffix(".json")), card={},
                                  front=None, back=None, camera="Tidigare spaningskamera"))
    return items

def import_source(src, board, overrides):
    board = Path(board)
    index_path = board / "data" / "bildarkiv.json"
    index = read_json(index_path) or {"version": 1, "flygningar": []}
    flights = {f["id"]: f for f in index.get("flygningar", [])}
    diary = read_json(board / "data" / "anslagstavla.json").get("flygdagbok", {}).get("poster", [])
    changed_files = []
    added = updated = 0

    for sess in sessions(src):
        summary = {}
        for n in ("test_summary.json", "summary.json", "aar_summary.json"):
            summary.update(read_json(sess / n))
        if summary.get("scope") == "non_campaign_test":
            continue
        name = str(summary.get("mission_name") or overrides.get("uppdrag") or "")
        code = overrides.get("uppdrag") or mission_code(name) or mission_code(sess.name)
        if not code:
            continue
        items = collect(sess, code)
        if not items:
            continue
        session = str(summary.get("session_id") or next((i["meta"].get("session_id") for i in items if i["meta"].get("session_id")), "") or sess.name)
        fid = "bilder-" + slug(session)
        matches = [p for p in diary if mission_code(p.get("op")) == code]
        own = next((p for p in matches if p.get("session_id") and str(p["session_id"]) == session), None)
        date = overrides.get("datum") or next((str(i["card"].get("kampanjdatum")) for i in items if i["card"].get("kampanjdatum")), "")
        if not date and own:
            date = own.get("datum", "")
        if not date:
            current = read_json(board / "data" / "anslagstavla.json")
            date = str((current.get("läge") or {}).get("kampanjdatum") or current.get("datum") or "")
        if not date and matches:
            date = matches[-1].get("datum", "")
        if not date:
            raise SystemExit(f"{sess.name}: kampanjdatum saknas. Ange --datum ÅÅÅÅ-MM-DD.")
        if date < "1987-01-01":
            continue
        flight = flights.get(fid)
        if not flight:
            flight = {"id": fid, "session": session, "op": code, "datum": date, "bilder": []}
            flights[fid] = flight
        title = re.sub(r"^\s*(?:M[ÖO]|OP)[-_ ]?\d+[A-Za-z]?\s*[-–—:]\s*", "", name, flags=re.I).strip()
        flight.update({
            "op": code,
            "datum": date,
            "titel": clean(title or (matches[-1].get("uppdrag") if matches else "") or code),
            "typ": "ovning" if code.startswith("MÖ") else "skarp",
            "ordning": str(summary.get("started_utc") or items[0]["meta"].get("captured_utc") or session),
        })
        existing = {b["id"]: b for b in flight["bilder"]}
        for n, it in enumerate(items, 1):
            p, meta, card = it["photo"], it["meta"], it["card"]
            bid = slug(p.stem)
            old = existing.get(bid)
            sources = [p, it["front"], it["back"]]
            # Keep previously imported card sides if a partial package omits them.
            h = digest(sources)
            folder = f"assets/anslagstavla/bildarkiv/{slug(code)}/{slug(session)}"
            frame = num(card.get("bildruta") if card.get("bildruta") is not None else meta.get("frame_number")) or n
            entry = dict(old or {})
            entry.update({
                "id": bid,
                "nr": frame,
                "kamera": it["camera"],
                "tid": str(card.get("tid") or meta.get("mission_time_hms") or ""),
                "hojd_m": num(card.get("hojd_m") if card.get("hojd_m") is not None else meta.get("alt_msl_m")),
                "fart_kmh": num(card.get("fart_kmh") if card.get("fart_kmh") is not None else meta.get("tas_kmh")),
            })
            manual = card.get("stalhammars_bedomning")
            if isinstance(manual, str) and manual.strip():
                entry["bedomning"] = clean(manual.strip())
            needed = ["bild", "miniatyr"] + (["fram"] if it["front"] else []) + (["bak"] if it["back"] else [])
            complete = old and all(old.get(k) and (board / old[k]).is_file() for k in needed)
            if not complete or old.get("kalla") != h:
                # Skip unrelated partial overwrite: if source lacks card sides, retain old ones below.
                suffix = h[:8]
                outputs = {
                    "bild": (p, 1600, 80),
                    "miniatyr": (it["front"] or p, 480, 72),
                }
                if it["front"]:
                    outputs["fram"] = (it["front"], 1800, 82)
                if it["back"]:
                    outputs["bak"] = (it["back"], 1800, 88)
                for key, (source, size, quality) in outputs.items():
                    rel = f"{folder}/{bid}-{suffix}-{key}.webp"
                    save_web(source, board / rel, size, quality)
                    changed_files.append(rel)
                    previous = entry.get(key)
                    entry[key] = rel
                    if previous and previous != rel:
                        old_path = board / previous
                        if old_path.is_file() and previous.startswith("assets/anslagstavla/bildarkiv/"):
                            old_path.unlink()
                            changed_files.append(previous)
                entry["kalla"] = h
                if old: updated += 1
                else: added += 1
            existing[bid] = entry
        flight["bilder"] = sorted(existing.values(), key=lambda b: (b.get("nr") or 0, b["id"]))

    index["flygningar"] = sorted(flights.values(), key=lambda f: (f.get("datum", ""), f.get("ordning", ""), f["id"]))
    write_json(index_path, index)
    return added, updated, changed_files

def extract(zpath, dest):
    dest = Path(dest).resolve()
    with zipfile.ZipFile(zpath) as z:
        for info in z.infolist():
            name = info.filename.replace("\\", "/")
            target = (dest / name).resolve()
            if target != dest and dest not in target.parents:
                raise SystemExit(f"Otillåten sökväg i ZIP: {info.filename}")
            if name.endswith("/"):
                continue
            target.parent.mkdir(parents=True, exist_ok=True)
            with z.open(info) as a, open(target, "wb") as b:
                while True:
                    chunk = a.read(1024 * 1024)
                    if not chunk:
                        break
                    b.write(chunk)
    return dest

def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("kallor", nargs="+", help="ZIP-paket, AAR-mapp eller enskild session")
    ap.add_argument("--tavla", default=str(Path(__file__).resolve().parents[2]), help="krigsfall-ost-mappen")
    ap.add_argument("--datum", help="kampanjdatum om det saknas, bara för en enskild session")
    ap.add_argument("--uppdrag", help="uppdragskod, bara för en enskild session")
    args = ap.parse_args()
    overrides = {k: v for k, v in (("datum", args.datum), ("uppdrag", args.uppdrag)) if v}
    total_a = total_u = 0
    for k in args.kallor:
        with tempfile.TemporaryDirectory() as tmp:
            kp = Path(k)
            part = re.search(r"\.part\d{3}$", kp.name)
            if part:
                if kp.suffix != ".part001":
                    continue
                joined = Path(tmp) / "sammanfogad.zip"
                stem = kp.name[:-len(kp.suffix)]
                with open(joined, "wb") as out:
                    i = 1
                    while True:
                        piece = kp.parent / (stem + f".part{i:03d}")
                        if not piece.is_file():
                            break
                        with open(piece, "rb") as inp:
                            shutil.copyfileobj(inp, out)
                        i += 1
                k = str(joined)
            if Path(k).is_file():
                src = extract(k, Path(tmp) / "innehall")
            elif Path(k).is_dir():
                src = Path(k)
            else:
                raise SystemExit(f"Källan finns inte: {k}")
            a, u, _ = import_source(src, args.tavla, overrides)
            total_a += a
            total_u += u
    print(f"Bildarkiv: {total_a} nya bilder, {total_u} uppdaterade.")

if __name__ == "__main__":
    main()
