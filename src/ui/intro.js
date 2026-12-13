// Decorative canvas only. The dashboard remains accessible if animation is unavailable.
(async () => {
  const intro = document.querySelector("#intro");
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  const canvas = intro.querySelector("canvas");
  const ctx = canvas.getContext("2d");
  if (!intro.showModal) return;

  // This script runs before the rest of the dashboard is parsed.
  const loaded = new Promise(resolve => window.addEventListener("load", resolve, { once: true }));
  intro.oncancel = event => event.preventDefault();
  intro.showModal();
  if (motion.matches || !ctx) {
    await loaded;
    intro.close();
    return;
  }

  const orbMs = 5000;
  const logoMs = 2500;
  const logo = intro.querySelector("img");
  const logoReady = logo.decode ? logo.decode().catch(() => {}) : Promise.resolve();

  function wait(ms) {
    if (motion.matches) return Promise.resolve();
    return new Promise(resolve => {
      const timer = setTimeout(stop, ms);
      motion.addEventListener("change", stop);
      function stop() {
        clearTimeout(timer);
        motion.removeEventListener("change", stop);
        resolve();
      }
    });
  }

  const tau = Math.PI * 2;
  const random = Math.random;
  const compact = Math.min(innerWidth, innerHeight) <= 600;
  const orbitCount = compact ? 4 : 6;
  const trailSteps = compact ? 10 : 20;
  const sparkGroups = [["#ffb72b", []], ["#fff6ca", []]];
  for (let i = 0; i < (compact ? 180 : 900); i++) {
    const latitude = random() * 2 - 1;
    const depth = random();
    sparkGroups[depth > .7 ? 1 : 0][1].push({
      angle: random() * tau, latitude, ring: Math.sqrt(1 - latitude ** 2),
      depth, speed: .5 + random(), size: .4 + random() ** 4 * 1.65
    });
  }
  const trail = Array.from({ length: trailSteps }, (_, i) =>
    "rgba(255,183,57," + (i / (trailSteps + 2)) ** 3 + ")"
  );
  const trailArc = 3.8 / trailSteps;
  const smooth = value => {
    const x = Math.min(1, Math.max(0, value));
    return x * x * (3 - 2 * x);
  };

  // Pre-render radial glows once so each frame blits cached textures instead of allocating gradients.
  function makeGlow(size, colors) {
    const sprite = document.createElement("canvas");
    sprite.width = sprite.height = size;
    const gctx = sprite.getContext("2d");
    const half = size / 2;
    const gradient = gctx.createRadialGradient(half, half, 0, half, half, half);
    for (const [offset, color] of colors) gradient.addColorStop(offset, color);
    gctx.fillStyle = gradient;
    gctx.fillRect(0, 0, size, size);
    return sprite;
  }
  const ambientSprite = makeGlow(128, [[0,"#ff960055"], [.5,"#b75a001f"], [1,"#bf610000"]]);
  const orbSprite = makeGlow(128, [[0,"#ffd24c99"], [.44,"#ff950038"], [.52,"#ffac2390"],
    [.535,"#fff6a8"], [.55,"#ffac2370"], [1,"#ff840000"]]);
  const headSprite = makeGlow(32, [[0,"#fff9cf"], [.22,"#ffb32e"], [1,"#ff970000"]]);
  const coreSprite = makeGlow(96, [[0,"#fffce3"], [.2,"#ffd251bf"], [1,"#ff900000"]]);
  const flareSprite = makeGlow(96, [[0,"#fffdda"], [.25,"#ffc04770"], [1,"#ffa02200"]]);

  let frame, width, height, scale;
  function resize() {
    // Phones fill-rate limit on full-screen additive glows, so keep the canvas at CSS resolution.
    const density = Math.min(devicePixelRatio, compact ? 1 : 1.5);
    const w = Math.round(canvas.clientWidth * density);
    const h = Math.round(canvas.clientHeight * density);
    if (width && canvas.width === w && canvas.height === h) return;
    canvas.width = Math.max(1, w);
    canvas.height = Math.max(1, h);
    scale = Math.min(canvas.width, canvas.height) / 680;
    width = canvas.width / scale;
    height = canvas.height / scale;
    ctx.setTransform(scale, 0, 0, scale, canvas.width / 2, canvas.height / 2);
  }

  function blit(sprite, radius) {
    ctx.drawImage(sprite, -radius, -radius, radius * 2, radius * 2);
  }

  // Rotating, tilted light trails wrap around the sphere.
  function orbit(index, time) {
    ctx.save();
    ctx.rotate(index * 1.29 + time * .24);
    ctx.scale(1, .48 + .3 * Math.sin(index + time));
    const radius = 143 + 19 * Math.sin(index * 8 + time);
    const angle = time * (1.1 + index * .14) + index * 3;
    ctx.lineWidth = 1.5;
    for (let segment = 0; segment < trail.length; segment++) {
      ctx.beginPath();
      const start = angle + segment * trailArc;
      ctx.arc(0, 0, radius, start, start + trailArc + .004);
      ctx.strokeStyle = trail[segment];
      ctx.stroke();
    }
    ctx.translate(Math.cos(angle + 3.8) * radius, Math.sin(angle + 3.8) * radius);
    blit(headSprite, 13);
    ctx.restore();
  }

  function draw(now) {
    const t = Math.max(0, (now - start) / 1000);
    const gather = smooth(t / 2.6);
    const release = t - orbMs / 1000;
    const collapse = smooth(1 + release / .8);
    const burst = Math.max(0, release);
    const radius = (12 + 101 * gather + 4 * Math.sin(t * 4)) * (1 - collapse);
    ctx.clearRect(-width / 2, -height / 2, width, height);
    ctx.globalCompositeOperation = "lighter";
    ctx.globalAlpha = smooth(t * 2);
    blit(ambientSprite, 440);

    if (radius > .1) {
      ctx.save();
      ctx.scale(radius / 112, radius / 112);
      blit(orbSprite, 210);
      for (let i = 0; i < orbitCount; i++) orbit(i, t + collapse);
      ctx.restore();
    }

    // Shorter burst on phones so canvas work finishes cleanly as the logo unveils.
    const fade = compact ? burst * 1.8 : burst;
    const brightness = smooth(t * 3) * (1 - smooth(fade));
    if (brightness > .005) {
      for (const [color, list] of sparkGroups) {
        ctx.fillStyle = color;
        for (const p of list) {
          const phase = p.angle + t * p.speed + collapse * 2;
          const z = Math.sin(phase) * p.ring;
          const spread = (1 - gather) * 460 * p.depth + burst * 480 * p.speed;
          const r = radius * (.93 + p.depth * .12);
          const x = Math.cos(phase) * p.ring * r + Math.cos(p.angle + t) * spread;
          const y = p.latitude * r + Math.sin(p.angle + t) * spread;
          ctx.globalAlpha = (.6 + .4 * z) * brightness;
          ctx.fillRect(x, y, p.size, p.size);
        }
      }
    }

    // A narrow horizontal flare peaks as the orb releases the logo.
    const flareAlpha = smooth(t * 3) * (1 - smooth(burst * 2));
    if (flareAlpha > .005) {
      ctx.globalAlpha = flareAlpha;
      const pulse = Math.exp(-((release / .18) ** 2));
      blit(coreSprite, 42 + 60 * gather + 170 * pulse);
      ctx.save();
      ctx.scale(1, .026 + pulse * .06);
      blit(flareSprite, 340 + pulse * 380);
      ctx.restore();
    }
    if (fade < 1) frame = requestAnimationFrame(draw);
  }

  intro.classList.add("animated");
  const start = performance.now();
  window.addEventListener("resize", resize);
  resize();
  frame = requestAnimationFrame(draw);

  await wait(orbMs);
  intro.classList.add("loading");
  await logoReady;
  await wait(logoMs);
  cancelAnimationFrame(frame);
  window.removeEventListener("resize", resize);

  // Decode the dashboard hero while the rim is spinning so the fade-in has no stall.
  const hero = document.querySelector(".hero");
  if (hero?.decode) await hero.decode().catch(() => {});

  // Keep the CSS rim spinning through slow page loads.
  await loaded;
  intro.close();
  canvas.width = 0;
  intro.classList.remove("animated", "loading");
  document.body.classList.add("arrived");
})();
