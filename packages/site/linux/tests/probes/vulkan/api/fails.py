# fails.py <output of deqp-vk>: each reason a case failed for, how often, and the first case of it.
import re, sys, collections
name=None; out=collections.Counter(); ex={}
for l in open(sys.argv[1],errors='replace'):
    m=re.match(r"Test case '(\S+)'\.\.",l)
    if m: name=m.group(1); continue
    m=re.match(r"\s+(Fail|InternalError|ResourceError|QualityWarning|Crash) \((.*)\)",l)
    if m and name:
        k=(m.group(1),m.group(2)[:110]); out[k]+=1; ex.setdefault(k,name)
for k,v in out.most_common(12): print(v,k,ex[k])
