// node/build/needles.mjs: which of many fixed strings occur in which texts.
//
// The generators behind the commit rules ask, for a few hundred names (a file
// path, a basename, a load path), whether the name occurs in each of a few
// thousand files. Asking that with `text.includes(name)` once per pair scans
// every text once per name: harness-census spent 4.7 of its 5.9 seconds that
// way. An Aho-Corasick automaton scans each text once for every name at once
// and reports overlapping and nested occurrences, so `present(text)` answers
// exactly what `names.filter(n => text.includes(n))` answers.
//
//   const m = matcher(names);
//   m.present(text)            -> Set of the names that occur in text
//   m.within(texts)            -> Map name -> sorted indexes of the texts holding it
//
// The empty string occurs in every text, as with includes().

export function matcher(names) {
  const list = [...new Set(names)];
  // A trie over UTF-16 code units, the units includes() compares.
  const next = [new Map()];
  const fail = [0];
  const out = [[]];
  for (const name of list) {
    let s = 0;
    for (let i = 0; i < name.length; i++) {
      const c = name.charCodeAt(i);
      let t = next[s].get(c);
      if (t === undefined) {
        t = next.length;
        next.push(new Map()); fail.push(0); out.push([]);
        next[s].set(c, t);
      }
      s = t;
    }
    out[s].push(name);
  }
  // Breadth-first failure links; each state's outputs gain its failure state's.
  const queue = [];
  for (const t of next[0].values()) queue.push(t);
  for (let q = 0; q < queue.length; q++) {
    const s = queue[q];
    for (const [c, t] of next[s]) {
      let f = fail[s];
      while (f && !next[f].has(c)) f = fail[f];
      const g = next[f].get(c);
      fail[t] = g !== undefined && g !== t ? g : 0;
      if (out[fail[t]].length) out[t] = out[t].concat(out[fail[t]]);
      queue.push(t);
    }
  }
  const empty = out[0].slice();
  // The full transition table for ASCII, so the scan takes one array read per
  // character instead of a Map lookup and a walk up the failure links. States
  // are filled in breadth-first order, so a state's failure state is filled
  // before it. Other code units take the Map path below.
  const A = 128;
  const delta = new Int32Array(next.length * A);
  for (let c = 0; c < A; c++) delta[c] = next[0].get(c) ?? 0;
  for (const t of queue) {
    const row = t * A, back = fail[t] * A;
    for (let c = 0; c < A; c++) delta[row + c] = next[t].get(c) ?? delta[back + c];
  }

  function present(text) {
    const found = new Set(empty);
    if (found.size === list.length) return found;
    let s = 0;
    for (let i = 0; i < text.length; i++) {
      const c = text.charCodeAt(i);
      if (c < A) s = delta[s * A + c];
      else {
        while (s && !next[s].has(c)) s = fail[s];
        s = next[s].get(c) ?? 0;
      }
      const o = out[s];
      for (let k = 0; k < o.length; k++) found.add(o[k]);
    }
    return found;
  }

  function within(texts) {
    const at = new Map(list.map(n => [n, []]));
    texts.forEach((text, i) => { for (const n of present(text)) at.get(n).push(i); });
    return at;
  }

  return { present, within };
}
