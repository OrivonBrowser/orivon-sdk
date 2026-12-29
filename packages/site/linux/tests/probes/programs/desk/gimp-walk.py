# gimp-walk.py > steps.json: the menus of GIMP by keyboard, then dialogs by its command search (start it with a picture).
import json
steps = [{'type': 'sleep', 'ms': 10000}] * 8 + [{'type': 'click', 'x': 746, 'y': 74}, {'type': 'sleep', 'ms': 6000}, {'type': 'key', 'key': 'F10'}, {'type': 'sleep', 'ms': 1500}]
for i, menu in enumerate('File Edit Select View Image Layer Colors Tools Filters Windows Help'.split()):
    steps += [{'type': 'shot', 'name': f'menu-{i:02}-{menu}'}, {'type': 'key', 'key': 'ArrowRight'}, {'type': 'sleep', 'ms': 1200}]
steps += [{'type': 'key', 'key': 'Escape'}, {'type': 'sleep', 'ms': 1500}]
acts = ['New...', 'Scale Image', 'Canvas Size', 'Image Properties', 'Levels', 'Curves', 'Hue-Saturation', 'Brightness-Contrast', 'Threshold', 'Posterize', 'Sharpen (Unsharp Mask)', 'Pixelize', 'RGB Noise', 'Drop Shadow', 'Gradient Map', 'Preferences', 'Keyboard Shortcuts', 'About', 'Add Layer Mask', 'Palettes', 'Fonts', 'Semi-Flatten', 'Plasma', 'Mosaic']
for i, name in enumerate(acts):
    steps += [{'type': 'key', 'key': '/'}, {'type': 'sleep', 'ms': 2500}, {'type': 'type', 'text': name}, {'type': 'sleep', 'ms': 2500}, {'type': 'key', 'key': 'ArrowDown'}, {'type': 'key', 'key': 'Enter'}, {'type': 'sleep', 'ms': 6000},
              {'type': 'shot', 'name': f'act-{i:02}'}, {'type': 'key', 'key': 'Escape'}, {'type': 'sleep', 'ms': 2000}]
steps += [{'type': 'shot', 'name': 'end'}]
print(json.dumps(steps))
