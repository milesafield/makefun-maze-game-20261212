// render.js — canvas drawing for Lantern Maze: stone walls, the lantern
// glow that limits sight, characters, items, the exit door and the
// explored-area minimap. Pure drawing; all rules live in game.js.

function tileHash(x, y) {
  let h = (x * 374761393 + y * 668265263) | 0;
  h = Math.imul(h ^ (h >> 13), 1274126177);
  return ((h ^ (h >> 16)) >>> 0) / 4294967295;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawFloorAndWalls(ctx, state) {
  const { grid, tile } = state;
  for (let ty = 0; ty < grid.height; ty++) {
    for (let tx = 0; tx < grid.width; tx++) {
      const px = tx * tile;
      const py = ty * tile;
      if (grid.tiles[ty * grid.width + tx] === 0) {
        const shade = (tx + ty) % 2 === 0 ? '#313b6e' : '#2c3563';
        ctx.fillStyle = shade;
        ctx.fillRect(px, py, tile, tile);
        const speck = tileHash(tx, ty);
        if (speck > 0.72) {
          ctx.fillStyle = 'rgba(148,170,255,0.10)';
          ctx.fillRect(px + tile * speck * 0.7, py + tile * 0.3, 2, 2);
        }
      } else {
        const v = tileHash(tx, ty);
        const base = 96 + Math.floor(v * 30);
        ctx.fillStyle = `rgb(${base - 14},${base},${base + 44})`;
        ctx.fillRect(px, py, tile, tile);
        // Lit top edge and a darker foot give each block a carved feel.
        ctx.fillStyle = 'rgba(255,214,150,0.34)';
        ctx.fillRect(px, py, tile, Math.max(2, tile * 0.09));
        ctx.fillStyle = 'rgba(6,8,20,0.45)';
        ctx.fillRect(px, py + tile - Math.max(2, tile * 0.12), tile, Math.max(2, tile * 0.12));
        ctx.strokeStyle = 'rgba(10,12,28,0.55)';
        ctx.lineWidth = 1;
        ctx.strokeRect(px + 0.5, py + 0.5, tile - 1, tile - 1);
        if (v > 0.82) {
          ctx.fillStyle = 'rgba(94,178,140,0.35)';
          ctx.beginPath();
          ctx.arc(px + tile * 0.28, py + tile * 0.72, tile * 0.13, 0, Math.PI * 2);
          ctx.arc(px + tile * 0.45, py + tile * 0.8, tile * 0.1, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  }
}

function drawExitDoor(ctx, state, now) {
  const { tile, exit, doorOpen } = state;
  const px = exit.x * tile;
  const py = exit.y * tile;
  const pulse = 0.5 + 0.5 * Math.sin(now / 380);
  // Glow spilling from the doorway so the way out is always worth finding.
  const glow = ctx.createRadialGradient(
    px + tile / 2, py + tile / 2, tile * 0.1,
    px + tile / 2, py + tile / 2, tile * (doorOpen ? 1.9 : 1.25));
  glow.addColorStop(0, doorOpen ? 'rgba(255,226,150,0.75)' : 'rgba(255,190,90,0.4)');
  glow.addColorStop(1, 'rgba(255,190,90,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(px - tile * 2, py - tile * 2, tile * 5, tile * 5);
  // Arched wooden door with iron bands.
  ctx.fillStyle = '#7c4c26';
  ctx.beginPath();
  ctx.moveTo(px + tile * 0.14, py + tile * 0.96);
  ctx.lineTo(px + tile * 0.14, py + tile * 0.38);
  ctx.arc(px + tile / 2, py + tile * 0.38, tile * 0.36, Math.PI, 0);
  ctx.lineTo(px + tile * 0.86, py + tile * 0.96);
  ctx.closePath();
  ctx.fill();
  if (doorOpen) {
    ctx.fillStyle = `rgba(255,238,180,${0.82 + pulse * 0.18})`;
    ctx.beginPath();
    ctx.moveTo(px + tile * 0.3, py + tile * 0.96);
    ctx.lineTo(px + tile * 0.3, py + tile * 0.42);
    ctx.arc(px + tile / 2, py + tile * 0.42, tile * 0.2, Math.PI, 0);
    ctx.lineTo(px + tile * 0.7, py + tile * 0.96);
    ctx.closePath();
    ctx.fill();
  } else {
    ctx.strokeStyle = 'rgba(30,18,8,0.8)';
    ctx.lineWidth = Math.max(1.5, tile * 0.05);
    for (const fx of [0.36, 0.5, 0.64]) {
      ctx.beginPath();
      ctx.moveTo(px + tile * fx, py + tile * 0.14);
      ctx.lineTo(px + tile * fx, py + tile * 0.96);
      ctx.stroke();
    }
    ctx.fillStyle = '#2c2f3a';
    ctx.fillRect(px + tile * 0.14, py + tile * 0.55, tile * 0.72, tile * 0.09);
    // Padlock.
    ctx.strokeStyle = '#ffd76a';
    ctx.lineWidth = Math.max(2, tile * 0.07);
    ctx.beginPath();
    ctx.arc(px + tile / 2, py + tile * 0.62, tile * 0.11, Math.PI, 0);
    ctx.stroke();
    ctx.fillStyle = '#ffcf4d';
    roundRect(ctx, px + tile * 0.38, py + tile * 0.62, tile * 0.24, tile * 0.22, tile * 0.05);
    ctx.fill();
    ctx.fillStyle = '#6b4a00';
    ctx.beginPath();
    ctx.arc(px + tile / 2, py + tile * 0.72, tile * 0.045, 0, Math.PI * 2);
    ctx.fill();
  }
  // EXIT sign above the arch.
  ctx.fillStyle = doorOpen ? '#ffe9a8' : '#ffca7a';
  ctx.font = `700 ${Math.max(9, tile * 0.34)}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'bottom';
  ctx.fillText('EXIT', px + tile / 2, py + tile * 0.1);
}

function drawKey(ctx, x, y, tile, now) {
  const bob = Math.sin(now / 300 + x) * tile * 0.05;
  const cx = (x + 0.5) * tile;
  const cy = (y + 0.5) * tile + bob;
  const glow = ctx.createRadialGradient(cx, cy, 1, cx, cy, tile * 0.75);
  glow.addColorStop(0, 'rgba(255,215,106,0.55)');
  glow.addColorStop(1, 'rgba(255,215,106,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(cx - tile, cy - tile, tile * 2, tile * 2);
  ctx.strokeStyle = '#ffd76a';
  ctx.lineWidth = Math.max(2.5, tile * 0.1);
  ctx.beginPath();
  ctx.arc(cx - tile * 0.14, cy, tile * 0.17, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(cx + tile * 0.02, cy);
  ctx.lineTo(cx + tile * 0.34, cy);
  ctx.moveTo(cx + tile * 0.24, cy);
  ctx.lineTo(cx + tile * 0.24, cy + tile * 0.16);
  ctx.moveTo(cx + tile * 0.34, cy);
  ctx.lineTo(cx + tile * 0.34, cy + tile * 0.2);
  ctx.stroke();
}

function drawOilFlask(ctx, x, y, tile, now) {
  const bob = Math.sin(now / 360 + y * 1.7) * tile * 0.04;
  const cx = (x + 0.5) * tile;
  const cy = (y + 0.56) * tile + bob;
  const glow = ctx.createRadialGradient(cx, cy, 1, cx, cy, tile * 0.6);
  glow.addColorStop(0, 'rgba(94,234,212,0.45)');
  glow.addColorStop(1, 'rgba(94,234,212,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(cx - tile, cy - tile, tile * 2, tile * 2);
  ctx.fillStyle = '#134e4a';
  roundRect(ctx, cx - tile * 0.15, cy - tile * 0.2, tile * 0.3, tile * 0.42, tile * 0.09);
  ctx.fill();
  ctx.fillStyle = '#2dd4bf';
  roundRect(ctx, cx - tile * 0.11, cy - tile * 0.02, tile * 0.22, tile * 0.2, tile * 0.06);
  ctx.fill();
  ctx.fillStyle = '#99f6e4';
  ctx.fillRect(cx - tile * 0.07, cy - tile * 0.3, tile * 0.14, tile * 0.12);
}

function drawGuard(ctx, guard, tile, now) {
  const cx = guard.x * tile;
  const cy = guard.y * tile;
  const sway = Math.sin(now / 160 + guard.phase) * tile * 0.03;
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath();
  ctx.ellipse(cx, cy + tile * 0.34, tile * 0.26, tile * 0.1, 0, 0, Math.PI * 2);
  ctx.fill();
  // Red cloak.
  ctx.fillStyle = guard.mode === 'chase' ? '#e03a4c' : '#a82a3c';
  ctx.beginPath();
  ctx.moveTo(cx, cy - tile * 0.42);
  ctx.quadraticCurveTo(cx + tile * 0.34, cy - tile * 0.05, cx + tile * 0.3 + sway, cy + tile * 0.36);
  ctx.lineTo(cx - tile * 0.3 + sway, cy + tile * 0.36);
  ctx.quadraticCurveTo(cx - tile * 0.34, cy - tile * 0.05, cx, cy - tile * 0.42);
  ctx.fill();
  // Hood and glowing eyes, turned toward the facing direction.
  ctx.fillStyle = '#3d1220';
  ctx.beginPath();
  ctx.arc(cx, cy - tile * 0.2, tile * 0.2, 0, Math.PI * 2);
  ctx.fill();
  const ex = guard.faceX * tile * 0.07;
  const ey = guard.faceY * tile * 0.05;
  ctx.fillStyle = guard.mode === 'chase' ? '#ffe08a' : '#ffb3ab';
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.arc(cx + ex + side * tile * 0.08, cy - tile * 0.2 + ey, tile * 0.035, 0, Math.PI * 2);
    ctx.fill();
  }
  if (guard.mode === 'chase') {
    ctx.fillStyle = '#ffd76a';
    ctx.font = `900 ${tile * 0.52}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.fillText('!', cx, cy - tile * 0.42);
  }
}

function drawPlayer(ctx, state, now) {
  const { player, tile } = state;
  if (player.invuln > 0 && Math.floor(now / 120) % 2 === 0) return;
  const cx = player.x * tile;
  const cy = player.y * tile;
  const stepBob = player.moving ? Math.abs(Math.sin(now / 95)) * tile * 0.05 : 0;
  ctx.fillStyle = 'rgba(0,0,0,0.4)';
  ctx.beginPath();
  ctx.ellipse(cx, cy + tile * 0.36, tile * 0.27, tile * 0.1, 0, 0, Math.PI * 2);
  ctx.fill();
  // Cream travelling cloak.
  ctx.fillStyle = '#f2e3c2';
  ctx.beginPath();
  ctx.moveTo(cx, cy - tile * 0.44 - stepBob);
  ctx.quadraticCurveTo(cx + tile * 0.36, cy, cx + tile * 0.3, cy + tile * 0.38);
  ctx.lineTo(cx - tile * 0.3, cy + tile * 0.38);
  ctx.quadraticCurveTo(cx - tile * 0.36, cy, cx, cy - tile * 0.44 - stepBob);
  ctx.fill();
  ctx.fillStyle = '#d9b878';
  ctx.beginPath();
  ctx.arc(cx, cy - tile * 0.24 - stepBob, tile * 0.21, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#4a3421';
  const ex = player.faceX * tile * 0.07;
  const ey = player.faceY * tile * 0.05;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.arc(cx + ex + side * tile * 0.08, cy - tile * 0.24 - stepBob + ey, tile * 0.035, 0, Math.PI * 2);
    ctx.fill();
  }
  // The lantern, held out toward the facing direction.
  const lx = cx + player.faceX * tile * 0.42;
  const ly = cy + player.faceY * tile * 0.3 + tile * 0.08 - stepBob;
  ctx.strokeStyle = '#7a5a2e';
  ctx.lineWidth = Math.max(1.5, tile * 0.05);
  ctx.beginPath();
  ctx.moveTo(cx, cy - stepBob);
  ctx.lineTo(lx, ly - tile * 0.14);
  ctx.stroke();
  ctx.fillStyle = '#3a2c18';
  roundRect(ctx, lx - tile * 0.13, ly - tile * 0.16, tile * 0.26, tile * 0.34, tile * 0.05);
  ctx.fill();
  const flame = 0.75 + 0.25 * Math.sin(now / 90) * Math.sin(now / 37);
  ctx.fillStyle = `rgba(255,${Math.floor(190 + flame * 40)},90,1)`;
  ctx.beginPath();
  ctx.ellipse(lx, ly + tile * 0.02, tile * 0.075, tile * 0.12 * flame, 0, 0, Math.PI * 2);
  ctx.fill();
}

function drawDarkness(ctx, state, now) {
  const { player, tile, grid, mode } = state;
  const w = grid.width * tile;
  const h = grid.height * tile;
  if (mode === 'menu') {
    ctx.fillStyle = 'rgba(8,10,26,0.05)';
    ctx.fillRect(0, 0, w, h);
    return;
  }
  // Lantern oil sets the sight radius: a full lantern sees far, a dying
  // one shrinks to a small pool of light.
  const oilFrac = Math.max(0, Math.min(1, state.oil / 100));
  const flicker = 1 + Math.sin(now / 130) * 0.02 + Math.sin(now / 47) * 0.012;
  const radius = tile * (2.6 + oilFrac * 3.6) * flicker;
  const cx = player.x * tile;
  const cy = player.y * tile;
  const shade = ctx.createRadialGradient(cx, cy, radius * 0.25, cx, cy, radius);
  shade.addColorStop(0, 'rgba(5,7,20,0)');
  shade.addColorStop(0.55, 'rgba(5,7,20,0.16)');
  shade.addColorStop(1, 'rgba(4,6,18,0.58)');
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, w, h);
  // Warm halo right around the flame.
  const halo = ctx.createRadialGradient(cx, cy, 1, cx, cy, radius * 0.55);
  halo.addColorStop(0, 'rgba(255,196,100,0.20)');
  halo.addColorStop(1, 'rgba(255,196,100,0)');
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, w, h);
}

export function drawScene(ctx, state, now) {
  const { grid, tile } = state;
  ctx.fillStyle = '#11162e';
  ctx.fillRect(0, 0, grid.width * tile, grid.height * tile);
  drawFloorAndWalls(ctx, state);
  // Mouse-route preview dots.
  if (state.path && state.path.length > 1) {
    ctx.fillStyle = 'rgba(255,215,106,0.75)';
    for (let i = 1; i < state.path.length; i++) {
      const p = state.path[i];
      ctx.beginPath();
      ctx.arc((p.x + 0.5) * tile, (p.y + 0.5) * tile, Math.max(2, tile * 0.09), 0, Math.PI * 2);
      ctx.fill();
    }
  }
  drawExitDoor(ctx, state, now);
  for (const oil of state.oils) if (!oil.taken) drawOilFlask(ctx, oil.x, oil.y, tile, now);
  for (const key of state.keys) if (!key.taken) drawKey(ctx, key.x, key.y, tile, now);
  for (const guard of state.guards) drawGuard(ctx, guard, tile, now);
  drawPlayer(ctx, state, now);
  drawDarkness(ctx, state, now);
  if (state.flash > 0) {
    ctx.fillStyle = `rgba(220,40,50,${Math.min(0.45, state.flash)})`;
    ctx.fillRect(0, 0, grid.width * tile, grid.height * tile);
  }
}

// The minimap only shows tiles the lantern has actually lit, so the map
// fills in as the player explores. Exit and keys appear once seen.
export function drawMinimap(ctx, state, width, height) {
  const { grid, explored } = state;
  ctx.fillStyle = '#0b0f22';
  ctx.fillRect(0, 0, width, height);
  const scale = Math.min(width / grid.width, height / grid.height);
  const ox = (width - grid.width * scale) / 2;
  const oy = (height - grid.height * scale) / 2;
  for (let ty = 0; ty < grid.height; ty++) {
    for (let tx = 0; tx < grid.width; tx++) {
      const idx = ty * grid.width + tx;
      if (!explored[idx]) continue;
      ctx.fillStyle = grid.tiles[idx] === 1 ? '#66739f' : '#2c3563';
      ctx.fillRect(ox + tx * scale, oy + ty * scale, Math.ceil(scale), Math.ceil(scale));
    }
  }
  const dot = (x, y, colour, r) => {
    ctx.fillStyle = colour;
    ctx.beginPath();
    ctx.arc(ox + x * scale, oy + y * scale, r, 0, Math.PI * 2);
    ctx.fill();
  };
  if (explored[state.exit.y * grid.width + state.exit.x]) {
    dot(state.exit.x + 0.5, state.exit.y + 0.5, state.doorOpen ? '#ffe9a8' : '#ff9d4d', 4);
  }
  for (const key of state.keys) {
    if (!key.taken && explored[key.y * grid.width + key.x]) {
      dot(key.x + 0.5, key.y + 0.5, '#ffd76a', 3);
    }
  }
  for (const guard of state.guards) {
    const gx = Math.floor(guard.x);
    const gy = Math.floor(guard.y);
    if (explored[gy * grid.width + gx]) dot(guard.x, guard.y, '#ff5468', 3);
  }
  dot(state.player.x, state.player.y, '#fff3d6', 3.6);
  ctx.strokeStyle = 'rgba(255,215,106,0.5)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(ox + state.player.x * scale, oy + state.player.y * scale, 6, 0, Math.PI * 2);
  ctx.stroke();
}
