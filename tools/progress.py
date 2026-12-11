#!/usr/bin/env python3
"""tools/progress.py [--item ID STATUS NOTES]... [--decision TEXT]... [--log TEXT]... ; regenerates progress.dai"""
import json, sys, subprocess, os
S = os.path.dirname(os.path.abspath(__file__))
p = os.path.join(S, 'progress.json')
s = json.load(open(p))
a = sys.argv[1:]
i = 0
while i < len(a):
    if a[i] == '--item':
        for it in s['items']:
            if it['id'] == a[i+1]:
                it['status'] = a[i+2]
                if a[i+3]: it['notes'] = a[i+3]
        i += 4
    elif a[i] == '--decision':
        s['decisions'].append(a[i+1]); i += 2
    elif a[i] == '--log':
        s['log'].append(__import__('datetime').date.today().isoformat() + ': ' + a[i+1]); i += 2
    else:
        raise SystemExit('bad arg ' + a[i])
s['updated'] = __import__('datetime').date.today().isoformat()
json.dump(s, open(p, 'w'), indent=1)
subprocess.run(['python3', os.path.join(S, 'progress_gen.py'), p, os.path.join(S, '..', 'progress.dai')], check=True)
