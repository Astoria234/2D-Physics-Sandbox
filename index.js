const canvas = document.getElementById('canvas');
const ctx = canvas.getContext('2d');

// Physics Configuration
const CONFIG = {
  gravity: 0.45,
  friction: 0.992,
  bounce: 0.75,
  iterations: 8,        // Constraint & collision solver passes per frame
  tearDistance: 75,     // Max stretch before cloth/ropes snap
  substeps: 2           // Physics sub-steps per animation frame for stability
};

let points = [];
let sticks = [];
let currentMode = 'grab';

class Point {
  constructor(x, y, { pinned = false, radius = 4, mass = 1, collide = false, color = '#38bdf8' } = {}) {
    this.x = x;
    this.y = y;
    this.oldX = x;
    this.oldY = y;
    this.pinned = pinned;
    this.radius = radius;
    this.mass = pinned ? Infinity : mass;
    this.invMass = pinned ? 0 : 1 / mass;
    this.collide = collide;
    this.color = color;
  }

  update(dt) {
    if (this.pinned) return;

    const vx = (this.x - this.oldX) * CONFIG.friction;
    const vy = (this.y - this.oldY) * CONFIG.friction;

    this.oldX = this.x;
    this.oldY = this.y;

    this.x += vx;
    this.y += vy + CONFIG.gravity * dt;
  }

  constrainBounds() {
    if (this.pinned) return;

    const vx = (this.x - this.oldX) * CONFIG.friction;
    const vy = (this.y - this.oldY) * CONFIG.friction;
    const r = this.radius;

    if (this.x > canvas.width - r) {
      this.x = canvas.width - r;
      this.oldX = this.x + vx * CONFIG.bounce;
    } else if (this.x < r) {
      this.x = r;
      this.oldX = this.x + vx * CONFIG.bounce;
    }

    if (this.y > canvas.height - r) {
      this.y = canvas.height - r;
      this.oldY = this.y + vy * CONFIG.bounce;
    } else if (this.y < r) {
      this.y = r;
      this.oldY = this.y + vy * CONFIG.bounce;
    }
  }
}

class Stick {
  constructor(p0, p1, { length = null, stiffness = 1, tearable = true, hidden = false, color = '#38bdf8' } = {}) {
    this.p0 = p0;
    this.p1 = p1;
    this.length = length ?? Math.hypot(p1.x - p0.x, p1.y - p0.y);
    this.stiffness = stiffness;
    this.tearable = tearable;
    this.hidden = hidden;
    this.color = color;
    this.active = true;
  }

  update() {
    if (!this.active) return;

    const dx = this.p1.x - this.p0.x;
    const dy = this.p1.y - this.p0.y;
    const dist = Math.hypot(dx, dy);

    if (dist === 0) return;

    if (this.tearable && dist > CONFIG.tearDistance) {
      this.active = false;
      return;
    }

    const totalInvMass = this.p0.invMass + this.p1.invMass;
    if (totalInvMass === 0) return;

    const diff = ((this.length - dist) / dist) * this.stiffness;
    const offsetX = dx * diff;
    const offsetY = dy * diff;

    if (!this.p0.pinned) {
      const ratio0 = this.p0.invMass / totalInvMass;
      this.p0.x -= offsetX * ratio0;
      this.p0.y -= offsetY * ratio0;
    }
    if (!this.p1.pinned) {
      const ratio1 = this.p1.invMass / totalInvMass;
      this.p1.x += offsetX * ratio1;
      this.p1.y += offsetY * ratio1;
    }
  }
}

// --- Entity Builders ---

function createCloth(startX, startY, cols, rows, spacing) {
  const startIndex = points.length;

  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const pinned = y === 0 && (x % 4 === 0 || x === cols - 1);
      const p = new Point(startX + x * spacing, startY + y * spacing, {
        pinned,
        radius: 3,
        mass: 0.8,
        collide: false,
        color: pinned ? '#f43f5e' : '#38bdf8'
      });
      points.push(p);

      if (x > 0) {
        sticks.push(new Stick(points[points.length - 2], p, { tearable: true, color: '#0284c7' }));
      }
      if (y > 0) {
        sticks.push(new Stick(points[startIndex + (y - 1) * cols + x], p, { tearable: true, color: '#0284c7' }));
      }
    }
  }
}

function createRigidBox(x, y, size = 50) {
  const half = size / 2;
  const opts = { radius: 6, mass: 2, collide: true, color: '#a855f7' };

  const p0 = new Point(x - half, y - half, opts);
  const p1 = new Point(x + half, y - half, opts);
  const p2 = new Point(x + half, y + half, opts);
  const p3 = new Point(x - half, y + half, opts);

  points.push(p0, p1, p2, p3);

  // Outer edges + 2 internal cross-braces for rigidity
  const edgeOpts = { tearable: false, stiffness: 1, color: '#c084fc' };
  const braceOpts = { tearable: false, stiffness: 1, hidden: true };

  sticks.push(
    new Stick(p0, p1, edgeOpts),
    new Stick(p1, p2, edgeOpts),
    new Stick(p2, p3, edgeOpts),
    new Stick(p3, p0, edgeOpts),
    new Stick(p0, p2, braceOpts),
    new Stick(p1, p3, braceOpts)
  );
}

function createBall(x, y, radius = 18) {
  const p = new Point(x, y, {
    radius,
    mass: radius * 0.25,
    collide: true,
    color: '#10b981'
  });
  points.push(p);
}

function createRope(x, y, segments = 12, spacing = 18) {
  let prev = null;
  for (let i = 0; i < segments; i++) {
    const isLast = i === segments - 1;
    const p = new Point(x, y + i * spacing, {
      pinned: i === 0,
      radius: isLast ? 14 : 4,
      mass: isLast ? 4 : 1,
      collide: isLast,
      color: isLast ? '#f59e0b' : '#94a3b8'
    });
    points.push(p);
    if (prev) {
      sticks.push(new Stick(prev, p, { tearable: true, color: '#cbd5e1' }));
    }
    prev = p;
  }
}

function initScene() {
  points = [];
  sticks = [];
  createCloth(180, 40, 26, 14, 22);
  createRigidBox(300, 450, 55);
  createRigidBox(365, 450, 55);
  createRigidBox(332, 385, 55);
  createBall(650, 420, 22);
  createBall(700, 420, 18);
}

// --- Collision Solver (Circle-to-Circle) ---

function resolveCollisions() {
  for (let i = 0; i < points.length; i++) {
    const p1 = points[i];
    if (!p1.collide) continue;

    for (let j = i + 1; j < points.length; j++) {
      const p2 = points[j];
      if (!p2.collide) continue;

      const dx = p2.x - p1.x;
      const dy = p2.y - p1.y;
      const dist = Math.hypot(dx, dy);
      const minDist = p1.radius + p2.radius;

      if (dist > 0 && dist < minDist) {
        const totalInvMass = p1.invMass + p2.invMass;
        if (totalInvMass === 0) continue;

        const overlap = (minDist - dist) / dist;
        const moveX = dx * overlap;
        const moveY = dy * overlap;

        if (!p1.pinned) {
          const r1 = p1.invMass / totalInvMass;
          p1.x -= moveX * r1;
          p1.y -= moveY * r1;
        }
        if (!p2.pinned) {
          const r2 = p2.invMass / totalInvMass;
          p2.x += moveX * r2;
          p2.y += moveY * r2;
        }
      }
    }
  }
}

// --- Input & UI Controls ---

const mouse = { x: 0, y: 0, down: false, button: 0, grabbed: null };

document.querySelectorAll('.mode-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.mode-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    currentMode = btn.dataset.mode;
  });
});

document.getElementById('reset-btn').addEventListener('click', initScene);

canvas.addEventListener('mousedown', (e) => {
  const rect = canvas.getBoundingClientRect();
  mouse.x = e.clientX - rect.left;
  mouse.y = e.clientY - rect.top;
  mouse.down = true;
  mouse.button = e.button;

  if (e.button === 0) {
    if (currentMode === 'grab') {
      let closest = null;
      let minDist = 35;
      for (const p of points) {
        const d = Math.hypot(p.x - mouse.x, p.y - mouse.y);
        if (d < minDist) {
          minDist = d;
          closest = p;
        }
      }
      mouse.grabbed = closest;
    } else if (currentMode === 'box') {
      createRigidBox(mouse.x, mouse.y, 48);
    } else if (currentMode === 'ball') {
      createBall(mouse.x, mouse.y, 16 + Math.random() * 10);
    } else if (currentMode === 'rope') {
      createRope(mouse.x, mouse.y, 10, 18);
    }
  }
});

canvas.addEventListener('mousemove', (e) => {
  const rect = canvas.getBoundingClientRect();
  mouse.x = e.clientX - rect.left;
  mouse.y = e.clientY - rect.top;

  if (mouse.down && (mouse.button === 2 || e.shiftKey)) {
    for (const s of sticks) {
      if (!s.active || !s.tearable) continue;
      const midX = (s.p0.x + s.p1.x) / 2;
      const midY = (s.p0.y + s.p1.y) / 2;
      if (Math.hypot(midX - mouse.x, midY - mouse.y) < 16) {
        s.active = false;
      }
    }
  }
});

window.addEventListener('mouseup', () => {
  mouse.down = false;
  mouse.grabbed = null;
});

canvas.addEventListener('contextmenu', (e) => e.preventDefault());

// --- Simulation & Render Loop ---

function stepPhysics() {
  const dt = 1 / CONFIG.substeps;

  for (let step = 0; step < CONFIG.substeps; step++) {
    if (mouse.grabbed && !mouse.grabbed.pinned) {
      mouse.grabbed.x = mouse.x;
      mouse.grabbed.y = mouse.y;
    }

    for (const p of points) {
      p.update(dt);
    }

    for (let i = 0; i < CONFIG.iterations; i++) {
      for (const s of sticks) {
        s.update();
      }
      resolveCollisions();
      for (const p of points) {
        p.constrainBounds();
      }
    }
  }
}

function render() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  // Draw Sticks
  ctx.lineWidth = 2;
  for (const s of sticks) {
    if (!s.active || s.hidden) continue;
    ctx.strokeStyle = s.color;
    ctx.beginPath();
    ctx.moveTo(s.p0.x, s.p0.y);
    ctx.lineTo(s.p1.x, s.p1.y);
    ctx.stroke();
  }

  // Draw Points (Pins, Rigid Vertices, Balls)
  for (const p of points) {
    if (!p.pinned && !p.collide) continue;
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
    ctx.fill();
  }

  // Highlight grabbed point
  if (mouse.grabbed) {
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(mouse.grabbed.x, mouse.grabbed.y, mouse.grabbed.radius + 5, 0, Math.PI * 2);
    ctx.stroke();
  }
}

function loop() {
  stepPhysics();
  render();
  requestAnimationFrame(loop);
}

initScene();
loop();