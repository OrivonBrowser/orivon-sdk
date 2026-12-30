import json,re,sys
lin={}
for line in open('native/meson-logs/testlog.json'):
    t=json.loads(line)
    m=re.search(r' / compare (\w+) (\S+)(?: (\S+))?$',t['name'])
    if m: lin[(m[1],m[2],m[3] or 'plain')]=t['result']
r=sys.argv[1]; ours=[]; same=[]; rows={}
for line in open(f'cmp/results-{r}.txt'):
    w=line.split(); name=w[1].removesuffix('.node'); v=w[2]; ok=w[3]=='ok'
    rows[(name,v)]=ok
    l=lin.get((r,name,v))
    if not ok: (ours if l=='OK' else same).append((name,v,l))
print(r,'ran',len(rows),'ok',sum(rows.values()),'fail here only',len(ours),'fail also/no Linux',len(same))
import collections
print(dict(collections.Counter(x[0] for x in ours))); print(dict(collections.Counter((x[0],x[2]) for x in same)))
