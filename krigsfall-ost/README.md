# Krigsfall Öst – anslagstavla

Enkel anslagstavla för kampanjen. Allt styrs från `data/anslagstavla.json`. 3D-logementet finns kvar i git-historiken.

Live: `https://wrigglan.github.io/krigsfall-ost/`

## Lägg till material

1. Lägg filen under `assets/anslagstavla/lappar/`, `tv/`, `radio/`, `tidningar/` eller `vykort/`.
2. Lägg en post i rätt sektion i `data/anslagstavla.json`.

Ingen kodändring behövs. Andra agenter kan göra båda stegen via GitHub-API:t.

### Gemensamma fält

| Fält | Krävs | Betydelse |
| --- | --- | --- |
| `id` | ja | Unikt id. Används för oläst-markering i `localStorage`. |
| `uppdrag` | ja | Till exempel `OP000` eller `OP001`. |
| `avsändare` | ja | Stab, Mekaniker, Flygläkare, Underrättelse, Hemvärn, Holm, Ekelund och så vidare. |
| `datum` | ja | `ÅÅÅÅ-MM-DD`. Nyast syns först. |
| `klockslag` | nej | `TT:MM`. Sorterar flera poster samma dag. Senare klockslag syns först. |
| `ordning` | nej | Heltal. Används när datum och klockslag är lika. Högre tal syns först. |
| `rubrik` | ja | Text på lappen. |
| `typ` | ja | `text`, `bild`, `pdf`, `personlig`, `hemlig`, `fjärrskrift`, `divisionsorder`, `tjänstgöringslista`, `permissionslista`, `väderprognos`, `flygplansstatus`, `sambandsschema`, `spaningsfoto`, `fra-utdrag`, `video`, `radio` eller `tidning`. |
| `fil` | nej | Sökväg relativt `krigsfall-ost/`. |
| `text` | nej | Innehåll direkt i JSON, om ingen fil används. |
| `textfil` | nej | Extra markdown, till exempel bildtext till `spaningsfoto`. |
| `status` | nej | `aktiv` eller `utförd`. Utförda lappar får stämpeln UTFÖRT och hamnar i arkivet. |
| `stämpel` | nej | Till exempel `ORDER`, `HEMLIGT` eller `UTFÖRT`. |
| `sidor` | nej | WebP-sidor, en bild per sida, med bläddring. Används för tidning och inskannade order. |
| `pdf` | nej | Original-PDF. Visas som nedladdningslänk under sidorna. |
| `exempel` | nej | `true` märker en exempellapp i data. Ordet exempel syns inte på tavlan. |

`typ: personlig` ger en egen lappton. `typ: hemlig` visas som kuvert stämplat HEMLIGT. Kuvertet är bara inramning och ska aldrig innehålla något som är hemligt för Stefan själv. `typ: fjärrskrift` och `typ: fra-utdrag` visas som telexremsa i versaler. Poster med datum efter `läge.datum` syns inte.

### Lapptyper med egen stil

| `typ` | Utseende |
| --- | --- |
| `divisionsorder` | Order med röd kant och stämpeln HEMLIG. Skannade sidor läggs i `sidor`. |
| `tjänstgöringslista` | Lila stencil med tabell. Markdown-tabeller med `|` stöds. Skannade sidor läggs i `sidor`. |
| `permissionslista` | Ljus permissionslapp, gärna med tabell. |
| `väderprognos` | Grön flygväderblankett. |
| `flygplansstatus` | Verkstadskort med individnummer. |
| `sambandsschema` | Röd kant och stämpeln HEMLIG. |
| `spaningsfoto` | Svartvitt foto med hörnfästen. `fil` är bilden, `textfil` är bildtexten. |
| `fra-utdrag` | Fjärrskrift. |

Tavlan har exempel på varje ny typ, daterade senast 1986-12-30. Innehållet är ofarligt övningsmaterial. Flygväderprognosen för OP-001 gäller 1 januari 1987 och visas som aktuellt väder från 30 december 1986. Julaftonsprognosen för OP-JUL86 ligger i arkivet. Väderlappen från 30/12 står kvar.

### Sektionen `vykort`

Vykorten sitter i en egen hörna på tavlan. Klick vänder kortet mellan framsida och baksida. Äldre synliga kort hamnar i en lista under hörnan. Samma datumfilter som övriga poster gäller. Saknas kort visas en tom hörna med etiketten `Post`.

| Fält | Krävs | Betydelse |
| --- | --- | --- |
| `id` | ja | Unikt id. |
| `fram` | ja | Bild på framsidan, under `assets/anslagstavla/vykort/`. |
| `bak` | ja | Bild på baksidan. |
| `avsändare` | ja | Till exempel `Hemifrån`. |
| `datum` | ja | `ÅÅÅÅ-MM-DD`. |
| `op` | ja | Uppdrag, till exempel `OP000`. |
| `klockslag` | nej | `TT:MM`. |
| `ordning` | nej | Heltal för sortering samma dag. |

```json
{
  "id": "vykort-1986-12-30-hem",
  "fram": "assets/anslagstavla/vykort/1986-12-30-hem-fram.webp",
  "bak": "assets/anslagstavla/vykort/1986-12-30-hem-bak.webp",
  "avsändare": "Hemifrån",
  "datum": "1986-12-30",
  "op": "OP000"
}
```

Sortering inom samma dag: först `klockslag`, sedan `ordning`, sedan ORDER-stämpel, sedan `id`.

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

Kartan visar bara uppdrag med `spelat: true` och datum på eller före `läge.datum`. Varje uppdrag har `id`, `rubrik`, `datum`, `lat` och `lon`. `klockslag` och `ordning` får användas här också. Projektionen står i samma sektion. I startläget 1986-12-30 sitter nålar på Bas 90 Revinge och OP000. I grundberedskap utgår divisionen från Revinge. Från LYSTRING omgrupperas den till Bas 90 Sjöbo.

### Sektionen `flygdagbok`

Flygdagboken ligger som en blågrå tjänstebok på tavlan. Klick öppnar grad, utmärkelser och logg.

| Fält | Betydelse |
| --- | --- |
| `pilot`, `anrop`, `forband` | Namn, anrop och förband. |
| `grad` | `Löjtnant`, `Kapten`, `Major` eller `Överstelöjtnant`. |
| `nasta_grad` | Nästa grad i stegen. |
| `flygtimmar_totalt`, `uppdrag_totalt` | Summering. Tavlan räknar om från synliga poster. |
| `utmarkelser` | Lista med `namn`, `datum` och `motivering`. |
| `poster` | Genomförda flygningar: `datum`, `op`, `individ`, `uppdrag`, `flygtid_min`, `resultat`, `anteckning`. |

Startläget är en noll-loggbok. Bara poster från 1987-01-01 och framåt, med datum på eller före `läge.datum`, och som inte är märkta `Planerat`, visas. Oflugna uppdrag, hemliga dokument och slutvillkor hör inte hemma här. När `campaign_state.json` finns uppdateras grad, logg och omnämnanden därifrån efter genomfört uppdrag.

### TV, radio och tidningar

TV-poster har `typ: video` och `fil` som pekar på en MP4. Första inslaget:

`krigsfall-ost/assets/anslagstavla/tv/1986-11-15-barseback.mp4`

Första inslaget ligger redan på den sökvägen. Saknas en senare fil visas en platshållare.

Radioposter ligger i sektionen `radio` och har `typ: radio`. Ljudfilen läggs under `assets/anslagstavla/radio/`, till exempel:

```json
{
  "id": "radio-1987-01-01-morgon",
  "uppdrag": "OP001",
  "avsändare": "Radio",
  "datum": "1987-01-01",
  "klockslag": "07:00",
  "ordning": 10,
  "rubrik": "Morgonsändning",
  "typ": "radio",
  "fil": "assets/anslagstavla/radio/1987-01-01-morgon.mp3"
}
```

Tom lista visar `Inga sändningar än`. Texten `Nytt inslag har kommit` visas bara när ett TV- eller radioinslag daterat samma dag som `läge.datum` är oläst.

Tidningar har `typ: tidning`. Om `sidor` finns visas en WebP-bild per sida med bläddring:

```json
{
  "id": "kp-1987-01-02",
  "uppdrag": "OP001",
  "avsändare": "Kvällsposten",
  "datum": "1987-01-02",
  "klockslag": "18:00",
  "rubrik": "Rubrik efter flygningen",
  "typ": "tidning",
  "sidor": [
    "assets/anslagstavla/tidningar/1987-01-02-1.webp",
    "assets/anslagstavla/tidningar/1987-01-02-2.webp"
  ]
}
```

Saknas `sidor` visas markdown från `fil` eller `text`. Lägg bara in nummer med händelser som redan har spelats. Om ingen tidning är tillåten för kampanjdagen visar tidningsdelen `Nästa nummer kommer efter första flygningen`.

## Ljud

Ljudet är på som standard för besökare utan sparat val. Ett sparat val i `localStorage` under nyckeln `krigsfall-ost-ljud` gäller fortfarande, både på och av. Signalen är syntetiserad i webbläsaren och spelas efter första klick eller tryck om webbläsaren kräver en användargest.

## Foto

`assets/madeleine.jpg` sitter som ett litet foto i hörnet. Byt inte ut filen om den ska vara orörd.

## Lokalt

```bash
cd krigsfall-ost
python3 -m http.server 8080
```

Texturer: kork `Cork001`, trä `Wood049` och papper `Paper001` från ambientCG, CC0. Kartan är ritad från Natural Earth 1:10m.
