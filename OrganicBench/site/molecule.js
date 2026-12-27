// Coordinates are in angstroms. Hydrogens in this view map to their parent heavy atom.
function mountMolecule(stage, graph, onSelect) {
  const T = window.OBThree;
  if (!T) return;
  const canvas = stage.querySelector('canvas');
  const { xyz, hydrogens } = JSON.parse(stage.dataset.conformer);
  const palette = {
    C: [0x434e57, .47, '#84949e'], O: [0xd34a3e, .45, '#ff9788'],
    N: [0x366dbb, .46, '#85b6ff'], H: [0xf3f5f5, .29, '#ffffff'],
  };
  const atoms = xyz.map((p, i) => {
    const [color, radius, shine] = palette[graph.atoms[i]?.element || 'H'];
    const parent = hydrogens[i - graph.atoms.length];
    return { point: new T.Vector3(...p), color, radius, shine, id: parent ?? i, hydrogen: parent !== undefined };
  });
  const span = Math.max(...atoms.map(a => a.point.length() + a.radius)) * 1.11;
  const sticks = [];
  function stick(a, b, radius, bond, atom) {
    sticks.push({ a, b, radius, bond, atom });
  }
  graph.bonds.forEach(({ begin, end, bond_type }, index) => {
    const a = atoms[begin].point, b = atoms[end].point;
    if (bond_type === 'DOUBLE' || bond_type === 'AROMATIC') {
      // Place parallel bonds in the local molecular plane.
      const adjacent = graph.bonds.find(e => e.begin === begin && e.end !== end ||
                                             e.end === begin && e.begin !== end);
      const other = atoms[adjacent.begin === begin ? adjacent.end : adjacent.begin].point;
      const axis = b.clone().sub(a).normalize();
      const offset = other.clone().sub(a).projectOnPlane(axis).normalize();
      if (bond_type === 'DOUBLE') {
        offset.multiplyScalar(.15);
        stick(a.clone().add(offset), b.clone().add(offset), .085, index, begin);
        stick(a.clone().sub(offset), b.clone().sub(offset), .085, index, begin);
      } else {
        stick(a, b, .105, index, begin);
        offset.multiplyScalar(.22);
        for (const t of [.27, .46, .65]) {
          stick(a.clone().lerp(b, t).add(offset), a.clone().lerp(b, t + .11).add(offset), .045, index, begin);
        }
      }
    } else stick(a, b, .115, index, begin);
  });
  hydrogens.forEach((parent, i) => {
    stick(atoms[parent].point, atoms[graph.atoms.length + i].point, .084, undefined, parent);
  });

  const orientation = new T.Quaternion().setFromAxisAngle(new T.Vector3(1, 0, 0), -.21);
  const spinAxis = new T.Vector3(.13, .48, .87).normalize();
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let selection, bond, size, visible = false, paused = false, hovering = false;
  let drag, resume = 0, frame = 0, lastTime = 0, speed = 1;
  const gl = canvas.getContext('webgl2', { alpha: true, antialias: true });
  const view = gl ? webGLView() : canvasView();

  function webGLView() {
    const renderer = new T.WebGLRenderer({ canvas, context: gl, alpha: true, antialias: true });
    const scene = new T.Scene();
    const model = new T.Group();
    const camera = new T.OrthographicCamera(-span, span, span, -span, .1, 40);
    camera.position.z = 15;
    scene.add(model, new T.HemisphereLight(0xf7fbff, 0xb9c2c5, 1.36));
    for (const [x, y, z, intensity] of [[-4, 7, 5, 2.1], [4, 3, -5, 2.2], [3, -2, 4, .36]]) {
      const light = new T.DirectionalLight(0xffffff, intensity);
      light.position.set(x, y, z);
      scene.add(light);
    }
    const sphere = new T.SphereGeometry(1, 40, 28);
    const rod = new T.CylinderGeometry(1, 1, 1, 16);
    const materials = new Map();
    function finish(color) {
      if (!materials.has(color)) materials.set(color, new T.MeshPhongMaterial({
        color, specular: 0x434343, shininess: 32
      }));
      return materials.get(color);
    }
    const balls = atoms.map(atom => {
      const ball = new T.Mesh(sphere, finish(atom.color));
      ball.position.copy(atom.point);
      ball.scale.setScalar(atom.radius);
      ball.userData = { atom: atom.id };
      model.add(ball);
      return ball;
    });
    const yAxis = new T.Vector3(0, 1, 0);
    const rods = sticks.map(({ a, b, radius, atom, bond }) => {
      const tube = new T.Mesh(rod, finish(0xb4bec5));
      tube.position.lerpVectors(a, b, .5);
      tube.scale.set(radius, a.distanceTo(b), radius);
      tube.quaternion.setFromUnitVectors(yAxis, b.clone().sub(a).normalize());
      tube.userData = { atom, bond };
      model.add(tube);
      return tube;
    });
    const rings = [1.13, 1.32].map((factor, i) => {
      const ring = new T.Mesh(sphere, new T.MeshBasicMaterial({
        color: 0xe6a526, side: T.BackSide, transparent: true, opacity: i ? .22 : .94, depthWrite: false
      }));
      model.add(ring);
      return { ring, factor };
    });
    const ray = new T.Raycaster();
    const targets = [...balls, ...rods];
    return {
      resize() { renderer.setSize(size, size, false); },
      draw() {
        model.quaternion.copy(orientation);
        rods.forEach(tube => {
          tube.material = finish(tube.userData.bond === bond && bond !== undefined ? 0xe6a526 : 0xb4bec5);
        });
        for (const { ring, factor } of rings) {
          ring.visible = selection !== undefined;
          if (ring.visible) {
            ring.position.copy(atoms[selection].point);
            ring.scale.setScalar(atoms[selection].radius * factor);
          }
        }
        renderer.render(scene, camera);
      },
      pick(x, y) {
        ray.setFromCamera({ x, y }, camera);
        return ray.intersectObjects(targets, false)[0]?.object.userData;
      }
    };
  }

  // Use the same 3D coordinates and rotation on browsers without a WebGL context.
  function canvasView() {
    const ctx = canvas.getContext('2d');
    const hex = value => '#' + value.toString(16).padStart(6, '0');
    const project = p => p.clone().applyQuaternion(orientation);
    // Trim cylinders at the sphere surfaces before projecting into screen space.
    const segments = sticks.flatMap(s => {
      const axis = s.b.clone().sub(s.a).normalize();
      function inset(p) {
        const end = atoms.find(a => a.point.distanceTo(p) < a.radius);
        if (!end) return 0;
        const offset = p.clone().sub(end.point).projectOnPlane(axis).length();
        return Math.sqrt(end.radius ** 2 - offset ** 2) * .86;
      }
      const a = s.a.clone().addScaledVector(axis, inset(s.a));
      const b = s.b.clone().addScaledVector(axis, -inset(s.b));
      const count = Math.ceil(a.distanceTo(b) / .2);
      return Array.from({length: count}, (_, i) => ({
        ...s, a: a.clone().lerp(b, i/count), b: a.clone().lerp(b, (i+1)/count)
      }));
    });
    let shapes = [];
    function ball(a) {
      const { x, y } = a.pos, r = a.radius;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, 2 * Math.PI);
      const shade = ctx.createRadialGradient(x - .32*r, y + .42*r, 0, x, y, r);
      shade.addColorStop(0, a.shine);
      shade.addColorStop(.52, hex(a.color));
      shade.addColorStop(1, a.hydrogen ? '#a2afb7' : new T.Color(a.color).multiplyScalar(.37).getStyle());
      ctx.fillStyle = shade;
      ctx.fill();
      if (a.id === selection && !a.hydrogen) {
        ctx.strokeStyle = '#efa91f45'; ctx.lineWidth = .25; ctx.stroke();
        ctx.strokeStyle = '#e6a526'; ctx.lineWidth = .085; ctx.stroke();
      }
    }
    return {
      resize() { canvas.width = canvas.height = size; },
      draw() {
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, size, size);
        ctx.translate(size / 2, size / 2);
        ctx.scale(size / (2 * span), -size / (2 * span));
        shapes = atoms.map(a => ({ ...a, pos: project(a.point) }));
        for (const s of segments) {
          const a = project(s.a), b = project(s.b);
          shapes.push({ ...s, a, b, pos: a.clone().lerp(b, .5) });
        }
        shapes.sort((a,b) => a.pos.z - b.pos.z);
        ctx.lineCap = 'round';
        for (const s of shapes) {
          if (!s.a) { ball(s); continue; }
          const { a, b, radius } = s;
          ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y);
          ctx.strokeStyle = s.bond !== undefined && bond === s.bond ? '#dfa023' : '#acb8c0';
          ctx.lineWidth = radius * 2; ctx.stroke();
        }
      },
      pick(x, y) {
        for (let i = shapes.length - 1; i >= 0; i--) {
          const s = shapes[i];
          if (!s.a) {
            if (Math.hypot(x * span - s.pos.x, y * span - s.pos.y) <= s.radius) return { atom: s.id };
          } else {
            const dx = s.b.x - s.a.x, dy = s.b.y - s.a.y;
            const u = x * span - s.a.x, v = y * span - s.a.y;
            const t = Math.max(0, Math.min(1, (u * dx + v * dy) / (dx * dx + dy * dy)));
            if (Math.hypot(u - dx*t, v - dy*t) < s.radius) return s;
          }
        }
      }
    };
  }

  function requestDraw() {
    if (visible && !document.hidden && !frame) frame = requestAnimationFrame(draw);
  }
  function turn(axis, angle) {
    orientation.premultiply(new T.Quaternion().setFromAxisAngle(axis, angle)).normalize();
  }
  function draw(time) {
    frame = 0;
    if (!visible || document.hidden) return;
    const dt = lastTime ? Math.min(.2, Math.max(0, time - lastTime) / 1000) : 0;
    lastTime = time;
    const automatic = !paused && !reduced.matches && !drag && !hovering && !resume;
    if (paused || reduced.matches || drag) speed = 0;
    speed += (Number(automatic) - speed) * (1 - Math.exp(-dt * 10));
    if (speed < .005) speed = 0;
    if (speed) turn(spinAxis, dt * speed * Math.PI / 12);
    view.draw();
    if (automatic || speed) requestDraw();
  }
  function select(event) {
    const box = canvas.getBoundingClientRect();
    const hit = view.pick((event.clientX - box.left) * 2 / box.width - 1,
                          1 - (event.clientY - box.top) * 2 / box.height);
    if (hit && (hit.atom !== selection || (hit.bond !== undefined && hit.bond !== bond))) {
      onSelect(hit.atom, hit.bond);
    }
  }
  function waitToSpin() {
    clearTimeout(resume);
    resume = setTimeout(() => {
      resume = 0;
      lastTime = 0;
      requestDraw();
    }, 2000);
  }
  canvas.addEventListener('pointerenter', event => {
    if (event.pointerType === 'mouse') hovering = true;
    requestDraw();
  });
  canvas.addEventListener('pointerleave', () => {
    hovering = false;
    requestDraw();
  });
  canvas.addEventListener('pointerdown', event => {
    if (event.button !== 0 || drag) return;
    canvas.setPointerCapture(event.pointerId);
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY };
    speed = 0;
    select(event);
  });
  canvas.addEventListener('pointermove', event => {
    if (!drag) return select(event);
    if (drag.id !== event.pointerId) return;
    const dx = event.clientX - drag.x, dy = event.clientY - drag.y;
    const distance = Math.hypot(dx, dy);
    if (distance) {
      turn(new T.Vector3(dy, dx, 0).normalize(), distance * Math.PI / canvas.clientWidth);
      drag.x = event.clientX;
      drag.y = event.clientY;
      requestDraw();
    }
  });
  function release(event) {
    if (event.pointerId !== drag?.id) return;
    drag = null;
    hovering = false;
    waitToSpin();
  }
  for (const event of ['pointerup', 'pointercancel', 'lostpointercapture']) canvas.addEventListener(event, release);
  canvas.addEventListener('keydown', event => {
    const delta = { ArrowUp: [-1,0], ArrowDown: [1,0], ArrowLeft: [0,-1], ArrowRight: [0,1] }[event.key];
    if (event.code === 'Space') paused = !paused;
    else if (delta) {
      turn(new T.Vector3(...delta, 0), Math.PI / 18);
      speed = 0;
      waitToSpin();
    } else return;
    event.preventDefault();
    requestDraw();
  });
  function resize() {
    size = Math.round(canvas.clientWidth * Math.min(2, Math.max(1.5, devicePixelRatio)));
    view.resize();
    requestDraw();
  }
  resize();
  new ResizeObserver(resize).observe(canvas);
  new IntersectionObserver(entries => {
    visible = entries.at(-1).isIntersecting;
    lastTime = 0;
    requestDraw();
  }).observe(canvas);
  document.addEventListener('visibilitychange', requestDraw);
  canvas.addEventListener('webglcontextrestored', requestDraw);
  reduced.addEventListener('change', requestDraw);
  return (atomId, bondId) => {
    selection = atomId;
    bond = bondId;
    requestDraw();
  };
}
