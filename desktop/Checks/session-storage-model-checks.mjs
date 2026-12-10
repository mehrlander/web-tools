import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const window = {};
vm.runInNewContext(readFileSync(new URL('../phone/session-storage-model.js',import.meta.url),'utf8'),{window,Intl,Date});
const M = window.NowSessionStorageModel;
const fixture = () => ({
  schemaVersion:1,measure:'logical-json-bytes',measuredAt:'2025-06-02T01:05:00Z',timeZone:'America/Los_Angeles',
  sources:{codex:{kind:'local-cache',measuredAt:'2025-06-02T01:00:00Z'},
    gemini:{kind:'local-cache',measuredAt:'2025-06-02T01:00:00Z'},
    claude:{kind:'published-archive',measuredAt:'2025-06-02T01:05:00Z',publishedTip:'a'.repeat(40)}},
  metrics:{codex:{count:4,median:500000,p90:1000000,total:4000000},
    gemini:{count:8,median:250000,p90:2000000,total:8000000},
    claude:{count:2,median:750000,p90:1000000,total:1500000}},
  claudeFormats:{minimumSchema:1,maximumSchema:3,currentSchema:3,currentSchemaCount:1,wholeRecords:1,shardedRecords:1}
});
let checks = 0;
const check = (condition,message) => { assert.ok(condition,message); checks++; };
let report = M.parse(JSON.stringify(fixture()));
check(report && M.validate(report),'A private aggregate report validates without DOM, requests or embedded measurements.');
const median = M.model(report);
check(median.metric === 'median' && median.unitDivisor === 1e6 && median.unitLabel === 'MB per record'
  && median.rows[0].value === .5 && median.rows[1].value === .25 && median.rows[2].value === .75,
  'Median byte values use one decimal MB axis without per-provider normalization.');
check(median.maxBytes >= 750000 && median.rows[0].barPercent === 2 * median.rows[1].barPercent
  && median.rows.every(row => row.barPercent >= 0 && row.barPercent <= 100),
  'Every provider shares the same zero baseline and scale, preserving byte ratios.');
const p90 = M.model(report,'p90');
check(p90.rows[0].bytes === 1000000 && p90.rows[1].bytes === 2000000 && p90.rows[1].value === 2
  && p90.maxBytes === 2000000 && p90.rows[1].barPercent === 100,
  'The p90 selection uses its own shared range and the supplied percentile, without deriving it from the median.');
const total = M.model(report,'total');
check(total.unitDivisor === 1e9 && total.unitLabel === 'GB across records' && total.rows[0].value === .004
  && total.rows[1].bytes === 8000000 && total.rows[1].barPercent === 2 * total.rows[0].barPercent,
  'Collection totals use decimal GB and are not divided by provider record count.');
check(total.rows.map(row => row.count).join(',') === '4,8,2'
  && total.rows[0].source.kind === 'local-cache' && total.rows[2].source.kind === 'published-archive'
  && total.rows[2].source.publishedTip === 'a'.repeat(40),
  'Each bar retains its source population count and publication provenance.');
check(median.dateLabel === 'June 1, 2025' && median.measuredAt === fixture().measuredAt,
  'The dated snapshot uses the report timezone across a UTC-day boundary, independent of the device clock.');
check(median.notes.some(note => note.includes('nest agents')) && median.notes.some(note => note.includes('Earlier schemas'))
  && median.notes.some(note => note.includes('separate measures')) && median.claudeFormats.shardedRecords === 1,
  'Record nesting, historical schemas and logical-byte scope remain available to the view.');
check(M.model(report,'removed-option').metric === 'median','An unknown saved metric falls back to a correctly labelled median.');
check(M.formatBytes(1000) === '1 kB' && M.formatBytes(1000000) === '1 MB' && M.formatBytes(1000000000) === '1 GB'
  && M.formatBytes(500000) === '500 kB' && M.formatBytes(0) === '0 B',
  'Human byte labels use decimal SI units, including the zero case.');
check(M.formatBytes(-1) === 'Unavailable' && M.formatBytes(Infinity) === 'Unavailable',
  'Invalid byte values cannot become numeric chart labels.');
check(M.formatBytes(-0) === '0 B','The zero label does not acquire a negative sign from numeric input.');
const mutable = fixture();
report = M.parse(mutable);
mutable.metrics.codex.count = 99;
check(report.metrics.codex.count === 4 && Object.isFrozen(report) && Object.isFrozen(report.metrics.codex)
  && Object.isFrozen(report.sources.claude),'Parsing copies and freezes the report instead of retaining caller-owned data.');
const withPrivateExtra = fixture();
withPrivateExtra.title = 'discard this extra field';
withPrivateExtra.metrics.codex.text = 'discard this extra field';
check(!('title' in M.parse(withPrivateExtra)) && !('text' in M.parse(withPrivateExtra).metrics.codex),
  'Only the aggregate schema survives normalization.');
const rejected = (mutate,message) => { const value = fixture(); mutate(value); check(M.parse(value) === null,message); };
rejected(value => delete value.metrics.gemini,'An incomplete provider population is rejected.');
rejected(value => { value.sources.extra = value.sources.codex; },'An extra provider source is rejected.');
rejected(value => { value.metrics.codex.count = 1.5; },'Fractional record counts are rejected.');
for (const number of [NaN,Infinity,-1,Number.MAX_SAFE_INTEGER + 1])
  rejected(value => { value.metrics.codex.total = number; },'Non-finite, negative or unsafe byte measurements are rejected.');
rejected(value => { value.metrics.codex.p90 = 1; },'A percentile below its median is rejected.');
rejected(value => { value.metrics.codex.total = 1; },'A collection total below a reported record size is rejected.');
rejected(value => { value.metrics.codex.count = 0; },'A zero-record population cannot retain nonzero measurements.');
rejected(value => { value.sources.codex.kind = 'token-usage'; },'Unknown source formats cannot be mislabelled as storage measurements.');
rejected(value => { delete value.sources.claude.publishedTip; },'Published measurements require an exact revision.');
rejected(value => { value.measure = 'tokens'; },'Token totals cannot enter a logical JSON byte comparison.');
rejected(value => { value.schemaVersion = 2; },'An unsupported report version is rejected.');
rejected(value => { value.sources.codex.measuredAt = '2025-02-30T12:00:00Z'; },'Impossible calendar dates are rejected.');
rejected(value => { value.measuredAt = '2025-06-02T01:05:00'; },'Timestamp provenance requires an explicit timezone.');
rejected(value => { value.sources.codex.measuredAt = '2025-06-02T01:06:00Z'; },'A source timestamp cannot be later than the report.');
rejected(value => { value.sources.codex.measuredAt = '2025-06-02T01:00:00+14:01'; },'Out-of-range timezone offsets are rejected.');
rejected(value => { value.timeZone = 'Invalid/Zone'; },'An unknown report timezone cannot shift the dated caption.');
rejected(value => { value.claudeFormats.shardedRecords = 2; },'Whole and sharded record counts must cover the measured Claude population.');
rejected(value => { value.claudeFormats.currentSchemaCount = 3; },'A schema subset cannot exceed the measured population.');
rejected(value => { value.claudeFormats.currentSchema = 4; },'The current schema must lie inside its reported range.');
const noFormats = fixture(); delete noFormats.claudeFormats;
check(M.model(noFormats).claudeFormats === null,'Format statistics are optional and never invented.');
const empty = fixture(); delete empty.claudeFormats;
for (const id of ['codex','gemini','claude']) empty.metrics[id] = {count:0,median:0,p90:0,total:0};
check(M.model(empty).rows.every(row => row.barPercent === 0 && row.valueLabel === '0 B')
  && Number.isFinite(M.model(empty).maxBytes),'An empty snapshot has a finite common range and zero-length bars.');
for (const id of ['codex','gemini','claude']) empty.metrics[id] = {count:1,median:Number.MIN_VALUE,p90:Number.MIN_VALUE,total:Number.MIN_VALUE};
check(M.model(empty).rows.every(row => Number.isFinite(row.barPercent) && row.barPercent >= 0)
  && M.model(empty).maxBytes > 0,'Even tiny finite inputs cannot underflow the common axis into an invalid bar width.');
check(M.parse('{broken') === null && M.parse(' '.repeat(65537)) === null && M.parse(null) === null,
  'Malformed, oversized or absent input fails closed.');
console.log(`${checks} session storage model checks passed.`);
