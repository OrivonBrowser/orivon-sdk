# run-ex.py <name...>: each program of $OUT in one browser (opened by ../run-one.sh), a picture
# after eight seconds, its console in output.txt under $OUT/run/<name>.
import json,sys,subprocess,os
T=os.environ['OUT'].rstrip('/')+'/'
json.dump([{"type":"sleep","ms":8000},{"type":"shot","name":"s"}],open(T+'ex.json','w'))
runs=[{"program":T+"%s.wasm"%n,"args":[],"size":"800x600","script":T+"ex.json","out":T+"run/"+n} for n in sys.argv[1:]]
json.dump(runs,open(T+'many-ex.json','w'))
r=subprocess.run(['bash',os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','run-one.sh'),'--many',T+'many-ex.json'],env={**os.environ,'OTIME':'1500'},capture_output=True,text=True)
open(T+'run-ex.log','a').write(r.stdout)
for n in sys.argv[1:]:
    try:
        j=json.load(open(T+'run/%s/result.json'%n)); out=open(T+'run/%s/output.txt'%n,errors='replace').read()
    except Exception as e:
        print(n,'NO RESULT');continue
    bad=[l for l in out.splitlines() if any(k in l for k in ('Error','error','rror:','abort','SIG','not ','Cannot','failed','crash','orivon'))]
    print(n,'exit',j['exit'],'err',j['error'],'win',j['firstWindowMs'],'|',' // '.join(bad[:3])[:300])
