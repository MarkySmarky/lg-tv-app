"""What room.py and programmes.py share: materials, shapes, light, the camera, and saving a picture."""

import math
from pathlib import Path

import bmesh
import bpy
import numpy as np
from mathutils import Vector
from PIL import Image

OUT = Path(__file__).resolve().parent.parent / "room"


def empty_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    return bpy.context.scene


# ---------- materials ----------
def node(tree, kind, values=(), **settings):
    """A shader node. `values` sets its inputs, by name or number: a number or colour, or another node's output to link."""
    n = tree.nodes.new("ShaderNode" + kind)
    for key, value in settings.items():
        setattr(n, key, value)
    for key, value in dict(values).items():
        connect(tree, n.inputs[key], value)
    return n


def connect(tree, socket, value):
    if isinstance(value, bpy.types.NodeSocket):
        tree.links.new(value, socket)
    elif isinstance(value, tuple) and len(value) == 3 and socket.type == "RGBA":
        socket.default_value = (*value, 1)
    else:
        socket.default_value = value


def ramp(tree, stops, by):
    n = node(tree, "ValToRGB", {0: by})
    while len(n.color_ramp.elements) < len(stops):
        n.color_ramp.elements.new(0.5)
    for element, (position, color) in zip(n.color_ramp.elements, stops):
        element.position = position
        element.color = (*color, 1)
    return n.outputs[0]


def shader(name, build):
    """A material from scratch: build(tree) returns the shader's output."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    m.node_tree.nodes.clear()
    node(m.node_tree, "OutputMaterial", {0: build(m.node_tree)})
    return m


def mat(name, color=(0.8, 0.8, 0.8), rough=0.5, metal=0, **more):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    values = {"Base Color": color, "Roughness": rough, "Metallic": metal, **{k.replace("_", " "): v for k, v in more.items()}}
    for key, value in values.items():
        connect(m.node_tree, principled(m).inputs[key], value)
    return m


def principled(m):
    return m.node_tree.nodes["Principled BSDF"]


def emitter(name, color, strength):
    return shader(name, lambda tree: node(tree, "Emission", {0: color, 1: strength}).outputs[0])


def bumpy(m, scale, strength, distance=0.002):
    tree = m.node_tree
    noise = node(tree, "TexNoise", {"Vector": node(tree, "TexCoord").outputs["Object"], "Scale": scale, "Detail": 8})
    bump = node(tree, "Bump", {"Strength": strength, "Distance": distance, "Height": noise.outputs[0]})
    connect(tree, principled(m).inputs["Normal"], bump.outputs[0])
    return m


# ---------- shapes ----------
def link(name, data, material=None, at=(0, 0, 0), turn=(0, 0, 0), smooth=False):
    o = bpy.data.objects.new(name, data)
    bpy.context.scene.collection.objects.link(o)
    o.location = at
    o.rotation_euler = turn
    for m in material if isinstance(material, list) else [material] if material else []:
        data.materials.append(m)
    if smooth:
        data.shade_smooth()
    return o


def mesh(name, points, faces, material, at=(0, 0, 0), smooth=True):
    data = bpy.data.meshes.new(name)
    data.from_pydata(points, [], faces)
    return link(name, data, material, at, smooth=smooth)


def grid(rows, columns, point):
    """The points and faces of a sheet: point(row, column) for each of its corners."""
    points = [point(j, i) for j in range(rows + 1) for i in range(columns + 1)]
    corner = [j * (columns + 1) + i for j in range(rows) for i in range(columns)]
    return points, [(a, a + 1, a + columns + 2, a + columns + 1) for a in corner]


def box(name, size, at, material, bevel=0, segments=3, turn=(0, 0, 0)):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    bmesh.ops.scale(bm, vec=size, verts=bm.verts)
    if bevel:
        bmesh.ops.bevel(bm, geom=bm.edges[:], offset=bevel, segments=segments, profile=0.5, affect="EDGES")
    data = bpy.data.meshes.new(name)
    bm.to_mesh(data)
    bm.free()
    o = link(name, data, material, at, turn, smooth=bool(bevel))
    if bevel:
        o.modifiers.new("normals", "WEIGHTED_NORMAL")
    return o


def cushion_points(width, depth, height):
    """A soft block: rounded everywhere, and a little higher in the middle."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=2)
    bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=14, use_grid_fill=True)
    points = []
    for v in bm.verts:
        x, y, z = v.co
        r = 2 * (abs(x) ** 5 + abs(y) ** 5 + abs(z) ** 5) ** 0.2
        puff = 1 + 0.054 * (1 - x * x) * (1 - y * y) * (1 if abs(z) > 0.9 else 0.3)
        points.append((x / r * width, y / r * depth, z / r * puff * height))
    faces = [tuple(v.index for v in f.verts) for f in bm.faces]
    bm.free()
    return points, faces


def ball(name, radius, at, material, scale=(1, 1, 1), turn=(0, 0, 0)):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=24, v_segments=16, radius=radius)
    data = bpy.data.meshes.new(name)
    bm.to_mesh(data)
    bm.free()
    o = link(name, data, material, at, turn, smooth=True)
    o.scale = scale
    return o


def lathe(name, profile, at, material, segments=64):
    """A turned shape, as a vase is: the profile is a list of (radius, height)."""
    n, points, faces = len(profile), [], []
    for i in range(segments):
        a = 2 * math.pi * i / segments
        points += [(r * math.cos(a), r * math.sin(a), z) for r, z in profile]
        for j in range(n - 1):
            p, q = i * n + j, (i + 1) % segments * n + j
            faces.append((p, q, q + 1, p + 1))
    return mesh(name, points, faces, material, at)


def tube(name, points, radius, material, taper=1, smooth=True):
    """A stem or a rod through the points, `taper` times as thick at its end."""
    curve = bpy.data.curves.new(name, "CURVE")
    curve.dimensions = "3D"
    curve.bevel_depth = radius
    curve.bevel_resolution = 4
    curve.use_fill_caps = True
    spline = curve.splines.new("BEZIER" if smooth else "POLY")
    corners = spline.bezier_points if smooth else spline.points
    corners.add(len(points) - 1)
    for i, (corner, p) in enumerate(zip(corners, points)):
        corner.co = p if smooth else (*p, 1)
        corner.radius = 1 + (taper - 1) * i / (len(points) - 1)
        if smooth:
            corner.handle_left_type = corner.handle_right_type = "AUTO"
    return link(name, curve, material)


# ---------- light and camera ----------
def lamp(kind, at, power, color, turn=(0, 0, 0), **settings):
    data = bpy.data.lights.new(kind, kind)
    data.energy = power
    data.color = color
    for key, value in settings.items():
        setattr(data, key, value)
    return link(kind, data, at=at, turn=turn)


def towards(at, target):
    return (Vector(target) - Vector(at)).to_track_quat("-Z", "Y").to_euler()


def sun(power, color, height, side, angle=0.02):
    """The sun, `height` degrees up and `side` degrees to the right of straight ahead."""
    h, s = math.radians(height), math.radians(side)
    from_there = (math.cos(h) * math.sin(s), math.cos(h) * math.cos(s), math.sin(h))
    return lamp("SUN", (0, 0, 0), power, color, towards(from_there, (0, 0, 0)), angle=angle)


def world(color=(0, 0, 0), strength=0):
    w = bpy.data.worlds.new("world")
    bpy.context.scene.world = w
    w.use_nodes = True
    background = w.node_tree.nodes["Background"]
    connect(w.node_tree, background.inputs[0], color)
    background.inputs[1].default_value = strength
    return background


def camera(at, target, lens, blur=None, focus=None):
    """`blur` is the f-number: the lower, the softer everything nearer or farther than the focus."""
    data = bpy.data.cameras.new("camera")
    data.lens = lens
    data.clip_start, data.clip_end = 0.02, 1e5
    if blur:
        data.dof.use_dof = True
        data.dof.aperture_fstop = blur
        data.dof.focus_distance = (Vector(focus) - Vector(at)).length
    bpy.context.scene.camera = link("camera", data, at=at, turn=towards(at, target))
    return bpy.context.scene.camera


# ---------- the picture ----------
def render(width, samples, noise, **cycles):
    """The scene's light, as an array of rows of RGB: 1 is white, and a lamp is brighter."""
    scene = bpy.context.scene
    r = scene.render
    r.engine = "CYCLES"
    r.resolution_x, r.resolution_y = width, width * 9 // 16
    r.image_settings.file_format = "OPEN_EXR"
    r.filepath = bpy.app.tempdir + "render.exr"
    settings = dict(samples=samples, use_adaptive_sampling=True, adaptive_threshold=noise, use_denoising=True)
    settings.update(caustics_reflective=False, caustics_refractive=False, **cycles)
    for key, value in settings.items():
        setattr(scene.cycles, key, value)
    bpy.ops.render.render(write_still=True)
    picture = bpy.data.images.load(r.filepath)
    picture.colorspace_settings.name = "Non-Color"
    data = np.empty(picture.size[0] * picture.size[1] * 4, np.float32)
    picture.pixels.foreach_get(data)
    rows = np.maximum(0, data.reshape(picture.size[1], picture.size[0], 4)[::-1, :, :3])
    bpy.data.images.remove(picture)
    return rows


def save(light, name, **options):
    """Light from 0 to 1, as a picture file."""
    pixels = np.rint(255 * np.clip(light, 0, 1) ** (1 / 2.2)).astype("uint8")
    Image.fromarray(pixels).save(OUT / name, **options)
