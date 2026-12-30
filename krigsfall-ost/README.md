# Krigsfall Öst – pilotlogement Bas 90 Sjöbo

Fristående 3D-sajt för den turbaserade DCS-kampanjen **Krigsfall Öst**. Allt innehåll ligger i den här mappen och fungerar som statiska filer på GitHub Pages.

Live: `https://wrigglan.github.io/krigsfall-ost/`

## Lägg till ett dokument

1. Lägg filen under `data/`, till exempel `data/order/obu-002.md`.
2. Lägg till en rad i `data/manifest.json` i listan `poster`.

Ingen kodändring behövs. Läsvyn sorterar nyast överst inom varje kategori.

### Fält i varje post

| Fält | Krävs | Betydelse |
| --- | --- | --- |
| `id` | ja | Unikt id. Används för lässtatus i webbläsaren. |
| `kategori` | ja | `order`, `efterflygning`, `must`, `tidning`, `brev` eller `telefon`. |
| `titel` | ja | Rubrik i högen och i dagboken. |
| `spelvarldsdatum` | ja | Datum i kampanjen, `ÅÅÅÅ-MM-DD`. Styr sorteringen. |
| `publicerad` | nej | Verkligt datum då posten lades in. |
| `typ` | ja | `markdown`, `html`, `pdf` eller `bild`. Tidningsutgivningar byggs från fältet `tidning` och behöver ingen egen post. |
| `fil` | ja | Sökväg relativt `krigsfall-ost/`, till exempel `data/order/obu-002.md`. |
| `sidor` | nej | Lista med sidbilder för tidningar. Om fältet saknas bläddras PDF:en med den inbyggda läsaren. |

Exempel:

```json
{
  "id": "order-obu-002",
  "kategori": "order",
  "titel": "Divisionsorder OP-002",
  "spelvarldsdatum": "1987-01-08",
  "publicerad": "2026-12-30",
  "typ": "pdf",
  "fil": "data/order/obu-002.pdf"
}
```

## Kvällsposten

Tidningen styrs av `tidning.utgivningar` i `data/manifest.json`. Sajten visar den senaste utgivningen vars `datum` är samma dag eller tidigare än kampanjdatumet. Förstasidan i 3D, tooltipen, läsvyn och 2D-läget läser samma post.

Varje utgivning har:

| Fält | Betydelse |
| --- | --- |
| `datum` | Kampanjdag, `ÅÅÅÅ-MM-DD`, från `1987-01-01`. |
| `veckodag` | Veckodag på svenska, till exempel `torsdag`. |
| `upplaga` | Kort upplagenamn, till exempel `Nyårsdagen`. |
| `rubrik` | Förstasidesrubrik. |
| `underrubrik` | Rad under datumlisten. |
| `ingress` | Ingress. |
| `brodtext` | Lista med stycken. |
| `notiser` | Lista med korta notiser. |
| `sidfot` | Rad längst ned. |

Lägg till nästa kampanjdag genom att lägga en ny post sist i `utgivningar`. Ta bara med händelser som redan har spelats. Ospelade uppdrag ska inte stå i tidningen.

## Kartbordet

Kartnålarna läses från `data/lagesbild_sv.json`. Varje post behöver `lat` och `lon`. Svenska förband ritas i blått, kända eller misstänkta fientliga eller okända i rött, civila i gult. Spelvärldsdatum och beredskapsnivå tas från samma fil och står på lappen på kartbordet.

Kartbilden `assets/textures/karta-ostersjon.jpg` är ritad från Natural Earth 1:10m (public domain): Admin 0 – Countries, Lakes och Rivers. Källa: https://www.naturalearthdata.com/. Projektionen och kartans hörn står i `data/karta.json`.

Ytmaterial i 3D-rummet använder CC0-texturer från Poly Haven, nedskalade till 1K och levererade som KTX2 med WebP som reserv: `painted_plaster_wall`, `concrete_floor_01`, `wood_table_worn`, `wool_boucle` och normalen från `fabric_pattern_07`. Papper kommer från ambientCG `Paper001`. Kvällsljuset använder HDRI `evening_road_01_puresky` från Poly Haven. Golv, tak och väggar har lightmaps bakade i Blender Cycles. Skrivbordslampan `industrial_pipe_lamp` och stolen `SchoolChair_01` är CC0-modeller från Poly Haven. Rutigt överkast, frost och enklare reservtexturer är procedurellt ritade. Källor: https://polyhaven.com/ och https://ambientcg.com/.

Flygdräkt m/87, isolerdräkt m/87 och flyghjälm 113A är modellerade efter museifoton som förlaga. Fotona ligger inte i sajten. Förlagor: Flygvapenmuseum FVM.135412, FVM.158113, FVM.123449 och FVM.123444 samt Marinmuseum MM 23573, alla CC BY via DigitaltMuseum.

## Foto i skåpet

Om `assets/madeleine.jpg` finns visas fotot på insidan av skåpdörren, som fotopapper med tejp i hörnen. Saknas filen visas en tom ram med texten `foto saknas`. Byt foto genom att lägga en ny fil på samma sökväg.

## Lokalt

Öppna mappen via en enkel webbserver, eftersom sidan läser JSON och dokument med `fetch`:

```bash
cd krigsfall-ost
python3 -m http.server 8080
```

Gå sedan till `http://localhost:8080/`.

## Styrning

- WASD eller piltangenter för att gå. Klicka i rummet för att titta med musen.
- På mobil: styrplattan nere till vänster för att gå, dra på höger sida för att titta.
- Peka på skåp, hjälm, dräkter, jacka, karta eller foto för en kort text. Texterna står i `foremal` i `data/manifest.json`.

- Dra för att se dig om. Nyp eller skrolla för att zooma. Knapparna tar dig till skrivbord, kartbord, skåp och säng. `?fokus=bed` öppnar sänghörnan.
- Klicka på föremål på skrivbordet, kartbordet eller skåpet.
- **2D-vy** visar samma innehåll utan WebGL. Svaga enheter och webbläsare utan WebGL får 2D-vyn automatiskt.
- Olästa poster markeras med rött gem. Lässtatus sparas i `localStorage`.
