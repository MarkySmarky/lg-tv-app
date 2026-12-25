# The room and the programmes in the README's pictures

`npm run screenshots` puts the app's real screens on the TV in these pictures, so a change in the app needs only that command.
Come here to change the room, or what plays on the TV.

```sh
python3.13 -m venv /tmp/blender && /tmp/blender/bin/pip install bpy pillow numpy   # Blender as a Python module, about 1 GB
cd scripts/screenshots/blender
/tmp/blender/bin/python room.py sofa --width 480 --samples 8   # a quick look at one view
/tmp/blender/bin/python room.py                                # all five views, in full
/tmp/blender/bin/python programmes.py                          # balloons, sailing and concert
```

They write to [`../room/`](../room), a few minutes a picture without a graphics card. Commit what they wrote with your change.

- `room.py`: the living room, in five views. Each is two pictures: the TV off, and nothing but the TV's light.
  [`room.mjs`](../room.mjs) adds them up in the colours of the screen that is on.
- `programmes.py`: what plays. Everything is invented and modelled here: no photos, no real broadcast.
- `kit.py`: the materials, shapes, light and camera both use.
