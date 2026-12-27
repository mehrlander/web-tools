// python/pip-steps.py: cards to a video. Pillow is stood in for, a letter as wide
// as half its size, so the test needs neither it nor ffmpeg.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';
import { put, scratch } from './scratch-git.mjs';

const PIL = `
class Image:
    @staticmethod
    def new(*a): return Image()
    def save(self, f, format=None): f.write(b'x' * 200000)
class ImageDraw:
    @staticmethod
    def Draw(img): return ImageDraw()
    def textlength(self, t, font): return len(t) * font / 2
    def text(self, *a, **k): pass
    def rectangle(self, *a, **k): pass
class ImageFont:
    @staticmethod
    def truetype(path, size): return size
`;
function make(lines, ffmpeg) {
  const dir = put(scratch('pip-'), { 'lib/PIL/__init__.py': PIL, 'lib/imageio_ffmpeg.py': `def get_ffmpeg_exe(): return ${JSON.stringify('FF')}\n`,
    'cards.json': { cards: [{ lines }] }, 'out.mp4': 'the last good one', 'ff': '#!/bin/sh\n' + ffmpeg + '\n' });
  chmodSync(path.join(dir, 'ff'), 0o755);
  put(dir, { 'lib/imageio_ffmpeg.py': `def get_ffmpeg_exe(): return ${JSON.stringify(path.join(dir, 'ff'))}\n`,
    'go.py': `import runpy, sys, pathlib\nsys.argv = sys.argv[1:]\npathlib.Path.exists = lambda p: True\nrunpy.run_path(sys.argv[0], run_name='__main__')\n` });
  const r = spawnSync('python3', [path.join(dir, 'go.py'), path.join(repoRoot, 'python/pip-steps.py'), path.join(dir, 'cards.json'), path.join(dir, 'out.mp4')],
    { encoding: 'utf8', env: { ...process.env, PYTHONPATH: path.join(dir, 'lib') } });
  return { ...r, out: readFileSync(path.join(dir, 'out.mp4'), 'utf8'), left: readdirSync(dir).filter(f => f.startsWith('.')) };
}

test('a line that fits at no size stops the run, naming the card and the line', () => {
  const r = make(['x'.repeat(200)], 'cat > /dev/null');
  assert.equal(r.status, 1);
  assert.match(r.stderr, /card 1: .*x{200}/);
});

test('when ffmpeg fails the last video stays, and the reason is said in words', () => {
  const r = make(['Tap it'], 'exit 3');
  assert.equal(r.status, 1);
  assert.match(r.stderr, /ffmpeg failed/);
  assert.doesNotMatch(r.stderr, /Traceback/);
  assert.equal(r.out, 'the last good one');
  assert.deepEqual(r.left, []);
  // The last argument is where ffmpeg writes.
  const good = make(['Tap it'], 'cat > /dev/null; for a; do :; done; echo new > "$a"');
  assert.equal(good.status, 0, good.stderr);
  assert.equal(good.out, 'new\n');
});
