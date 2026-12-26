// kits/wsl-core.js — the dependency-free WSL core. Pure helpers run as-is;
// makeParsers gets the npm fast-xml-parser/flat builds injected, exactly as
// pages/wsl-sync/fetch-data.mjs does in the Action.

import test from 'node:test';
import assert from 'node:assert/strict';
import { XMLParser } from 'fast-xml-parser';
import { flatten } from 'flat';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { KIT_IMPORTS, loadKit, repoRoot } from './bootstrap.mjs';

const { wslCore } = loadKit('wsl-core');

// ---- pure helpers ----------------------------------------------------

test('sanitize: booleans to 1/0, ISO dates to M/D/YYYY, sentinels to null', () => {
  assert.equal(wslCore.sanitize(true), '1');
  assert.equal(wslCore.sanitize('false'), '0');
  assert.equal(wslCore.sanitize('2025-01-14T00:00:00'), '1/14/2025');
  assert.equal(wslCore.sanitize('0001-01-01T00:00:00'), null);
  assert.equal(wslCore.sanitize('0001-01-01'), null);
  assert.equal(wslCore.sanitize('0001-01-01T00:00:00.000'), null);
  assert.equal(wslCore.sanitize('   '), null);
  assert.equal(wslCore.sanitize(null), null);
  assert.equal(wslCore.sanitize('Sine Die'), 'Sine Die');
});

test('URLS build absolute by default, relative on request', () => {
  assert.ok(wslCore.URLS.legislation('1/1/2025')
    .startsWith('https://wslwebservices.leg.wa.gov/LegislationService.asmx'));
  assert.ok(wslCore.URLS.sponsors('2025-26', { relative: true })
    .startsWith('/SponsorService.asmx'));
  assert.ok(wslCore.URLS.rcwFor(1234).includes(`biennium=${wslCore.openBiennium()}&billId=1234`));
});

// ---- the biennium date rule (parity with wa-bills wsl-api/fetch-data.mjs) ----

test('openBiennium/closingBiennium: the next biennium opens December 1 of an even year (UTC)', () => {
  const cases = [
    // [UTC instant, open, closing]
    ['2025-01-01T12:00:00Z', '2025-26', null],
    ['2026-06-15T12:00:00Z', '2025-26', null],
    ['2026-11-30T12:00:00Z', '2025-26', null],
    ['2026-11-30T23:59:59Z', '2025-26', null],
    ['2026-12-01T00:00:00Z', '2027-28', '2025-26'],
    ['2026-12-01T12:00:00Z', '2027-28', '2025-26'],
    ['2026-12-31T23:59:59Z', '2027-28', '2025-26'],
    ['2027-01-01T00:00:00Z', '2027-28', null],
    ['2027-01-15T12:00:00Z', '2027-28', null],
    ['2027-12-15T12:00:00Z', '2027-28', null],
    ['2028-11-30T12:00:00Z', '2027-28', null],
    ['2028-12-01T12:00:00Z', '2029-30', '2027-28'],
    ['1998-12-07T12:00:00Z', '1999-00', '1997-98'],
    ['2099-06-01T12:00:00Z', '2099-00', null],
  ];
  for (const [at, open, closing] of cases) {
    const d = new Date(at);
    assert.equal(wslCore.openBiennium(d), open, `open at ${at}`);
    assert.equal(wslCore.closingBiennium(d), closing, `closing at ${at}`);
    assert.equal(wslCore.currentBiennium(d), open, `currentBiennium aliases openBiennium at ${at}`);
  }
});

test('per-bill URL defaults follow the open biennium and its own two years', () => {
  const b = wslCore.openBiennium();
  const y = +b.slice(0, 4);
  assert.ok(wslCore.URLS.actionsFor(1000).includes(`biennium=${b}&billNumber=1000`));
  assert.ok(wslCore.URLS.historyFor(1000).endsWith(`biennium=${b}&billNumber=1000&beginDate=1/1/${y}&endDate=12/31/${y + 1}`));
});

test('consolidate merges records sharing a primary key, pipe-joining conflicts', () => {
  const out = wslCore.consolidate([
    { BillId: 'HB 1000', Status: 'PassedHouse', Sponsor: 'A' },
    { BillId: 'HB 1000', Status: 'IntroducedFirst', Sponsor: 'A' },
    { BillId: 'HB 2000', Status: 'IntroducedFirst' },
  ]);
  const merged = out.find(r => r.BillId === 'HB 1000');
  assert.equal(merged.PK_Count, '2');
  assert.equal(merged.Status, 'IntroducedFirst|PassedHouse'); // sorted join
  assert.equal(merged.Sponsor, 'A');                          // identical values collapse
  assert.equal(out.find(r => r.BillId === 'HB 2000').PK_Count, '1');
});

test('findArray digs out the first array anywhere in a parsed tree', () => {
  assert.deepEqual(wslCore.findArray({ a: { b: { c: [1, 2] } } }), [1, 2]);
  assert.equal(wslCore.findArray({ a: 1 }), null);
});

test('getBillNumber falls back from BillNumber to digits in BillId', () => {
  assert.equal(wslCore.getBillNumber({ BillNumber: '1000' }), '1000');
  assert.equal(wslCore.getBillNumber({ BillId: 'SHB 1234' }), '1234');
});

test('getBillNumber takes the last digit run, past a substitute prefix', () => {
  assert.equal(wslCore.getBillNumber({ BillId: 'E2SHB 1990' }), '1990');
  assert.equal(wslCore.getBillNumber({ BillId: '2SSB 5085' }), '5085');
  assert.equal(wslCore.getBillNumber({ BillId: 'ESSB 5000' }), '5000');
});

test('groupWithCompanions links a bill to its companion by c.BillId', () => {
  const groups = wslCore.groupWithCompanions([
    { BillNumber: '1000', 'c.BillId': 'SB 5000' },
    { BillNumber: '5000' },
    { BillNumber: '1111' },
  ]);
  assert.equal(groups.length, 2);
  assert.deepEqual(groups[0].numbers, ['1000', '5000']);
  assert.equal(groups[0].bills.length, 2);
  assert.deepEqual(groups[1].numbers, ['1111']);
});

// ---- pension classification ------------------------------------------

test('classifyPensionBill: system chapters resolve to system + plan labels', () => {
  const r = wslCore.classifyPensionBill(['41.26.048', '41.40.010', '6.15.010']);
  assert.equal(r.hasPension, true);
  assert.equal(r.hasAdjacent, true);
  // 41.26.048: LEOFF plan-1 range AND the Line of Duty Death special.
  // 41.40.010: PERS chapter, section outside every plan range → bare PERS.
  assert.deepEqual(r.PensionLabels, ['LEOFF 1', 'Line of Duty Death', 'PERS']);
  assert.deepEqual(r.PensionRcws, ['41.26.048', '41.40.010']);
  assert.deepEqual(r.AdjacentLabels, ['Exempt']);
  assert.deepEqual(r.AdjacentRcws, ['6.15.010']);
});

test('classifyPensionBill: governance rcw lists gate by section; non-pension is empty', () => {
  assert.equal(wslCore.classifyPensionBill(['41.04.276']).PensionLabels[0], 'SCPP');
  assert.equal(wslCore.classifyPensionBill(['41.04.999']).hasPension, false);
  const none = wslCore.classifyPensionBill(['18.20.010']);
  assert.deepEqual(none, {
    PensionLabels: [], PensionRcws: [], AdjacentLabels: [], AdjacentRcws: [],
    hasPension: false, hasAdjacent: false,
  });
});

// ---- makeParsers with the real XML libs -------------------------------

const parsers = wslCore.makeParsers({ XMLParser, flatten });

const LEGISLATION_XML = `<?xml version="1.0" encoding="utf-8"?>
<ArrayOfLegislationInfo xmlns="http://WSLWebServices.leg.wa.gov/">
  <LegislationInfo>
    <Biennium>2025-26</Biennium>
    <BillId>HB 1000</BillId>
    <BillNumber>1000</BillNumber>
    <ShortLegislationType>
      <ShortLegislationType>B</ShortLegislationType>
      <LongLegislationType>Bill</LongLegislationType>
    </ShortLegislationType>
    <IntroducedDate>2025-01-14T00:00:00</IntroducedDate>
    <Active>true</Active>
    <CurrentStatus>
      <BillId>HB 1000</BillId>
      <ActionDate>2025-02-01T00:00:00</ActionDate>
      <Status>HRules</Status>
      <AmendedByOppositeBody>false</AmendedByOppositeBody>
    </CurrentStatus>
    <RequestedByGovernor>true</RequestedByGovernor>
    <RequestedByOther>false</RequestedByOther>
  </LegislationInfo>
  <LegislationInfo>
    <Biennium>2025-26</Biennium>
    <BillId>HR 4600</BillId>
    <BillNumber>4600</BillNumber>
    <ShortLegislationType>
      <ShortLegislationType>R</ShortLegislationType>
      <LongLegislationType>Resolution</LongLegislationType>
    </ShortLegislationType>
    <Active>true</Active>
  </LegislationInfo>
</ArrayOfLegislationInfo>`;

test('parseLegislationXml keeps only type-B records and flattens/abbreviates keys', () => {
  const bills = parsers.parseLegislationXml(LEGISLATION_XML);
  assert.equal(bills.length, 1, 'the resolution is filtered out');
  const b = bills[0];
  assert.equal(b.BillId, 'HB 1000');
  assert.equal(b.IntroducedDate, '1/14/2025');       // sanitize ran
  assert.equal(b.Active, '1');                       // boolean → '1'
  assert.equal(b['cs.Status'], 'HRules');            // CurrentStatus. → cs.
  assert.equal(b['cs.ActionDate'], '2/1/2025');
  assert.equal(b['cs.AmendedByOppositeBody'], '0');
  assert.equal(b.RequestedBy, 'Governor');           // only the true flags
  assert.ok(!('RequestedByGovernor' in b));
  assert.ok(!Object.keys(b).some(k => k.includes('LegislationType')));
});

test('parseRcwXml classifies the cited RCWs into the snapshot row shape', () => {
  const xml = `<?xml version="1.0"?>
  <ArrayOfRcwCiteAffected xmlns="http://WSLWebServices.leg.wa.gov/">
    <RcwCiteAffected><RcwCite>41.40.010</RcwCite></RcwCiteAffected>
    <RcwCiteAffected><RcwCite>6.15.010</RcwCite></RcwCiteAffected>
  </ArrayOfRcwCiteAffected>`;
  const row = parsers.parseRcwXml(xml, 'HB 1000');
  assert.equal(row.BillId, 'HB 1000');
  assert.equal(row.Rcws, '41.40.010|6.15.010');
  assert.equal(row.PensionLabels, 'PERS');
  assert.equal(row.AdjacentLabels, 'Exempt');
  assert.equal(row.isPension, '1');
});

test('parseRcwXml keeps chapter cites as text, so trailing zeros survive', () => {
  const xml = `<?xml version="1.0"?>
  <ArrayOfRcwCiteAffected xmlns="http://WSLWebServices.leg.wa.gov/">
    <RcwCiteAffected><RcwCite>41.40</RcwCite></RcwCiteAffected>
    <RcwCiteAffected><RcwCite>41.50</RcwCite></RcwCiteAffected>
    <RcwCiteAffected><RcwCite>2.10</RcwCite></RcwCiteAffected>
  </ArrayOfRcwCiteAffected>`;
  const row = parsers.parseRcwXml(xml, 'HB 1292');
  assert.equal(row.Rcws, '41.40|41.50|2.10');
  assert.equal(row.PensionRcws, '2.10|41.40|41.50');
  assert.equal(row.PensionLabels, 'DRS|JRS|PERS');
  assert.equal(row.isPension, '1');
});

test('parseRcwXml with no cites reports "none" and not-pension', () => {
  const row = parsers.parseRcwXml('<ArrayOfRcwCiteAffected/>', 'HB 2000');
  assert.equal(row.Rcws, 'none');
  assert.equal(row.isPension, '0');
});

test('parseHistoryXml maps status changes onto flat rows', () => {
  const xml = `<?xml version="1.0"?>
  <ArrayOfLegislativeStatus xmlns="http://WSLWebServices.leg.wa.gov/">
    <LegislativeStatus>
      <BillId>HB 1000</BillId>
      <ActionDate>2025-01-14T00:00:00</ActionDate>
      <HistoryLine>First reading.</HistoryLine>
      <Status>Intro</Status>
      <AmendmentsExist>false</AmendmentsExist>
    </LegislativeStatus>
    <LegislativeStatus>
      <BillId>HB 1000</BillId>
      <ActionDate>2025-02-03T00:00:00</ActionDate>
      <HistoryLine>Passed to Rules.</HistoryLine>
      <Status>HRules</Status>
      <AmendmentsExist>true</AmendmentsExist>
    </LegislativeStatus>
  </ArrayOfLegislativeStatus>`;
  const rows = parsers.parseHistoryXml(xml, '1000');
  assert.deepEqual(rows, [{
    BillNumber: '1000', BillId: 'HB 1000', ActionDate: '1/14/2025',
    HistoryLine: 'First reading.', Status: 'Intro', AmendmentsExist: '0',
  }, {
    BillNumber: '1000', BillId: 'HB 1000', ActionDate: '2/3/2025',
    HistoryLine: 'Passed to Rules.', Status: 'HRules', AmendmentsExist: '1',
  }]);
});

test('parseActionsXml flattens committee actions and recommendations', () => {
  const xml = `<?xml version="1.0"?>
  <ArrayOfCommitteeAction xmlns="http://WSLWebServices.leg.wa.gov/">
    <CommitteeAction>
      <AgendaId>99</AgendaId>
      <HearingDate>2025-01-20T00:00:00</HearingDate>
      <LegislationInfo><BillId>HB 1000</BillId><DisplayNumber>1000</DisplayNumber></LegislationInfo>
      <Committee><Acronym>APP</Acronym><LongName>Appropriations</LongName><Agency>House</Agency></Committee>
      <CommitteeRecommendations>
        <CommitteeRecommendation>
          <RecommendationType>Majority</RecommendationType>
          <Recommendation>DP</Recommendation>
          <LongRecommendation>Do pass.</LongRecommendation>
          <MembersSigned>20</MembersSigned>
        </CommitteeRecommendation>
      </CommitteeRecommendations>
    </CommitteeAction>
  </ArrayOfCommitteeAction>`;
  const rows = parsers.parseActionsXml(xml, '1000');
  assert.equal(rows.length, 1);
  const a = rows[0];
  assert.equal(a.AgendaId, '99');
  assert.equal(a.HearingDate, '1/20/2025');
  assert.equal(a.Committee, 'APP');
  assert.equal(a.CommitteeLong, 'Appropriations');
  assert.equal(a['r.MajorityCode'], 'DP');
  assert.equal(a['r.MajoritySigned'], '20');   // tag text, never coerced
  assert.equal(a.ReferredTo, null);
});

test('an answer that is no list from the Legislature is refused, not read as empty', () => {
  for (const parse of ['parseLegislationXml', 'parsePrefilesXml', 'parseSponsorsXml', 'parseRcwXml', 'parseHistoryXml', 'parseActionsXml']) {
    assert.throws(() => parsers[parse]('<html><body><h1>Service Unavailable</h1></body></html>', '1000'), /Not a list from the Legislature: Service Unavailable/, parse);
    assert.doesNotThrow(() => parsers[parse]('<?xml version="1.0"?><ArrayOfThing xmlns="http://WSLWebServices.leg.wa.gov/" />', '1000'), parse);
  }
});

// ---- wsl.js: the snapshot, and what this browser fetched itself --------

const OPEN = wslCore.openBiennium(), BEFORE = wslCore.bienniumBefore(OPEN);

// The kit over a folder of files and a browser's saved copies. A file that is
// not there is a 404; a number is the status of a failed read.
async function kit(t, files, { saved = {}, search = '' } = {}) {
  const kept = new Map(Object.entries(saved)), notes = [];
  const w = { __note: (e, about) => notes.push(about.why) };
  t.mock.method(globalThis, 'fetch', async (url) => {
    const at = files[String(url).replace(/^\.\/data\//, '')] ?? 404;
    return typeof at === 'number' ? new Response('', { status: at }) : new Response(JSON.stringify(at));
  });
  globalThis.gh = { load: async (p) => { loadKit(p.replace(/^kits\//, ''), { window: w }); } };
  globalThis.location = { search };
  t.after(() => { delete globalThis.gh; delete globalThis.location; });
  loadKit('wsl.js', { window: w, imports: { ...KIT_IMPORTS, 'https://cdn.jsdelivr.net/npm/idb-keyval@6/+esm': () => ({ get: async (k) => kept.get(k), set: async (k, v) => { kept.set(k, v); } }) } });
  await w.__kitReturn;
  return { wsl: w.wsl, notes, kept };
}

test('the biennium shown is the open one once it has a snapshot, with a way to the other', async (t) => {
  const meta = { fetchedAt: '2026-12-08T00:00:00.000Z' };
  const shown = async (files, opts) => { const { wsl } = await kit(t, files, opts); t.mock.restoreAll(); return [wsl.BIENNIUM, wsl.OTHER]; };
  assert.deepEqual(await shown({ [BEFORE + '/meta.json']: meta }), [BEFORE, '']);
  const both = { [OPEN + '/meta.json']: meta, [BEFORE + '/meta.json']: meta };
  assert.deepEqual(await shown(both), [OPEN, BEFORE]);
  assert.deepEqual(await shown(both, { search: '?use=main&biennium=' + BEFORE }), [BEFORE, OPEN]);
});

test('a bill in the file and in this browser is read from the newer of the two', async (t) => {
  const files = { [OPEN + '/meta.json']: { fetchedAt: '2027-02-01T00:00:00.000Z' }, [OPEN + '/history.json']: { 1000: ['file'], 1001: ['file'] } };
  const key = 'wsl-' + OPEN + '-history', mine = { 1000: ['mine'], 1002: ['mine'] };
  for (const [at, first] of [[undefined, 'file'], ['2027-01-01T00:00:00.000Z', 'file'], ['2027-03-01T00:00:00.000Z', 'mine']]) {
    const { wsl } = await kit(t, files, { saved: { [key]: mine, ...(at && { [key + '-at']: at }) } });
    const { history } = await wsl.loadStore({ stores: ['history'] });
    assert.deepEqual(history, { 1000: [first], 1001: ['file'], 1002: ['mine'] }, String(at));
    t.mock.restoreAll();
  }
});

test('a snapshot file that does not load is named, and one that is not there is empty', async (t) => {
  const { wsl, notes } = await kit(t, { [OPEN + '/meta.json']: {}, [OPEN + '/rcws.json']: 500, [OPEN + '/legislation.json']: [{ BillId: 'HB 1' }] },
    { saved: { ['wsl-' + OPEN + '-rcws']: { 'HB 2': {} } } });
  const { unread, ...store } = await wsl.loadStore({ stores: ['legislation', 'prefiles', 'rcws'] });
  assert.deepEqual(store, { legislation: [{ BillId: 'HB 1' }], prefiles: [], rcws: { 'HB 2': {} } }, "this browser's own copy still shows");
  assert.deepEqual(unread.map((u) => u.id), ['rcws']);
  assert.deepEqual(notes, ['The snapshot file rcws is left out']);
  t.mock.restoreAll();
  const lost = await kit(t, { [BEFORE + '/meta.json']: 502 });
  assert.deepEqual(lost.notes, ['The snapshot of ' + BEFORE + ' could not be looked up'], 'and one that is not there yet is no fault');
  await assert.rejects(wsl.getHistoryFor({ BillNumber: '1' }), /The Legislature answered 404 for GetLegislativeStatusChangesByBillNumber/);
});

test('the pension map page keeps the same chapters, ranges and special sections', () => {
  const html = readFileSync(path.join(repoRoot, 'pages/wsl-sync/pension-map.html'), 'utf8');
  // own way: the page's own literal, read as data
  const page = new Function('return ' + /const PMAP = (\{[^]*?\n\});/.exec(html)[1])(), M = wslCore.PENSION_MAP;
  assert.deepEqual(page.systems.map(({ sys, ch, plans, rcws }) => ({ sys, ch, plans, rcws })),
    Object.entries(M.systems).map(([sys, { ch, plans, rcws }]) => ({ sys, ch, plans, rcws })));
  assert.deepEqual([page.general, page.governance, page.special], [M.general, M.governance, M.special]);
  assert.deepEqual(Object.keys(page.adjacent), Object.keys(M.adjacent), 'the page writes its labels out longer');
});
