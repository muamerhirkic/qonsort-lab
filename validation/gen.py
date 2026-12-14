import json, random, math
random.seed(7)
L=json.load(open('lipset.json'))
sets=[{'name':'lipset','X':L['X']}]
def sim(seed,n,grid):
    r=random.Random(seed); vals=[]
    for i,c in enumerate(grid): vals+= [i-(len(grid)-1)//2]*c
    N=len(vals); vps=[[r.gauss(0,1) for _ in range(N)] for _ in range(4)]; X=[]
    for p in range(n):
        vp=vps[p%4]; sg=-1 if p%6==3 else 1; lat=[sg*0.75*x+0.65*r.gauss(0,1) for x in vp]
        order=sorted(range(N),key=lambda i:-lat[i]); sc=[0]*N
        for k,i in enumerate(order): sc[i]=sorted(vals,reverse=True)[k]
        X.append(sc)
    return X
specs=[(11,12,[2,3,4,3,2]),(12,18,[1,2,3,4,5,4,3,2,1]),(13,24,[2,3,4,5,6,5,4,3,2]),(14,30,[1,2,3,4,5,6,7,6,5,4,3,2,1]),(15,40,[2,2,3,4,5,6,5,4,3,2,2]),(16,15,[1,2,3,3,4,3,3,2,1]),(17,22,[3,4,5,6,7,6,5,4,3]),(18,35,[2,3,3,4,4,5,4,4,3,3,2])]
for s,n,g in specs: sets.append({'name':f'sim{s}_n{n}_N{sum(g)}','X':sim(s,n,g)})
json.dump(sets,open('sets.json','w')); print(len(sets),'datasets')

# five studies with FREE distribution (sorts do not follow the grid) for qmethod(forced = FALSE)
random.seed(7); free=[]
for si,(N,R,n) in enumerate([(25,4,15),(33,4,22),(40,5,30),(20,3,12),(49,6,35)]):
    vps=[[random.gauss(0,1) for _ in range(N)] for _ in range(3)]; X=[]
    for i in range(n):
        vp=vps[i%3]; lat=[0.8*x+0.6*random.gauss(0,1) for x in vp]
        X.append([max(-R,min(R,round(v*R/2.2))) for v in lat])
    w=[math.exp(-(k*k)/(2*((R+1)/2)**2)) for k in range(-R,R+1)]; g=[max(1,round(N*x/sum(w))) for x in w]
    while sum(g)>N: g[g.index(max(g))]-=1
    while sum(g)<N: g[R]+=1
    free.append({'name':f'free{si}','X':X,'dist':sorted([c-R for c in range(2*R+1) for _ in range(g[c])])})
json.dump(free,open('sets_free.json','w')); print(len(free),'free-distribution datasets')
