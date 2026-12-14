// Swedish instructions, shared by the page and LASMIG.txt.
// Steps follow Tesla's light-show README (USB layout, Toybox, audio rate, debug title).

export function guideDocument(opts = {}) {
  const audioName = opts.audioName || "lightshow.mp3 eller lightshow.wav";
  const model = opts.modelName || "den bil du valt";
  const steps = [
    {
      id: "steg-1",
      n: "01",
      title: "Skapa showen",
      lead: "Allt sker här i webbläsaren. Filen lämnar aldrig datorn.",
      blocks: [
        "Välj bil. Skirnir är en Model Y Juniper, och den är förvald.",
        "Välj ljud. MP3, WAV, FLAC, OGG och M4A/AAC fungerar. Tesla spelar bara MP3 eller WAV i 44,1 kHz. En fil som redan är 44,1 kHz läggs in oförändrad som lightshow.mp3 eller lightshow.wav. Allt annat, även om takten är okänd, görs om till lightshow.wav, 16-bitars PCM i 44 100 Hz.",
        "Välj stil: Lugn, Party eller Max. Takt och styrka går att dra i. Kryssa i lamporna som ska vara med. Rörelser är av tills du själv slår på dem.",
        "I rutnätet kan du tända eller släcka enskilda slag, och byta kommando på rörelser. Symmetri speglar vänster och höger.",
        "Kontrollera att rutan säger att filen är godkänd mot Teslas validator. Ladda sedan ner ZIP-filen.",
        `Den här exporten är gjord för ${model}. Ljudfilen i paketet heter ${audioName}.`,
      ],
    },
    {
      id: "steg-2",
      n: "02",
      title: "Formatera USB-minnet",
      lead: "Tesla tar inte NTFS. I Windows ska minnet vara exFAT eller FAT32.",
      blocks: [
        "Sätt i USB-minnet i datorn.",
        "Öppna Utforskaren.",
        "Högerklicka på USB-enheten.",
        "Välj Formatera.",
        "Under Filsystem väljer du exFAT. FAT32 går också. Välj inte NTFS.",
        "Klicka på Starta. Allt på minnet raderas.",
        "Tesla kräver att roten inte innehåller en mapp som heter TeslaCam. Den finns ofta om minnet använts till Sentry eller Dashcam, och då hittar bilen inte ljusshowen. Formateringen tar bort den. Använd ett annat minne om dashcam-mappen måste vara kvar.",
        "Roten får inte heller innehålla kartuppdateringar eller mjukvaruuppdateringar till bilen.",
      ],
    },
    {
      id: "steg-3",
      n: "03",
      title: "Lägg mappen på minnet",
      lead: "Bilen letar efter en mapp med exakt det här namnet, i rot.",
      blocks: [
        "Packa upp ZIP-filen.",
        "Kopiera mappen LightShow till rot på USB-minnet, inte till en undermapp. På minnet ska det alltså se ut så här: USB:\\LightShow\\",
        "Mappnamnet är skiftlägeskänsligt: LightShow, med stort L och stort S.",
        `I mappen ska det finnas exakt två filer: lightshow.fseq och ${audioName}. Namnen måste matcha varandra.`,
        "LASMIG.txt ligger bredvid mappen i ZIP-filen. Den ska inte in i LightShow.",
      ],
    },
    {
      id: "steg-4",
      n: "04",
      title: "Sätt i minnet i bilen",
      lead: "En port fram, eller porten i handskfacket.",
      blocks: [
        "Sätt i minnet i en USB-port fram, en USB-C-port fram, eller USB-porten i handskfacket.",
        "Vänta några sekunder så att bilen hinner läsa minnet.",
      ],
    },
    {
      id: "steg-5",
      n: "05",
      title: "Starta showen",
      lead: "Bilen ska stå i Park.",
      blocks: [
        "Ställ bilen i Park.",
        "Öppna Leksakslådan (Toybox).",
        "Välj Ljusshow (Light Show).",
        "Tryck på Schemalägg show (Schedule Show).",
        "Välj showen från USB-minnet i listan och starta.",
        "Om rubriken säger Custom Light Show har bilen hittat showen. Om den bara säger Light Show uppfylls inte kraven på format, mapp eller filnamn.",
        "Ljudet spelas bara ur kupéns högtalare. Höj volymen i bilen.",
        "I dagsljus syns lamporna dåligt. Ställ bilen i skugga och låt strålkastarna vara på, inte bara i autoläge.",
        "Om du slagit på rörelser: stå inte nära bilen och håll fritt runt baklucka, dörrar, fönster, speglar och laddlucka. Gränser per show, räknat var för sig: baklucka 6, speglar 20, laddlucka 3, fönster 6, dörrhandtag 20, framdörrar 6, falcondörrar 6. Bara öppna, stäng och dans räknas.",
      ],
    },
    {
      id: "steg-6",
      n: "06",
      title: "Om något strular",
      lead: "Börja med mappnamn, filnamn och filsystem.",
      blocks: [
        "Showen syns inte i listan: kontrollera att mappen heter LightShow, att filerna heter lightshow.fseq och lightshow.mp3 eller lightshow.wav, att minnet är exFAT eller FAT32 och inte NTFS, att TeslaCam inte ligger i roten, och att det inte finns kart- eller mjukvarufiler. Rubriken Light Show i stället för Custom Light Show betyder att bilen inte godkänner minnet.",
        "Bilen klagar på sekvensfilen: kör kontrollen här igen. Filen ska vara okomprimerad FSEQ v2, 200 kanaler, 20 millisekunder per bildruta, högst 4 timmar.",
        "Ljudet spelas inte eller hamnar ur takt: Tesla spelar bara MP3 eller WAV i 44,1 kHz. Filnamnet måste matcha fseq-filen. Ljudet kommer bara ur kupén, så kontrollera volymen. En fil som redan är 44,1 kHz följer med som den är. Annat ljud görs om till lightshow.wav i 44 100 Hz.",
      ],
    },
  ];
  return { steps, audioName, model };
}

export function guidePlain(opts = {}) {
  const doc = guideDocument(opts);
  const lines = [
    "SKIRNIR LIGHT SHOW STUDIO",
    "Så får du ljusshowen att spela i bilen",
    "",
    `Bil: ${doc.model}`,
    `Ljudfil i mappen LightShow: ${doc.audioName}`,
    "",
    "Tesla läser en mapp som heter LightShow i rot på ett USB-minne",
    "formaterat som exFAT eller FAT32. NTFS fungerar inte.",
    "",
  ];
  for (const step of doc.steps) {
    lines.push(`${step.n}  ${step.title.toUpperCase()}`);
    lines.push(step.lead);
    lines.push("");
    step.blocks.forEach((block, i) => {
      lines.push(`${i + 1}. ${block}`);
    });
    lines.push("");
  }
  lines.push("Källa för kraven: github.com/teslamotors/light-show");
  lines.push("");
  return lines.join("\r\n");
}
