# tab-steps.py <linux steps.json> <tab steps.json>: the judge's kiosk shell gives GIMP the whole output with no title bar; in a
# tab the window is maximized first (two clicks on its title, left of the welcome dialog), and everything is 30 pixels lower,
# under that title bar.
import json
import sys

steps = json.load(open(sys.argv[1]))
TITLE = 30
out = []
for step in steps:
    if 'y' in step:
        step = dict(step, y=step['y'] + TITLE)
    # The welcome dialog is centred in the output, not under the title.
    if step.get('type') == 'click' and step['x'] == 778:
        step = dict(step, x=748, y=75)
    out.append(step)
    if step.get('type') == 'shot' and step['name'] == 'first':
        out += [{'type': 'click', 'x': 70, 'y': 57}, {'type': 'click', 'x': 70, 'y': 57}, {'type': 'sleep', 'ms': 8000}]
with open(sys.argv[2], 'w') as f:
    json.dump(out, f, indent=1)
