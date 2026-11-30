import assert from "node:assert/strict";
import test from "node:test";
import { demoCalendar } from "../src/contributions.mjs";
import { buildSvg, pathOrder } from "../src/svg.mjs";

function seededRandom(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };
}

function animationTimes(tag) {
  const duration = Number(tag.match(/dur="([\d.]+)s"/)[1]);
  return tag.match(/keyTimes="([^"]+)"/)[1].split(";").map((fraction) =>
    Math.round(Number(fraction) * duration * 1000) / 1000);
}

function assertCompletePath(grid, order, { allowRevisits = false } = {}) {
  const cells = grid.flatMap((column, week) =>
    Array.from({ length: 7 }, (_, day) => column[day] ? `${week},${day}` : null)
      .filter((cell) => cell !== null),
  );
  if (allowRevisits) {
    assert.ok(order.length >= cells.length && order.length <= cells.length * 2 - 1);
  } else {
    assert.equal(order.length, cells.length);
  }
  assert.deepEqual(new Set(order.map((cell) => cell.join(","))), new Set(cells));
  for (let index = 1; index < order.length; index++) {
    const [week, day] = order[index];
    const [previousWeek, previousDay] = order[index - 1];
    assert.equal(Math.abs(week - previousWeek) + Math.abs(day - previousDay), 1,
      `path jumps at ${index}: ${order[index - 1]} -> ${order[index]}`);
  }
}

test("empty calendars have a clear rendering error and no path", () => {
  for (const grid of [[], [new Array(7)]]) {
    assert.deepEqual(pathOrder(grid), []);
    assert.throws(() => buildSvg(grid), {
      name: "RangeError",
      message: "Contribution grid must contain at least one day",
    });
  }
});

test("a single food cell renders without invalid numbers", () => {
  const grid = [[{ count: 0, level: 0 }]];
  assert.deepEqual(pathOrder(grid), [[0, 0]]);
  const svg = buildSvg(grid);
  assert.match(svg, /^<svg /);
  assert.match(svg, /class="pellet"/);
  assert.match(svg, /class="pac" transform="translate\(20,20\)"/);
  assert.doesNotMatch(svg, /<animateMotion/);
  assert.doesNotMatch(svg, /NaN|Infinity|undefined/);
});

test("a seeded random source reproduces the same SVG", () => {
  const grid = demoCalendar();
  assert.equal(buildSvg(grid, { random: seededRandom(42) }),
    buildSvg(grid, { random: seededRandom(42) }));
});

test("annual routes cover all cells and only move to neighbors", () => {
  for (const seed of [1, 7, 42, 2026]) {
    const grid = demoCalendar();
    assertCompletePath(grid, pathOrder(grid, { random: seededRandom(seed) }));
  }
});

test("a one-day final week supports varied routes without retracing", () => {
  const grid = demoCalendar();
  grid[52].length = 1;
  const orders = [1, 7, 42, 2026].map((seed) =>
    pathOrder(grid, { random: seededRandom(seed) }));
  for (const order of orders) assertCompletePath(grid, order);
  assert.equal(new Set(orders.map((order) => JSON.stringify(order))).size, orders.length);
});

test("partial first and last weeks retain valid routes", () => {
  for (let firstDay = 0; firstDay < 7; firstDay++) {
    for (let lastDay = 0; lastDay < 7; lastDay++) {
      const grid = demoCalendar();
      for (let day = 0; day < firstDay; day++) delete grid[0][day];
      grid[52] = Array.from({ length: 7 }, (_, day) =>
        day <= lastDay ? { count: 1, level: 1 } : undefined);
      assertCompletePath(grid, pathOrder(grid, {
        random: seededRandom(firstDay * 7 + lastDay + 1),
      }), { allowRevisits: true });
    }
  }
});

test("every annual fade has strictly increasing times within one playback", () => {
  const grid = demoCalendar();
  const svg = buildSvg(grid, { random: seededRandom(7) });
  const fades = [...svg.matchAll(/<circle class="pellet"[^>]*>(<animate attributeName="opacity"[^>]*>)/g)];
  assert.equal(fades.length, grid.flat().filter(({ level }) => level === 0).length);
  for (const [tag] of fades) {
    const times = tag.match(/keyTimes="([^"]+)"/)[1].split(";").map(Number);
    const values = tag.match(/values="([^"]+)"/)[1].split(";");
    assert.equal(times.length, values.length);
    assert.equal(times[0], 0);
    assert.equal(times.at(-1), 1);
    assert.deepEqual(values, ["1", "1", "0", "0", "1", "1"]);
    assert.match(tag, /repeatCount="indefinite"/);
    for (let index = 1; index < times.length; index++) {
      assert.ok(times[index] > times[index - 1], tag);
    }
  }
});

test("the walls light up after the last pellet and all pellets return before the same motion repeats", () => {
  const day = { count: 0, level: 0 };
  const wall = { count: 1, level: 2 };
  const svg = buildSvg([[day, day, wall]], { random: seededRandom(1) });
  const motion = svg.match(/<animateMotion[^>]*>/)[0];
  const stage = svg.match(/<animate attributeName="stroke-opacity"[^>]*>/)[0];
  const pacman = svg.match(/<animate attributeName="opacity"[^>]*values="0;1;1;0;0"[^>]*>/)[0];
  const pellets = [...svg.matchAll(/<circle class="pellet"[^>]*>(<animate[^>]*>)/g)]
    .map(([, tag]) => animationTimes(tag)).sort((a, b) => a[1] - b[1]);
  const end = animationTimes(motion).at(-1);
  assert.match(motion, /repeatCount="indefinite"[^>]*keyPoints="0;0;1;1"/);
  assert.match(stage, /values="0;0;0\.85;0;0\.65;0;0"/);
  assert.ok(pellets[1][2] < animationTimes(stage)[1]);
  assert.equal(animationTimes(stage)[5], pellets[0][3]);
  assert.ok(animationTimes(pacman)[3] < pellets[0][3]);
  assert.ok(pellets[0][4] < pellets[1][3]);
  assert.ok(pellets[1][4] < end);
  for (const times of [animationTimes(stage), animationTimes(pacman), ...pellets]) {
    assert.equal(times.at(-1), end);
  }
});

test("a calendar with contributions on every day displays static walls", () => {
  const svg = buildSvg([[{ count: 1, level: 1 }, { count: 10, level: 4 }]]);
  assert.match(svg, /<rect class="l1"[^>]*\/>/);
  assert.match(svg, /<rect class="l4"[^>]*\/>/);
  assert.doesNotMatch(svg, /class="(?:pellet|pac|portal)"|<animate/);
});

test("a wall separating food creates a hidden jump and matching portal rings", () => {
  const food = { count: 0, level: 0 };
  const wall = { count: 3, level: 1 };
  const svg = buildSvg([[food], [wall], [food]]);
  assert.match(svg, /class="l1" x="29" y="14"[^>]*\/>/);
  assert.doesNotMatch(svg, /class="pellet" cx="35"/);
  const motion = svg.match(/<animateMotion[^>]*>/)[0];
  const pacman = svg.match(/<animate[^>]*values="0;1;1;0;0;1;1;0;0"[^>]*>/)[0];
  const pulse = svg.match(/<animate[^>]*values="0;0;1;1;0;0"[^>]*>/)[0];
  assert.match(motion, /path="M0,0 L30,0" keyPoints="0;0;0;1;1;1"/);
  assert.match(svg, /<g class="portal" opacity="0"><circle cx="20" cy="20"[^>]*\/><circle cx="50" cy="20"[^>]*\/>/);
  const transit = animationTimes(motion).slice(2, 4);
  assert.deepEqual(transit, [0.6, 0.66]);
  assert.deepEqual(animationTimes(pacman).slice(3, 5), transit);
  assert.deepEqual(animationTimes(pulse).slice(2, 4), transit);
  assert.equal(animationTimes(pulse).at(-1), animationTimes(motion).at(-1));
  assert.doesNotMatch(svg, /class="chaser"/);
});

test("chases stay in their corridors, stop at portal entrances and share the stage loop", () => {
  const food = { count: 0, level: 0 };
  const wall = { count: 3, level: 1 };
  const grid = Array.from({ length: 4 }, () => [
    ...Array.from({ length: 8 }, () => [food]), [wall],
  ]).flat();
  grid.push([food]);
  const svg = buildSvg(grid, { random: seededRandom(1) });
  const clear = animationTimes(svg.match(/<animate attributeName="stroke-opacity"[^>]*>/)[0])[1];
  const portals = [...svg.matchAll(/<g class="portal"[^>]*><circle cx="(\d+)" cy="(\d+)"[^>]*>.*?(<animate[^>]*>)/g)];
  const chases = [...svg.matchAll(/<g transform="translate\((\d+),(\d+)\)">\s*<g class="chaser"[^>]*>([\s\S]*?)<\/g>/g)];
  assert.equal(chases.length, 3);
  let previousFade = 0;
  for (const [, x, y, chase] of chases) {
    const motion = chase.match(/<animateMotion[^>]*>/)[0];
    const visibility = chase.match(/<animate attributeName="opacity"[^>]*>/)[0];
    const path = motion.match(/path="M([^"]+)"/)[1].split(" L").map((point) => point.split(",").map(Number));
    for (let index = 1; index < path.length; index++) {
      const [px, py] = path[index - 1];
      const [qx, qy] = path[index];
      assert.equal(Math.abs(px - qx) + Math.abs(py - qy), 15);
    }

    const [endX, endY] = path.at(-1);
    const [, , , portal] = portals.find(([, cx, cy]) => +cx === +x + endX && +cy === +y + endY);
    const [, , depart, , finish] = animationTimes(portal);
    const [, spawn, arrival, motionEnd] = animationTimes(motion);
    const [, fadeIn, , leave, invisible, visibilityEnd] = animationTimes(visibility);
    assert.match(motion, /repeatCount="indefinite"[^>]*keyPoints="0;0;1;1"/);
    assert.equal(spawn, fadeIn);
    assert.ok(spawn > previousFade && spawn < depart);
    assert.ok(arrival > depart && arrival < finish && leave > arrival);
    assert.ok(invisible <= clear);
    assert.equal(motionEnd, visibilityEnd);
    previousFade = invisible;
  }
});

test("connected food can be reached by walking around a wall", () => {
  const food = { count: 0, level: 0 };
  const wall = { count: 3, level: 1 };
  const svg = buildSvg([[food, food], [wall, food], [food, food]], {
    random: seededRandom(1),
  });
  assert.doesNotMatch(svg, /class="portal"/);
  assert.doesNotMatch(svg, /class="pellet" cx="35" cy="20"/);
  assert.match(svg, /path="M0,0 L0,15 L(?:15,15 L30,15 L30,0|-15,15 L-30,15 L-30,0)"/);
});

test("a branching grid uses the shortest walk and fades on first visit", () => {
  const day = { count: 0, level: 0 };
  const grid = [[undefined, day], [day, day, day]];
  const order = pathOrder(grid, { random: seededRandom(1) });
  assertCompletePath(grid, order, { allowRevisits: true });
  assert.equal(order.length, 5);
  const svg = buildSvg(grid, { random: seededRandom(1) });
  const junction = svg.match(/<circle class="pellet" cx="35" cy="35"[^>]*>(.*?)<\/circle>/)[1];
  assert.deepEqual(animationTimes(junction).slice(1, 3), [0.52, 0.554]);
});

test("equally short walks are ranked by how often they retrace an edge", () => {
  const day = { count: 0, level: 0 };
  const grid = [[day, day, day], [undefined, day, day, day], [undefined, undefined, day]];
  const order = pathOrder(grid, { random: seededRandom(1) });
  assertCompletePath(grid, order, { allowRevisits: true });
  const edges = order.slice(1).map((cell, index) =>
    [order[index].join(","), cell.join(",")].sort().join(" -> "));
  assert.equal(edges.length, 8);
  assert.equal(new Set(edges).size, 7);
});

test("a continuous path cannot be built through disconnected days", () => {
  const day = { count: 1, level: 1 };
  assert.throws(() => pathOrder([[day, undefined, day]]), {
    name: "RangeError",
    message: "Contribution grid days must form a connected calendar",
  });
});
