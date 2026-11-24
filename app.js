/*
 * Lecteur ODT statique pour GitHub Pages.
 * Les noms d’éditions acceptés sont strictement des entiers suivis de .odt.
 */
(() => {
  "use strict";

  // Configurez ces deux valeurs si vous réutilisez le lecteur dans un autre dépôt.
  const REPOSITORY_OWNER = "mdp2014";
  const REPOSITORY_NAME = "journal-college";
  const BRANCH = "main";
  const API_URL = `https://api.github.com/repos/${REPOSITORY_OWNER}/${REPOSITORY_NAME}/contents/journaux`;
  const RAW_BASE = `https://raw.githubusercontent.com/${REPOSITORY_OWNER}/${REPOSITORY_NAME}/${BRANCH}/journaux`;

  const title = document.getElementById("edition-title");
  const meta = document.getElementById("edition-meta");
  const status = document.getElementById("status");
  const content = document.getElementById("journal-content");
  const historyToggle = document.getElementById("history-toggle");
  const historyMenu = document.getElementById("history-menu");
  const historyList = document.getElementById("history-list");

  let editions = [];
  let selectedNumber = null;

  historyToggle.addEventListener("click", () => {
    const expanded = historyToggle.getAttribute("aria-expanded") === "true";
    historyToggle.setAttribute("aria-expanded", String(!expanded));
    historyMenu.hidden = expanded;
  });

  document.addEventListener("click", (event) => {
    if (!event.target.closest(".navigation")) {
      historyToggle.setAttribute("aria-expanded", "false");
      historyMenu.hidden = true;
    }
  });

  async function findEditions() {
    // La liste GitHub est prioritaire : un nouveau fichier est détecté sans toucher au code.
    try {
      const response = await fetch(API_URL, { headers: { Accept: "application/vnd.github+json" } });
      if (!response.ok) throw new Error(`API GitHub : ${response.status}`);
      const entries = await response.json();
      const found = entries
        .filter((entry) => entry.type === "file" && /^\d+\.odt$/i.test(entry.name))
        .map((entry) => Number(entry.name.replace(/\.odt$/i, "")))
        .filter(Number.isSafeInteger);
      if (found.length) return [...new Set(found)].sort((a, b) => b - a);
    } catch (error) {
      console.warn("Impossible de lire l’API GitHub, essai de liste.json.", error);
    }

    // Fallback : liste.json peut contenir [1, 2], ["1.odt", "2.odt"] ou
    // [{"number":1}, {"file":"2.odt"}].
    const fallback = await fetch("journaux/liste.json", { cache: "no-store" });
    if (!fallback.ok) throw new Error("Ni l’API GitHub ni journaux/liste.json ne sont accessibles.");
    const data = await fallback.json();
    const list = Array.isArray(data) ? data : data.editions;
    if (!Array.isArray(list)) throw new Error("Le format de journaux/liste.json est invalide.");
    const numbers = list.map((item) => {
      const value = typeof item === "object" && item !== null ? (item.number ?? item.file) : item;
      const match = String(value).match(/^(\d+)(?:\.odt)?$/i);
      return match ? Number(match[1]) : NaN;
    }).filter(Number.isSafeInteger);
    return [...new Set(numbers)].sort((a, b) => b - a);
  }

  function updateHistory() {
    historyList.replaceChildren();
    editions.forEach((number) => {
      const item = document.createElement("li");
      const link = document.createElement("a");
      link.href = `#edition-${number}`;
      link.textContent = `Édition n°${number}`;
      if (number === selectedNumber) link.setAttribute("aria-current", "page");
      link.addEventListener("click", (event) => {
        event.preventDefault();
        void loadEdition(number);
        historyToggle.setAttribute("aria-expanded", "false");
        historyMenu.hidden = true;
      });
      item.append(link);
      historyList.append(item);
    });
  }

  function setStatus(message = "", isError = false) {
    status.textContent = message;
    status.classList.toggle("error", isError);
  }

  async function loadEdition(number) {
    selectedNumber = number;
    title.textContent = `Édition n°${number}`;
    meta.textContent = "Le journal du collège";
    content.replaceChildren();
    setStatus("Chargement de l’édition…");
    updateHistory();

    try {
      if (!window.JSZip) throw new Error("La bibliothèque de lecture ODT n’a pas pu être chargée.");
      const response = await fetch(`${RAW_BASE}/${number}.odt`);
      if (!response.ok) throw new Error(`Impossible de charger ${number}.odt (HTTP ${response.status}).`);
      const zip = await JSZip.loadAsync(await response.arrayBuffer());
      const documentFile = zip.file("content.xml");
      if (!documentFile) throw new Error("Le fichier ODT ne contient pas content.xml.");
      const xmlText = await documentFile.async("text");
      const xml = new DOMParser().parseFromString(xmlText, "application/xml");
      if (xml.querySelector("parsererror")) throw new Error("Le contenu XML de ce fichier ODT est illisible.");
      const styleMap = await readTextStyles(zip);
      const body = xml.getElementsByTagNameNS("*", "body")[0];
      const textBody = body && body.getElementsByTagNameNS("*", "text")[0];
      if (!textBody) throw new Error("Aucun texte n’a été trouvé dans cette édition.");
      await renderChildren(textBody, content, zip, styleMap);
      setStatus(content.childNodes.length ? "" : "Cette édition est vide.");
    } catch (error) {
      console.error(error);
      setStatus(`${error.message} Vérifiez que le fichier est bien présent dans /journaux.`, true);
    }
  }

  async function readTextStyles(zip) {
    const result = new Map();
    for (const filename of ["styles.xml", "content.xml"]) {
      const file = zip.file(filename);
      if (!file) continue;
      const xml = new DOMParser().parseFromString(await file.async("text"), "application/xml");
      for (const style of Array.from(xml.getElementsByTagNameNS("*", "style"))) {
        const name = style.getAttributeNS("urn:oasis:names:tc:opendocument:xmlns:style:1.0", "name") || style.getAttribute("style:name");
        const props = Array.from(style.children).find((child) => child.localName === "text-properties");
        if (!name || !props) continue;
        const weight = props.getAttribute("fo:font-weight");
        const italic = props.getAttribute("fo:font-style");
        result.set(name, { bold: weight === "bold" || weight === "700", italic: italic === "italic" });
      }
    }
    return result;
  }

  async function renderChildren(source, destination, zip, styles) {
    for (const child of Array.from(source.childNodes)) {
      if (child.nodeType === Node.TEXT_NODE) {
        destination.append(document.createTextNode(child.nodeValue));
      } else if (child.nodeType === Node.ELEMENT_NODE) {
        const rendered = await renderNode(child, zip, styles);
        if (rendered) destination.append(rendered);
      }
    }
  }

  async function renderNode(node, zip, styles) {
    const name = node.localName;
    const blockTags = { p: "p", h: "h2", section: "section", list: "ul", "list-item": "li", table: "table", "table-row": "tr", "table-cell": "td", "table-header-rows": "tbody", "table-rows": "tbody", "table-header": "th" };
    if (name === "soft-page-break" || name === "tracked-changes" || name === "annotation") return null;

    if (name === "frame") {
      const image = node.getElementsByTagNameNS("*", "image")[0];
      if (!image) return null;
      const href = image.getAttributeNS("http://www.w3.org/1999/xlink", "href") || image.getAttribute("xlink:href");
      if (!href || href.startsWith("/") || href.includes("..")) return null;
      const file = zip.file(href);
      if (!file) return null;
      const extension = href.split(".").pop().toLowerCase();
      const mime = ({ png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp" })[extension];
      if (!mime) return null; // Les SVG ne sont pas injectés comme images actives.
      const imageElement = document.createElement("img");
      imageElement.alt = image.getAttribute("draw:name") || "Illustration de l’édition";
      imageElement.src = `data:${mime};base64,${await file.async("base64")}`;
      return imageElement;
    }

    if (name === "line-break") return document.createElement("br");
    if (name === "tab") return document.createTextNode("\t");

    let tag = blockTags[name];
    if (name === "h") {
      const level = Number(node.getAttribute("text:outline-level")) || 2;
      tag = `h${Math.min(Math.max(level, 1), 6)}`;
    }
    let styleName = node.getAttribute("text:style-name");
    if (!styleName) {
      const styleAttribute = Array.from(node.attributes).find((attribute) => attribute.localName === "style-name");
      styleName = styleAttribute && styleAttribute.value;
    }
    const style = styleName && styles.get(styleName);
    if (!tag && style && (style.bold || style.italic)) tag = style.bold && style.italic ? "strong" : style.bold ? "strong" : "em";
    if (!tag) tag = "span";

    const element = document.createElement(tag);
    if (style && style.bold && style.italic) {
      const emphasis = document.createElement("em");
      element.append(emphasis);
      await renderChildren(node, emphasis, zip, styles);
    } else {
      await renderChildren(node, element, zip, styles);
    }
    return element;
  }

  async function start() {
    try {
      editions = await findEditions();
      if (!editions.length) {
        title.textContent = "Aucune édition disponible";
        setStatus("Ajoutez un fichier numéroté, par exemple journaux/1.odt, puis actualisez cette page.");
        return;
      }
      updateHistory();
      await loadEdition(editions[0]);
    } catch (error) {
      console.error(error);
      title.textContent = "Journal indisponible";
      setStatus(`${error.message} Vérifiez la configuration du dépôt et de /journaux/liste.json.`, true);
    }
  }

  void start();
})();
