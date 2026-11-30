// An open walk is an Euler trail in a connected spanning multigraph. An
// optimal trail uses each edge at most twice: removing any extra pair of
// copies preserves connectivity and the parity of both endpoints.

function sweep(adjacency) {
  const lastNeighbor = adjacency.map((neighbors) => Math.max(...neighbors));
  let active = [];
  return adjacency.map((neighbors, vertex) => {
    const incoming = neighbors.filter((from) => from < vertex);
    const slots = incoming.map((from) => active.indexOf(from));
    const frontier = [...active, vertex];
    const retained = frontier.map((cell) => lastNeighbor[cell] > vertex);
    active = frontier.filter((_, slot) => retained[slot]);
    return { incoming, slots, retained };
  });
}

// The frontier has at most seven cells, one per row. Each uses four bits:
// three for the canonical component label and one for odd degree.
function extend(states, { slots, retained }, remaining, limit) {
  const next = new Map();
  const current = retained.length - 1;
  const choices = 3 ** slots.length;
  for (const [state, previous] of states) {
    const labels = [];
    let odd = 0;
    let encoded = state >>> 2;
    for (let slot = 0; slot < current; slot++) {
      labels.push((encoded & 15) >>> 1);
      odd |= (encoded & 1) << slot;
      encoded >>>= 4;
    }
    labels.push(current);

    for (let choice = 0; choice < choices; choice++) {
      const groups = labels.slice();
      let parity = odd;
      let steps = previous.steps;
      let repeats = previous.repeats;
      let multiplicities = choice;
      for (const slot of slots) {
        const copies = multiplicities % 3;
        multiplicities = Math.floor(multiplicities / 3);
        if (copies === 0) continue;
        const joined = groups[slot];
        for (let index = 0; index < groups.length; index++) {
          if (groups[index] === joined) groups[index] = groups[current];
        }
        if (copies === 1) parity ^= (1 << slot) | (1 << current);
        steps += copies;
        repeats += copies - 1;
      }
      if (steps > limit) continue;

      let allGroups = 0;
      let openGroups = 0;
      let oddCount = state & 3;
      let nextState = 0;
      let offset = 2;
      const canonical = [];
      let groupCount = 0;
      for (let index = 0; index < groups.length; index++) {
        const group = groups[index];
        allGroups |= 1 << group;
        const isOdd = (parity >>> index) & 1;
        if (retained[index]) {
          openGroups |= 1 << group;
          if (canonical[group] === undefined) {
            canonical[group] = groupCount;
            groupCount++;
          }
          nextState |= (canonical[group] * 2 + isOdd) << offset;
          offset += 4;
        } else {
          oddCount += isOdd;
        }
      }
      if (oddCount > 2) continue;
      // A component that leaves the frontier can no longer connect to later cells.
      if (remaining === 0 ? (allGroups & (allGroups - 1)) !== 0 : allGroups !== openGroups) continue;
      if (remaining > 0 && steps + remaining + groupCount - 1 > limit) continue;
      nextState |= oddCount;
      const best = next.get(nextState);
      if (!best || steps < best.steps || (steps === best.steps && repeats < best.repeats)) {
        next.set(nextState, { steps, repeats, choice, previous });
      }
    }
  }
  return next;
}

function trail(sweeps, best, random) {
  const edges = sweeps.map(() => []);
  for (let to = sweeps.length - 1; to >= 0; to--) {
    let multiplicities = best.choice;
    for (const from of sweeps[to].incoming) {
      const copies = multiplicities % 3;
      multiplicities = Math.floor(multiplicities / 3);
      for (let copy = 0; copy < copies; copy++) {
        const edge = { from, to, used: false };
        edges[from].push(edge);
        edges[to].push(edge);
      }
    }
    best = best.previous;
  }

  const endpoints = edges.flatMap((neighbors, index) => neighbors.length % 2 === 1 ? [index] : []);
  const start = endpoints.length ? endpoints[Math.floor(random() * endpoints.length)] : 0;
  const stack = [start];
  const order = [];
  while (stack.length) {
    const vertex = stack.at(-1);
    const edge = edges[vertex].pop();
    if (!edge) {
      order.push(stack.pop());
    } else if (!edge.used) {
      edge.used = true;
      stack.push(edge.to === vertex ? edge.from : edge.to);
    }
  }
  return order.reverse();
}

export function shortestWalk(adjacency, limit, random) {
  const sweeps = sweep(adjacency);
  let states = new Map([[0, { steps: 0, repeats: 0 }]]);
  sweeps.forEach((step, index) => {
    states = extend(states, step, sweeps.length - index - 1, limit);
  });
  // A closed trail cannot be shortest for more than one cell: dropping its
  // last edge produces a shorter open trail that still visits every cell.
  const best = states.get(2);
  if (!best) throw new RangeError("No walk fits within the route bound");
  return trail(sweeps, best, random);
}
