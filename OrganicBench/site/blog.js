const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

const dialog = document.querySelector('.lightbox');
const imageScroll = dialog.querySelector('.image-scroll');
let lastFigure;

const caseButtons = document.querySelectorAll('.cases button');
for (const button of caseButtons) {
  const reveal = () => button.classList.add('is-revealed');
  button.addEventListener('pointerenter', reveal, { once: true });
  button.addEventListener('focus', reveal, { once: true });
}

if (typeof dialog.showModal === 'function') {
  let zoom;
  function zoomFigure(closing) {
    zoom?.cancel();
    const source = lastFigure.querySelector('img, .case-layout');
    const target = imageScroll.querySelector('img, .case-layout');
    const from = source.getBoundingClientRect();
    const to = target.getBoundingClientRect();
    const box = dialog.getBoundingClientRect();
    // Both images use object-fit: contain. Measure the painted image within each box.
    const aspect = source.naturalWidth / source.naturalHeight || from.width / from.height;
    const scale = Math.min(from.width, from.height * aspect) / Math.min(to.width, to.height * aspect);
    const dx = from.left + from.width / 2 - (to.left + to.width / 2);
    const dy = from.top + from.height / 2 - (to.top + to.height / 2);
    dialog.style.transformOrigin = (to.left - box.left + to.width / 2) + 'px ' +
      (to.top - box.top + to.height / 2) + 'px';
    const thumbnail = { transform: 'translate(' + dx + 'px,' + dy + 'px) scale(' + scale + ')', opacity: .2 };
    const full = { transform: 'none', opacity: 1 };
    zoom = dialog.animate(closing ? [full, thumbnail] : [thumbnail, full], {
      duration: closing ? 240 : 360, easing: 'cubic-bezier(.22,.8,.25,1)', fill: 'backwards'
    });
    if (closing) zoom.onfinish = () => dialog.close();
  }
  function openFigure(trigger, content) {
    lastFigure = trigger;
    imageScroll.replaceChildren(content);
    dialog.showModal();
    imageScroll.scrollTo(0, 0);
    document.documentElement.classList.add('figure-open');
    if (!reducedMotion.matches && dialog.animate) zoomFigure(false);
  }
  function closeFigure() {
    if (dialog.classList.contains('is-closing')) return;
    if (reducedMotion.matches || !dialog.animate) return dialog.close();
    dialog.classList.add('is-closing');
    zoomFigure(true);
  }
  for (const link of document.querySelectorAll('.figure-trigger')) {
    link.addEventListener('click', (event) => {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      const dialogImage = link.querySelector('img').cloneNode();
      dialogImage.loading = 'eager';
      dialogImage.src = link.href;
      openFigure(link, dialogImage);
    });
  }
  for (const button of caseButtons) {
    button.addEventListener('click', () => {
      const detail = document.createElement('div');
      detail.className = 'case-frame';
      detail.lang = 'en';
      detail.append(button.querySelector('.case-layout').cloneNode(true));
      openFigure(button, detail);
    });
  }
  dialog.querySelector('.lightbox-close').addEventListener('click', closeFigure);
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) closeFigure();
  });
  dialog.addEventListener('cancel', event => {
    event.preventDefault();
    closeFigure();
  });
  dialog.addEventListener('close', () => {
    zoom?.cancel();
    dialog.classList.remove('is-closing');
    document.documentElement.classList.remove('figure-open');
    imageScroll.replaceChildren();
    lastFigure?.focus({ preventScroll: true });
  });
}


const questions = [...document.querySelectorAll('.key-question')];
const entrances = [...document.querySelectorAll('.opening-question, .article-figure, .overview, .section-title, article h3')];
const pending = new Set(entrances);
const easeOut = t => 1 - (1 - Math.max(0, Math.min(t, 1))) ** 3;

// Reveal the original vector artwork along its connectors. The zoom view
// always uses the complete image, independent of playback.
const overview = document.querySelector('.overview');
const replayOverview = document.querySelector('.overview-replay');
const sequence = overview.querySelector('.overview-sequence');
function playOverview() {
  if (reducedMotion.matches || !sequence.animate) return;
  sequence.getAnimations({subtree: true}).forEach(a => a.cancel());

  // Keep each covered area opaque until the reveal reaches it.
  function sweep(node, delay, duration, distance = 1320, easing = 'linear') {
    node.animate({
      transform: ['translateX(0px)', 'translateX(' + distance + 'px)'],
      opacity: [1, 1]
    }, { delay, duration, easing, fill: 'backwards' });
  }
  // Start at VS, then open both sides of the OrganicBench divider.
  for (const edge of sequence.querySelectorAll('.comparison rect')) sweep(edge, 0, 1050, 850, 'ease-out');
  for (const edge of sequence.querySelectorAll('.junction rect')) sweep(edge, 840, 660, 760, 'ease-out');
  sweep(sequence.querySelector('.workflow'), 1190, 2190);
  sequence.querySelector('.answer-accuracy').animate({
    transform: ['scaleY(1)', 'scaleY(0)'], opacity: [1, 1]
  }, { delay: 3240, duration: 400, fill: 'backwards' });
  sequence.querySelector('.structural-metrics').animate({
    transform: ['scaleX(1)', 'scaleX(0)'], opacity: [1, 1]
  }, { delay: 3600, duration: 420, fill: 'backwards' });

  // Trace the diagonal back from evaluation to molecular perception.
  sweep(sequence.querySelector('.return'), 3810, 900);
  sweep(sequence.querySelector('.diagnostics'), 4410, 2040);
  replayOverview.hidden = false;
}
replayOverview.addEventListener('click', playOverview);

function growBars(chart) {
  const hints = chart.classList.contains('hints');
  const overall = chart.classList.contains('overall');
  const bars = [];
  chart.querySelectorAll('.bars').forEach((group, index) => {
    const original = parseFloat(group.querySelector('.bar').dataset.value);
    group.querySelectorAll('.bar').forEach((bar, series) => {
      const label = bar.querySelector('b');
      const value = parseFloat(bar.dataset.value);
      const delay = overall ? Math.min(index, 6) * 65 + series * 35 : 0;
      bars.push({ bar, label, value, delay, initial: hints ? original : value,
        height: bar.style.height, text: label.textContent });
    });
  });
  const start = performance.now();
  function draw(now) {
    const elapsed = now - start;
    let running = false;
    for (const item of bars) {
      if (item.done) continue;
      const { bar, label, value, initial, height, text, delay } = item;
      const rise = easeOut((elapsed - delay) / (hints ? 560 : 760));
      const gain = hints && initial !== value ? easeOut((elapsed - 680) / 620) : 1;
      if (reducedMotion.matches || (rise === 1 && gain === 1)) {
        bar.style.height = height;
        label.textContent = text;
        label.style.removeProperty('opacity');
        item.done = true;
        continue;
      }
      const current = initial * rise + (value - initial) * gain;
      bar.style.height = (value ? parseFloat(height) * current / value : 0) + '%';
      label.textContent = current.toFixed(2) + (text.endsWith('%') ? '%' : '');
      label.style.opacity = Math.min(1, Math.max(0, (rise - .55) * 4));
      running = true;
    }
    if (running) requestAnimationFrame(draw);
  }
  draw(start);
}

function revealTable(figure) {
  const rows = figure.querySelectorAll('tbody tr');
  if (figure.classList.contains('heat')) {
    rows.forEach((row, r) => row.querySelectorAll('td').forEach((cell, c) => {
      cell.animate([{ backgroundColor: 'transparent', opacity: .4 }, {}], {
        duration: 520, delay: Math.floor(c / 3) * 210 + (c % 3) * 36 + r * 42,
        fill: 'backwards', easing: 'ease-out'
      });
    }));
    return;
  }
  rows.forEach((row, index) => {
    const delay = index * 95 + (row.classList.contains('expert') ? 180 : 0);
    row.animate([{ opacity: 0, transform: 'translateY(6px)' }, {}], {
      duration: 380, delay, fill: 'backwards', easing: 'ease-out'
    });
    row.querySelectorAll('td[data-tip]').forEach(cell => {
      cell.animate([{ backgroundSize: '0% 100%' }, {}], {
        duration: 760, delay: delay + 100, fill: 'backwards', easing: 'cubic-bezier(.333, 1, .667, 1)'
      });
    });
  });
}

function revealInView() {
  for (const question of questions) {
    const rect = question.getBoundingClientRect();
    const distance = Math.abs(rect.top + rect.height / 2 - innerHeight / 2);
    question.classList.toggle('is-focused', distance < innerHeight * .16);
  }
  for (const element of pending) {
    const axis = element.querySelector('.axis');
    const rect = (axis || element).getBoundingClientRect();
    if (rect.bottom <= 0 || rect.top >= innerHeight * .86) continue;
    if (axis && rect.bottom > innerHeight && rect.top > innerHeight * .25) continue;
    if (element === overview && rect.top > innerHeight * .66) continue;
    if (element.matches('.heat, .scores') && rect.top > innerHeight * .72) continue;
    pending.delete(element);
    element.classList.add('is-visible');
    if (reducedMotion.matches || !element.animate) continue;
    if (element === overview) playOverview();
    if (axis) growBars(element);
    if (element.matches('.heat, .scores')) revealTable(element);
  }
}

const progress = document.querySelector('.reading-progress');
const masthead = document.querySelector('.masthead');
const heroCopy = document.querySelector('.hero-copy');
const links = [...masthead.querySelectorAll('nav a')];
const sections = links.map(link => document.querySelector(link.hash));
let framePending = false;

// Keep reading space clear on phones. Scrolling back up reveals the switch.
const readerTools = document.querySelector('.reader-tools');
const narrowScreen = matchMedia('(max-width: 48rem), (pointer: coarse) and (max-height: 36rem)');
let lastScroll = scrollY, switchTimeout;
function updateLanguageSwitch() {
  if (!narrowScreen.matches || Math.abs(scrollY - lastScroll) < 8) return;
  const reveal = scrollY < lastScroll && !masthead.inert;
  lastScroll = scrollY;
  readerTools.classList.toggle('is-shown', reveal);
  clearTimeout(switchTimeout);
  if (reveal) switchTimeout = setTimeout(() => readerTools.classList.remove('is-shown'), 2600);
}

const pageBar = document.querySelector('.page-scrollbar');
const pageThumb = pageBar.firstElementChild;
let grabOffset = null;

function trackPagePointer(event) {
  if (grabOffset !== null) {
    const travel = innerHeight - pageThumb.offsetHeight;
    if (travel > 0) {
      const position = (event.clientY - grabOffset) / travel;
      scrollTo({ top: position * (document.documentElement.scrollHeight - innerHeight), behavior: 'instant' });
    }
    return;
  }
  const near = event.pointerType === 'mouse' && event.clientX >= innerWidth - 32 && event.clientX < innerWidth;
  pageBar.classList.toggle('is-near', near);
}
window.addEventListener('pointermove', trackPagePointer, { passive: true });
document.documentElement.addEventListener('pointerleave', () => {
  if (grabOffset === null) pageBar.classList.remove('is-near');
});
pageBar.addEventListener('pointerdown', event => {
  if (event.button !== 0 || event.pointerType !== 'mouse') return;
  event.preventDefault();
  const thumb = pageThumb.getBoundingClientRect();
  grabOffset = event.clientY >= thumb.top && event.clientY <= thumb.bottom
    ? event.clientY - thumb.top : thumb.height / 2;
  pageBar.setPointerCapture(event.pointerId);
  pageBar.classList.add('is-dragging');
  trackPagePointer(event);
});
pageBar.addEventListener('lostpointercapture', event => {
  grabOffset = null;
  pageBar.classList.remove('is-dragging');
  trackPagePointer(event);
});

function refreshReadingPosition() {
  framePending = false;
  revealInView();
  const limit = document.documentElement.scrollHeight - window.innerHeight;
  const ratio = limit > 0 ? Math.min(1, Math.max(0, window.scrollY / limit)) : 0;
  progress.style.transform = 'scaleX(' + ratio + ')';
  const height = Math.max(44, Math.round(innerHeight * innerHeight / document.documentElement.scrollHeight));
  pageBar.hidden = limit <= 0;
  pageThumb.style.height = height + 'px';
  pageThumb.style.transform = 'translateY(' + ratio * (innerHeight - height) + 'px)';
  masthead.inert = heroCopy.getBoundingClientRect().bottom > 0;
  updateLanguageSwitch();
  const current = ratio >= .999 ? sections.at(-1) :
    sections.filter(section => section.getBoundingClientRect().top < innerHeight * .27).at(-1) || sections[0];
  for (const link of links) {
    if (link.hash === '#' + current.id) link.setAttribute('aria-current', 'location');
    else link.removeAttribute('aria-current');
  }
}

function scheduleReadingUpdate() {
  hideTip();
  if (framePending) return;
  framePending = true;
  requestAnimationFrame(refreshReadingPosition);
}

const tip = document.querySelector('.tooltip');
let active;
let selected;
let drag;

function hideTip() {
  active?.classList.remove('active');
  active = selected = null;
  tip.hidden = true;
}

function appendMetric(name, value, className = '') {
  const line = document.createElement('div');
  line.className = className;
  const score = document.createElement('b');
  score.textContent = value;
  line.append(name, score);
  tip.append(line);
}

function showBreakdown(columns, selectedBar) {
  const grid = document.createElement('div');
  grid.className = 'matrix';
  grid.style.setProperty('--n', columns.length);
  const scores = columns.map(column => column.dataset.scores.split('|'));
  const tasks = selectedBar.closest('.overall').dataset.tasks.split('|');
  for (const [row, task] of ['', ...tasks].entries()) {
    const label = document.createElement('span');
    label.className = 'task';
    label.textContent = task;
    if (row === 4) label.classList.add('total');
    grid.append(label);
    columns.forEach((column, i) => {
      const cell = document.createElement('span');
      cell.textContent = row === 0 ? column.dataset.series : scores[i][row - 1];
      if (column === selectedBar) cell.classList.add('selected');
      if (row === 4) cell.classList.add('total');
      grid.append(cell);
    });
  }
  tip.append(grid);
}

function showTip(item, event) {
  if (drag?.moved) return;
  const bar = event?.target.closest('.bar') || item.querySelector('.bar');
  if (item !== active || selected !== bar) {
    hideTip();
    active = item;
    selected = bar;
    active.classList.add('active');
    const title = document.createElement('b');
    tip.replaceChildren(title);
    tip.classList.toggle('table-tip', item.matches('td'));
    if (item.dataset.tip) {
      const [name, label, value] = item.dataset.tip.split('|');
      title.textContent = name;
      appendMetric(label, value);
    } else {
      title.textContent = item.dataset.name;
      const columns = [...item.querySelectorAll('.bar')];
      if (bar.dataset.scores) {
        showBreakdown(columns, bar);
      } else {
        for (const column of columns) {
          appendMetric(column.dataset.series, column.dataset.value, column === bar ? 'selected' : '');
        }
      }
    }
    tip.hidden = false;
  }
  const box = item.getBoundingClientRect();
  const x = event?.clientX ?? box.left + box.width / 2;
  const y = event?.clientY ?? box.top + box.height / 2;
  const left = x - tip.offsetWidth / 2;
  const anchor = bar ? Math.min(y, ...[...item.querySelectorAll('.bar')].map(b => b.getBoundingClientRect().top)) : box.top;
  const baseline = item.closest('.overall')?.querySelector('.baseline');
  const boundary = baseline ? Math.min(anchor, baseline.getBoundingClientRect().top) : anchor;
  const above = boundary - tip.offsetHeight - 12;
  const top = above > 70 ? above : y + 24;
  tip.style.left = Math.max(8, Math.min(left, document.documentElement.clientWidth - tip.offsetWidth - 8)) + 'px';
  tip.style.top = Math.max(8, Math.min(top, innerHeight - tip.offsetHeight - 8)) + 'px';
}

for (const item of document.querySelectorAll('[data-tip], .group')) {
  item.addEventListener('pointermove', event => {
    if (event.pointerType === 'mouse') showTip(item, event);
  });
  item.addEventListener('pointerleave', event => {
    if (event.pointerType === 'mouse') hideTip();
  });
  item.addEventListener('click', event => {
    if (event.detail && !drag?.moved) showTip(item, event);
  });
  item.addEventListener('focus', () => {
    if (item.matches(':focus-visible')) showTip(item);
  });
  item.addEventListener('blur', hideTip);
}

for (const strip of document.querySelectorAll('.scroller')) {
  const groups = [...strip.querySelectorAll('.group')];
  strip.addEventListener('scroll', hideTip, { passive: true });
  strip.addEventListener('keydown', event => {
    const i = groups.indexOf(event.target);
    if (i === -1) return;
    const next = { ArrowLeft: i - 1, ArrowRight: i + 1, Home: 0, End: groups.length - 1 }[event.key];
    const group = groups[next];
    if (!group) return;
    event.preventDefault();
    groups[i].tabIndex = -1;
    group.tabIndex = 0;
    group.focus({ preventScroll: true });
    group.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
    requestAnimationFrame(() => showTip(group));
  });
  strip.addEventListener('pointerdown', event => {
    if (event.pointerType !== 'mouse' || event.button !== 0 || strip.scrollWidth <= strip.clientWidth) return;
    drag = { strip, x: event.clientX, offset: strip.scrollLeft, moved: false };
  });
  strip.addEventListener('pointermove', event => {
    if (drag?.strip !== strip || !event.buttons) return;
    const dx = event.clientX - drag.x;
    if (!drag.moved && Math.abs(dx) < 5) return;
    drag.moved = true;
    hideTip();
    strip.setPointerCapture(event.pointerId);
    strip.classList.add('dragging');
    strip.scrollLeft = drag.offset - dx;
  });
}

function endDrag() {
  document.querySelector('.dragging')?.classList.remove('dragging');
  drag = null;
}
window.addEventListener('pointerup', endDrag);
window.addEventListener('pointercancel', endDrag);
window.addEventListener('pointerdown', event => {
  if (!event.target.closest('.group, [data-tip], [data-atom]')) hideTip();
});
window.addEventListener('keydown', event => {
  if (event.key === 'Escape') hideTip();
});
window.addEventListener('scroll', scheduleReadingUpdate, { passive: true });
window.addEventListener('resize', scheduleReadingUpdate);
new ResizeObserver(scheduleReadingUpdate).observe(document.body);

const exampleTabs = [...document.querySelectorAll('.examples [role=tab]')];
function selectExample(target) {
  for (const tab of exampleTabs) {
    const current = target === tab;
    tab.tabIndex = current ? 0 : -1;
    tab.setAttribute('aria-selected', String(current));
    document.getElementById(tab.getAttribute('aria-controls')).hidden = !current;
  }
}
const linkedTab = exampleTabs.find(tab => '#' + tab.id === location.hash);
if (linkedTab) selectExample(linkedTab);
document.addEventListener('blog-language-change', scheduleReadingUpdate);
if (!reducedMotion.matches) document.documentElement.classList.add('motion-enabled');
refreshReadingPosition();
exampleTabs.forEach((tab, i) => {
  tab.addEventListener('click', () => selectExample(tab));
  tab.addEventListener('keydown', event => {
    const size = exampleTabs.length;
    const next = { ArrowLeft: (i + size - 1) % size, ArrowRight: (i + 1) % size, Home: 0, End: size - 1 }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    selectExample(exampleTabs[next]);
    exampleTabs[next].focus();
  });
});


if ('IntersectionObserver' in window) {
  const answers = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      const frame = entry.target.closest('.example-answer');
      answers.unobserve(entry.target);
      setTimeout(() => {
        frame.classList.remove('pending');
        frame.inert = false;
      }, 1400);
    }
  }, { rootMargin: '0px 0px -10% 0px' });
  document.querySelectorAll('.example-answer').forEach(frame => {
    frame.classList.add('pending');
    frame.inert = true;
    answers.observe(frame.querySelector('strong, .answer-grid'));
  });
}

function colorJSON(container, source) {
  const tokens = source.split(/("[^"]*"|-?\d+|true|false|null)/g);
  container.replaceChildren(...tokens.map((value, i) => {
    if (i % 2 === 0) return value;
    const token = document.createElement('span');
    token.className = value.startsWith('"') ? (tokens[i + 1].startsWith(':') ? 'field' : 'string') : 'number';
    token.textContent = value;
    return token;
  }));
}

function linkAtoms(figure) {
  const data = JSON.parse(figure.dataset.graph);
  const { atoms, bonds } = data.molecule_graph;
  const code = figure.querySelector('.notation code');
  const preview = figure.querySelector('.json-preview');
  const detail = document.querySelector('.json-view');
  let index = 1, selectedBond, updateModel;
  // Build the article's 3D view only as the reader approaches it.
  const stage = figure.querySelector('.molecule-stage');
  const nearby = new IntersectionObserver(entries => {
    if (!entries.some(entry => entry.isIntersecting)) return;
    nearby.disconnect();
    const script = document.createElement('script');
    script.src = 'site/vendor/three.min.js';
    script.onload = () => {
      updateModel = mountMolecule(stage, data.molecule_graph, highlight);
      updateModel?.(index, selectedBond);
    };
    document.head.append(script);
  }, { rootMargin: '600px 0px' });
  nearby.observe(stage);
  function highlight(atomId, bondId) {
    index = atomId;
    const connected = bonds.filter(bond => bond.begin === index || bond.end === index);
    const edge = bonds[bondId] || connected.find(b => b.bond_type === 'DOUBLE') ||
      connected.find(b => b.bond_type === 'AROMATIC') || connected[0];
    const { begin, end, bond_type } = edge;
    const neighbour = begin === index ? end : begin;
    selectedBond = bonds.indexOf(edge);
    updateModel?.(index, selectedBond);
    figure.querySelectorAll('[data-atom]').forEach(node => {
      node.classList.toggle('highlight', Number(node.dataset.atom) === index);
      node.classList.toggle('partner', Number(node.dataset.atom) === neighbour);
    });
    figure.querySelectorAll('line').forEach(line => {
      line.classList.toggle('selected-bond', Number(line.dataset.bond) === selectedBond);
    });
    const pair = [begin, end].map(id => JSON.stringify({ id, element: atoms[id].element }));
    colorJSON(preview, '{\n  "atoms": [' + pair[0] + ',\n            ' + pair[1] + '],\n' +
      '  "bonds": [{"begin":' + begin + ', "end":' + end + ',\n             "bond_type":"' + bond_type + '"}]\n}');
  }
  function select(event) {
    const target = event.target.closest('[data-atom], [data-bond]');
    if (!target) return;
    const id = target.dataset.bond;
    highlight(id === undefined ? Number(target.dataset.atom) : bonds[id].begin, id);
  }
  figure.addEventListener('pointerover', event => {
    if (event.pointerType === 'mouse') select(event);
  });
  figure.addEventListener('pointerdown', select);
  code.addEventListener('keydown', event => {
    const len = atoms.length;
    const next = { ArrowLeft: (index + len - 1) % len, ArrowRight: (index + 1) % len,
                   Home: 0, End: len - 1 }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    highlight(next);
  });
  preview.addEventListener('click', () => {
    const full = detail.querySelector('pre');
    colorJSON(full, JSON.stringify(data, null, 2));
    detail.showModal();
    full.scrollTo(0, 0);
    document.documentElement.classList.add('figure-open');
  });
  detail.querySelector('button').addEventListener('click', () => detail.close());
  detail.addEventListener('click', event => {
    if (event.target === detail) detail.close();
  });
  detail.addEventListener('close', () => {
    document.documentElement.classList.remove('figure-open');
    preview.focus({ preventScroll: true });
  });
  highlight(index);
}
document.querySelectorAll('.modalities').forEach(linkAtoms);
