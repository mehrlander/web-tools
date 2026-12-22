/* Pure models for a private, dated report of logical session-record bytes. */
(() => {
  'use strict';
  const providers = ['codex','gemini','claude'];
  const names = {codex:'Codex',gemini:'Gemini',claude:'Claude'};
  const sourceNames = {'local-cache':'Local capture cache','published-archive':'Published archive'};
  const measure = 'logical-json-bytes';
  const metrics = {
    median:{title:'Median size of one stored record',description:'Median record. Full logical JSON before transport packing.',unitLabel:'MB per record',unit:'MB',divisor:1e6},
    p90:{title:'90th-percentile size of one stored record',description:'90th-percentile record. Nine in ten records are this size or smaller.',unitLabel:'MB per record',unit:'MB',divisor:1e6},
    total:{title:'Full logical JSON across the measured collection',description:'All measured stored records. Collection counts differ.',unitLabel:'GB across records',unit:'GB',divisor:1e9}
  };
  const object = value => !!value && typeof value === 'object' && !Array.isArray(value);
  const own = (value,key) => Object.hasOwn(value,key);
  const exactProviders = value => object(value) && Object.keys(value).length === providers.length && providers.every(key => own(value,key));
  const bytes = value => typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= Number.MAX_SAFE_INTEGER;
  const count = value => Number.isSafeInteger(value) && value >= 0;
  const freeze = value => {
    if (object(value) || Array.isArray(value)) {
      for (const child of Object.values(value)) freeze(child);
      Object.freeze(value);
    }
    return value;
  };

  function instant(value) {
    if (typeof value !== 'string' || value.length > 40) return null;
    const match = /^(\d{4})-(\d{2})-(\d{2})T([01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,9})?(Z|[+-](?:0\d|1[0-4]):[0-5]\d)$/i.exec(value);
    if (!match || +match[1] < 2000 || +match[1] > 2100 || /^[-+]14:(?!00)/.test(match[5])) return null;
    const day = new Date(Date.UTC(+match[1],+match[2]-1,+match[3]));
    if (day.toISOString().slice(0,10) !== value.slice(0,10)) return null;
    const at = Date.parse(value);
    return Number.isFinite(at) ? at : null;
  }

  function parse(input) {
    try {
      if (typeof input === 'string') {
        // The view also bounds response bytes before parsing or buffering.
        if (input.length > 65536) return null;
        input = JSON.parse(input);
      }
      if (!object(input) || input.schemaVersion !== 1 || input.measure !== measure
          || !exactProviders(input.metrics) || !exactProviders(input.sources)) return null;
      const measuredAt = instant(input.measuredAt);
      if (measuredAt === null || typeof input.timeZone !== 'string' || input.timeZone.length > 64) return null;
      new Intl.DateTimeFormat('en-US',{timeZone:input.timeZone}).format(measuredAt);
      const report = {schemaVersion:1,measure,measuredAt:input.measuredAt,timeZone:input.timeZone,sources:{},metrics:{}};
      for (const id of providers) {
        const row = input.metrics[id], source = input.sources[id];
        if (!object(row) || !count(row.count) || !['median','p90','total'].every(key => bytes(row[key]))
            || row.p90 < row.median || row.total < row.p90
            || row.count === 0 && (row.median !== 0 || row.p90 !== 0 || row.total !== 0)) return null;
        const sourceAt = object(source) ? instant(source.measuredAt) : null;
        if (sourceAt === null || sourceAt > measuredAt || !own(sourceNames,source.kind)) return null;
        const normalized = {kind:source.kind,label:sourceNames[source.kind],measuredAt:source.measuredAt};
        if (source.kind === 'published-archive') {
          if (typeof source.publishedTip !== 'string' || !/^[a-f0-9]{40}$/i.test(source.publishedTip)) return null;
          normalized.publishedTip = source.publishedTip.toLowerCase();
        }
        report.sources[id] = normalized;
        report.metrics[id] = {count:row.count,median:row.median,p90:row.p90,total:row.total};
      }
      if (own(input,'claudeFormats')) {
        const value = input.claudeFormats;
        const fields = ['minimumSchema','maximumSchema','currentSchema','currentSchemaCount','wholeRecords','shardedRecords'];
        if (!object(value) || !fields.every(key => count(value[key])) || value.minimumSchema < 1
            || value.maximumSchema > 10000 || value.minimumSchema > value.currentSchema || value.currentSchema > value.maximumSchema
            || value.currentSchemaCount > report.metrics.claude.count
            || value.wholeRecords + value.shardedRecords !== report.metrics.claude.count) return null;
        report.claudeFormats = Object.fromEntries(fields.map(key => [key,value[key]]));
      }
      if (own(input,'distributions')) {
        const value = input.distributions;
        if (!object(value) || !Array.isArray(value.edgesBytes) || value.edgesBytes.length < 2 || value.edgesBytes.length > 65
            || !exactProviders(value.counts)) return null;
        const edges = value.edgesBytes;
        if (![...edges].every((edge,index) => bytes(edge) && edge > 0 && (index === 0 || edge > edges[index - 1]))) return null;
        const normalized = {edgesBytes:[...edges],counts:{}};
        for (const id of providers) {
          const bins = value.counts[id];
          if (!Array.isArray(bins) || bins.length !== edges.length - 1 || !bins.every(count)) return null;
          let sum = 0;
          for (const bin of bins) {
            sum += bin;
            if (!Number.isSafeInteger(sum)) return null;
          }
          if (sum !== report.metrics[id].count) return null;
          normalized.counts[id] = [...bins];
        }
        report.distributions = normalized;
      }
      return freeze(report);
    } catch { return null; }
  }

  function formatBytes(value) {
    if (!bytes(value)) return 'Unavailable';
    if (value === 0) return '0 B';
    const [symbol,divisor] = [['PB',1e15],['TB',1e12],['GB',1e9],['MB',1e6],['kB',1e3],['B',1]]
      .find(([,unit]) => value >= unit) || ['B',1];
    return new Intl.NumberFormat('en-US',{maximumFractionDigits:value / divisor >= 100 ? 1 : 2}).format(value / divisor) + ' ' + symbol;
  }

  function axisMaximum(value) {
    if (value <= 1) return 1;
    const power = 10 ** Math.floor(Math.log10(value));
    const step = [1,2,5,10].find(candidate => candidate * power >= value) || 10;
    return step * power;
  }

  function model(input,requestedMetric = 'median') {
    const report = parse(input);
    if (!report) return null;
    const metric = own(metrics,requestedMetric) ? requestedMetric : 'median';
    const config = metrics[metric], maxBytes = axisMaximum(Math.max(...providers.map(id => report.metrics[id][metric])));
    const rows = providers.map(id => {
      const row = report.metrics[id], source = report.sources[id], value = row[metric];
      return {id,name:names[id],bytes:value,count:row.count,source,sourceLabel:source.label,
        value:value / config.divisor,valueLabel:formatBytes(value),barPercent:value / maxBytes * 100};
    });
    const notes = [
      'The measure is full logical JSON before transport packing. Tokens, transferred bytes and Git disk usage are separate measures.',
      'One stored record is not an equal unit of work: Claude can nest agents; local collectors can store separate threads.',
      'All available record ages are included. Earlier schemas can contain fewer fields.',
      'Logical bytes include each writer\'s JSON formatting.'
    ];
    if (new Set(providers.map(id => report.sources[id].kind)).size > 1)
      notes.push('The rows use different source populations. Local changes can await publication.');
    if (report.claudeFormats) {
      const value = report.claudeFormats;
      notes.push(`Claude includes schemas ${value.minimumSchema} to ${value.maximumSchema}; ${value.currentSchemaCount.toLocaleString('en-US')} records use schema ${value.currentSchema}.`);
    }
    return {metric,title:config.title,description:config.description,unit:config.unit,unitLabel:config.unitLabel,
      unitDivisor:config.divisor,maxBytes,maxValue:maxBytes / config.divisor,rows,notes,
      dateLabel:new Intl.DateTimeFormat('en-US',{month:'long',day:'numeric',year:'numeric',timeZone:report.timeZone}).format(instant(report.measuredAt)),
      measuredAt:report.measuredAt,timeZone:report.timeZone,claudeFormats:report.claudeFormats || null};
  }

  function overview(input) {
    const report = parse(input);
    if (!report) return null;
    const base = model(report), distributions = report.distributions;
    const positive = providers.flatMap(id => report.metrics[id].count > 0
      ? [report.metrics[id].median,report.metrics[id].p90].filter(value => value > 0) : []);
    if (distributions) positive.push(...distributions.edgesBytes);
    let minBytes = positive.length ? Math.min(...positive) : 1;
    let maxBytes = positive.length ? Math.max(...positive) : 1e6;
    if (!distributions) {
      minBytes = 10 ** Math.floor(Math.log10(minBytes)) || minBytes;
      const roundedMax = 10 ** Math.ceil(Math.log10(maxBytes));
      if (bytes(roundedMax)) maxBytes = roundedMax;
    }
    if (minBytes === maxBytes) {
      if (minBytes / 10 > 0) minBytes /= 10;
      else maxBytes *= 10;
    }
    const logMin = Math.log10(minBytes);
    const logDistance = value => {
      const relative = (value - minBytes) / minBytes;
      return Number.isFinite(relative) ? Math.log1p(relative) / Math.LN10 : Math.log10(value) - logMin;
    };
    const logWidth = logDistance(maxBytes);
    const position = value => Math.max(0,Math.min(100,logDistance(value) / logWidth * 100));
    const ticks = [];
    for (let index = 0; index <= 4; index++) {
      const value = index === 0 ? minBytes : index === 4 ? maxBytes
        : Math.max(minBytes,Math.min(maxBytes,10 ** (logMin + logWidth * index / 4)));
      if (ticks.length && value <= ticks.at(-1).bytes) continue;
      ticks.push({bytes:value,label:value < 1 ? value.toExponential(1) + ' B' : formatBytes(value),xPercent:position(value)});
    }
    const frequencies = distributions ? providers.flatMap(id => {
      const population = report.metrics[id].count;
      return population ? distributions.counts[id].map(value => value / population * 100) : [];
    }) : [];
    const maxFrequency = frequencies.length ? Math.max(...frequencies) : 0;
    const maxPercent = maxFrequency ? Math.min(100,axisMaximum(maxFrequency)) : 100;
    const rows = providers.map(id => {
      const row = report.metrics[id], source = report.sources[id];
      let histogram = null;
      if (distributions && row.count) {
        const bins = distributions.counts[id].map((value,index) => {
          const percent = value / row.count * 100;
          return {lowBytes:distributions.edgesBytes[index],highBytes:distributions.edgesBytes[index + 1],count:value,percent,
            x0Percent:position(distributions.edgesBytes[index]),x1Percent:position(distributions.edgesBytes[index + 1]),
            yPercent:percent / maxPercent * 100};
        });
        const points = [{xPercent:bins[0].x0Percent,yPercent:0}];
        for (const bin of bins) points.push({xPercent:bin.x0Percent,yPercent:bin.yPercent},{xPercent:bin.x1Percent,yPercent:bin.yPercent});
        points.push({xPercent:bins.at(-1).x1Percent,yPercent:0});
        histogram = {bins,points,maxPercent:Math.max(...bins.map(bin => bin.percent))};
      }
      return {id,name:names[id],count:row.count,countLabel:row.count.toLocaleString('en-US'),source,sourceLabel:source.label,
        median:row.median,p90:row.p90,total:row.total,medianLabel:formatBytes(row.median),p90Label:formatBytes(row.p90),totalLabel:formatBytes(row.total),
        medianXPercent:row.count && row.median > 0 ? position(row.median) : null,
        p90XPercent:row.count && row.p90 > 0 ? position(row.p90) : null,histogram};
    });
    const notes = [...base.notes];
    if (!distributions) notes.push('Measured size bins are unavailable. Only the reported median and 90th percentile are shown.');
    return {rows,axis:{minBytes,maxBytes,scale:'log10',ticks},
      yScale:{maxPercent,label:'Percent of records per size bin',ticks:[0,maxPercent / 2,maxPercent].map(percent => ({percent,yPercent:percent / maxPercent * 100}))},
      hasDistributions:!!distributions,notes,dateLabel:base.dateLabel,measuredAt:report.measuredAt,timeZone:report.timeZone,claudeFormats:base.claudeFormats};
  }

  window.NowSessionStorageModel = Object.freeze({parse,validate:input => parse(input) !== null,model,overview,formatBytes});
})();
