# Krigsfall Öst – anslagstavla

Enkel anslagstavla för kampanjen. Allt styrs från `data/anslagstavla.json`. 3D-logementet finns kvar i git-historiken.

Live: `https://wrigglan.github.io/krigsfall-ost/`

## Lägg till material

1. Lägg filen under `assets/anslagstavla/lappar/`, `tv/` eller `tidningar/`.
2. Lägg en post i rätt sektion i `data/anslagstavla.json`.

Ingen kodändring behövs. Andra agenter kan göra båda stegen via GitHub-API:t.

### Gemensamma fält

| Fält | Krävs | Betydelse |
| --- | --- | --- |
| `id` | ja | Unikt id. Används för oläst-markering i `localStorage`. |
| `uppdrag` | ja | Till exempel `OP000` eller `OP001`. |
| `avsändare` | ja | Stab, Mekaniker, Flygläkare, Underrättelse, Hemvärn, Holm, Ekelund och så vidare. |
| `datum` | ja | `ÅÅÅÅ-MM-DD`. Nyast syns först. |
| `rubrik` | ja | Text på lappen. |
| `typ` | ja | `text`, `bild`, `pdf`, `personlig`, `hemlig`, `video` eller `tidning`. |
| `fil` | nej | Sökväg relativt `krigsfall-ost/`. |
| `text` | nej | Innehåll direkt i JSON, om ingen fil används. |
| `status` | nej | `aktiv` eller `utförd`. Utförda lappar får stämpeln UTFÖRT och hamnar i arkivet. |
| `stämpel` | nej | Till exempel `ORDER`, `HEMLIGT` eller `UTFÖRT`. |

`typ: personlig` ger en egen lappton. `typ: hemlig` visas som kuvert stämplat HEMLIGT. Kuvertet är bara inramning och ska aldrig innehålla något som är hemligt för Stefan själv. `typ: fjärrskrift` visas som telexremsa i versaler. Poster med datum efter `läge.datum` syns inte.

### Sektionen `läge`

| Fält | Betydelse |
| --- | --- |
| `datum` | Kampanjdag. Styr almanackan. |
| `tid` | `morgon`, `dag` eller `natt`. Styr ljuset på tavlan. |
| `klocka` | `TT:MM` på den analoga klockan. |
| `beredskap` | Objekt med `krigsmakten`, `krigsmaktenTid`, `division`, `divisionTid` och `incident`. Startläge: GRUNDBEREDSKAP (24 TIM) och TIDSBESTÄMD 60 MIN. Samma fält tänder lampan i armaturen ovanför tavlan. Incidentraden visas som `INCIDENTBEREDSKAP: upprätthålls`. |
| `väder` | Text på lägesbrädet. |
| `viggen` | Antal flygbara Viggen. |
| `senasteUppdrag` | Uppdrag som rings in på almanackan. |

### Sektionen `karta`

Kartan visar bara uppdrag med `spelat: true`. Varje uppdrag har `id`, `rubrik`, `datum`, `lat` och `lon`. Projektionen står i samma sektion.

### TV och tidningar

TV-poster har `typ: video` och `fil` som pekar på en MP4. Första inslaget:

`krigsfall-ost/assets/anslagstavla/tv/1986-11-15-barseback.mp4`

Första inslaget ligger redan på den sökvägen. Saknas en senare fil visas en platshållare. Tidningar har `typ: tidning` och en markdown-fil. Lägg bara in nummer med händelser som redan har spelats.

## Ljud

Radion är av som standard. Signalen är syntetiserad i webbläsaren.

## Foto

`assets/madeleine.jpg` sitter som ett litet foto i hörnet. Byt inte ut filen om den ska vara orörd.

## Lokalt

```bash
cd krigsfall-ost
python3 -m http.server 8080
```

Texturer: kork `Cork001`, trä `Wood049` och papper `Paper001` från ambientCG, CC0. Kartan är ritad från Natural Earth 1:10m.
