(() => {
  const cover = document.querySelector('.cover');
  const wall = cover.querySelector('.wall');
  const video = cover.querySelector('video[loop]');
  const toggle = cover.querySelector('.cover-toggle');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');

  // Select once before playback so resizing or rotating keeps the same download.
  const connection = navigator.connection;
  const compact = matchMedia('(max-width: 48rem), (pointer: coarse) and (max-height: 36rem)').matches ||
    connection?.saveData || ['slow-2g', '2g', '3g'].includes(connection?.effectiveType) ||
    (connection?.downlink > 0 && connection.downlink <= 6);
  video.src = compact ? video.dataset.compactSrc : video.dataset.src;

  // Both video sizes use a 6 × 6 atlas with four larger 2 × 2 views.
  const tile = compact ? 224 : 256;
  const cells = [[0,0,2], [2,0,2], [4,0,2], [0,2,2]];
  for (let y = 2; y < 6; y++) {
    for (let x = y < 4 ? 2 : 0; x < 6; x++) cells.push([x, y, 1]);
  }
  const atlas = document.createElement('canvas');
  atlas.width = atlas.height = tile * 6;
  const buffer = atlas.getContext('2d', {alpha: false});
  const views = new Map();

  // Projected bounds across the full loop, in thousandths of the source tile.
  // Select a fixed angle and uniform zoom for each frame size to avoid camera jumps.
  const framing = [
    [[3, 894, 912], [-87, 912, 894]],
    [[0, 916, 925], [74, 1097, 881], [70, 1128, 868]],
    [[5, 907, 909], [34, 947, 774]],
    [[2, 917, 912], [-21, 1010, 806], [-32, 1070, 732]],
    [[2, 929, 761], [-1, 934, 750]],
    [[-8, 893, 897], [61, 966, 773], [33, 1042, 673]],
    [[1, 914, 914], [-52, 1094, 889]],
    [[-1, 919, 878], [-5, 944, 874]],
    [[-9, 911, 854], [4, 929, 830]],
    [[-1, 912, 914], [-63, 948, 846]],
    [[-1, 929, 922], [-69, 1101, 907]],
    [[1, 916, 920], [76, 1010, 831]],
    [[0, 914, 890], [-9, 946, 865]],
    [[-1, 927, 928], [24, 1041, 831], [53, 1056, 771]],
    [[-28, 865, 868], [-2, 918, 733], [13, 960, 690]],
    [[0, 914, 914], [-1, 914, 910]],
    [[44, 893, 894], [2, 917, 748]],
    [[1, 919, 878], [-1, 924, 859]],
    [[0, 920, 926], [16, 1033, 825], [20, 1053, 796]],
    [[-1, 909, 912], [64, 1081, 864], [49, 1117, 810]],
    [[4, 917, 913], [-63, 966, 848]],
    [[27, 845, 839], [12, 892, 713], [-5, 942, 635]]
  ];
  const fit = new ResizeObserver(entries => {
    for (const {target, contentRect: {width, height}} of entries) {
      const canvas = target.querySelector('canvas');
      const portrait = height > width;
      const long = Math.max(width, height) - 6;
      const short = Math.min(width, height) - 6;
      let best = 0, angle = 0;
      for (const [rotation, w, h] of framing[target.dataset.cell]) {
        const size = 1000 * Math.min(long / w, short / h);
        if (size > best) {
          best = size;
          angle = rotation;
        }
      }
      canvas.style.width = canvas.style.height = best + 'px';
      const degrees = portrait ? angle + 90 : angle;
      canvas.style.setProperty('--angle', degrees + 'deg');
      const view = views.get(target);
      view.angle = degrees * Math.PI / 180;
      view.size = best;
    }
  });

  // A pair of tapered contour bands behind the moving models.
  const contours = cover.querySelector('.currents g');
  for (let n = 0; n < 15; n++) {
    const line = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    line.setAttribute('d',
      `M-40 ${238 + n * 13} C320 ${564 + n * 1.2} 460 ${68 + n * 8} 848 ${127 + n * 5} S1280 ${384 + n * 1.4} 1640 ${22 + n * 16}` +
      `M-40 ${940 - n * 15} C374 ${618 - n * 1.5} 580 ${990 - n * 3} 922 ${868 - n * 7} S1410 ${520 - n * 2} 1640 ${792 - n * 17}`);
    contours.append(line);
  }

  // The two copies meet at the edge of the viewport for a continuous loop.
  // Only upload pixels to the canvases that are on screen or about to enter.
  const nearby = new IntersectionObserver(entries => {
    for (const {target, isIntersecting} of entries) {
      const view = views.get(target);
      view.visible = isIntersecting;
      if (view.visible && hasFrame) paint(view);
    }
  }, {rootMargin: '100px'});

  function model(index) {
    const [x, y, span] = cells[index];
    const frame = document.createElement('div');
    frame.className = span === 2 ? 'reaction large' : 'reaction';
    if (span === 2) {
      const scope = document.getElementById('cover-scope').content.cloneNode(true);
      scope.querySelector('svg').style.rotate = [22, -18, 44, -40][index] + 'deg';
      frame.append(scope);
    }
    const canvas = document.createElement('canvas');
    const side = span * tile;
    canvas.width = canvas.height = side;
    views.set(frame, {
      ctx: canvas.getContext('2d'),
      x: x * tile, y: y * tile, side, visible: false
    });
    const crop = document.createElement('div');
    crop.className = 'crop';
    crop.append(canvas);
    frame.append(crop);
    frame.dataset.cell = index;
    fit.observe(frame);
    nearby.observe(frame);
    return frame;
  }

  // Each placement is [atlas cell, centre x, centre y, width, height].
  // Neighbouring paired rows share a track to reserve space for the large views.
  function lane(placements, direction, middle = false) {
    const strip = document.createElement('div');
    strip.className = middle ? 'strip middle' : 'strip';
    const columns = middle ? 6 : 7, rows = middle ? 1 : 2;
    for (let copy = 0; copy < 2; copy++) {
      const field = document.createElement('div');
      field.className = 'field';
      for (const [index, x, y, w, h] of placements) {
        const node = model(index);
        Object.assign(node.style, {
          left: (x - w / 2) * 100 / columns + '%',
          top: (y - h / 2) * 100 / rows + '%',
          width: w * 100 / columns + '%',
          height: h * 100 / rows + '%'
        });
        field.append(node);
      }
      strip.append(field);
    }
    wall.append(strip);
    return strip.animate([{transform:'translateX(0)'}, {transform:'translateX(-50%)'}], {
      duration: 90000, direction, iterations: Infinity, easing: 'linear'
    });
  }
  const tracks = [
    lane([
      [1, 1.02, 1.03, 1.89, 1.76],
      [7, 2.48, .52, .91, .83], [11, 2.46, 1.48, .91, .93],
      [12, 3.54, .56, .99, 1.06], [8, 3.47, 1.59, .96, .77],
      [0, 4.98, .96, 1.77, 1.71],
      [13, 6.38, .53, .94, .88], [14, 6.48, 1.49, .94, .93]
    ], 'normal'),
    lane([
      [15, .49, .48, .86, .82], [5, 1.51, .53, 1.02, .89],
      [16, 2.54, .49, .90, .91], [17, 3.51, .47, .92, .88],
      [6, 4.52, .52, .93, .92], [18, 5.52, .52, .9, .91]
    ], 'reverse', true),
    lane([
      [9, .49, .47, .91, .89], [19, .56, 1.42, .91, .94],
      [3, 2.04, .98, 1.86, 1.76],
      [4, 3.61, .48, .99, .88], [20, 3.51, 1.46, .95, .98],
      [21, 4.60, .57, .94, .93], [10, 4.45, 1.56, .87, .83],
      [2, 6.02, 1, 1.81, 1.75]
    ], 'normal')
  ];

  // The title only needs diffuse colours. Sample that region at a fraction
  // of the display resolution, once per video frame, independently of scrolling.
  const focus = cover.querySelector('.focus');
  const haze = document.createElement('canvas');
  haze.className = 'title-haze';
  focus.append(haze);
  const soft = haze.getContext('2d');
  const sample = document.createElement('canvas');
  const low = sample.getContext('2d');
  const ratio = 6;
  new ResizeObserver(([entry]) => {
    const {width, height} = entry.contentRect;
    sample.width = haze.width = Math.ceil(width / ratio);
    sample.height = haze.height = Math.ceil(height / ratio);
    soft.filter = 'blur(' + (height / ratio / 32) + 'px)';
    soft.globalAlpha = .19;
    if (hasFrame && cover.classList.contains('titled')) drawHaze();
  }).observe(haze);

  function drawHaze() {
    const box = haze.getBoundingClientRect();
    low.clearRect(0, 0, sample.width, sample.height);
    if (!box.width || !box.height) return;
    // Map the moving window back to the wall so the molecules keep their proportions.
    low.save();
    low.scale(sample.width / box.width, sample.height / box.height);
    for (const [node, view] of views) {
      if (!view.visible || !view.size) continue;
      const rect = node.getBoundingClientRect();
      if (rect.bottom < box.top || rect.top > box.bottom ||
          rect.left > box.right || rect.right < box.left) continue;
      const side = view.size;
      low.save();
      low.translate(rect.left + rect.width / 2 - box.left,
                    rect.top + rect.height / 2 - box.top);
      low.rotate(view.angle);
      low.drawImage(atlas, view.x, view.y, view.side, view.side, -side / 2, -side / 2, side, side);
      low.restore();
    }
    low.restore();
    soft.clearRect(0, 0, haze.width, haze.height);
    soft.drawImage(sample, 0, 0);
  }

  let hasFrame = false;
  function paint({ctx, x, y, side}) {
    ctx.drawImage(atlas, x, y, side, side, 0, 0, side, side);
  }
  function draw(source) {
    // Map the full-resolution poster and the video onto the same 6 × 6 grid.
    buffer.drawImage(source, 0, 0, atlas.width, atlas.height);
    hasFrame = true;
    for (const view of views.values()) {
      if (view.visible) paint(view);
    }
    if (cover.classList.contains('titled')) drawHaze();
  }

  const ring = cover.querySelector('.synthesis');
  const icon = cover.querySelector('h1 svg');
  const letters = cover.querySelector('.letters');
  // A few pixels of the cover can remain under the sticky header at #tldr.
  const visibilityThreshold = .05;
  let inView = cover.getBoundingClientRect().bottom >= innerHeight * visibilityThreshold;
  let timer;
  let motion = [];

  function resetTitle() {
    clearTimeout(timer);
    for (const animation of motion) animation.cancel();
    motion = [];
    ring.pause();
    cover.classList.remove('reacting', 'titled');
    toggle.setAttribute('aria-pressed', 'false');
  }

  function showTitle(morph = false) {
    if (!morph || reduced.matches) {
      resetTitle();
      cover.classList.add('titled');
      toggle.setAttribute('aria-pressed', 'true');
      return;
    }

    // Swap the stationary, fully flattened hexagon for the matching SVG.
    // Only the vector mark travels with the lettering.
    ring.pause();
    const source = ring.getBoundingClientRect();
    const disc = focus.getBoundingClientRect();
    const target = icon.getBoundingClientRect();
    const dx = source.left + source.width / 2 - target.left - target.width / 2;
    const dy = source.top + source.height / 2 - target.top - target.height / 2;
    // Final video radius is 18% of the scene. The SVG radius is 16 of 36 units.
    const scale = source.width * .18 * 36 / (16 * target.height);
    const travel = {duration: 1650, easing: 'cubic-bezier(.39,0,.22,1)'};
    const from = (x, y, s) => `translate(${x}px, ${y}px) scale(${s})`;
    const rest = from(0, 0, 1);
    cover.classList.replace('reacting', 'titled');
    const band = focus.getBoundingClientRect();
    toggle.setAttribute('aria-pressed', 'true');
    motion = [
      focus.animate({
        transform: [`scale(${disc.width / band.width}, ${disc.height / band.height})`, 'none']
      }, {...travel, duration: 1400}),
      icon.animate({transform: [from(dx, dy, scale), rest]}, travel),
      letters.animate({
        transform: [from(dx + target.width * (scale - 1) / 2, 0, 1), rest]
      }, travel),
      letters.animate({
        maskPosition: ['100% 0%', '0% 0%'],
        opacity: [0, 1, 1]
      }, {duration: 1310, delay: 235, easing: 'cubic-bezier(.32,0,.25,1)', fill: 'backwards'})
    ];
  }

  function followRing() {
    if (!cover.classList.contains('reacting') || ring.paused) return;
    if (ring.currentTime >= ring.duration - .27) showTitle(true);
    else requestAnimationFrame(followRing);
  }

  function synthesize() {
    clearTimeout(timer);
    if (reduced.matches || ring.error) return showTitle();
    ring.currentTime = 0;
    cover.classList.add('reacting');
    if (inView && !document.hidden) playRing();
  }
  function playRing() {
    ring.play().catch(() => {
      if (!document.hidden && cover.classList.contains('reacting')) showTitle();
    });
  }
  ring.addEventListener('playing', followRing);
  ring.addEventListener('ended', () => {
    if (cover.classList.contains('reacting')) showTitle(true);
  });
  ring.addEventListener('error', () => {
    if (cover.classList.contains('reacting')) showTitle();
  });

  function replay() {
    resetTitle();
    for (const track of tracks) track.currentTime = 0;
    if (video.readyState >= 1) video.currentTime = 0;
    if (reduced.matches || !inView) showTitle();
    else timer = setTimeout(synthesize, 1200);
  }
  toggle.addEventListener('click', () => {
    if (cover.classList.contains('titled')) resetTitle();
    else if (cover.classList.contains('reacting')) showTitle();
    else synthesize();
  });
  document.addEventListener('keydown', e => {
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
    if (e.target !== document.body && e.target !== toggle) return;
    if (cover.getBoundingClientRect().bottom < innerHeight * .5) return;
    if (e.target === toggle && e.code === 'Space') return;
    if (e.code === 'Space') { e.preventDefault(); toggle.click(); }
    if (e.code === 'KeyR') replay();
  });

  function playback() {
    const paused = reduced.matches || document.hidden || !inView;
    for (const motion of tracks) paused ? motion.pause() : motion.play();
    if (paused) ring.pause();
    else if (cover.classList.contains('reacting')) playRing();
    if (paused) video.pause();
    else video.play().catch(() => {}); // Keep the poster if autoplay is restricted.
  }
  function nextFrame() {
    draw(video);
    video.requestVideoFrameCallback(nextFrame);
  }
  async function init() {
    const poster = new Image();
    poster.src = document.getElementById('reaction-poster').href;
    try {
      await poster.decode();
      draw(poster);
    } catch {
      video.addEventListener('loadeddata', () => draw(video), {once: true});
      video.load();
    }
    cover.classList.add('ready');
    replay();
    if (video.requestVideoFrameCallback) video.requestVideoFrameCallback(nextFrame);
    else video.addEventListener('timeupdate', () => draw(video));
    playback();
    new IntersectionObserver(([entry]) => {
      inView = entry.intersectionRatio >= visibilityThreshold;
      if (!inView) showTitle();
      playback();
    }, {threshold: visibilityThreshold}).observe(cover);
    document.addEventListener('visibilitychange', playback);
    reduced.addEventListener('change', () => { replay(); playback(); });
  }
  init();
})();
