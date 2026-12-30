#!/usr/bin/env python3
# many.py <sites dir> <out dir> <steps.json: {case: steps}> [size] > many.json
import json,sys
sites,out,steps=sys.argv[1:4]; size=sys.argv[4] if len(sys.argv)>4 else '800x600'
print(json.dumps([{"name":n,"project":sites+'/'+n,"size":size,"steps":s,"out":out+'/'+n,"timeout":90} for n,s in json.load(open(steps)).items()]))
