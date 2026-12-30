# Per-view readings from a capture.mjs VIEWS run: for each <pass>/views/<key>/run.json,
# the time to first visible change and to visually complete (both from the
# navigation), when the network went quiet, the request counts, duplicate reads
# (the same method and URL more than once in the view), and the longest serial
# chain: a request is taken to wait on the latest one that ended within GAP ms
# before it started, so the chain is a heuristic reading of the waterfall, not a
# dependency the code declares.
# usage: python3 node/render/boot/views.py <capture dir>/<pass> [--json out.json]
import json, sys, os, re, collections
from PIL import Image, ImageChops, ImageStat

GAP = 60

def frames(run, d):
    fr = [f for f in d['frames'] if os.path.exists(os.path.join(run, 'frames', f['name']))]
    ims = [Image.open(os.path.join(run, 'frames', f['name'])).convert('L').resize((96, 160)) for f in fr]
    return fr, ims

def diff(a, b): return ImageStat.Stat(ImageChops.difference(a, b)).mean[0]

def chain(R):
    R = sorted([r for r in R if 'end' in r], key=lambda r: r['start'])
    depth, prev = {}, {}
    for i, b in enumerate(R):
        best = None
        for j in range(i):
            a = R[j]
            if a['end'] <= b['start'] and b['start'] - a['end'] < GAP and (best is None or depth[j] > depth[best]): best = j
        depth[i] = 1 + (depth[best] if best is not None else 0); prev[i] = best
    if not R: return 0, []
    i = max(depth, key=lambda k: (depth[k], R[k]['end']))
    path = []
    while i is not None: path.append(R[i]); i = prev[i]
    return depth[max(depth, key=depth.get)], [short(r['url']) for r in reversed(path)]

def short(u):
    u = re.sub(r'^https://api\.github\.com/repos/mehrlander/', 'api:', u)
    u = re.sub(r'^https://mehrlander\.github\.io/', 'pages:', u)
    return re.sub(r'[0-9a-f]{40}', '<sha>', u)[:110]

def view(run):
    d = json.load(open(os.path.join(run, 'run.json')))
    R = d['reqs']
    fr, ims = frames(run, d)
    first = vc = None
    if ims:
        first = next((f['t'] for f, im in zip(fr, ims) if diff(im, ims[0]) > 1.0), None)
        last = fr[0]['t']
        for f, im in zip(fr, ims):
            if diff(im, ims[-1]) > 1.0: last = f['t']
        after = [f['t'] for f in fr if f['t'] > last]
        vc = after[0] if after else last
    keys = collections.Counter((r.get('method', 'GET'), r['url']) for r in R)
    dups, again = collections.Counter(), 0
    for (_, u), n in keys.items():
        # Different files can share one shortened address, so theirs are added up.
        if n > 1: dups[short(u)] += n; again += n - 1
    depth, path = chain(R)
    gh = [r for r in R if r['url'].startswith('https://api.github.com/')]
    return dict(view=d.get('view'), first_change=first, visually_complete=vc, settled=d['settled'],
                requests=len(R), gh=len(gh), net_MB=round(sum((r.get('bytes') or 0) for r in R) / 1e6, 2),
                decoded_MB=round(sum((r.get('size') or 0) for r in R) / 1e6, 2),
                revalidations=sum(1 for r in R if r.get('how') == '304'), from_cache=sum(1 for r in R if r.get('how') == 'cache'),
                dup_reads=again, dups=dict(dups), chain_depth=depth, chain=path,
                errors=sum(1 for l in d['logs'] if l[1] == 'pageerror'), capped=d.get('capped', d['settled'] >= 39000))

if __name__ == '__main__':
    root = sys.argv[1]
    out = [view(os.path.join(root, 'views', k)) for k in sorted(os.listdir(os.path.join(root, 'views'))) if os.path.exists(os.path.join(root, 'views', k, 'run.json'))]
    out.sort(key=lambda v: -(v['visually_complete'] or 0))
    for v in out:
        print(f"{v['view']:<12} vc {v['visually_complete'] or 0:>6} settled {v['settled']:>6} req {v['requests']:>4} gh {v['gh']:>4} MB {v['net_MB']:>6} dup {v['dup_reads']:>3} depth {v['chain_depth']:>2}{' CAPPED' if v['capped'] else ''}")
    if '--json' in sys.argv: json.dump(out, open(sys.argv[sys.argv.index('--json') + 1], 'w'), indent=1)
