(() => {
  const list = document.getElementById("news-list");
  const category = document.getElementById("news-category");
  const count = document.getElementById("news-count");
  const languageButtons = [...document.querySelectorAll(".news-language-button")];
  let articles = [];
  let language = "en";

  document.getElementById("news-year").textContent = new Date().getFullYear();

  function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, char => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    })[char]);
  }

  function render() {
    const selectedCategory = category.value;
    const filtered = articles
      .filter(article => selectedCategory === "all" || article.category === selectedCategory)
      .sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")));

    count.textContent = filtered.length ? filtered.length + (filtered.length === 1 ? " update" : " updates") : "";

    if (!filtered.length) {
      const message = articles.length
        ? (language === "gu" ? "આ વિષય માટે હાલમાં કોઈ સમાચાર ઉપલબ્ધ નથી." : "There are no updates in this topic yet.")
        : (language === "gu"
          ? "ઉદ્યોગના ઉપયોગી અને વિશ્વસનીય સમાચાર પસંદ કરીને અહીં રજૂ કરવામાં આવશે. દરેક સમાચાર સાથે મૂળ પ્રકાશનનો લિંક આપવામાં આવશે."
          : "Useful, relevant industry updates from established publishers will appear here. Each item will include a short introduction and a link to the original publication.");
      list.innerHTML = '<div class="news-empty"><span class="news-empty-icon" aria-hidden="true">U</span><h3>' +
        (language === "gu" ? "સમાચાર ટૂંક સમયમાં" : "Industry updates coming soon") +
        '</h3><p lang="' + language + '">' + escapeHTML(message) + '</p></div>';
      return;
    }

    list.innerHTML = filtered.map(article => {
      const title = article.title?.[language] || article.title?.en || "";
      const summary = article.summary?.[language] || article.summary?.en || "";
      const date = article.date ? new Date(article.date + "T00:00:00").toLocaleDateString(language === "gu" ? "gu-IN" : "en-IN", {day:"numeric",month:"short",year:"numeric"}) : "";
      const source = article.publisher || "";
      const url = article.url || "";
      return '<article class="news-card">' +
        '<div class="news-card-top"><span class="news-category">' + escapeHTML(article.category || "Industry") + '</span><time class="news-date" datetime="' + escapeHTML(article.date || "") + '">' + escapeHTML(date) + '</time></div>' +
        '<h3 lang="' + language + '">' + escapeHTML(title) + '</h3>' +
        '<p class="news-summary" lang="' + language + '">' + escapeHTML(summary) + '</p>' +
        '<div class="news-card-bottom"><span class="news-source">' + (language === "gu" ? "પ્રકાશક: " : "Source: ") + escapeHTML(source) + '</span>' +
        '<a class="news-original-link" href="' + escapeHTML(url) + '" target="_blank" rel="noopener noreferrer">' +
        (language === "gu" ? "મૂળ સમાચાર વાંચો" : "Read original article") + ' <span aria-hidden="true">↗</span></a></div></article>';
    }).join("");
  }

  languageButtons.forEach(button => button.addEventListener("click", () => {
    language = button.dataset.language;
    languageButtons.forEach(item => {
      const active = item === button;
      item.classList.toggle("active", active);
      item.setAttribute("aria-pressed", String(active));
    });
    render();
  }));

  category.addEventListener("change", render);

  fetch("data/news.json", { cache: "no-store" })
    .then(response => {
      if (!response.ok) throw new Error("News data could not be loaded");
      return response.json();
    })
    .then(data => {
      articles = Array.isArray(data.articles) ? data.articles.filter(item =>
        item && item.title && item.summary && /^https:\/\//i.test(item.url || "") &&
        item.publisher && item.date && item.category
      ) : [];
      render();
    })
    .catch(error => {
      console.error("USHA PAINTS industry news:", error);
      list.innerHTML = '<div class="news-empty"><span class="news-empty-icon">!</span><h3>News could not be loaded</h3><p>Please refresh the page in a moment.</p></div>';
    });
})();