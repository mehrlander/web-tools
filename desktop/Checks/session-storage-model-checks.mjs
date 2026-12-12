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
const distributionFixture = () => ({...fixture(),distributions:{
  edgesBytes:[100000,200000,400000,800000,1600000,3200000],
  counts:{codex:[0,0,2,2,0],gemini:[1,2,2,1,2],claude:[0,0,1,1,0]}
}});
const distribution = M.parse(distributionFixture());
check(distribution && distribution.distributions.edgesBytes.length === 6
  && distribution.distributions.counts.gemini.join(',') === '1,2,2,1,2',
  'Optional measured distributions retain shared bin edges and the original population counts.');
const mutableDistribution = distributionFixture();
const copiedDistribution = M.parse(mutableDistribution);
mutableDistribution.distributions.edgesBytes[0] = 999;
mutableDistribution.distributions.counts.codex[0] = 3;
check(copiedDistribution.distributions.edgesBytes[0] === 100000
  && copiedDistribution.distributions.counts.codex[0] === 0
  && Object.isFrozen(copiedDistribution.distributions.edgesBytes) && Object.isFrozen(copiedDistribution.distributions.counts.codex),
  'Distribution arrays are copied and frozen instead of retaining caller-owned measurements.');
const rejectedDistribution = (mutate,message) => {
  const value = distributionFixture(); mutate(value); check(M.parse(value) === null,message);
};
rejectedDistribution(value => { value.distributions = null; },'An explicitly malformed distribution cannot silently become a quantile-only report.');
rejectedDistribution(value => { delete value.distributions.counts.claude; },'Measured bins require all three provider populations.');
rejectedDistribution(value => { value.distributions.counts.extra = [0,0,0,0,0]; },'Additional distribution providers are rejected.');
rejectedDistribution(value => { value.distributions.edgesBytes = [1]; },'A histogram needs at least two shared edges.');
for (const invalid of [0,-1,NaN,Infinity,Number.MAX_SAFE_INTEGER + 1])
  rejectedDistribution(value => { value.distributions.edgesBytes[0] = invalid; },'Edges must be positive finite bounded byte measurements on a logarithmic axis.');
rejectedDistribution(value => { value.distributions.edgesBytes[1] = 100000; },'Duplicate histogram edges are rejected.');
rejectedDistribution(value => { value.distributions.edgesBytes[1] = 99999; },'Descending histogram edges are rejected.');
rejectedDistribution(value => { delete value.distributions.edgesBytes[1]; },'Sparse edge arrays cannot bypass the finite increasing-edge check.');
rejectedDistribution(value => { value.distributions.counts.codex.pop(); },'Each provider needs exactly one count for every shared bin.');
for (const invalid of [-1,0.5,NaN,Infinity,Number.MAX_SAFE_INTEGER + 1])
  rejectedDistribution(value => { value.distributions.counts.codex[0] = invalid; },'Bin counts must be nonnegative safe integers.');
rejectedDistribution(value => { value.distributions.counts.codex[0] = 1; },'Bin counts must cover exactly the reported provider population.');
rejectedDistribution(value => {
  value.metrics.codex.count = Number.MAX_SAFE_INTEGER;
  value.distributions.counts.codex = [Number.MAX_SAFE_INTEGER,1,0,0,0];
},'A bin-count sum cannot overflow safe integer precision.');
const maximumBins = fixture(); delete maximumBins.claudeFormats;
for (const id of ['codex','gemini','claude']) maximumBins.metrics[id] = {count:0,median:0,p90:0,total:0};
maximumBins.distributions = {edgesBytes:Array.from({length:65},(_,index) => index + 1),
  counts:Object.fromEntries(['codex','gemini','claude'].map(id => [id,Array(64).fill(0)]))};
check(M.validate(maximumBins),'Exactly 64 measured bins remain within the report bound.');
maximumBins.distributions.edgesBytes.push(66);
for (const id of ['codex','gemini','claude']) maximumBins.distributions.counts[id].push(0);
check(M.parse(maximumBins) === null,'A report cannot exceed 64 shared histogram bins.');
const view = M.overview(distribution);
check(view.rows.map(row => row.id).join(',') === 'codex,gemini,claude'
  && view.rows[0].medianLabel === '500 kB' && view.rows[1].p90Label === '2 MB'
  && view.rows[2].totalLabel === '1.5 MB' && view.rows[1].countLabel === '8',
  'One overview exposes median, p90, total and population labels together in provider order.');
check(view.dateLabel === median.dateLabel && view.measuredAt === distribution.measuredAt
  && view.rows[2].source.publishedTip === 'a'.repeat(40) && view.notes.some(note => note.includes('nest agents')),
  'The overview preserves date, source provenance and measurement caveats.');
check(view.axis.scale === 'log10' && view.axis.minBytes === 100000 && view.axis.maxBytes === 3200000
  && view.axis.ticks.every((tick,index) => Number.isFinite(tick.xPercent)
    && tick.xPercent >= 0 && tick.xPercent <= 100 && (!index || tick.bytes > view.axis.ticks[index - 1].bytes)),
  'Every provider shares one finite logarithmic byte domain and an increasing labelled tick sequence.');
check(view.rows.every(row => row.histogram.bins[0].x0Percent === 0 && row.histogram.bins.at(-1).x1Percent === 100)
  && view.rows.every(row => row.histogram.bins.every((bin,index) => Math.abs(bin.x1Percent - bin.x0Percent - 20) < 1e-10
    && bin.lowBytes === distribution.distributions.edgesBytes[index] && bin.highBytes === distribution.distributions.edgesBytes[index + 1])),
  'Common powers-of-two edges have equal log widths, and every provider uses the supplied boundaries.');
check(view.rows[0].histogram.bins.map(bin => bin.count).join(',') === '0,0,2,2,0'
  && view.rows[0].histogram.bins[2].percent === 50 && view.rows[1].histogram.bins[2].percent === 25
  && view.rows[2].histogram.bins[2].percent === 50,
  'Histogram heights use raw measured bin counts divided by each provider population, rather than comparing raw counts.');
check(view.yScale.maxPercent === 50 && view.rows[0].histogram.bins[2].yPercent === 100
  && view.rows[1].histogram.bins[2].yPercent === 50 && view.rows[2].histogram.bins[2].yPercent === 100,
  'A common percent scale preserves relative frequency heights instead of stretching every provider to its own peak.');
check(view.rows.every(row => row.histogram.points.length === row.histogram.bins.length * 2 + 2
  && row.histogram.points[0].yPercent === 0 && row.histogram.points.at(-1).yPercent === 0
  && row.histogram.bins.every((bin,index) => row.histogram.points[index * 2 + 1].yPercent === bin.yPercent
    && row.histogram.points[index * 2 + 2].yPercent === bin.yPercent)),
  'Only measured step heights form the closed area; no smoothed or inferred density is fabricated.');
check(Math.abs(view.rows[0].medianXPercent - (Math.log10(500000) - Math.log10(100000)) / (Math.log10(3200000) - Math.log10(100000)) * 100) < 1e-10
  && view.rows[0].p90XPercent === view.rows[2].p90XPercent,
  'Median and p90 markers use the same actual byte axis as the measured bins.');
const uneven = distributionFixture();
uneven.distributions = {edgesBytes:[100000,200000,800000,3200000],counts:{codex:[1,2,1],gemini:[2,4,2],claude:[0,1,1]}};
const unevenBins = M.overview(uneven).rows[0].histogram.bins;
check(Math.abs(unevenBins[0].x1Percent - 20) < 1e-10 && Math.abs(unevenBins[1].x1Percent - 60) < 1e-10,
  'Unequal log-width bins retain their actual edge positions instead of being laid out as equally spaced categories.');
const fallback = M.overview(fixture());
check(!fallback.hasDistributions && fallback.rows.every(row => row.histogram === null && Number.isFinite(row.medianXPercent) && Number.isFinite(row.p90XPercent))
  && fallback.notes.some(note => note.includes('Only the reported median')),
  'An older report honestly falls back to its measured quantile markers, without synthesizing a histogram.');
const emptyOverview = fixture(); delete emptyOverview.claudeFormats;
for (const id of ['codex','gemini','claude']) emptyOverview.metrics[id] = {count:0,median:0,p90:0,total:0};
check(M.overview(emptyOverview).rows.every(row => row.histogram === null && row.medianXPercent === null && row.p90XPercent === null)
  && M.overview(emptyOverview).axis.maxBytes > M.overview(emptyOverview).axis.minBytes,
  'An empty report omits quantile markers and keeps a finite nonzero common axis.');
emptyOverview.distributions = {edgesBytes:[1,2,4],counts:{codex:[0,0],gemini:[0,0],claude:[0,0]}};
check(M.overview(emptyOverview).rows.every(row => row.histogram === null && row.medianXPercent === null)
  && M.overview(emptyOverview).yScale.maxPercent === 100,
  'All-zero measured populations avoid division by zero and do not render a false area.');
const oneEmpty = distributionFixture();
oneEmpty.metrics.gemini = {count:0,median:0,p90:0,total:0};
oneEmpty.distributions.counts.gemini.fill(0);
check(M.overview(oneEmpty).rows[1].histogram === null && M.overview(oneEmpty).rows[1].medianXPercent === null
  && M.overview(oneEmpty).rows[0].histogram.maxPercent === 50 && M.overview(oneEmpty).yScale.maxPercent === 50,
  'An empty provider omits its area without distorting the common frequency scale of observed providers.');
const tinyOverview = fixture(); delete tinyOverview.claudeFormats;
for (const id of ['codex','gemini','claude']) tinyOverview.metrics[id] = {count:1,median:Number.MIN_VALUE,p90:Number.MIN_VALUE,total:Number.MIN_VALUE};
check(M.overview(tinyOverview).rows.every(row => Number.isFinite(row.medianXPercent) && Number.isFinite(row.p90XPercent))
  && M.overview(tinyOverview).axis.ticks.every(tick => Number.isFinite(tick.xPercent)),
  'Subnormal positive values cannot produce an invalid logarithmic coordinate.');
const closeEdges = fixture(); delete closeEdges.claudeFormats;
for (const id of ['codex','gemini','claude']) closeEdges.metrics[id] = {count:1,median:Number.MAX_SAFE_INTEGER,p90:Number.MAX_SAFE_INTEGER,total:Number.MAX_SAFE_INTEGER};
closeEdges.distributions = {edgesBytes:[Number.MAX_SAFE_INTEGER - 1,Number.MAX_SAFE_INTEGER],counts:{codex:[1],gemini:[1],claude:[1]}};
check(M.overview(closeEdges).rows.every(row => row.medianXPercent === 100 && row.histogram.bins[0].x0Percent === 0
  && row.histogram.bins[0].x1Percent === 100 && row.histogram.points.every(point => Number.isFinite(point.xPercent))),
  'Adjacent large byte edges retain finite log coordinates even when their direct logarithms round to the same number.');
check(M.overview(null) === null && M.overview({}) === null,'Malformed reports do not produce an overview.');
console.log(`${checks} session storage model checks passed.`);
