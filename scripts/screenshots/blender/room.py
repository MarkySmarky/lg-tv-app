"""Renders the living room of the README's pictures: python room.py [view …] [--width N] [--samples N]

Each view becomes two pictures in ../room/, with the TV off (<view>-base.webp) and with nothing but a white TV for
light (<view>-glow.webp), and says in rooms.json where the TV stands in them. ../room.mjs then puts the app on the TV.
"""

import argparse
import json
import math
import random

import bpy
from bpy_extras.object_utils import world_to_camera_view
from mathutils import Vector

from kit import OUT, box, bumpy, camera, connect, cushion_points, emitter, empty_scene, grid, lamp, lathe, link, mat, mesh
from kit import node, principled, ramp, render, save, shader, tube, world

BRIGHTEST = 4  # light saved as 255: room.mjs reads it back

# The TV wall is y = 0 and the room is in front of it, at y < 0. Metres.
TV_WIDTH, TV_HEIGHT, TV_FRONT, TV_CENTRE = 1.85, 1.85 * 9 / 16, -0.1008, 1.35
SIDEBOARD_TOP, TABLE_TOP = 0.61, 0.368

# Where the camera stands, what it looks at, its lens and f-number; and how bright the TV and the photo are (room.mjs).
VIEWS = {
    "hero": dict(width=1600, camera=((0.75, -4.1, 1.22), (-0.72, 0, 1.2), 36, 3.2), power=1.5, exposure=1.2),
    "evening": dict(width=1600, camera=((0.3, -5.3, 1.38), (0, 0, 0.95), 40, 3.2), power=1.5, exposure=1.15),
    "sofa": dict(width=800, camera=((0.86, -2.98, 1.24), (0.14, 0, 1.10), 33, 6.3), power=1.6, exposure=1.5),
    "side": dict(width=800, camera=((-1.2, -3.35, 1.42), (0, 0, 1.17), 41, 3.2), power=1.5, exposure=1.3),
    "morning": dict(width=800, camera=((0.72, -3.5, 1.28), (-0.12, 0, 1.20), 38, 4), power=0.6, exposure=1),
    "night": dict(width=800, camera=((-0.5, -3.3, 1.02), (0.04, 0, 1.18), 38, 4), power=22, exposure=1.4),
}


def wood(name, dark, light, grain, rough, varied):
    """Wood with its grain along the axis with the smallest number, each piece a little lighter or darker than the next."""
    m = mat(name, rough=rough)
    tree = m.node_tree
    piece = node(tree, "ObjectInfo").outputs["Random"]
    shift = node(tree, "VectorMath", {0: (13, 7, 29), "Scale": piece}, operation="SCALE")
    place = node(tree, "TexCoord").outputs["Object"]
    along = node(tree, "Mapping", {"Vector": place, "Location": shift.outputs[0], "Scale": grain})
    fibres = node(tree, "TexNoise", {"Vector": along.outputs[0], "Scale": 1, "Detail": 10, "Roughness": 0.62, "Distortion": 0.7})
    middle = tuple((a + b) / 2 for a, b in zip(dark, light))
    colour = ramp(tree, [(0.32, dark), (0.5, middle), (0.68, light)], by=fibres.outputs[0])
    shade = node(tree, "MapRange", {0: piece, "To Min": 1 - varied, "To Max": 1 + varied})
    tinted = node(tree, "HueSaturation", {"Value": shade.outputs[0], "Color": colour})
    bump = node(tree, "Bump", {"Strength": 0.25, "Distance": 0.001, "Height": fibres.outputs[0]})
    connect(tree, principled(m).inputs["Base Color"], tinted.outputs[0])
    connect(tree, principled(m).inputs["Normal"], bump.outputs[0])
    return m


def cloth_that_lets_light_through(name, front, through, share, see_through=0):
    def build(tree):
        sides = node(tree, "MixShader", {0: share, 1: node(tree, "BsdfDiffuse", {0: front}).outputs[0]})
        connect(tree, sides.inputs[2], node(tree, "BsdfTranslucent", {0: through}).outputs[0])
        if not see_through:
            return sides.outputs[0]
        holes = node(tree, "BsdfTransparent").outputs[0]
        return node(tree, "MixShader", {0: see_through, 1: sides.outputs[0], 2: holes}).outputs[0]

    return shader(name, build)


def shell(view):
    """The walls, the oak floor, the slatted panel behind the TV, and the window on the left."""
    white = (0.78, 0.75, 0.70) if view == "morning" else (0.52, 0.47, 0.42)
    plaster = bumpy(mat("plaster", white, 0.85), 60, 0.12, 0.003)
    box("wall", (9, 0.1, 3), (0, 0.05, 1.45), plaster)
    box("right wall", (0.1, 7, 3), (3.35, -3.4, 1.45), plaster)
    box("back wall", (9, 0.1, 3), (0, -6.9, 1.45), plaster)
    box("ceiling", (9, 8, 0.1), (0, -3.5, 2.75), mat("ceiling", (0.8, 0.78, 0.74), 0.9))

    oak = wood("oak", (0.16, 0.085, 0.04), (0.36, 0.215, 0.115), grain=(26, 1.5, 26), rough=0.38, varied=0.16)
    for i in range(60):
        start = random.random() * 1.8
        for k in range(5):
            box("plank", (0.148, 1.797, 0.02), (-4.4 + i * 0.15, -7.4 + start + k * 1.8, -0.01), oak, 0.0012, 1)

    walnut = wood("walnut", (0.045, 0.022, 0.011), (0.17, 0.088, 0.045), grain=(38, 38, 1.4), rough=0.45, varied=0.2)
    box("felt", (3.3, 0.012, 2.7), (0, -0.008, 1.35), mat("felt", (0.012, 0.011, 0.011), 0.95))
    slat = box("slat", (0.029, 0.022, 2.7), (-1.629, -0.025, 1.35), walnut, 0.002, 2)
    for i in range(1, 78):
        link("slat", slat.data, at=(-1.629 + i * 0.042, -0.025, 1.35))

    x = -3.1
    box("window left", (0.12, 0.8, 2.75), (x, 0, 1.37), plaster)
    box("window right", (0.12, 3.4, 2.75), (x, -5.4, 1.37), plaster)
    box("window top", (0.12, 3.4, 0.3), (x, -2.1, 2.6), plaster)
    box("window sill", (0.12, 3.4, 0.25), (x, -2.1, 0.12), plaster)
    frame = mat("frame", (0.03, 0.03, 0.032), 0.4)
    for y in (-0.45, -1.55, -2.62, -3.68):
        box("frame", (0.05, 0.05, 2.25), (x, y, 1.35), frame, 0.004)
    for z in (0.27, 2.43):
        box("frame", (0.05, 3.3, 0.05), (x, -2.07, z), frame, 0.004)
    linen = bumpy(mat("linen", (0.42, 0.37, 0.31), 0.95, Sheen_Weight=0.3), 300, 0.4)
    sheer = cloth_that_lets_light_through("sheer", (0.8, 0.77, 0.72), (0.85, 0.82, 0.78), 0.6, see_through=0.35)
    curtain(-0.12, -0.72, linen, 0.045, 5)
    curtain(-3.5, -4.1, linen, 0.045, 5)
    if view == "morning":  # drawn back a little: the sun reaches the wall beside the TV
        curtain(-1.62, -3.5, sheer, 0.03, 10)
    else:
        curtain(-0.7, -3.5, sheer, 0.03, 14)


def curtain(start, end, material, depth, waves):
    def point(j, i):
        t, z = i / 220, (0.015, 1.3, 2.62)[j]
        fold = depth * math.sin(t * waves * 6.28) + depth * 0.4 * math.sin(t * waves * 2.3 * 6.28 + 1)
        return -2.93 + fold * (1.15 - 0.25 * z / 2.62), start + (end - start) * t, z

    mesh("curtain", *grid(2, 220, point), material)


def tv():
    """The TV; returns its screen."""
    bezel = mat("bezel", (0.006, 0.006, 0.007), 0.32)
    box("tv", (TV_WIDTH + 0.014, 0.028, TV_HEIGHT + 0.018), (0, TV_FRONT + 0.0153, TV_CENTRE - 0.002), bezel, 0.004)
    box("tv back", (TV_WIDTH * 0.6, 0.06, TV_HEIGHT * 0.55), (0, TV_FRONT + 0.0558, TV_CENTRE - 0.1), bezel, 0.01)
    off = mat("screen off", (0.004, 0.004, 0.005), 0.12)
    return mesh("screen", [(x, 0, z) for x, z in reversed(tv_corners())], [(0, 1, 2, 3)], off, (0, TV_FRONT, TV_CENTRE), False)


def tv_corners():
    """Top left, top right, bottom right, bottom left."""
    w, h = TV_WIDTH / 2, TV_HEIGHT / 2
    return [(-w, h), (w, h), (w, -h), (-w, -h)]


def sideboard(view):
    """The sideboard with a light under it, and what stands on it."""
    walnut = wood("sideboard", (0.05, 0.025, 0.013), (0.2, 0.105, 0.055), grain=(1.3, 34, 34), rough=0.36, varied=0.03)
    box("case", (2.7, 0.42, 0.34), (0, -0.26, 0.44), walnut, 0.004)
    for i in range(4):
        box("door", (0.667, 0.018, 0.30), (-1.0125 + i * 0.675, -0.478, 0.44), walnut, 0.003)
    under = dict(shape="RECTANGLE", size=2.43, size_y=0.02)
    lamp("AREA", (0, -0.2, 0.26), 2 if view == "morning" else 9, (1, 0.55, 0.24), **under)
    fabric = bumpy(mat("speaker", (0.018, 0.018, 0.02), 0.8), 900, 0.5)
    box("soundbar", (1.0, 0.085, 0.062), (0, -0.3, SIDEBOARD_TOP + 0.034), fabric, 0.012)

    pale = bumpy(mat("pale ceramic", (0.62, 0.56, 0.48), 0.55), 25, 0.18, 0.004)
    dark = bumpy(mat("dark ceramic", (0.05, 0.045, 0.043), 0.5), 30, 0.2, 0.004)
    body = [(0, 0), (0.05, 0), (0.085, 0.05), (0.095, 0.11), (0.075, 0.18)]
    neck = [(0.035, 0.225), (0.03, 0.26), (0.038, 0.275), (0.03, 0.27), (0.024, 0.24)]
    lathe("vase", body + neck, (1.2, -0.26, SIDEBOARD_TOP), pale)
    pampas(1.2, -0.26, SIDEBOARD_TOP)
    small = [(0, 0), (0.045, 0), (0.06, 0.03), (0.062, 0.08), (0.045, 0.11), (0.04, 0.112), (0.036, 0.105)]
    lathe("small vase", small, (0.99, -0.3, SIDEBOARD_TOP), dark)
    bowl = [(0, 0), (0.04, 0), (0.09, 0.03), (0.12, 0.065), (0.115, 0.066), (0.085, 0.036), (0, 0.012)]
    lathe("bowl", bowl, (-0.9, -0.27, SIDEBOARD_TOP), dark)
    x = -1.22
    for color, height, width in [
        ((0.42, 0.12, 0.07), 0.24, 0.03),
        ((0.75, 0.7, 0.62), 0.21, 0.022),
        ((0.08, 0.12, 0.15), 0.26, 0.035),
        ((0.55, 0.36, 0.17), 0.2, 0.026),
        ((0.7, 0.66, 0.6), 0.23, 0.03),
    ]:
        box("book", (width, 0.17, height), (x + width / 2, -0.26, SIDEBOARD_TOP + height / 2), mat("book", color, 0.7), 0.002, 2)
        x += width + 0.001


def pampas(x, y, z):
    """Dried grass: stems, each with a plume of fine hairs."""
    stem, plume = mat("stem", (0.23, 0.15, 0.08), 0.8), mat("plume", (0.66, 0.5, 0.34), 0.95, Sheen_Weight=0.6)
    for _ in range(9):
        a, spread, height = random.uniform(0, 6.28), random.uniform(0.05, 0.2), random.uniform(0.42, 0.7)
        dx, dy = math.cos(a) * spread, math.sin(a) * spread * 0.5
        tip = Vector((x + dx, y + dy, z + height))
        tube("stem", [(x, y, z + 0.05), (x + dx * 0.35, y + dy * 0.35, z + height * 0.55), tip], 0.0022, stem)
        way = Vector((dx, dy, height * 0.6)).normalized()
        points = []
        for _ in range(260):
            t, b = random.random(), random.uniform(0, 6.28)
            root, r = tip + way * (t - 0.35) * 0.26, 0.045 * math.sin(math.pi * min(1, t * 0.9 + 0.1)) + 0.008
            side = Vector((-math.sin(b), math.cos(b), 0)) * 0.0012
            points += [root - side, root + side, root + Vector((math.cos(b) * r, math.sin(b) * r, random.uniform(0.02, 0.04)))]
        mesh("plume", points, [(i, i + 1, i + 2) for i in range(0, len(points), 3)], plume)


def leaf(length, width, droop):
    def point(j, i):
        t, s = j / 10, i / 2 - 1
        half = width / 2 * math.sin(math.pi * min(1, t**0.8)) ** 0.75 if 0 < t < 1 else 0.0005
        return s * half, t * length, -droop * length * t * t + abs(s) * (half * 0.25 + 0.012 * length * math.sin(t * 9 + s * 2))

    return grid(10, 4, point)


def plant(x, y, size, stems):
    """A rubber plant in a pot."""
    rnd = random.Random(5)
    clay = bumpy(mat("clay", (0.3, 0.27, 0.24), 0.8), 40, 0.3, 0.004)
    pot = [(0, 0), (0.15, 0), (0.19, 0.17), (0.2, 0.34), (0.185, 0.34), (0.17, 0.3), (0, 0.29)]
    lathe("pot", [(r * size, h * size) for r, h in pot], (x, y, 0), clay)
    bark, green = mat("bark", (0.23, 0.15, 0.08), 0.8), mat("leaf", (0.035, 0.095, 0.03), 0.38, Subsurface_Weight=0.1)
    leaves = []
    for scale, droop in ((1, 0.35), (0.85, 0.5), (1.1, 0.22)):
        o = mesh("leaf", *leaf(0.3 * size * scale, 0.15 * size * scale, droop), green)
        o.hide_render = True  # only its copies show
        leaves.append(o.data)
    for _ in range(stems):
        a, lean, height = rnd.uniform(0, 6.28), rnd.uniform(0.08, 0.34) * size, rnd.uniform(0.9, 1.55) * size
        root = Vector((x + math.cos(a) * 0.04, y + math.sin(a) * 0.04, 0.28 * size))
        tip = Vector((x + math.cos(a) * lean, y + math.sin(a) * lean, 0.3 * size + height))
        middle = root.lerp(tip, 0.5) + Vector((rnd.uniform(-0.03, 0.03), rnd.uniform(-0.03, 0.03), 0.05))
        tube("branch", [root, middle, tip], 0.008 * size, bark, 0.4)
        count = int(9 * size + 4)
        for k in range(count):
            t = 0.28 + 0.72 * k / (count - 1)
            at = root.lerp(middle, t * 2) if t < 0.5 else middle.lerp(tip, t * 2 - 1)
            turn = (rnd.uniform(0.15, 0.95), rnd.uniform(-0.3, 0.3), k * 2.4 + rnd.uniform(-0.4, 0.4))
            link("leaf", rnd.choice(leaves), at=at, turn=turn).scale = (rnd.uniform(0.75, 1.1),) * 3


def floor_lamp(x, y, power):
    brass = mat("brass", (0.55, 0.36, 0.16), 0.28, 1)
    lathe("lamp base", [(0, 0), (0.14, 0), (0.14, 0.012), (0.012, 0.02), (0.011, 0.022)], (x, y, 0), brass)
    lathe("lamp pole", [(0.009, 0), (0.009, 1.42)], (x, y, 0.02), brass, 16)
    shade = cloth_that_lets_light_through("shade", (0.8, 0.7, 0.56), (0.85, 0.66, 0.44), 0.55)
    lathe("lamp shade", [(0.2, 0), (0.15, 0.27)], (x, y, 1.36), shade, 96)
    if power:
        lamp("POINT", (x, y, 1.47), power, (1, 0.62, 0.32), shadow_soft_size=0.035)


def rug_and_table():
    wool = bumpy(mat("wool", (0.46, 0.40, 0.33), 1, Sheen_Weight=0.5), 160, 0.9, 0.012)
    rug = box("rug", (3.4, 2.3, 0.018), (0, -2.35, 0.012), wool, 0.006)
    rug.modifiers.new("pile", "PARTICLE_SYSTEM")
    pile = rug.particle_systems[0].settings
    settings = dict(type="HAIR", count=90000, hair_length=0.022, hair_step=3, root_radius=0.5, tip_radius=0.2)
    settings.update(radius_scale=0.004, brownian_factor=0.012, length_random=0.5)
    for key, value in settings.items():
        setattr(pile, key, value)
    walnut = wood("table", (0.055, 0.028, 0.014), (0.22, 0.115, 0.06), grain=(1.5, 30, 30), rough=0.3, varied=0.02)
    top = [(0, 0), (0.46, 0), (0.475, 0.008), (0.48, 0.02), (0.475, 0.032), (0.46, 0.038), (0, 0.038)]
    lathe("table", top, (0.25, -2.2, 0.33), walnut, 128)
    for i in range(3):
        dx, dy = math.cos(i * 2.094 + 0.5), math.sin(i * 2.094 + 0.5)
        leg = [(0.25 + dx * 0.3, -2.2 + dy * 0.3, 0.335), (0.25 + dx * 0.4, -2.2 + dy * 0.4, 0.02)]
        tube("table leg", leg, 0.016, walnut, 0.7)

    pale = bumpy(mat("mug", (0.62, 0.56, 0.48), 0.55), 25, 0.18, 0.004)
    mug = [(0, 0), (0.034, 0), (0.04, 0.006), (0.041, 0.085), (0.0385, 0.087), (0.037, 0.083), (0.036, 0.01), (0, 0.008)]
    lathe("mug", mug, (0.05, -2.02, TABLE_TOP), pale)
    lathe("tea", [(0, 0.07), (0.037, 0.07)], (0.05, -2.02, TABLE_TOP), mat("tea", (0.1, 0.035, 0.01), 0.08))
    cream, brown = mat("cream cover", (0.72, 0.68, 0.62), 0.5), mat("brown cover", (0.2, 0.09, 0.05), 0.45)
    box("book", (0.21, 0.28, 0.012), (0.42, -2.1, TABLE_TOP + 0.006), cream, 0.002, 2, (0, 0, 0.3))
    box("book", (0.19, 0.26, 0.018), (0.43, -2.1, TABLE_TOP + 0.021), brown, 0.002, 2, (0, 0, 0.42))


def remote(at, turn):
    """The remote the app is made for: arrows around OK, the colour buttons, the numbers. Its own design, no maker's."""
    plastic, key = mat("remote", (0.018, 0.018, 0.021), 0.42), mat("key", (0.055, 0.055, 0.06), 0.5)
    pale = mat("pale key", (0.35, 0.35, 0.37), 0.35)
    small = [(0, 0.0016), (0.0042, 0.0016), (0.0048, 0.0009), (0.0048, 0)]
    parts = [
        box("body", (0.046, 0.19, 0.017), (0, 0, 0.0095), plastic, 0.0075, 6),
        lathe("arrows", [(0.0085, 0), (0.0185, 0), (0.0185, 0.0014), (0.0085, 0.0014)], (0, 0.035, 0.018), key, 48),
        lathe("ok", [(0, 0.0022), (0.007, 0.0022), (0.0078, 0.0015), (0.0078, 0)], (0, 0.035, 0.018), pale, 32),
        lathe("power", small, (0, 0.083, 0.018), pale, 20),
    ]
    for i, color in enumerate([(0.7, 0.05, 0.05), (0.05, 0.42, 0.12), (0.85, 0.55, 0.05), (0.06, 0.2, 0.75)]):
        colour = mat("colour key", color, 0.4)
        parts.append(box("colour key", (0.0072, 0.0034, 0.002), (-0.0145 + i * 0.0097, 0.066, 0.0185), colour, 0.0008, 2))
    for i in range(12):
        parts.append(lathe("number", small, (-0.012 + i % 3 * 0.012, -0.018 - i // 3 * 0.0125, 0.018), key, 20))
    for x in (-0.0125, 0.0125):
        parts.append(box("rocker", (0.009, 0.019, 0.003), (x, 0.002, 0.0185), key, 0.0012, 2))
    whole = link("remote", None, at=at, turn=turn)
    for part in parts:
        part.parent = whole


def sofa_arm():
    fabric = bumpy(mat("sofa", (0.30, 0.27, 0.24), 0.95, Sheen_Weight=0.4), 420, 0.5, 0.003)
    mesh("sofa arm", *cushion_points(0.62, 1.0, 0.2), fabric, (0.61, -2.30, 0.838)).rotation_euler.z = 0.12


def light_the_room(view):
    warm = (1, 0.7, 0.42)
    if view == "morning":
        sky = world((0.62, 0.78, 1), 7)
        turn = (math.radians(70), 0, math.radians(-55))
        lamp("SUN", (0, 0, 0), 24, (1, 0.80, 0.58), turn, angle=0.010)
        lamp("AREA", (-0.6, -4.2, 2.6), 150, (1, 0.94, 0.86), (math.radians(35), 0, 0), size=3)
        floor_lamp(1.84, -0.62, 0)
    elif view == "night":
        sky = world((0.04, 0.07, 0.16), 0.6)
        floor_lamp(1.84, -0.62, 5)
    else:
        sky = world((0.10, 0.17, 0.36), 2)
        lamp("AREA", (0.3, -4.6, 2.6), 26, (1, 0.72, 0.46), size=1.6)
        for x in (-1.25, 1.25):
            cone = dict(shadow_soft_size=0.02, spot_size=math.radians(80), spot_blend=0.9)
            lamp("SPOT", (x, -0.55, 2.66), 40, warm, (math.radians(24), 0, 0), **cone)
        floor_lamp(1.84, -0.62, 34)
    return sky


def draw(view, width, samples):
    scene = empty_scene()
    random.seed(7)
    shell(view)
    screen = tv()
    sideboard(view)
    plant(-1.9, -0.55, 1.12, 7)
    rug_and_table()
    if view == "sofa":
        sofa_arm()
        remote((0.55, -2.08, 0.944), (math.radians(4), 0, 0.62))
    else:
        remote((0.12, -2.42, TABLE_TOP), (0, 0, -0.35))
    sky = light_the_room(view)
    at, target, lens, blur = VIEWS[view]["camera"]
    eye = camera(at, target, lens, blur, focus=(0, TV_FRONT, TV_CENTRE))
    scene.render.resolution_x, scene.render.resolution_y = 1600, 900
    bpy.context.view_layer.update()
    seen = [world_to_camera_view(scene, eye, Vector((x, TV_FRONT, TV_CENTRE + z))) for x, z in tv_corners()]

    bounces = dict(max_bounces=7, diffuse_bounces=4, glossy_bounces=3, transmission_bounces=4, sample_clamp_indirect=4)
    options = dict(quality=92, method=6)
    save(render(width, samples, 0.012, **bounces) / BRIGHTEST, f"{view}-base.webp", **options)
    for o in scene.objects:
        o.hide_render = o.hide_render or o.type == "LIGHT"
    sky.inputs[1].default_value = 0
    screen.data.materials[0] = emitter("white screen", (1, 1, 1), 1)
    save(render(width, samples, 0.012, **bounces) / BRIGHTEST, f"{view}-glow.webp", **options)
    return [[round(p.x, 6), round(1 - p.y, 6)] for p in seen]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("views", nargs="*", default=list(VIEWS), help=", ".join(VIEWS))
    parser.add_argument("--width", type=int)
    parser.add_argument("--samples", type=int, default=80)
    args = parser.parse_args()
    file = OUT / "rooms.json"
    rooms = json.loads(file.read_text()) if file.exists() else {}
    for view in args.views:
        settings = VIEWS[view]
        corners = draw(view, args.width or settings["width"], args.samples)
        rooms[view] = dict(corners=corners, power=settings["power"], exposure=settings["exposure"])
        file.write_text(json.dumps(rooms, indent=2) + "\n")


if __name__ == "__main__":
    main()
