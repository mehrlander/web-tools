// The estate's parts, opened for a scenario. estate.js opens each part's file when it is
// first wanted (its ESTATE_PARTS table), so a scenario that calls a part's method, or
// sets state a part holds, opens that part first: await openEstateParts(page, 'row').
export const openEstateParts = (page, ...keys) => page.evaluate(async (keys) => {
  const data = window.Alpine.$data(document.querySelector('[x-data^="estate"]'));
  for (const key of keys) if (!await data.openPart(key)) throw new Error('the estate part ' + key + ' did not open: ' + data.partErr[key]);
}, keys);
