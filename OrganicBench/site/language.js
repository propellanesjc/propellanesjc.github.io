(() => {
  const key = 'organicbench-language';
  const root = document.documentElement;
  const primary = root.lang;
  const secondary = primary === 'en' ? 'zh-CN' : 'en';
  const buttons = document.querySelectorAll('.language-switch button, .cover .language button');
  const fields = [];
  for (const node of document.querySelectorAll('[data-i18n]')) {
    for (const [name, translation] of Object.entries(JSON.parse(node.dataset.i18n))) {
      const original = name === 'html' ? node.innerHTML : name === 'text' ? node.textContent : node.getAttribute(name);
      fields.push({ node, name, [primary]: original, [secondary]: translation });
    }
    node.removeAttribute('data-i18n');
  }

  function render(lang) {
    for (const field of fields) {
      const { node, name } = field;
      // Only static paragraphs and list items contain translated inline markup.
      if (name === 'html') node.innerHTML = field[lang];
      else if (name === 'text') node.textContent = field[lang];
      else node.setAttribute(name, field[lang]);
    }
    for (const button of buttons) button.setAttribute('aria-pressed', String(button.lang === lang));
  }

  let initial = 'en';
  try {
    if (localStorage.getItem(key) === 'zh-CN') initial = 'zh-CN';
  } catch { /* Storage is optional for in-page switching. */ }
  if (initial !== primary) render(initial);

  const blocks = [...document.querySelectorAll('article > section > [id]')];
  function switchAtReadingPosition(lang) {
    const line = innerHeight * .5;
    const atEnd = scrollY + innerHeight >= root.scrollHeight - 1;
    const inArticle = document.querySelector('article').getBoundingClientRect().top < line;
    const block = inArticle && (document.querySelector('.key-question.is-focused') ||
      blocks.find(el => el.getBoundingClientRect().bottom >= line));
    const top = block && block.getBoundingClientRect().top;
    root.classList.add('switching-language');
    render(lang);
    if (atEnd) window.scrollTo({ top: root.scrollHeight, behavior: 'instant' });
    else if (block) window.scrollBy({ top: block.getBoundingClientRect().top - top, behavior: 'instant' });
    document.dispatchEvent(new Event('blog-language-change'));
    requestAnimationFrame(() => root.classList.remove('switching-language'));
    try { localStorage.setItem(key, lang); } catch { /* Keep the choice in this tab. */ }
  }

  let transitioning = false;
  let requested = root.lang;
  function applyRequest() {
    if (transitioning || requested === root.lang) return;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      switchAtReadingPosition(requested);
    } else if (document.startViewTransition) {
      transitioning = true;
      const transition = document.startViewTransition(() => {
        if (requested !== root.lang) switchAtReadingPosition(requested);
      });
      // Coalesce rapid clicks into the last choice while the current frame fades.
      transition.finished.then(() => {
        transitioning = false;
        applyRequest();
      });
    } else {
      switchAtReadingPosition(requested);
      document.body.animate?.([{ opacity: .65 }, { opacity: 1 }], { duration: 180, easing: 'ease-out' });
    }
  }
  for (const button of buttons) {
    button.addEventListener('click', () => {
      requested = button.lang;
      applyRequest();
    });
  }
})();
