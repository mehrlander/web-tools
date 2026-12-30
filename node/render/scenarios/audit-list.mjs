// screenshot.mjs interaction scenario: a numbered list renders as one, and a
// sentence taken from inside an item stays inside it.
//
//   node node/render/screenshot.mjs pages/audit-render.html --width 900 \
//     --script node/render/scenarios/audit-list.mjs
//
// THE MECHANISM THIS ONCE GUARDED IS GONE, and the property is not. The page
// used to render each unit as markdown on its own, so a numbered list survived
// only if every item was one unit carrying its own marker: a unit holding just
// `1. ` drew an <ol> with an empty <li>, an item that had lost its marker drew
// as a bare paragraph, and the three items renumbered to 1,1,1 unless marked
// read each authored ordinal into its own <ol start=N>. The document is rendered
// once now and the <ol> is its own, so all of that is structurally impossible.
//
// What is checked instead is what a reader actually sees: one list, one
// item per number, and every unit's text inside the item it belongs to. That last
// one is the same question one level up, and the answer no longer depends on the
// grain at all.
//
// The list is found in the text and not by a phrase in it, so a refreshed
// payload does not make this stale: it is the first `1. ` line through the
// blank line that ends it, and its `N. ` lines say how many items to expect and
// which one each unit belongs to.
//
// test:browser: pages/audit-render.html --width 900
export default async function (page) {
  await page.waitForSelector('[x-ref="doc"] [data-uid]');
  const out = await page.evaluate(() => {
    const d = Alpine.$data(document.body);
    const text = d.a.text, at = text.search(/^1\. /m);
    if (at < 0) return null;
    const stop = text.indexOf('\n\n', at), end = stop < 0 ? text.length : stop;
    const marks = [...text.slice(at, end).matchAll(/^\d+\. /gm)].map(m => at + m.index);
    const units = d.units.filter(u => u.start >= at && u.start < end);
    // The <li> each unit's text landed in, by the piece rather than by a
    // per-unit element: a unit is several pieces now, and any of them answers.
    const liOf = (u) => document.querySelector(`[data-uid="${CSS.escape(u.uid)}"]`)?.closest('li');
    const lis = [...new Set(units.map(liOf).filter(Boolean))];
    const ol = lis[0]?.closest('ol');
    return {
      units: units.map(u => ({ uid: u.uid, text: text.slice(u.start, u.start + 3),
                               li: lis.indexOf(liOf(u)),
                               item: marks.filter(m => m <= u.start).length - 1 })),
      marks: marks.length,
      drawn: ol ? ol.children.length : 0,
      items: lis.length,
      oneList: lis.every(li => li.closest('ol') === ol),
      empties: lis.filter(li => !li.textContent.trim()).length,
      lefts: lis.map(li => Math.round(li.getBoundingClientRect().left)),
      section: at,
    };
  });
  if (!out) throw new Error('the document has no numbered list, so there is nothing to check');
  console.log('LIST ' + JSON.stringify(out.units));
  console.log('SHAPE ' + JSON.stringify({ items: out.items, oneList: out.oneList,
                                          empties: out.empties, lefts: out.lefts }));

  if (out.marks < 2) throw new Error(`the list has ${out.marks} item(s), too few to check`);
  if (out.items !== out.marks || out.drawn !== out.marks)
    throw new Error(`the text numbers ${out.marks} items; units landed in ${out.items}, the list draws ${out.drawn}`);
  if (!out.oneList) throw new Error('the items are not in one <ol>');
  if (out.empties) throw new Error(`${out.empties} list item(s) render empty`);
  if (new Set(out.lefts).size !== 1)
    throw new Error(`the items sit at different indents: ${out.lefts}`);

  // EVERY UNIT OF THE LIST IS INSIDE THE ITEM ITS TEXT BELONGS TO, including
  // the ones carrying no marker. That is the whole claim: text keeps the element
  // status it had in the document, whatever the annotation did to the boundaries
  // around it.
  const loose = out.units.filter(u => u.li !== u.item);
  if (loose.length)
    throw new Error(`in the list and not inside their own item: ` +
                    loose.map(u => `${u.uid} (${u.text})`).join(', '));

  await page.evaluate((at) => {
    const d = Alpine.$data(document.body);
    const u = d.units.find(x => x.start >= at);
    document.querySelector(`[data-uid="${CSS.escape(u.uid)}"]`)
      ?.scrollIntoView({ block: 'center' });
  }, out.section);
  await page.waitForTimeout(400);
}
