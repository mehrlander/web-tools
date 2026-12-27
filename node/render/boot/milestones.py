# Milestones from a run's frames: first non-blank frame, visually complete
# (last frame differing from the final frame), and the request totals.
import json, sys, os
from PIL import Image, ImageChops, ImageStat

def load(run, f):
    return Image.open(os.path.join(run, 'frames', f['name'])).convert('L').resize((96, 160))

def diff(a, b):
    return ImageStat.Stat(ImageChops.difference(a, b)).mean[0]

def milestones(run):
    d = json.load(open(os.path.join(run, 'run.json')))
    fr = [f for f in d['frames'] if os.path.exists(os.path.join(run, 'frames', f['name']))]
    ims = [load(run, f) for f in fr]
    if not ims: return None
    first = next((f['t'] for f, im in zip(fr, ims) if ImageStat.Stat(im).stddev[0] > 8), None)
    final = ims[-1]
    vc = fr[0]['t']
    for f, im in zip(fr, ims):
        if diff(im, final) > 1.0: vc = f['t']
    # the frame after the last differing one is the first complete one
    after = [f['t'] for f in fr if f['t'] > vc]
    vc = after[0] if after else vc
    R = d['reqs']
    gh = [r for r in R if r['url'].startswith('https://api.github.com/')]
    return dict(first_paint=first, visually_complete=vc, settled=d['settled'], requests=len(R),
                gh_requests=len(gh), net_MB=round(sum((r.get('bytes') or 0) for r in R) / 1e6, 2),
                revalidations=sum(1 for r in R if r.get('how') == '304'))

if __name__ == '__main__':
    for run in sys.argv[1:]:
        m = milestones(run)
        print(run, json.dumps(m) if m else 'no frames')
