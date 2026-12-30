import { escapeHtml, renderMarkdown } from "./markdown.js";
import { utgivningHtml } from "./tidning.js";

const STORE_KEY = "krigsfall-ost-last";

export function loadReadIds() {
  try {
    const raw = JSON.parse(localStorage.getItem(STORE_KEY) || "[]");
    return new Set(Array.isArray(raw) ? raw : []);
  } catch {
    return new Set();
  }
}

export function saveReadIds(ids) {
  localStorage.setItem(STORE_KEY, JSON.stringify([...ids]));
}

export function sortNewest(posts) {
  return [...posts].sort((a, b) => {
    const da = `${a.spelvarldsdatum || ""} ${a.publicerad || ""} ${a.id}`;
    const db = `${b.spelvarldsdatum || ""} ${b.publicerad || ""} ${b.id}`;
    return db.localeCompare(da, "sv");
  });
}

export function sortChrono(posts) {
  return [...posts].sort((a, b) => {
    const da = `${a.spelvarldsdatum || ""} ${a.publicerad || ""} ${a.id}`;
    const db = `${b.spelvarldsdatum || ""} ${b.publicerad || ""} ${b.id}`;
    return da.localeCompare(db, "sv");
  });
}

const CATEGORY_LABEL = {
  order: "Ordermapp",
  efterflygning: "Efter flygning",
  must: "MUST-kuvert",
  tidning: "Kvällsposten",
  brev: "Brev och lappar",
  telefon: "Telefonmeddelanden",
  dagbok: "Dagboken",
};

export function categoryLabel(key) {
  return CATEGORY_LABEL[key] || key;
}

export class Reader {
  constructor({ posts, readIds, onChange }) {
    this.posts = posts;
    this.readIds = readIds;
    this.onChange = onChange;
    this.root = document.getElementById("reader");
    this.title = document.getElementById("reader-title");
    this.meta = document.getElementById("reader-meta");
    this.body = document.getElementById("reader-body");
    this.page = 1;
    this.pdfDoc = null;
    document.getElementById("reader-close").addEventListener("click", () => this.close());
    this.root.addEventListener("click", (ev) => {
      if (ev.target === this.root) this.close();
    });
    window.addEventListener("keydown", (ev) => {
      if (ev.key === "Escape" && this.root.classList.contains("open")) this.close();
    });
  }

  isRead(id) {
    return this.readIds.has(id);
  }

  markRead(id) {
    if (!id || this.readIds.has(id)) return;
    this.readIds.add(id);
    saveReadIds(this.readIds);
    this.onChange?.();
  }

  openCategory(kategori) {
    const items = sortNewest(this.posts.filter((p) => p.kategori === kategori));
    this.title.textContent = categoryLabel(kategori);
    this.meta.textContent = items.length ? `${items.length} handlingar · nyast överst` : "Tomt";
    if (!items.length) {
      this.body.innerHTML = `<p>Inget inlagt ännu.</p>`;
    } else {
      this.body.innerHTML = items.map((p) => this.listButton(p)).join("");
      this.body.querySelectorAll("[data-open]").forEach((btn) => {
        btn.addEventListener("click", () => this.openPost(btn.dataset.open));
      });
    }
    this.show();
  }

  openDiary() {
    const items = sortChrono(this.posts);
    this.title.textContent = "Dagboken";
    this.meta.textContent = "Kronologisk lista över allt som kommit till logementet";
    this.body.innerHTML = items.map((p) => this.listButton(p, true)).join("") || "<p>Dagboken är tom.</p>";
    this.body.querySelectorAll("[data-open]").forEach((btn) => {
      btn.addEventListener("click", () => this.openPost(btn.dataset.open));
    });
    this.show();
  }

  listButton(post, withCategory = false) {
    const unread = !this.isRead(post.id);
    const cat = withCategory ? ` · ${categoryLabel(post.kategori)}` : "";
    return `<button type="button" class="list-item" data-open="${escapeHtml(post.id)}">
      <span><strong>${escapeHtml(post.titel)}</strong><br><span class="meta">${escapeHtml(post.spelvarldsdatum || "")}${cat}</span></span>
      ${unread ? '<span class="clip">● OLÄST</span>' : "<span>läst</span>"}
    </button>`;
  }

  async openPost(id) {
    const post = this.posts.find((p) => p.id === id);
    if (!post) return;
    this.markRead(post.id);
    this.title.textContent = post.titel;
    this.meta.textContent = [
      categoryLabel(post.kategori),
      post.spelvarldsdatum,
      post.publicerad ? `inlagt ${post.publicerad}` : "",
    ].filter(Boolean).join(" · ");
    this.body.innerHTML = "<p>Öppnar handlingen…</p>";
    this.show();
    try {
      await this.renderPost(post);
    } catch (err) {
      this.body.innerHTML = `<p>Handlingen kunde inte öppnas.</p><p class="meta">${escapeHtml(err.message || "")}</p>`;
    }
  }

  async renderPost(post) {
    const stamp = post.kategori === "order" || post.kategori === "must" || post.kategori === "efterflygning"
      ? '<div class="stamp">HEMLIG</div>'
      : "";
    if (post.typ === "markdown") {
      const text = await fetchText(post.fil);
      this.body.innerHTML = `<article class="paper-doc">${stamp}${renderMarkdown(text)}</article>`;
      return;
    }
    if (post.typ === "html") {
      this.body.innerHTML = `${stamp}<iframe class="doc-frame" sandbox="allow-same-origin" src="${escapeHtml(post.fil)}" title="${escapeHtml(post.titel)}"></iframe>
        <p><a class="dl" href="${escapeHtml(post.fil)}" download>Ladda ned</a></p>`;
      return;
    }
    if (post.typ === "bild") {
      this.body.innerHTML = `${stamp}<img class="page-image" src="${escapeHtml(post.fil)}" alt="${escapeHtml(post.titel)}">
        <p><a class="dl" href="${escapeHtml(post.fil)}" download>Ladda ned</a></p>`;
      return;
    }
    if (post.typ === "utgivning") {
      this.body.innerHTML = utgivningHtml(post.utgivning);
      return;
    }
    if (post.typ === "pdf") {
      await this.renderPdf(post);
      return;
    }
    this.body.innerHTML = `<p>Okänd handlingstyp.</p>`;
  }

  async renderPdf(post) {
    this.page = 1;
    const pages = Array.isArray(post.sidor) ? post.sidor : null;
    const draw = async () => {
      const total = pages ? pages.length : (this.pdfDoc ? this.pdfDoc.numPages : 1);
      this.page = Math.min(Math.max(1, this.page), total);
      let media = "";
      if (pages) {
        media = `<img class="page-image" src="${escapeHtml(pages[this.page - 1])}" alt="${escapeHtml(post.titel)}, sida ${this.page}">`;
      } else if (this.pdfDoc) {
        media = `<canvas class="pdf-canvas" id="pdf-canvas"></canvas>`;
      }
      this.body.innerHTML = `
        <div class="pager">
          <button type="button" id="prev-page">Föregående sida</button>
          <span>Sida ${this.page} av ${total}</span>
          <button type="button" id="next-page">Nästa sida</button>
          <a class="dl" href="${escapeHtml(post.fil)}" target="_blank" rel="noopener">Visa PDF</a>
          <a class="dl" href="${escapeHtml(post.fil)}" download>Ladda ned PDF</a>
        </div>
        ${media}
        <details>
          <summary>Visa PDF i läsvyn</summary>
          <iframe class="doc-frame" src="${escapeHtml(post.fil)}" title="${escapeHtml(post.titel)}"></iframe>
        </details>`;
      this.body.querySelector("#prev-page").onclick = () => { this.page -= 1; draw(); };
      this.body.querySelector("#next-page").onclick = () => { this.page += 1; draw(); };
      if (!pages && this.pdfDoc) {
        const canvas = this.body.querySelector("#pdf-canvas");
        const pdfPage = await this.pdfDoc.getPage(this.page);
        const viewport = pdfPage.getViewport({ scale: 1.25 });
        canvas.width = viewport.width;
        canvas.height = viewport.height;
        await pdfPage.render({ canvasContext: canvas.getContext("2d"), viewport }).promise;
      }
    };

    if (!pages) {
      if (!window.pdfjsLib) throw new Error("PDF-läsaren saknas");
      window.pdfjsLib.GlobalWorkerOptions.workerSrc = "js/vendor/pdf.worker.min.js";
      this.pdfDoc = await window.pdfjsLib.getDocument(post.fil).promise;
    }
    await draw();
  }

  show() {
    this.root.classList.add("open");
  }

  close() {
    this.root.classList.remove("open");
  }
}

async function fetchText(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Kunde inte läsa ${url}`);
  return res.text();
}
