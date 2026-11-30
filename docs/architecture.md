# Contribution SVG generator

The generator turns a GitHub contribution calendar into a self-contained animated
SVG. There are no runtime npm packages, browser scripts, or remote assets inside
the generated image.

## Data flow

| Stage | Implementation | Responsibility |
| --- | --- | --- |
| Fetch and normalize | [`src/contributions.mjs`](../src/contributions.mjs) | Query GitHub GraphQL and map weeks to `grid[week][day] = { count, level }`. |
| Route and render | [`src/svg.mjs`](../src/svg.mjs) | Build a path through existing cells and emit shapes, theme styles, and SVG animation. |
| Command line | [`src/generate.mjs`](../src/generate.mjs) | Select demo or live input, render, and write the output file. |
| Validate | [`validate.yml`](../.github/workflows/validate.yml) | Run offline regression tests and demo generation for PRs. |
| Publish | [`pacman-contributions.yml`](../.github/workflows/pacman-contributions.yml) | Fetch live data and publish the image to `output`. |

The profile README loads the image from the `output` branch. Source changes and
generated artifacts therefore have separate publication paths.

## Calendar and route decisions

- A column represents a week, with up to seven day cells. Missing days in partial
  weeks stay missing rather than appearing as zero-contribution days.
- Contribution levels are relative to the largest count in the fetched calendar.
  They are this renderer's scale, not a copy of GitHub's own color thresholds.
- Days with contributions keep their GitHub-style color and act as walls.
  Days with zero contributions contain pellets. A calendar with walls on every
  day stays static.
- Within each group of adjoining pellet cells, the route tries a randomized
  Hamiltonian path (each cell once), using
  a minimum-remaining-neighbors heuristic and then backbite moves for variety.
  Days with only one neighbor are tried as endpoints first.
- If that search finds no such path, [a dynamic program](../src/shortest-walk.mjs)
  computes the shortest walk through the group. It minimizes walking steps,
  then repeated edges among walks with the same length. The calculation
  tracks connected components and degree parity across at most seven days at
  a time, and reconstructs a walk through the selected edges. Each pellet
  fades on the first visit.
- Between groups, paired portal rings light up and Pac-Man disappears at one
  endpoint and reappears at the other. The shared animation timeline keeps the
  character hidden while it moves across the gap. Visiting each group once
  uses the minimum number of warps for that calendar.
- On up to three approaches with room to build up a chase, a pursuer follows
  the same corridor a few cells behind Pac-Man. It stops at the portal
  entrance after Pac-Man crosses and fades out before the stage resets.
- After the last pellet is eaten, the wall outlines light up twice. Pellets
  fade back in along the route while Pac-Man is hidden. The next cycle
  restarts at the first cell and follows the same route.
- Empty input raises a descriptive `RangeError`. A single day remains renderable.
- Coordinates use two decimal places. Animation time fractions use six so that
  short fade intervals do not collapse on a full-year calendar.

## Reproducibility and checks

`demoCalendar()` supplies fixed demo counts, but routes vary by default.
`pathOrder(grid, { random })` and `buildSvg(grid, { random })` accept an injected
random source so tests can reproduce a route without changing the live behavior.

[`test/svg.test.mjs`](../test/svg.test.mjs) verifies coverage, adjacency, partial
weeks, boundary input, and timing. [`test/generate.test.mjs`](../test/generate.test.mjs)
exercises the CLI in temporary directories without credentials.

Offline tests do not verify GitHub's API, runner availability, publication to
`output`, or GitHub's image cache. Those need separate live checks. API resilience
is tracked in [#3](https://github.com/kamekingdom/kamekingdom/issues/3); execution
and publication verification is tracked in [#4](https://github.com/kamekingdom/kamekingdom/issues/4).

## Attribution

The original generator was adapted from `gregkozakiewicz/pacman-contribution-graph`.
The upstream commit and license notice are preserved in
[`THIRD_PARTY_NOTICES.md`](../THIRD_PARTY_NOTICES.md).
