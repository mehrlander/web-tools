# Does a cached build finish faster than a clean one?

A probe fixture for pages/probe.html: invented content in the shape a probe's write-up takes.

## Question

Given the same commit, does a build that starts from the cache finish faster than a clean build, and by how much? Two estimates set the bar:

- the median clean build time;
- the median cached build time for commits that touch about as many files.

## Method

1. **Dataset.** Sample 40 commits and record, per commit, the files touched and both build times in [`timings.jsonl`](timings.jsonl).
2. **Comparison.** Compare the two medians, overall and by files touched.
3. **Notes.** Read the slowest cached builds and record what made each slow in [notes.md](notes.md).

## Not covered

Builds on machines other than the one sampled.

## Findings

Each step below gives its date, who carried it out, and what it produced.

### Step 1: dataset (2026-12-01, Claude)

Forty commits sampled; 3 were dropped because the clean build failed. `timings.jsonl` holds the other 37.

### Step 2: comparison (2026-12-02, Claude)

| Build | Median seconds | Within 10% of clean |
| --- | --- | --- |
| Clean | 212 | 37 of 37 |
| Cached | 64 | 4 of 37 |

Cached builds were faster on every commit but the four that touched the lockfile.

### Step 3: the slow ones (2026-12-03, owner)

[notes.md](notes.md) reads the four. Each touched the lockfile, which empties the cache.
