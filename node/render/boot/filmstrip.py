# filmstrip: one tile per visually distinct frame (dedupe by downscaled diff), labeled with ms
import json,sys,os
from PIL import Image, ImageDraw, ImageChops, ImageStat
run=sys.argv[1]; out=sys.argv[2]; maxtiles=int(sys.argv[3]) if len(sys.argv)>3 else 16
d=json.load(open(os.path.join(run,'run.json')))
fr=d['frames']; picked=[]; prev=None
for f in fr:
    im=Image.open(os.path.join(run,'frames',f['name'])).convert('RGB')
    small=im.resize((64,int(64*im.height/im.width)))
    if prev is None or sum(ImageStat.Stat(ImageChops.difference(small,prev)).mean)>float(os.environ.get("THR","1.5")):
        picked.append((f['t'],im)); prev=small
if not picked: sys.exit(f'{run}: no frames, so no sheet')
if len(picked)>maxtiles:
    step=len(picked)/maxtiles; picked=[picked[int(i*step)] for i in range(maxtiles-1)]+[picked[-1]]
W=360 if picked[0][1].width>600 else 200
tiles=[(t,im.resize((W,int(W*im.height/im.width)))) for t,im in picked]
H=tiles[0][1].height; cols=min(len(tiles), 4 if W>300 else 6); rows=(len(tiles)+cols-1)//cols
sheet=Image.new('RGB',(cols*(W+8)+8, rows*(H+30)+8),'white'); dr=ImageDraw.Draw(sheet)
for i,(t,im) in enumerate(tiles):
    x=8+(i%cols)*(W+8); y=8+(i//cols)*(H+30)
    dr.text((x,y),f"{t/1000:.2f} s",fill='black'); sheet.paste(im,(x,y+18)); dr.rectangle([x-1,y+17,x+W,y+18+H],outline='#999')
sheet.save(out); print(out,len(tiles),'tiles of',len(fr))
