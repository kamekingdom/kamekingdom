// Animated SVG renderer adapted from gregkozakiewicz/pacman-contribution-graph.

import { shortestWalk } from "./shortest-walk.mjs";

const CELL = 12;
const GAP = 3;
const PITCH = CELL + GAP;
const MARGIN_X = 14;
const MARGIN_Y = 14;
const R = CELL * 0.7;
const SECONDS_PER_CELL = 0.12;
const EAT_SECONDS = SECONDS_PER_CELL * 0.28;
const START_PAUSE = 0.4;
const PACMAN_FADE = 0.18;
const CLEAR_PAUSE = 0.28;
const WALL_PULSE = 0.4;
const REFILL_SWEEP = 1.45;
const REFILL_FADE = 0.36;
const READY_PAUSE = 0.28;
const WARP_PAUSE = 0.06;
const WARP_FADE = 0.14;
const WARP_CROSSING = 0.06;
const CHASER_MIN_STEPS = 6;
const CHASER_MAX_STEPS = 13;
const CHASER_MAX_ENCOUNTERS = 3;
const CHASER_DELAY = 0.42;
const CHASER_ARRIVAL_DELAY = 0.08;
const CHASER_HOLD = 0.3;
const CHASER_FADE = 0.16;
const CHOMP = 0.45;
const MOUTH_OPEN = 45;
const MOUTH_SHUT = 2;
const ROWS = 7;

const round = (number) => Math.round(number * 100) / 100;
const time = (number) => Math.round(number * 1_000_000) / 1_000_000;
const exists = (grid, week, day) => !!(grid[week] && grid[week][day]);

function neighbors(grid, week, day) {
  const result = [];
  if (exists(grid, week, day - 1)) result.push([week, day - 1]);
  if (exists(grid, week, day + 1)) result.push([week, day + 1]);
  if (exists(grid, week - 1, day)) result.push([week - 1, day]);
  if (exists(grid, week + 1, day)) result.push([week + 1, day]);
  return result;
}

function randomHamiltonian(grid, cells, random, tries) {
  // A day with only one neighbor must be at an end of a once-per-cell route.
  const endpoints = cells.filter(([week, day]) => neighbors(grid, week, day).length === 1);
  if (endpoints.length > 2) return null;
  const starts = endpoints.length ? endpoints : cells;

  for (let attempt = 0; attempt < tries; attempt++) {
    const start = starts[Math.floor(random() * starts.length)];
    const seen = new Set([`${start[0]},${start[1]}`]);
    const path = [start];
    let current = start;
    for (;;) {
      const open = neighbors(grid, current[0], current[1]).filter(
        ([week, day]) => !seen.has(`${week},${day}`),
      );
      if (open.length === 0) break;

      let minimum = Infinity;
      let candidates = [];
      for (const neighbor of open) {
        const degree = neighbors(grid, neighbor[0], neighbor[1]).filter(
          ([week, day]) => !seen.has(`${week},${day}`),
        ).length;
        if (degree < minimum) {
          minimum = degree;
          candidates = [neighbor];
        } else if (degree === minimum) {
          candidates.push(neighbor);
        }
      }
      current = candidates[Math.floor(random() * candidates.length)];
      seen.add(`${current[0]},${current[1]}`);
      path.push(current);
    }
    if (path.length === cells.length) return path;
  }
  return null;
}

// A connected walk is always possible even when a once-per-cell path is not.
// Backtracking can revisit cells, but never jumps across missing calendar days.
function connectedWalk(grid, cells, random) {
  const seen = new Set();
  const path = [];
  function visit(cell) {
    const [week, day] = cell;
    seen.add(`${week},${day}`);
    path.push(cell);
    const adjacent = neighbors(grid, week, day);
    while (adjacent.length > 0 && seen.size < cells.length) {
      const [next] = adjacent.splice(Math.floor(random() * adjacent.length), 1);
      if (seen.has(next.join(","))) continue;
      visit(next);
      if (seen.size < cells.length) path.push(cell);
    }
  }
  visit(cells[0]);
  if (seen.size !== cells.length) {
    throw new RangeError("Contribution grid days must form a connected calendar");
  }
  return path;
}

function backbite(grid, path, random, moves) {
  if (path.length < 2) return path;
  const key = (cell) => `${cell[0]},${cell[1]}`;
  const positions = new Map(path.map((cell, index) => [key(cell), index]));
  const length = path.length;
  const swap = (left, right) => {
    const temporary = path[left];
    path[left] = path[right];
    path[right] = temporary;
    positions.set(key(path[left]), left);
    positions.set(key(path[right]), right);
  };

  for (let move = 0; move < moves; move++) {
    const tail = random() < 0.5;
    const end = tail ? path[length - 1] : path[0];
    const adjacent = neighbors(grid, end[0], end[1]);
    const index = positions.get(key(adjacent[Math.floor(random() * adjacent.length)]));
    if (tail) {
      if (index >= length - 2) continue;
      for (let left = index + 1, right = length - 1; left < right; left++, right--) {
        swap(left, right);
      }
    } else {
      if (index <= 1) continue;
      for (let left = 0, right = index - 1; left < right; left++, right--) {
        swap(left, right);
      }
    }
  }
  return path;
}

export function pathOrder(grid, { random = Math.random } = {}) {
  const cells = [];
  for (let week = 0; week < grid.length; week++) {
    for (let day = 0; day < ROWS; day++) {
      if (exists(grid, week, day)) cells.push([week, day]);
    }
  }
  if (cells.length < 2) return cells;
  const seed = randomHamiltonian(grid, cells, random, 500);
  if (seed) return backbite(grid, seed, random, seed.length * 14);

  const bound = connectedWalk(grid, cells, random).length - 1;
  const indexes = new Map(cells.map((cell, index) => [cell.join(","), index]));
  const adjacency = cells.map(([week, day]) =>
    neighbors(grid, week, day).map((cell) => indexes.get(cell.join(","))));
  return shortestWalk(adjacency, bound, random).map((index) => cells[index]);
}

const centerX = (week) => MARGIN_X + week * PITCH + CELL / 2;
const centerY = (day) => MARGIN_Y + day * PITCH + CELL / 2;
const cellKey = (cell) => cell.join(",");

function foodOrder(grid, options) {
  const food = grid.map((week) => week.map((cell) => cell?.level === 0 ? cell : undefined));
  const seen = new Set();
  const order = [];
  for (let week = 0; week < food.length; week++) {
    for (let day = 0; day < ROWS; day++) {
      if (!exists(food, week, day) || seen.has(`${week},${day}`)) continue;
      const group = [];
      const queue = [[week, day]];
      for (const cell of queue) {
        const [column, row] = cell;
        const key = cellKey(cell);
        if (seen.has(key)) continue;
        seen.add(key);
        (group[column] ??= [])[row] = food[column][row];
        queue.push(...neighbors(food, column, row));
      }
      order.push(...pathOrder(group, options));
    }
  }
  return order;
}

function playback(order) {
  const visits = new Map([[cellKey(order[0]), { at: START_PAUSE, index: 0 }]]);
  const motion = [[0, 0], [START_PAUSE, 0]];
  const opacity = [[0, 0], [PACMAN_FADE, 1]];
  const portals = [];
  let elapsed = START_PAUSE;
  let distance = 0;
  let sectionStart = 0;
  for (let index = 1; index < order.length; index++) {
    const from = order[index - 1];
    const to = order[index];
    const dx = to[0] - from[0];
    const dy = to[1] - from[1];
    const length = Math.hypot(dx, dy);
    if (length === 1) {
      elapsed += SECONDS_PER_CELL;
      distance += length;
    } else {
      const flash = elapsed + WARP_PAUSE;
      const hide = flash + WARP_FADE;
      const land = hide + WARP_CROSSING;
      elapsed = land + WARP_FADE;
      // Both rings are lit and Pac-Man is hidden while it crosses the gap.
      motion.push([hide, distance]);
      distance += length;
      motion.push([land, distance]);
      opacity.push([flash, 1], [hide, 0], [land, 0], [elapsed, 1]);
      portals.push({ from, to, flash, hide, land, end: elapsed, fromIndex: index - 1, sectionStart });
      sectionStart = index;
    }
    motion.push([elapsed, distance]);
    const key = cellKey(to);
    if (!visits.has(key)) visits.set(key, { at: elapsed, index: visits.size });
  }
  const clear = round(elapsed + CLEAR_PAUSE);
  const refill = round(clear + WALL_PULSE * 2);
  const refillSpread = visits.size > 1 ? REFILL_SWEEP : 0;
  const restart = round(refill + refillSpread + REFILL_FADE + READY_PAUSE);
  // A whole number of chomps keeps the mouth in phase at each restart.
  const duration = round(Math.ceil(restart / CHOMP) * CHOMP);
  return {
    visits,
    motion: [...motion, [duration, distance]],
    opacity: [...opacity, [clear, 1], [clear + PACMAN_FADE, 0], [duration, 0]],
    portals,
    duration,
    distance,
    clear,
    refill,
    refillSpread,
  };
}

function keyframes(frames, duration, maxValue = 1) {
  const times = frames.map(([at]) => time(at / duration)).join(";");
  const values = frames.map(([, value]) => time(value / maxValue)).join(";");
  return { times, values };
}

function animateLoop(attribute, frames, duration) {
  const { times, values } = keyframes(frames, duration);
  return `<animate attributeName="${attribute}" dur="${duration}s" repeatCount="indefinite" values="${values}" keyTimes="${times}"/>`;
}

function animateMotion(order, frames, duration, distance) {
  const [startWeek, startDay] = order[0];
  const path = "M" + order.map(([week, day]) =>
    `${(week - startWeek) * PITCH},${(day - startDay) * PITCH}`).join(" L");
  const { times, values } = keyframes(frames, duration, distance);
  return `<animateMotion dur="${duration}s" repeatCount="indefinite" rotate="auto"
        path="${path}" keyPoints="${values}" keyTimes="${times}" calcMode="linear"/>`;
}

function pacPath(angleDegrees) {
  const angle = (angleDegrees * Math.PI) / 180;
  const upperX = round(R * Math.cos(angle));
  const upperY = round(-R * Math.sin(angle));
  const lowerX = round(R * Math.cos(angle));
  const lowerY = round(R * Math.sin(angle));
  return `M0,0 L${upperX},${upperY} A${R},${R} 0 1,0 ${lowerX},${lowerY} Z`;
}

function animatePellet({ at, index }, { visits, duration, refill, refillSpread }) {
  const restore = refill + refillSpread * index / Math.max(visits.size - 1, 1);
  return animateLoop("opacity", [
    [0, 1], [at, 1], [at + EAT_SECONDS, 0],
    [restore, 0], [restore + REFILL_FADE, 1], [duration, 1],
  ], duration);
}

function animateWalls({ clear, refill, duration }) {
  return animateLoop("stroke-opacity", [
    [0, 0], [clear, 0], [clear + WALL_PULSE / 2, 0.85],
    [clear + WALL_PULSE, 0], [clear + WALL_PULSE * 1.5, 0.65],
    [refill, 0], [duration, 0],
  ], duration);
}

function renderPortals(portals, duration) {
  return portals.map(({ from, to, flash, hide, land, end }) => {
    const rings = [from, to].map(([week, day]) =>
      `<circle cx="${centerX(week)}" cy="${centerY(day)}" r="8"/>`).join("");
    const pulse = animateLoop("opacity", [[0, 0], [flash, 0], [hide, 1], [land, 1], [end, 0], [duration, 0]], duration);
    return `<g class="portal" opacity="0">${rings}${pulse}</g>`;
  }).join("");
}

function renderPacman(order, timeline) {
  const { motion, opacity, distance, duration } = timeline;
  const [startWeek, startDay] = order[0];
  const move = order.length > 1 ? animateMotion(order, motion, duration, distance) : "";
  const visibility = animateLoop("opacity", opacity, duration);

  return `
  <g class="pac" transform="translate(${centerX(startWeek)},${centerY(startDay)})">
    <path d="${pacPath(MOUTH_SHUT)}" opacity="0">
      <animate attributeName="d" dur="${CHOMP}s" repeatCount="indefinite"
        calcMode="spline" keyTimes="0;0.5;1" keySplines="0.4 0 0.6 1;0.4 0 0.6 1"
        values="${pacPath(MOUTH_SHUT)};${pacPath(MOUTH_OPEN)};${pacPath(MOUTH_SHUT)}"/>${move}${visibility}
    </path>
  </g>`;
}

function renderChaser(order, { portals, clear, duration }) {
  const chases = [];
  for (const portal of portals) {
    const { fromIndex, sectionStart } = portal;
    const seen = new Set([cellKey(order[fromIndex])]);
    let start = fromIndex;
    // A non-repeating approach keeps the chaser out of Pac-Man's way at turns.
    while (start > sectionStart && fromIndex - start < CHASER_MAX_STEPS) {
      const key = cellKey(order[start - 1]);
      if (seen.has(key)) break;
      seen.add(key);
      start--;
    }
    if (fromIndex - start >= CHASER_MIN_STEPS) chases.push({ portal, start });
  }

  const count = Math.min(CHASER_MAX_ENCOUNTERS, chases.length);
  return Array.from({ length: count }, (_, index) => {
    const { portal, start } = chases[Math.floor((index + 0.5) * chases.length / count)];
    const steps = portal.fromIndex - start;
    const approach = order.slice(start, portal.fromIndex + 1);
    const spawn = portal.flash - WARP_PAUSE - steps * SECONDS_PER_CELL + CHASER_DELAY;
    const arrival = portal.hide + CHASER_ARRIVAL_DELAY;
    const fade = Math.min(arrival + CHASER_HOLD, clear - CHASER_FADE);
    const move = animateMotion(approach, [[0, 0], [spawn, 0], [arrival, steps], [duration, steps]], duration, steps);
    const visibility = animateLoop("opacity", [
      [0, 0], [spawn, 0], [spawn + CHASER_FADE, 1], [fade, 1],
      [fade + CHASER_FADE, 0], [duration, 0],
    ], duration);
    const [week, day] = approach[0];
    return `
  <g transform="translate(${centerX(week)},${centerY(day)})">
    <g class="chaser" opacity="0">
      <path d="M-6,-3 -2,-6 H3 L7,0 3,6 H-2 L-6,3 Z"/>
      <path class="chaser-eye" d="M0,-2 H3 L5,0 3,2 H0 Z"/>
      ${move}
      ${visibility}
    </g>
  </g>`;
  }).join("");
}

export function buildSvg(grid, options) {
  const order = foodOrder(grid, options);
  const timeline = order.length ? playback(order) : null;
  const width = MARGIN_X * 2 + grid.length * PITCH - GAP;
  const height = MARGIN_Y * 2 + ROWS * PITCH - GAP;
  const squares = [];
  const pellets = [];
  for (let week = 0; week < grid.length; week++) {
    for (let day = 0; day < ROWS; day++) {
      const cell = grid[week][day];
      if (!cell) continue;
      const x = MARGIN_X + week * PITCH;
      const y = MARGIN_Y + day * PITCH;
      const style = cell.level === 0 ? "empty" : `l${cell.level}`;
      squares.push(
        `<rect class="${style}" x="${x}" y="${y}" width="${CELL}" height="${CELL}" rx="2"/>`,
      );
      if (cell.level === 0) {
        const eaten = animatePellet(timeline.visits.get(`${week},${day}`), timeline);
        pellets.push(
          `<circle class="pellet" cx="${centerX(week)}" cy="${centerY(day)}" r="1.6">${eaten}</circle>`,
        );
      }
    }
  }
  if (squares.length === 0) throw new RangeError("Contribution grid must contain at least one day");
  const portals = timeline ? renderPortals(timeline.portals, timeline.duration) : "";
  const pacman = timeline ? renderPacman(order, timeline) : "";
  const stage = timeline ? animateWalls(timeline) : "";
  const chaser = timeline ? renderChaser(order, timeline) : "";

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" font-family="sans-serif">
  <style>
    :root {
      --empty:#ebedf0; --l1:#9be9a8; --l2:#40c463; --l3:#30a14e; --l4:#216e39;
      --pac:#ffd93b; --pellet:#a56a00; --portal:#8250df; --stage:#0969da; --chaser:#cf394c;
    }
    @media (prefers-color-scheme: dark) {
      :root {
        --empty:#161b22; --l1:#0e4429; --l2:#006d32; --l3:#26a641; --l4:#39d353;
        --pac:#ffd93b; --pellet:#ffe08a; --portal:#bc8cff; --stage:#e6edf3; --chaser:#ff786e;
      }
    }
    .empty { fill: var(--empty); }
    .l1 { fill: var(--l1); } .l2 { fill: var(--l2); }
    .l3 { fill: var(--l3); } .l4 { fill: var(--l4); }
    .l1, .l2, .l3, .l4 { stroke: var(--stage); stroke-width: 1.3; }
    .pac { fill: var(--pac); }
    .pellet { fill: var(--pellet); }
    .portal { fill: none; stroke: var(--portal); stroke-width: 1.8; }
    .chaser { fill: var(--chaser); }
    .chaser-eye { fill: #281014; }
  </style>
  <g stroke-opacity="0">${squares.join("")}${stage}</g>
  <g>${pellets.join("")}</g>
  <g>${portals}</g>
  ${pacman}${chaser}
</svg>`;
}
