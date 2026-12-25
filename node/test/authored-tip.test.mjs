// kits/authored-tip.js: the tip on an authored label, by whom and when.

import test from 'node:test';
import assert from 'node:assert/strict';
import { loadKit } from './bootstrap.mjs';

const { AuthoredTip } = loadKit('authored-tip');

test('a time is shown in UTC whatever offset it was written with', () => {
  const { when } = AuthoredTip;
  assert.equal(when('2026-12-13T18:20:41Z'), '2026-12-13 18:20Z');
  assert.equal(when('2026-12-13T18:20:41.123-08:00'), '2026-12-14 02:20Z');
  assert.equal(when('2026-12-13T18:20'), '2026-12-13 18:20Z', 'no offset is read as UTC');
  assert.equal(when('2026-12-13'), '2026-12-13', 'a day has no time to show');
  assert.equal(when('2026-12-13T99:99Z'), '2026-12-13T99:99Z', 'what does not parse is shown as it is');
  assert.equal(when(''), '');
});

test('the tip names the kind, the author, the source and the time', () => {
  assert.deepEqual({ ...AuthoredTip.tip('topic', { author: 'the Gemini daemon', what: 'name', source: 'topics.json', at: '2026-12-13T18:20:41Z', verb: 'summarized' }) },
    { lead: 'Topic', icon: 'ph ph-hash', text: 'Name written by the Gemini daemon · from topics.json · summarized 2026-12-13 18:20Z' });
  assert.equal(AuthoredTip.tip('session').text, 'Author not recorded');
});
