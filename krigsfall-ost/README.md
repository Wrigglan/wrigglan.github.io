# Krigsfall Öst – anslagstavla

Enkel anslagstavla för kampanjen. Allt styrs från `data/anslagstavla.json`. 3D-logementet finns kvar i git-historiken.

Live: `https://wrigglan.github.io/krigsfall-ost/`

## Operationskarta

Kartan hänger som en projektorduk i överkant av tavlan. Underlaget är förrenderat i repot, utan karttjänst vid visning: GSHHG:s kustlinjer i full upplösning, Natural Earth 10m för sjöar, floder, gränser, orter och relief, samt djup ur ETOPO 2022 där GEBCO ingår. GSHHG valdes för skarpa kuster vid inzoomning, Natural Earth för fria ortnamn och relief, och ETOPO för djupkurvor i samma öppna höjdmodell som GEBCO. Projektionen är Lambert konform, samma för kartbild, nålar och rutter. Bladet GermanyCW täcker den spelbara DCS-kartan från Nordsjön till Polen och från södra Tyskland till södra Sverige. Startvyn är södra Östersjön och Skåne–Bornholm. Ett andra blad visar Kola–Norrbotten.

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
| `status` | nej | `aktiv` eller `utförd`. Utförda lappar får stämpeln UTFÖRT och räknas som arkiverade tills de läggs tillbaka. |
| `arkiverad` | nej | `true` lägger posten i arkivet från början. Besökarens eget arkivval i `localStorage` går före. |
| `stämpel` | nej | Till exempel `ORDER`, `HEMLIGT` eller `UTFÖRT`. |
| `sidor` | nej | WebP-sidor, en bild per sida, med bläddring. Används för tidning och inskannade order. |
| `pdf` | nej | Original-PDF. Visas som nedladdningslänk under sidorna. |
| `exempel` | nej | `true` märker en exempellapp i data. Ordet exempel syns inte på tavlan. |
| `ersatt` | nej | `true` döljer posten på tavlan och i arkivet när en nyare lapp har ersatt den. |

`typ: personlig` ger en egen lappton. `typ: hemlig` visas som kuvert stämplat HEMLIGT. Kuvertet är bara inramning och ska aldrig innehålla något som är hemligt för Stefan själv. `typ: fjärrskrift` och `typ: fra-utdrag` visas som telexremsa i versaler. Poster med datum efter kampanjdagen syns inte. Kampanjdagen är `läge.kampanjdatum`.

### Konsekvenser

Alla följder av Stefans val sätts upp på tavlan utan särskilt godkännande per lapp: tillrättavisningar, flygförbud, sjukkvarter i hemmet, permission, markställda flygplan och andra beslut. Varje följd blir en egen lapp i lappar.

- En post visas från och med sitt `datum`, när `läge.kampanjdatum` har nått den dagen. Samma kampanjdatum gäller för tavlan, tidningar, TV, radio, vykort, karta och flygdagbok. `visaFran` är ett äldre valfritt fält som fortfarande låter en post synas tidigare; det behövs inte för vanliga poster.
- Den översta sektionen konsekvenser visar en samlad lapp. På skrivbordet sitter den till höger på lägesbrädet, på mindre skärmar först på korktavlan. Den har rubrik, datum, valfri visaFran och rader. Varje rad har unikt id, etikett, text, status (aktiv eller avslutad) och valfri lapp, som är id för den lapp som öppnas vid klick.
- Uppdatera motsvarande rad när ett beslut ändras. Sätt status till avslutad först när beslutet faktiskt har upphört. Ingen rad avslutas automatiskt när ett datum passerar. Är alla rader avslutade döljs statuslappen.
- Sätt den enskilda lappen till arkiverad true, eller status utförd, när den inte längre gäller. Den finns då kvar i arkivet.

## Tavloinnehåll

Den här regeln gäller framåt för vad som sitter uppe på tavlan.

- En rättelse ersätter föregående utgåva. Den tidigare utgåvan arkiveras och går att läsa i arkivet.
- Följesedlar arkiveras direkt.
- Ingen separat permissionslista, inget klargöringsprotokoll och ingen flygplansstatus sätts upp.
- Bara den senaste utgåvan av en bildtolkning visas.
- Rutinmässiga hälsobedömningar sätts inte upp.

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

Tavlan har exempel på varje ny typ, daterade senast 1986-12-30. Innehållet är ofarligt övningsmaterial. Flygväderprognosen för OP-001 gäller 1 januari 1987 och visas som aktuellt väder från 30 december 1986. Julaftonsprognosen för OP-JUL86 och väderlappen från 30/12 ligger i arkivet.

### Sektionen `vykort`

Vykorten sitter i en egen hörna på tavlan. Första klick öppnar kortet förstorat med framsidan. Nästa klick vänder det till baksidan. Ett tredje klick stänger kortet och lägger tillbaka det på tavlan. X, Esc och klick utanför stänger när som helst. Baksidans text ligger i `meddelande` och adressen i `adress`, satt med det lokala typsnittet Caveat. Äldre synliga kort hamnar i en lista under hörnan. Samma datumfilter som övriga poster gäller. Saknas kort visas en tom hörna med etiketten `Post`.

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
| `meddelande` | nej | Rader med handskriven text på baksidan. |
| `adress` | nej | Adressrader på baksidan. |
| `arkiverad` | nej | `true` lägger kortet i arkivet från början. |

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
| `kampanjdatum` | ÅÅÅÅ-MM-DD. Kartbordets kampanjdatum. Styr rubrikraden, klockans datum, almanackan, Läge och vilka poster som syns. Ändra detta fält varje gång kartbordet flyttar kampanjens datum. |
| `kampanjtid` | Valfritt klockslag, TT:MM. När fältet är `null` eller saknas visar klockan aktuell tid i `läge.tidszon`. |
| `datum` | Äldre fält. Används bara om `kampanjdatum` saknas. |
| `tid` | `morgon`, `dag` eller `natt`. Styr ljuset på tavlan. |
| `klocka` | Äldre fält. Tavlan visar inte längre en fast tid härifrån. |
| `tidszon` | Tidszon för kampanjklockan. Standard `Europe/Stockholm`. |
| `årBakåt` | Äldre fält. Används bara om inget kampanjdatum alls finns i data. |
| `uppdragsklocka` | Uppdragsklocka. `aktiv: true` och ifylld `verklig_start` får tavlans klocka att visa uppdragstid. |
| `beredskap` | Objekt med `krigsmakten`, `krigsmaktenTid`, `division`, `divisionTid` och `incident`. Startläge: GRUNDBEREDSKAP (24 TIM) och TIDSBESTÄMD 60 MIN. Samma fält tänder lampan i armaturen ovanför tavlan. Incidentraden visas som `INCIDENTBEREDSKAP: upprätthålls`. |
| `beredskapsnivaer` | Skalan från lugnt till larm. Varje nivå har `id`, `etikett` och `farg`: `fred`, `grund`, `lystring`, `givakt`, `partiell` eller `allman`. FRED är lägsta nivån, normal fredstid med fredsflottiljer och incidentberedskap. Samma färg används på lampan, plexitavlans beredskapsrad och basnålen. |
| `väder` | Text på plexitavlan Läge. |
| `viggen` | Reservtal för flygbara Viggen. Tavlan räknar i första hand från det synliga verkstadskortet, till exempel raden `Flygbara: 14 av 14 AJ 37`. |
| `senasteUppdrag` | Senaste uppdrag. Almanackan ringar in `läge.kampanjdatum` och markerar genomförda flygningar från `flygdagbok.poster`. |

### Sektionen `karta`

Kartan visar basnålar från `karta.uppdrag` med `spelat: true` och datum på eller före kampanjdagen. En bas kan ha `typ: bas` och `beredskap`, så nålen får nivåns färg. Basnålarna har inget garn sinsemellan. Flugna uppdrag kommer från `flygdagbok.poster`: en synlig post med `lat`, `lon` och `bas` får en liten nål och rött ullgarn från startbasen. Etiketten tas från `kartetikett`, annars från `op` och första ordet i `omrade` eller `uppdrag`. Finns `data/rutter/<uppdrag>-rutt.json` ritas planerad rutt som streckad blyertslinje med brytpunkter B1, B2 och vidare, flugen rutt som tunn röd linje och rotetvåans spår som tunn blå linje. Saknas filen ligger garnet kvar från basen till uppdragsområdet. I den förstorade kartan väljer flikarna Alla, Senaste eller ett enskilt uppdrag vilka nålar, garn och rutter som syns. Valet sparas i webbläsaren. Standardvyn täcker ungefär 53,8–56,5°N och 12,2–16,2°O. Projektionen står i samma sektion och måste stämma med kartbilden. I startläget 1986-12-30 sitter nålar på Bas 90 Revinge och Sjöbo. I grundberedskap utgår divisionen från Revinge. Från LYSTRING omgrupperas den till Bas 90 Sjöbo.

### Sektionen `journal`

Patientjournalen ligger i `data/journal/patientjournal-zanders.json`. Nya anteckningar läggs till som nya poster i `sidor`. Tavlan visar bara blad med datum på eller före kampanjdagen. Pärmen kan arkiveras och sättas upp igen. Journalen finns också i arkivet.

### Sektionen `flygdagbok`

Flygdagboken ligger som en mörkblå inbunden bok på tavlan. Klick öppnar pärmen till ett uppslag med grad, utmärkelser och linjerade loggrader. Bläddra med pilar, piltangenter eller svep.

| Fält | Betydelse |
| --- | --- |
| `pilot`, `anrop`, `forband` | Namn, anrop och förband. |
| `grad` | `Löjtnant`, `Kapten`, `Major` eller `Överstelöjtnant`. |
| `nasta_grad` | Nästa grad i stegen. |
| `flygtimmar_totalt`, `uppdrag_totalt` | Summering. Tavlan räknar om från synliga poster. |
| `utmarkelser` | Lista med `namn`, `datum` och `motivering`. |
| `poster` | Genomförda flygningar: `datum`, `op`, `individ`, `uppdrag`, `flygtid_min`, `resultat`, `anteckning`. Valfritt: `bas`, `lat`, `lon`, `omrade`, `kartetikett`, `flygplan`, `rote`, `landningar` och `flygtid_sek` (exakt flygtid i sekunder). En post med koordinat och startbas ritas på kartan. Skriv det som ska synas i tabellen i `resultat` eller `anteckning`. |
| `landningar_totalt` | Summa landningar. Tavlan räknar om från `landningar` i synliga poster. |

Startläget är en noll-loggbok. Bara poster från 1987-01-01 och framåt, med datum på eller före kampanjdagen, och som inte är märkta `Planerat`, visas. Oflugna uppdrag, hemliga dokument och slutvillkor hör inte hemma här. När `campaign_state.json` finns uppdateras grad, logg och omnämnanden därifrån efter genomfört uppdrag.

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
  "kanal": "Radio Malmöhus",
  "fil": "assets/anslagstavla/radio/1987-01-01-morgon.mp3"
}
```

`kanal` är valfritt. Saknas fältet gäller `radiokanaler.standard`, alltså Radio Malmöhus. Bara inslag som uttryckligen anger `P1`, `P2` eller `P3` ställs in på de kanalerna. Frekvens, sändare och förvalsknapp står i `radiokanaler.kanaler`. Nya kanaler läggs till där. När ett inslag väljs glider visaren till kanalens frekvens på skalan 88–108 och rätt förvalsknapp trycks ned: P1 på 1, P2 på 2, P3 på 3 och Radio Malmöhus på 5. Knapp 4 är ledig.

Tom lista visar `Inga sändningar än`. Texten `Nytt inslag har kommit` visas bara när ett TV- eller radioinslag daterat samma dag som kampanjdagen är oläst.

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

## Arkiv

Varje öppnad lapp, tidning och vykort har knappen `Arkivera`. TV- och radioinslag arkiveras från respektive ruta. Arkiverade poster lämnar tavlan och hamnar i en hög per dokumenttyp, till exempel Telex, Divisionsorder, Verkstadskort, Väderprognos, FRA-utdrag, Tidning, Radio och Vykort. En ny `typ` får automatiskt en egen hög. TV-inslag läggs i en kartong med VHS-band. Radioinslag läggs i en låda med kassettband. Båda lådorna växer med antalet band. Etiketterna är präglade Dymo-remsor med avsändare, rubrik och datum. Tidningar läggs i facket Tidning, lika stort som de andra facken. Klick på ett band spelar inslaget i TV- eller radiorutan, och `Tillbaka till tavlan` lägger tillbaka det. Klick på en hög, även Tidning, visar posterna. Därifrån går de att läsa igen, och `Tillbaka till tavlan` lägger tillbaka dem.

`Arkivera allt` sitter diskret vid filtren och frågar innan tavlan töms. Valet sparas i `localStorage` under nyckeln `krigsfall-ost-arkiv`, med postens `id` som nyckel. En ny post med nytt `id` syns på tavlan även om äldre poster är arkiverade.

## Kampanjklocka

Klockan, almanackan, Läge och synligheten följer `läge.kampanjdatum`, kartbordets kampanjdatum. Uppdatera fältet när spelet går framåt. Veckodagen är den som gällde kampanjåret. Klockslagen följer aktuell tid i `läge.tidszon`, beräknad med `Intl`, om inte `läge.kampanjtid` anger ett klockslag. Almanackan ringar in kampanjdagen med rött och markerar månadens genomförda uppdrag från flygdagboken med blått.

När `läge.uppdragsklocka.aktiv` är `true` och `verklig_start` är en ISO-tid med offset visar klockans visare och klockslag uppdragets `starttid` plus den verkliga tid som gått sedan `verklig_start`. Datumet under klockan följer fortfarande `läge.kampanjdatum`. OP-namnet står diskret under tiden. Är klockan inte aktiv gäller kampanjklockan. Tavlan hämtar `data/anslagstavla.json` på nytt var 60:e sekund.

## Ljud

Ljudet är på som standard för besökare utan sparat val. Ett sparat val i `localStorage` under nyckeln `krigsfall-ost-ljud` gäller fortfarande, både på och av. Signalen är syntetiserad i webbläsaren och spelas efter första klick eller tryck om webbläsaren kräver en användargest.

## Foto

`assets/madeleine.jpg` sitter snett under klockan som ett privat foto, fäst med ett häftstift. Klick öppnar det förstorat i samma läsare som övriga föremål. Det arkiveras inte. Byt inte ut filen, beskär den inte och ändra den inte. Bara placering och rotation får ändras.

## Lokalt

```bash
cd krigsfall-ost
python3 -m http.server 8080
```

Texturer: kork `Cork001`, trä `Wood049` och papper `Paper001` från ambientCG, CC0. Kartan är ritad från Natural Earth 1:10m.

## Förarregister och personakt

data/forare.json visar förare, grad, division, flygtid från skarpa uppdrag, anmärkningar och tillrättavisningar i anmarkningar. Varje sådan post har typ anmärkning eller tillrättavisning, samt datum, uppdrag, text, av och status (aktiv, noterad eller avslutad). data/personakt.json öppnar Zanders personakt ur samma register.

Flygtiden uppdateras automatiskt ur flygdagbokens skarpa uppdrag för Zanders och ur data/resultat.json för övriga förare. För andra förare kan en flygdagbokspost också ange deltagare, till exempel [{"id":"lindqvist","flygtid_sek":2858}]. Metodövningar visas inte i förarregistret eller personakten; de förs i flygdagboken.

Förarnamn, efternamn och anropssignaler från `data/forare.json` blir länkar på tavlan och i öppnade handlingar. Klick öppnar förarens uppslag i förarregistret. Samma vy nås direkt med `#forare/<id>`, till exempel `#forare/zanders`. Nya förare i registret får länkar utan kodändring.

## Bildarkiv

data/bildarkiv.json innehåller varje flygnings bilder, nedskalade under assets/anslagstavla/bildarkiv/. Bilderna kopplas till flygdagboken via uppdrag (op), datum och session_id. Ange gärna flygningens session_id i flygdagboksposten när samma uppdrag har flugits flera gånger.

Den lokala anslagstavlans server på Viskos startar D:/Arkiv/KrigsfallOst-Tavla/Bildarkiv-Viskos.ps1 -Lage Bevaka. Den kontrollerar avslutade flygningar i archive och test under C:/Users/visko/Documents/DCS-KrigsfallOst-AAR var 30:e sekund och lägger automatiskt nya bilder och spaningskort i den lokala tavlan. Provflygningar med scope: non_campaign_test hoppas över. Kopian i docs/verktyg/Bildarkiv-Viskos.ps1 är samma skript.

Till webbtavlan, när flygdagboken uppdateras efter en flygning:

1. Kör på Viskos: powershell.exe -NoProfile -ExecutionPolicy Bypass -File D:/Arkiv/KrigsfallOst-Tavla/Bildarkiv-Viskos.ps1 -Lage Paketera. Skriptet packar bara nya eller ändrade bilder jämfört med GitHub main och skriver ut sökvägarna. Stora paket delas i delar under 100 MB.
2. Kopiera angivna filer till boxen med CopyToBox.
3. Kör på boxen: python3 krigsfall-ost/docs/verktyg/bildarkiv.py <paket.zip> --tavla krigsfall-ost. Vid delade paket räcker första delen om alla delar ligger i samma mapp.
4. Publicera ändrade bilder och data/bildarkiv.json enligt gällande publiceringsregler.

Ingetdera skriptet publicerar själv till GitHub.
