import sys,glob,os; from PIL import Image,ImageChops; O=os.environ.get('OUT','pl')
for n in sys.argv[1].split(','):
    e=Image.open(f'{O}/end-{n}.png').convert('RGB'); w,h=e.size; r=[]
    for f in sorted(glob.glob(f'{O}/{n}-.*.png')) or sorted(glob.glob(f'{O}/{n}-*.png')):
        i=Image.open(f).convert('RGB'); 
        for name,b in dict(top=(0,0,w,36),bottom=(0,h-24,w,h),rail=(0,36,40,h-24)).items():
            d=ImageChops.difference(i.crop(b),e.crop(b)).convert('L').point(lambda v:255 if v>40 else 0); k=sum(1 for v in d.getdata() if v)
            if k>12: r.append(f'{name} {f.rsplit("-",1)[1][:-4]}: {k}px {d.getbbox()}')
    print('frame pixels',n,'same' if not r else r[:6])
