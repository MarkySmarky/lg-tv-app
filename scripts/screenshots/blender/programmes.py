"""Renders what plays on the TV in the README's pictures: python programmes.py [balloons|sailing|concert …] [--width N] [--samples N]

Three invented programmes, in ../room/<name>.jpg. Nothing here is a photo or a real broadcast.
"""

import argparse
import math
import random

import bpy
import numpy as np
from mathutils import Vector, noise

from kit import ball, box, camera, connect, emitter, empty_scene, grid, lamp, link, mat, mesh, node, principled, ramp, render
from kit import save, sun, towards, tube, world


def sky(stops, clouds):
    """A sky from the horizon (0) up (1), with thin high clouds."""
    background = world(strength=1)
    tree = background.id_data
    way = node(tree, "TexCoord").outputs["Generated"]
    colour = ramp(tree, stops, by=node(tree, "SeparateXYZ", {0: way}).outputs[2])
    flat = node(tree, "Mapping", {"Vector": way, "Scale": (2.2, 2.2, 14)})
    wisps = node(tree, "TexNoise", {"Vector": flat.outputs[0], "Scale": 1.5, "Detail": 12, "Roughness": 0.62})
    cover = node(tree, "MapRange", {0: wisps.outputs[0], 1: 0.5, 2: 0.78, 3: 0, 4: 0.75})
    mix = node(tree, "Mix", {"Factor": cover.outputs[0], 6: colour, 7: clouds}, data_type="RGBA")
    connect(tree, background.inputs[0], mix.outputs[2])


def haze(m, near, far, color, strength, low=None):
    """Fades a material into the air with distance, and in low places, where mist lies. No volume, so it renders fast."""
    tree = m.node_tree
    out = next(n for n in tree.nodes if n.type == "OUTPUT_MATERIAL")
    distance = node(tree, "CameraData").outputs["View Distance"]
    amount = node(tree, "MapRange", {0: distance, 1: near, 2: far}, interpolation_type="SMOOTHERSTEP").outputs[0]
    if low:
        height = node(tree, "SeparateXYZ", {0: node(tree, "NewGeometry").outputs["Position"]}).outputs[2]
        mist = node(tree, "MapRange", {0: height, 1: low[0], 2: low[1], 3: 1, 4: 0.12}, interpolation_type="SMOOTHSTEP")
        begins = node(tree, "MapRange", {0: distance, 1: near * 0.3, 2: near * 2})
        lying = node(tree, "Math", {0: mist.outputs[0], 1: begins.outputs[0]}, operation="MULTIPLY")
        amount = node(tree, "Math", {0: lying.outputs[0], 1: amount}, operation="MAXIMUM").outputs[0]
    air = node(tree, "Emission", {0: color, 1: strength}).outputs[0]
    surface = out.inputs[0].links[0].from_socket
    connect(tree, out.inputs[0], node(tree, "MixShader", {0: amount, 1: surface, 2: air}).outputs[0])


# ---------- hot-air balloons over a misty valley at sunrise ----------
def valley(x, y):
    """The height of the ground: a flat valley winding away, and ridges beyond it."""
    p = Vector((x / 1500, y / 1500, 3.3))
    ridge = max(0, 1 - abs(noise.noise(p * 1.1)) * 2) ** 2.2 * 430 * min(1, max(0, (y - 500) / 2600))
    hills = noise.fractal(p * 2.5, 0.9, 2.1, 7) * 85 * min(1, 0.25 + y / 2500)
    side = min(1, abs(x + 90 - 120 * math.sin(y / 700)) / 420)
    return (ridge + hills) * (0.15 + 0.85 * side) - 30 * (1 - side)


def land():
    m = mat("land", rough=0.95)
    tree = m.node_tree
    place = node(tree, "NewGeometry")
    patches = node(tree, "TexNoise", {"Vector": place.outputs["Position"], "Scale": 0.012, "Detail": 14, "Roughness": 0.7})
    greens = [(0.35, (0.025, 0.042, 0.014)), (0.5, (0.075, 0.085, 0.03)), (0.66, (0.21, 0.165, 0.075))]
    steep = node(tree, "MapRange", {0: node(tree, "SeparateXYZ", {0: place.outputs["Normal"]}).outputs[2], 1: 0.9, 2: 0.72})
    rock = {"Factor": steep.outputs[0], 6: ramp(tree, greens, by=patches.outputs[0]), 7: (0.2, 0.125, 0.08)}
    connect(tree, principled(m).inputs["Base Color"], node(tree, "Mix", rock, data_type="RGBA").outputs[2])
    haze(m, 900, 7500, (0.93, 0.62, 0.47), 0.92, low=(-20, 95))

    def point(j, i):
        y = 40 + 9000 * (j / 420) ** 1.7
        x = (i / 420 - 0.5) * (700 + y * 1.7)
        return x, y, valley(x, y)

    mesh("land", *grid(420, 420, point), m)


def forest():
    m = mat("fir", (0.018, 0.032, 0.012), 0.95)
    haze(m, 900, 7500, (0.93, 0.62, 0.47), 0.92, low=(-20, 95))
    fir = [(0, 0, 2.4)] + [(math.cos(k * 1.047) * 0.55, math.sin(k * 1.047) * 0.55, 0.12) for k in range(6)]
    points, faces = [], []
    for _ in range(16000):
        y = 130 + 1900 * random.random() ** 1.4
        x = random.uniform(-0.75, 0.75) * (300 + y)
        if noise.noise(Vector((x / 130, y / 130, 1))) < 0.04:  # they stand in groups
            continue
        size, ground, first = random.uniform(3.2, 7), valley(x, y), len(points)
        points += [(x + a * size, y + b * size, ground + c * size) for a, b, c in fir]
        faces += [(first, first + k + 1, first + (k + 1) % 6 + 1) for k in range(6)]
    mesh("forest", points, faces, m)


def balloon(at, size, colors, pattern):
    """`pattern` says which of the two colours a place has, from its turn around the balloon and its height, both 0 to 1."""
    around, rings = 480, 260

    def point(j, i):
        a = math.pi * (1 - j / rings) * 0.985
        r, z = math.sin(a), math.cos(a)
        if z < 0:  # below its widest it narrows to the mouth
            r = max(0.085, r * (1 - 0.18 * z * z)) * (1 - 0.22 * max(0, -z - 0.35))
            z *= 1.32
        turn = i / around * 2 * math.pi
        r *= size * (1 + 0.018 * abs(math.sin(turn * 12)) * min(1, r * 1.5))  # the cloth swells between its seams
        return r * math.cos(turn), r * math.sin(turn), z * size * 1.02

    cloth = [mat("cloth", c, 0.55, Emission_Color=(*c, 1), Emission_Strength=0.1, Sheen_Weight=0.3) for c in colors]
    envelope = mesh("balloon", *grid(rings, around, point), cloth, at)
    for i, face in enumerate(envelope.data.polygons):
        face.material_index = pattern(i % around / around, i // around / rings)
    wicker = mat("wicker", (0.16, 0.085, 0.035), 0.9)
    x, y, z = at
    box("basket", (0.25 * size, 0.2 * size, 0.2 * size), (x, y, z - 1.62 * size), wicker)
    for dx in (-1, 1):
        for dy in (-1, 1):
            low = (x + dx * 0.12 * size, y + dy * 0.1 * size, z - 1.52 * size)
            tube(
                "rope", [low, (x + dx * 0.085 * size, y + dy * 0.085 * size, z - 1.3 * size)], 0.004 * size, wicker, smooth=False
            )


def stripes(turn, height):
    return int(turn * 24) % 2


def zigzag(turn, height):
    return int(height * 8 + abs(turn * 16 % 2 - 1)) % 2


def checked_band(turn, height):
    return int(0.42 < height < 0.62 and (int(turn * 24) + int((height - 0.42) * 20)) % 2 == 1)


def balloons():
    dawn = [(0, (1, 0.62, 0.38)), (0.03, (1, 0.66, 0.44)), (0.13, (0.86, 0.62, 0.58)), (0.32, (0.36, 0.46, 0.66))]
    sky([*dawn, (1, (0.12, 0.22, 0.46))], clouds=(1, 0.72, 0.55))
    sun(5, (1, 0.62, 0.34), height=7, side=-52)
    land()
    forest()
    white = (0.95, 0.93, 0.88)
    red, blue, orange = (
        ((0.75, 0.06, 0.03), (0.95, 0.55, 0.08)),
        ((0.03, 0.16, 0.42), white),
        ((0.85, 0.3, 0.03), (0.1, 0.03, 0.12)),
    )
    green, pink = ((0, 0.32, 0.3), (0.95, 0.75, 0.2)), ((0.42, 0.05, 0.3), (0.98, 0.6, 0.25))
    scarlet, navy = ((0.8, 0.1, 0.06), white), ((0.05, 0.1, 0.3), (0.9, 0.25, 0.08))
    balloon((-27, 118, 60), 12.5, red, zigzag)
    balloon((36, 170, 47), 12.5, blue, stripes)
    balloon((3, 300, 72), 12, orange, checked_band)
    balloon((92, 330, 86), 12, green, stripes)
    balloon((-92, 390, 58), 12, scarlet, stripes)
    balloon((38, 520, 62), 12, pink, zigzag)
    balloon((-40, 720, 88), 12, navy, stripes)
    balloon((170, 640, 62), 12, red, stripes)
    balloon((-190, 700, 108), 12, green, zigzag)
    balloon((95, 980, 100), 12, blue, zigzag)
    balloon((-10, 1200, 78), 12, orange, stripes)
    camera((0, 0, 52), (4, 200, 56), 34)


# ---------- a sailing race ----------
def waves():
    """The sea's shape: wave(x, y) says how far a point of it moves in each direction. Small waves fade with distance."""
    long = [(random.gauss(0.55, 0.45), random.uniform(9, 46), random.uniform(0, 6.28), 0.0040) for _ in range(26)]
    short = [(random.gauss(0.55, 0.9), random.uniform(1.6, 7), random.uniform(0, 6.28), 0.0060) for _ in range(34)]

    def wave(x, y, detail=1):
        moved = [0, 0, 0]
        for way, length, phase, steepness in long + short:
            height = steepness * length * (1 if length > 8 else detail)
            p = 6.283 / length * (x * math.cos(way) + y * math.sin(way)) + phase
            moved[0] += 0.8 * height * math.cos(p) * math.cos(way)
            moved[1] += 0.8 * height * math.cos(p) * math.sin(way)
            moved[2] += height * math.sin(p)
        return moved

    return wave


def sea(wave):
    m = mat("sea", IOR=1.33)
    tree = m.node_tree
    place = node(tree, "NewGeometry").outputs["Position"]
    ripples = node(tree, "TexNoise", {"Vector": place, "Scale": 1.4, "Detail": 9})
    bump = node(tree, "Bump", {"Strength": 0.38, "Distance": 0.16, "Height": ripples.outputs[0]})
    patches = node(tree, "TexNoise", {"Vector": place, "Scale": 0.55, "Detail": 12, "Roughness": 0.72})
    height = node(tree, "SeparateXYZ", {0: place}).outputs[2]
    crest = node(tree, "Math", {0: height, 1: 0.18, 2: patches.outputs[0]}, operation="MULTIPLY_ADD")
    foam = node(tree, "MapRange", {0: crest.outputs[0], 1: 0.70, 2: 0.86}).outputs[0]
    water = node(tree, "Mix", {"Factor": foam, 6: (0.004, 0.036, 0.06), 7: (0.8, 0.86, 0.9)}, data_type="RGBA")
    connect(tree, principled(m).inputs["Normal"], bump.outputs[0])
    connect(tree, principled(m).inputs["Base Color"], water.outputs[2])
    connect(tree, principled(m).inputs["Roughness"], node(tree, "MapRange", {0: foam, 3: 0.07, 4: 0.8}).outputs[0])
    haze(m, 200, 1500, (0.66, 0.76, 0.87), 0.95)

    def point(j, i):
        y = 3 + 1400 * (j / 520) ** 3.2
        x = (i / 520 - 0.5) * (26 + y * 1.7)
        dx, dy, dz = wave(x, y, max(0, 1 - y / 260))
        return x + dx, y + dy, dz * max(0.15, 1 - y / 900)

    mesh("sea", *grid(520, 520, point), m)


def coast():
    def point(j, i):
        x = (i / 500 - 0.5) * 3600
        height = 26 + 70 * max(0, noise.fractal(Vector((x / 420, 2.2, 0)), 0.9, 2, 6) + 0.35)
        return (x, 1330 + height * 0.8, height) if j else (x, 1330, -3)

    m = mat("coast", (0.06, 0.09, 0.07), 0.9)
    haze(m, 300, 2100, (0.62, 0.73, 0.86), 0.95)
    mesh("coast", *grid(1, 500, point), m)


def hull_point(j, i):
    """The hull from the stern (row 0) to the bow, and from one edge of the deck, under the boat, to the other."""
    t, side = j / 40, math.sin(math.pi * (i / 12 - 0.5))
    half = 1.85 * min(1, (1 - t) * 2.1) ** 0.62 * (0.86 + 0.14 * min(1, t * 3)) if t < 1 else 0.01
    edge, keel = 1.02 + 0.28 * t * t, -0.42 * (1 - t**4)
    return 12 * t - 6 + (0.35 * abs(side) if t > 0.97 else 0), side * half, keel + (edge - keel) * abs(side) ** 3.2


def mainsail(j, i):
    v, u = j / 60, i / 30
    length = 5.664 * (1 - v) ** 0.62 + 0.55 * (1 if v < 0.985 else 0.6) * v
    belly = -1.15 * math.sin(math.pi * min(1, u * 1.15) ** 0.8) * (1 - 0.55 * v) * length / 6.2
    return 1.35 - 0.18 * v - u * length, belly - 0.95 * u * (1 - v), 2.35 + 15 * v


def jib(j, i):
    v, u = j / 60, i / 30
    belly = -1.05 * math.sin(math.pi * u**0.75) * (1 - v) ** 0.7
    return 5.85 - 4.5 * v - u * 5.7 * (1 - v), belly - 1.25 * u * (1 - v), 1.45 + 13.6 * v + 0.25 * u * (1 - v)


def boat(at, hull, sail, heel, heading, crew, wave, spray):
    """A 12-metre yacht leaning in the wind, with its crew on the high side and the foam it makes."""
    x, y = at
    paint, deck, carbon = (
        mat("hull", hull, 0.18, Coat_Weight=1),
        mat("deck", (0.75, 0.76, 0.77), 0.5),
        mat("mast", (0.03,) * 3, 0.3),
    )
    cloth, band = mat("sail", sail, 0.6, Subsurface_Weight=0.25), mat("band", (0.8, 0.05, 0.04), 0.5)
    points, faces = grid(40, 12, hull_point)
    edge = [(px, py, pz - 0.05) for i, (px, py, pz) in enumerate(points) if i % 13 in (0, 12)]
    main = mesh("mainsail", *grid(60, 30, mainsail), [cloth, band])
    for i, face in enumerate(main.data.polygons):
        face.material_index = int(37 <= i // 30 < 40)
    parts = [
        mesh("hull", points, faces, paint),
        mesh("deck", edge, [(i, i + 1, i + 3, i + 2) for i in range(0, 80, 2)], deck),
        mesh("stern", points[:13], [tuple(range(13))], paint, smooth=False),
        box("cabin", (3.4, 1.7, 0.5), (1.2, 0, 1.2), deck, 0.2, 4),
        main,
        mesh("jib", *grid(60, 30, jib), cloth),
    ]
    for start, end, thickness in [
        ((1.4, 0, 1), (1.2, 0, 17.6), 0.085),  # mast, boom, bowsprit
        ((1.4, 0, 2.1), (-4.6, -0.9, 2.15), 0.07),
        ((6.2, 0, 1.25), (7.4, 0, 1.35), 0.05),
        ((5.9, 0, 1.3), (1.2, 0, 16.2), 0.012),  # stays and shrouds
        ((-5.8, 0, 1.1), (1.2, 0, 17.6), 0.01),
        ((1.4, 1.7, 1.1), (1.2, 0, 13), 0.01),
        ((1.4, -1.7, 1.1), (1.2, 0, 13), 0.01),
    ]:
        parts.append(tube("rig", [start, end], thickness, carbon, smooth=False))
    jacket, skin = mat("jacket", crew, 0.8), mat("skin", (0.45, 0.27, 0.19), 0.6)
    for i in range(6):
        px, py = -4.6 + i * 0.82 + random.uniform(-0.1, 0.1), 1.42 + random.uniform(-0.1, 0.12)
        parts += [
            ball("jacket", 0.21, (px, py, 1.3), jacket, (1, 1, 1.5)),
            ball("head", 0.12, (px, py, 1.75), skin, (1, 1, 1.15)),
        ]
    whole = link(
        "boat", None, at=(x, y, wave(x, y)[2] + 0.12), turn=(math.radians(heel), math.radians(-3), math.radians(heading))
    )
    for part in parts:
        part.parent = whole

    c, s, points, faces = math.cos(math.radians(heading)), math.sin(math.radians(heading)), [], []
    for _ in range(spray):
        t = random.random() ** 1.3
        if random.random() < 0.3:  # the wake
            ahead, aside = -5.8 - random.random() * 10, random.gauss(0, 1.1)
        else:  # the bow wave, wider the farther back
            ahead = 5.6 - t * 17 + random.gauss(0, 0.2)
            aside = random.choice((-1, 1)) * (0.25 + 1.9 * min(1, t * 2.4) + t * 1.6) + random.gauss(0, 0.18 + 0.5 * t)
        px, py, r = x + ahead * c - aside * s, y + ahead * s + aside * c, random.uniform(0.008, 0.045) * (1 - 0.3 * t)
        pz = wave(px, py)[2] + max(0, random.gauss(0.02, 0.12)) + (0.55 * random.random() ** 3 if ahead > 3.4 else 0)
        n = len(points)
        points += [(px + r, py, pz), (px - r, py, pz), (px, py + r, pz), (px, py - r, pz), (px, py, pz + r), (px, py, pz - r)]
        faces += [(n + a, n + b, n + top) for top in (4, 5) for a, b in ((0, 2), (2, 1), (1, 3), (3, 0))]
    mesh("spray", points, faces, mat("foam", (0.9, 0.94, 0.97), 0.9))


def sailing():
    day = [(0, (0.72, 0.80, 0.88)), (0.05, (0.60, 0.74, 0.90)), (0.25, (0.20, 0.42, 0.76)), (1, (0.05, 0.16, 0.42))]
    sky(day, clouds=(1, 1, 1))
    sun(4.2, (1, 0.90, 0.74), height=24, side=-60)
    wave = waves()
    sea(wave)
    coast()
    white, navy, red = (0.86, 0.86, 0.84), (0.03, 0.08, 0.2), (0.42, 0.04, 0.03)
    boat((-3.4, 30), (0.012, 0.03, 0.085), white, 17, -14, navy, wave, 26000)
    boat((13.5, 46), (0.5, 0.03, 0.025), white, 16, -12, red, wave, 26000)
    boat((-24, 62), (0.75, 0.76, 0.77), (0.07, 0.075, 0.085), 17, -15, navy, wave, 26000)
    boat((33, 105), (0.02, 0.18, 0.2), white, 15, -13, red, wave, 5000)
    boat((-20, 150), (0.7, 0.3, 0.02), white, 15, -14, navy, wave, 5000)
    boat((70, 190), (0.05, 0.05, 0.06), white, 15, -12, red, wave, 5000)
    camera((0, -4, 3.2), (1.6, 40, 8.3), 27)


# ---------- a concert, from the crowd ----------
def beam(at, target, color, power, angle):
    lamp("SPOT", at, power, color, towards(at, target), spot_size=math.radians(angle), spot_blend=0.25, shadow_soft_size=0.06)
    behind = Vector(at) - (Vector(target) - Vector(at)).normalized() * 0.2
    ball("lens", 0.12, behind, emitter("lens", color, 9))


def musician(at, height, lean, playing, black):
    s = height / 1.78
    clothes = mat("clothes", random.choice([(0.03, 0.03, 0.04), (0.10, 0.02, 0.03), (0.03, 0.04, 0.09)]), 0.7)
    skin, hair = mat("skin", (0.42, 0.24, 0.16), 0.5), mat("hair", (0.03, 0.018, 0.01), 0.6)

    def p(x, y, z):
        return at[0] + x * s, at[1] + y * s, at[2] + z * s

    def limb(points, thickness, material):
        tube("limb", [p(*q) for q in points], thickness * s, material, smooth=False)

    for side in (-1, 1):
        limb([(side * 0.24, 0, 0), (side * 0.17, -0.03, 0.48), (side * 0.09, 0, 0.92)], 0.075, clothes)
    ball("body", 0.2 * s, p(lean * 0.5, 0, 1.18), clothes, (0.92, 0.6, 1.62))
    limb([(lean * 0.8, 0, 1.42), (lean, 0, 1.6)], 0.05, skin)
    ball("head", 0.105 * s, p(lean, -0.03, 1.64), skin, (0.88, 0.95, 1.18))
    ball("hair", 0.118 * s, p(lean, 0.02, 1.68), hair, (0.95, 0.95, 1.05))
    if playing == "guitar":
        wood = mat("guitar", (0.45, 0.1, 0.03), 0.2, Coat_Weight=1)
        limb([(-0.2, 0, 1.42), (-0.36, -0.12, 1.15), (-0.08, -0.24, 1.0)], 0.042, skin)
        limb([(0.2, 0, 1.42), (0.42, -0.12, 1.18), (0.5, -0.24, 1.28)], 0.042, skin)
        ball("guitar", 0.2 * s, p(-0.08, -0.2, 1.0), wood, (1.1, 0.2, 0.85), (0, -0.35, 0))
        limb([(0, -0.22, 1.03), (0.72, -0.24, 1.38)], 0.022, wood)
    else:
        limb([(-0.2, 0, 1.42), (-0.33, -0.2, 1.24), (lean - 0.05, -0.17, 1.52)], 0.042, skin)
        limb([(0.2, 0, 1.42), (0.5, -0.02, 1.62), (0.62, -0.05, 1.98)], 0.042, skin)
        limb([(lean - 0.05, -0.16, 1.5), (lean, -0.13, 1.6)], 0.02, black)


def drums(black):
    red, brass = mat("drum", (0.5, 0.02, 0.03), 0.25, 0.2), mat("cymbal", (0.8, 0.55, 0.2), 0.25, 1)
    box("riser", (3, 2.4, 0.5), (0, 15.6, 1.55), black)
    for x, y, z, radius, depth in [(0, 14.8, 2.15, 0.34, 0.21), (-0.42, 15, 2.72, 0.17, 0.11), (0.42, 15, 2.72, 0.17, 0.11)]:
        tube("drum", [(x, y - depth, z), (x, y + depth, z)], radius, red, smooth=False)
    for x, z in ((-1.15, 3.1), (1.15, 3.15), (-0.6, 3.35)):
        ball("cymbal", 0.27, (x, 15.2, z), brass, (1, 1, 0.05), (0.25, 0.1 * x, 0))
        tube("stand", [(x, 15.2, 1.8), (x, 15.2, z)], 0.012, black, smooth=False)


def crowd():
    dark = mat("crowd", (0.05, 0.035, 0.03), 0.75)
    for _ in range(230):
        y = random.uniform(3.2, 9)
        x, z = random.uniform(-1, 1) * (1.5 + y * 0.95), random.gauss(1.63, 0.08)
        ball("head", 0.115, (x, y, z), dark, (0.9, 1, 1.15))
        ball("shoulders", 0.25, (x, y, z - 0.42), dark, (1, 0.6, 0.95))
        if random.random() > 0.42:
            continue
        for side in random.choice([(-1, 1), (-1,), (1,), (-1, 1)]):
            hand = x + side * random.uniform(0.1, 0.32)
            tube(
                "arm", [(x + side * 0.2, y, z - 0.25), (x + side * 0.3, y - 0.03, z + 0.08), (hand, y, z + 0.4)], 0.038, dark, 0.8
            )
            ball("hand", 0.055, (hand, y, z + 0.47), dark, (0.8, 0.5, 1.3))


def concert():
    world()
    black = mat("black", (0.01, 0.01, 0.012), 0.5)
    box("stage", (18, 9, 1.3), (0, 14, 0.65), mat("stage", (0.015, 0.015, 0.018), 0.16))
    box("backdrop", (40, 0.2, 14), (0, 20, 6), black)
    for y in (11, 15.5):  # the trusses the lights hang from
        for dy, z in ((0, 7.6), (0.4, 7.6), (0, 8), (0.4, 8)):
            tube("truss", [(-9.5, y + dy, z), (9.5, y + dy, z)], 0.035, black, smooth=False)
        zigzags = [(i * 0.2 - 9.5, y + i % 2 * 0.4, 7.6 + i % 2 * 0.4) for i in range(96)]
        tube("truss", zigzags, 0.014, black, smooth=False)
    colors = [(1, 0.10, 0.42), (0.12, 0.28, 1), (1, 0.30, 0.05), (0.5, 0.12, 1)]
    for i in range(9):
        x = i * 2 - 8
        beam((x, 15.6, 7.4), (x * 0.35 + (i % 3 - 1) * 2.2, 6.5, -1), colors[i % 4], 5200, 9)
    for i in range(6):
        x = i * 3 - 7.5
        beam((x, 18.5, 1.5), (x * 1.7, 9, 14), colors[(i + 1) % 4], 3400, 7)
    beam((-3, 2, 9), (0, 11.6, 2), (1, 0.86, 0.7), 2600, 11)
    beam((4, 2, 9), (0, 11.6, 2), (1, 0.8, 0.62), 1200, 12)
    musician((0, 11.6, 1.3), 1.78, 0.06, "singing", black)
    musician((-3.3, 12.6, 1.3), 1.84, -0.05, "guitar", black)
    musician((3.4, 12.8, 1.3), 1.75, 0.05, "guitar", black)
    drums(black)
    crowd()
    air = {"Color": (1, 1, 1), "Density": 0.028, "Anisotropy": 0.35}
    smoke = bpy.data.materials.new("smoke")  # what the beams show in
    smoke.use_nodes = True
    smoke.node_tree.nodes.clear()
    scatter = node(smoke.node_tree, "VolumeScatter", air).outputs[0]
    node(smoke.node_tree, "OutputMaterial", {"Volume": scatter})
    box("smoke", (30, 24, 14), (0, 10, 7), smoke)
    camera((0.3, 0, 2.75), (0.1, 12, 3.3), 31, 2.8, focus=(0.1, 11.6, 3.3))


PROGRAMMES = {"balloons": (balloons, 1.1), "sailing": (sailing, 1.1), "concert": (concert, 2.4)}  # and their exposure


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("names", nargs="*", default=list(PROGRAMMES), help=", ".join(PROGRAMMES))
    parser.add_argument("--width", type=int, default=1280)
    parser.add_argument("--samples", type=int, default=64)
    args = parser.parse_args()
    for name in args.names:
        build, exposure = PROGRAMMES[name]
        empty_scene()
        random.seed(4)
        build()
        x = exposure * render(args.width, args.samples, 0.015, max_bounces=5, volume_bounces=0, sample_clamp_indirect=3)
        film = np.clip(x * (2.51 * x + 0.03) / (x * (2.43 * x + 0.59) + 0.14), 0, 1)  # the curve room.mjs uses
        save(film, f"{name}.jpg", quality=88, subsampling=0)


if __name__ == "__main__":
    main()
