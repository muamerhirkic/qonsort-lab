import json, numpy as np, sys
R=json.load(open('r_man.json')); J=json.load(open('js_man.json'))
SIG={'':0,'*':1,'**':2,'***':3,'6*':4}
tot={}; fails=[]
def add(k,ok): tot.setdefault(k,[0,0]); tot[k][0]+=1; tot[k][1]+= (0 if ok else 1)
for r,j in zip(R,J):
    tag=f"{r['set']} k={r['k']} {r['ext']} {r['mode']}"
    Lr=np.array(r['loa'],float); Lj=np.array(j['L'],float)
    d=np.abs(Lr-Lj).max(); add('loadings',d<1e-6)
    if d>=1e-6: fails.append((tag,'loadings',round(float(d),6))); continue
    Fr=np.array(r['flag'],bool); Fj=np.array(j['flags'],bool); okf=(Fr==Fj).all(); add('flags',okf)
    if not okf: fails.append((tag,'flags')); continue
    Z=np.array([[np.nan if v in ('NA',None) else v for v in row] for row in r['zsc']],float); S=np.array([[np.nan if v in ('NA',None) else v for v in row] for row in r['fsc']],float)
    for a in j['A']:
        zj=np.array(a['z']); zr=Z[:,a['j']]; add('z-scores',np.abs(zj-zr).max()<1e-9)
        if np.abs(zj-zr).max()>=1e-9: fails.append((tag,'z',a['j']))
        ok=(np.array(a['arr'])==S[:,a['j']]).all(); add('factor scores',ok)
        if not ok: fails.append((tag,'arr',a['j'],int((np.array(a['arr'])!=S[:,a['j']]).sum())))
    if r['sig'] and len(j['A'])>=2 and len(j['A'])==r['k'] or (r['sig'] and len(j['A'])>=2):
        sig=np.array(r['sig']); 
        if sig.ndim==1: sig=sig[:,None]
        lev=np.array(j['lev'])
        if lev.shape==sig.shape:
            m=np.vectorize(lambda s:SIG[s])(sig); ok=(m==lev).all(); add('distinguishing levels',ok)
            if not ok: fails.append((tag,'qdc',int((m!=lev).sum())))
            cons_r=np.array([x=='Consensus' for x in r['dist']]); cons_j=np.array([x=='consensus' for x in j['label']]); add('consensus',(cons_r==cons_j).all())
        else: fails.append((tag,'qdc shape',lev.shape,sig.shape))
print('runs compared:',len(R))
for k,(n,f) in tot.items(): print(f'{k:24s} {n-f}/{n} identical')
print('fails',fails[:15])
sys.exit(1 if fails else 0)
