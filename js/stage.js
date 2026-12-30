// Everything that moves on the landing page. The rules are the app's:
// the edge of a wave is a level, the number of layers is the number of sounds,
// and a wave ripples only while something is audible.
// Kept apart from main.js, so nothing here can break the store links.
import { REACH_LEFT, REACH_RIGHT, levelToEdge, mixEdges, waveLeft, waveLine } from "./wave.js";

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const reduced = matchMedia("(prefers-reduced-motion: reduce)");
const wide = matchMedia("(min-width: 900px)");
const GREEN = "var(--accent)";
const DARK = "var(--bg)";
const LOGO_OPACITIES = [1, 0.45, 0.26];
const TILE_OPACITIES = [0.38, 0.2, 0.12];
const TILE_STRENGTH = 0.55;
const RIPPLE_MS = 2800;
const LAYER_PHASE = 0.8;

// ---- clock ----------------------------------------------------------------
// One frame loop for the page. Painters return true while they still move.
const painters = new Set();
let frame = 0;
let last = 0;
let phase = 0;

function wake() {
  if (frame) return;
  last = performance.now();
  frame = requestAnimationFrame(tick);
}

function tick(now) {
  const dt = Math.min(50, now - last);
  last = now;
  phase = (phase + (dt / RIPPLE_MS) * Math.PI * 2) % (Math.PI * 2);
  let moving = false;
  for (const paint of painters) if (paint(dt)) moving = true;
  frame = moving ? requestAnimationFrame(tick) : 0;
}

/** A number that eases to its target; under reduced motion it jumps. */
function eased(value, ms = 140) {
  return {
    value,
    target: value,
    step(dt) {
      const gap = this.target - this.value;
      if (reduced.matches || Math.abs(gap) < 0.002) this.value = this.target;
      else this.value += gap * (1 - Math.exp(-dt / ms));
      return this.value !== this.target;
    },
  };
}

function ripple(index, energy, reach, drift) {
  const at = phase + index * LAYER_PHASE;
  return `translate(${(Math.sin(at) * reach * energy).toFixed(2)} ${(Math.cos(at) * drift * energy).toFixed(2)})`;
}

const rippling = (energy) => energy.value > 0;
const energyFor = (on) => (on && !reduced.matches ? 1 : 0);

// ---- sound ----------------------------------------------------------------
let context;
const FADE_S = 0.25;

async function startSource(sound) {
  context ??= new (window.AudioContext ?? window.webkitAudioContext)();
  context.resume();
  if (!sound.buffer) {
    const response = await fetch(`assets/audio/${sound.id}.m4a`);
    if (!response.ok) throw new Error(`audio ${response.status}`);
    sound.buffer = await context.decodeAudioData(await response.arrayBuffer());
  }
  // Paused again, or already started, while it was loading.
  if (!sound.on || sound.source) return;
  sound.gain = context.createGain();
  sound.gain.gain.setValueAtTime(0, context.currentTime);
  sound.gain.connect(context.destination);
  sound.source = context.createBufferSource();
  sound.source.buffer = sound.buffer;
  sound.source.loop = true;
  sound.source.connect(sound.gain);
  sound.source.start();
  setGain(sound);
}

function setGain(sound) {
  // Squared: closer to how loudness is heard.
  sound.gain?.gain.setTargetAtTime(sound.volume ** 2, context.currentTime, FADE_S / 3);
}

function stopSource(sound) {
  if (!sound.source) return;
  sound.gain.gain.setTargetAtTime(0, context.currentTime, FADE_S / 3);
  sound.source.stop(context.currentTime + FADE_S * 2);
  sound.source = null;
  sound.gain = null;
}

// ---- mixer ----------------------------------------------------------------
const state = $(".mix__state");
const listen = $(".listen");
const LISTEN_MIX = ["fire-crackling", "rain"];
const LISTEN_IDLE = $(".listen__text").textContent;

const sounds = $$(".tile").map((tile) => {
  const volume = Number(tile.dataset.volume) / 100;
  $(".tile__wave", tile).innerHTML = [2, 1, 0]
    .map((i) => `<g><path d="${waveLeft(100, 0, TILE_STRENGTH)}" fill-opacity="${TILE_OPACITIES[i]}"/></g>`)
    .join("");
  return {
    id: tile.dataset.sound,
    name: $(".tile__label b", tile).textContent,
    tile,
    layers: $$(".tile__wave g", tile).reverse(),
    levels: [eased(volume, 60), eased(volume, 120), eased(volume, 200)],
    energy: eased(0),
    volume,
    on: false,
  };
});

function setVolume(sound, volume) {
  sound.volume = Math.min(1, Math.max(0, volume));
  const percent = Math.round(sound.volume * 100);
  $(".tile__percent", sound.tile).textContent = `${percent}%`;
  $(".tile__range", sound.tile).value = percent;
  for (const level of sound.levels) level.target = sound.volume;
  setGain(sound);
  wake();
}

function show() {
  const on = sounds.filter((sound) => sound.on);
  for (const sound of sounds) {
    const audible = Boolean(sound.source);
    sound.tile.classList.toggle("is-on", sound.on);
    sound.tile.classList.toggle("is-audible", audible);
    $(".tile__hit", sound.tile).setAttribute("aria-pressed", sound.on);
    sound.energy.target = energyFor(audible);
  }
  listen.setAttribute("aria-pressed", on.length > 0);
  $(".listen__text").textContent = on.length ? "Stop the mix" : LISTEN_IDLE;
  if (on.length === 0) state.textContent = "Play two or more sounds to see yours.";
  else if (on.length === 1) state.textContent = `${on[0].name}, on its own. Add another.`;
  else state.textContent = `${on.slice(0, -1).map((s) => s.name).join(", ")} and ${on.at(-1).name}.`;

  mixEdges(sounds.map((sound) => sound.on)).forEach((edge, i) => { cover.edges[i].target = edge; });
  hero.count = sounds.filter((sound) => sound.source).length;
  hero.energy.target = energyFor(hero.count > 0);
  hero.spread.forEach((spread, i) => { spread.target = hero.count > i + 1 ? 1 : 0; });
  wake();
}

function setPlaying(sound, on) {
  if (sound.on === on) return;
  sound.on = on;
  if (!on) stopSource(sound);
  show();
  if (!on) return;
  startSource(sound).then(show, () => {
    sound.on = false;
    show();
    state.textContent = `${sound.name} could not load. Check your connection and try again.`;
  });
}

painters.add((dt) => {
  let moving = false;
  for (const sound of sounds) {
    const settling = [...sound.levels, sound.energy].map((value) => value.step(dt)).some(Boolean);
    sound.layers.forEach((layer, i) => {
      const level = sound.levels[i].value;
      const edge = levelToEdge(level, 100, 100, TILE_STRENGTH) + 7.5 * i * Math.min(1, level * 6);
      layer.setAttribute("transform", `translate(${edge.toFixed(2)} 0)`);
      layer.firstChild.setAttribute("transform", ripple(i, sound.energy.value, 2.2, 5 * TILE_STRENGTH));
    });
    moving ||= settling || rippling(sound.energy);
  }
  return moving;
});

for (const sound of sounds) {
  const hit = $(".tile__hit", sound.tile);
  let drag = null;
  let dragged = false;
  hit.addEventListener("pointerdown", (event) => {
    if (event.button) return;
    dragged = false;
    drag = { x: event.clientX, volume: sound.volume, width: sound.tile.offsetWidth * 0.9 };
  });
  hit.addEventListener("pointermove", (event) => {
    if (!drag) return;
    const dx = event.clientX - drag.x;
    if (!dragged) {
      if (Math.abs(dx) < 8) return;
      // Start from here, so the level does not jump by the threshold.
      dragged = true;
      drag.x = event.clientX;
      hit.setPointerCapture(event.pointerId);
      sound.tile.classList.add("is-dragging");
      return;
    }
    setVolume(sound, drag.volume + dx / drag.width);
  });
  const release = () => {
    drag = null;
    sound.tile.classList.remove("is-dragging");
  };
  hit.addEventListener("pointerup", release);
  hit.addEventListener("pointercancel", release);
  hit.addEventListener("pointerleave", () => { if (!dragged) release(); });
  hit.addEventListener("click", (event) => {
    // detail 0 is a keyboard or assistive click, never the end of a drag.
    if (dragged && event.detail) return;
    setPlaying(sound, !sound.on);
  });
  $(".tile__range", sound.tile).addEventListener("input", (event) => setVolume(sound, event.target.value / 100));
}

listen.hidden = false;
listen.addEventListener("click", () => {
  if (sounds.some((sound) => sound.on)) {
    for (const sound of sounds) setPlaying(sound, false);
    return;
  }
  for (const sound of sounds) if (LISTEN_MIX.includes(sound.id)) setPlaying(sound, true);
});

// ---- mix cover --------------------------------------------------------------
const cover = { edges: sounds.map(() => eased(-60, 170)) };
{
  const svg = $(".cover__art");
  const order = sounds.map((_, i) => i).reverse();
  svg.innerHTML =
    `<g class="cover__idle">${[2, 1, 0]
      .map((i) => `<path d="${waveLeft(100, [41, 54, 67][i])}" fill="${GREEN}" fill-opacity="${LOGO_OPACITIES[i] * 0.35}"/>`)
      .join("")}</g>` +
    order
      .map((i) => `<clipPath id="mix${i}"><path/></clipPath><g clip-path="url(#mix${i})"><image href="assets/art/${sounds[i].id}.webp" width="100" height="100"/></g><path class="line" fill="none" stroke="${DARK}" stroke-width="1.4"/>`)
      .join("");
  const clips = order.map((i) => $(`#mix${i} path`, svg));
  const images = $$("image", svg);
  const lines = $$(".line", svg);

  painters.add((dt) => {
    const moving = cover.edges.map((edge) => edge.step(dt)).some(Boolean);
    order.forEach((i, at) => {
      const edge = cover.edges[i].value;
      const before = i ? cover.edges[i - 1].value : -60;
      const left = Math.max(0, before - REACH_LEFT);
      const right = Math.min(100, edge + REACH_RIGHT);
      clips[at].setAttribute("d", waveLeft(100, edge));
      lines[at].setAttribute("d", waveLine(100, edge));
      images[at].setAttribute("x", Math.min(left, Math.max(right - 100, (left + right - 100) / 2)).toFixed(2));
    });
    return moving;
  });
}

// ---- hero -------------------------------------------------------------------
const hero = { count: 0, energy: eased(0, 250), spread: [eased(0, 260), eased(0, 260)], gap: 0, layers: [] };
const picture = (name, x, y, size) =>
  `<image href="assets/art/${name}.webp" x="${x}" y="${y}" width="${size}" height="${size}" preserveAspectRatio="xMidYMid slice"/>`;

/** Wide: the green stands on the left. Narrow: the same drawing falls from the top. */
function drawHero() {
  const svg = $(".hero__art");
  const W = svg.clientWidth;
  const H = svg.clientHeight;
  const across = wide.matches ? H : W;
  const depth = wide.matches ? W : H;
  const turn = wide.matches ? "" : `transform="matrix(0 1 1 0 0 0)"`;
  const names = wide.matches ? ["camp", "dragon", "ritual"] : ["dragon", "camp"];
  let strength = 1;
  let edge;
  if (wide.matches) {
    const stores = $(".hero .stores");
    // The tightest point of the curve must clear the store buttons.
    const buttons = [...stores.children].reduce((sum, a) => sum + a.offsetWidth, 12);
    edge = Math.max(W * 0.42, stores.offsetLeft + buttons + 24 + (REACH_LEFT * H) / 100);
  } else {
    strength = 0.7;
    const content = $(".hero__content");
    edge = content.offsetTop + content.offsetHeight + 20 + (REACH_LEFT * strength * W) / 100;
  }
  const unit = (across / 100) * strength;
  const edges = [edge, ...names.slice(1).map((_, i) => edge + ((depth - edge) * (i + 1)) / names.length)];

  let art = "";
  for (let i = names.length - 1; i >= 0; i -= 1) {
    const from = edges[i] - REACH_LEFT * unit;
    const to = i === names.length - 1 ? depth : edges[i + 1] + REACH_RIGHT * unit;
    const size = Math.max(across, to - from);
    // The dragon looks left: a nudge keeps its head clear of the edge.
    const nudge = wide.matches && names[i] === "dragon" ? H * 0.08 : 0;
    const start = (from + to - size) / 2 + nudge;
    const side = (across - size) / 2;
    const image = wide.matches ? picture(names[i], start, side, size) : picture(names[i], side, start, size);
    if (i === names.length - 1) art += image;
    else {
      art +=
        `<clipPath id="hero${i}"><path ${turn} d="${waveLeft(across, edges[i + 1], strength)}"/></clipPath>` +
        `<g clip-path="url(#hero${i})">${image}</g>` +
        `<path ${turn} d="${waveLine(across, edges[i + 1], strength)}" fill="none" stroke="${DARK}" stroke-width="${across * 0.007}"/>`;
    }
  }
  const greens = [2, 1, 0]
    .map((i) => `<g><path d="${waveLeft(across, edge, strength)}" fill="${GREEN}" fill-opacity="${LOGO_OPACITIES[i]}"/></g>`)
    .join("");
  svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
  svg.innerHTML = `${art}<g class="greens" ${turn}>${greens}</g>`;
  hero.layers = $$(".greens g", svg).reverse();
  hero.gap = across * 0.075;
  hero.unit = unit;
}

painters.add((dt) => {
  const moving = [hero.energy, ...hero.spread].map((value) => value.step(dt)).some(Boolean);
  hero.layers.forEach((layer, i) => {
    // A layer without a sound hides behind the front one and moves with it.
    const spread = i ? hero.spread[i - 1].value : 0;
    layer.setAttribute("transform", `translate(${(hero.gap * i * spread).toFixed(2)} 0)`);
    layer.firstChild.setAttribute("transform", ripple(i * spread, hero.energy.value, hero.unit * 1.4, hero.unit * 3));
  });
  return moving || rippling(hero.energy);
});

// ---- closing ------------------------------------------------------------------
function drawClosing() {
  const svg = $(".closing__art");
  const W = svg.clientWidth;
  const H = svg.clientHeight;
  const strength = wide.matches ? 0.5 : 0.7;
  const unit = (W / 100) * strength;
  const edge = $(".closing__content").offsetHeight + REACH_LEFT * unit;
  const size = Math.max(W, H - edge + REACH_LEFT * unit);
  svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
  svg.innerHTML =
    picture("camp", (W - size) / 2, Math.min(0, (H - edge - size) * 0.55), size) +
    `<g transform="matrix(0 -1 1 0 0 ${H})">${[2, 1, 0]
      .map((i) => `<path d="${waveLeft(W, edge + W * 0.04 * i, strength)}" fill="${GREEN}" fill-opacity="${LOGO_OPACITIES[i]}"/>`)
      .join("")}</g>`;
}

// ---- scenes ---------------------------------------------------------------------
const WIPE_MS = 1100;
const moods = $$(".mood");
const now = $(".scenes__now");
const next = $(".scenes__next");
const edgeArt = $(".scenes__edge");
let wipe = null;

function fillMood(mood, level) {
  const svg = $(".mood__wave", mood);
  const { clientWidth: w, clientHeight: h } = svg;
  svg.innerHTML = level > 0 ? `<path d="${waveLeft(h, levelToEdge(level, w, h, 1), 1, w * 2)}"/>` : "";
}

function settleScene() {
  if (!wipe) return;
  now.src = next.src;
  next.style.visibility = "hidden";
  edgeArt.innerHTML = "";
  for (const mood of moods) fillMood(mood, mood === wipe.to ? 1 : 0);
  wipe = null;
}

function paintWipe(dt) {
  if (!wipe) return false;
  wipe.t = reduced.matches ? 1 : Math.min(1, wipe.t + dt / WIPE_MS);
  if (wipe.t === 1) {
    settleScene();
    return false;
  }
  const p = wipe.t < 0.5 ? 4 * wipe.t ** 3 : 1 - (-2 * wipe.t + 2) ** 3 / 2;
  const { offsetWidth: w, offsetHeight: h } = next;
  const edge = levelToEdge(p, w, h, 1);
  next.style.clipPath = `path("${waveLeft(h, edge, 1, w * 2)}")`;
  next.style.visibility = "visible";
  edgeArt.innerHTML = `<path d="${waveLine(h, edge)}" fill="none" stroke="${GREEN}" stroke-width="${h * 0.014}"/>`;
  fillMood(wipe.from, 1 - p);
  fillMood(wipe.to, p);
  return true;
}
painters.add(paintWipe);

for (const mood of moods) {
  mood.addEventListener("click", async () => {
    const from = moods.find((other) => other.getAttribute("aria-pressed") === "true");
    if (from === mood) return;
    settleScene();
    for (const other of moods) other.setAttribute("aria-pressed", other === mood);
    next.src = `assets/art/${mood.dataset.scene}.webp`;
    await next.decode().catch(() => {});
    // Another mood was picked while this picture loaded.
    if (mood.getAttribute("aria-pressed") !== "true") return;
    wipe = { from, to: mood, t: 0 };
    wake();
  });
}

// ---- layout -----------------------------------------------------------------------
function layout() {
  drawHero();
  drawClosing();
  for (const mood of moods) fillMood(mood, mood.getAttribute("aria-pressed") === "true" ? 1 : 0);
  wake();
}
layout();
new ResizeObserver(layout).observe($("main"));
reduced.addEventListener("change", show);
