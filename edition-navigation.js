(() => {
  "use strict";

  const previousButton = document.getElementById("edition-previous");
  const nextButton = document.getElementById("edition-next");
  const historyList = document.getElementById("history-list");
  const title = document.getElementById("edition-title");
  const main = document.querySelector("main");

  if (!previousButton || !nextButton || !historyList || !title || !main) return;

  function editionLinks() {
    return Array.from(historyList.querySelectorAll('a[href^="#edition-"]'));
  }

  function syncControls() {
    const links = editionLinks();
    const currentIndex = links.findIndex((link) => link.getAttribute("aria-current") === "page");
    previousButton.disabled = currentIndex < 0 || currentIndex >= links.length - 1;
    nextButton.disabled = currentIndex <= 0;
  }

  function navigate(offset) {
    const links = editionLinks();
    const currentIndex = links.findIndex((link) => link.getAttribute("aria-current") === "page");
    const target = links[currentIndex + offset];
    if (!target) return;

    // Les éditions sont classées de la plus récente à la plus ancienne.
    main.style.setProperty("--edition-slide", offset > 0 ? "-28px" : "28px");
    target.click();
  }

  previousButton.addEventListener("click", () => navigate(1));
  nextButton.addEventListener("click", () => navigate(-1));

  document.addEventListener("keydown", (event) => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.target.closest("input, textarea, select, [contenteditable='true']")) return;
    if (event.key === "ArrowLeft" && !previousButton.disabled) {
      event.preventDefault();
      navigate(1);
    } else if (event.key === "ArrowRight" && !nextButton.disabled) {
      event.preventDefault();
      navigate(-1);
    }
  });

  const controlsObserver = new MutationObserver(syncControls);
  controlsObserver.observe(historyList, { childList: true, subtree: true, attributes: true, attributeFilter: ["aria-current"] });
  syncControls();

  const animationObserver = new MutationObserver(() => {
    main.classList.remove("edition-changing");
    // Force le navigateur à redémarrer l’animation lors d’un changement d’édition.
    void main.offsetWidth;
    main.classList.add("edition-changing");
  });
  animationObserver.observe(title, { childList: true, characterData: true, subtree: true });
})();
