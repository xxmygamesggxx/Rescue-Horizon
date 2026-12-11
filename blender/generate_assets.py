"""
Rescue Horizon - Blender asset generator.

Builds the game's Blender-authored assets procedurally and exports them as glTF binaries.

    blender -b -P blender/generate_assets.py -- [--out public/models] [--heli]

or, with Blender installed as a Python module (pip install bpy):

    python blender/generate_assets.py [--out public/models] [--heli]

Outputs (loaded at runtime by src/core/Assets.js, with procedural fallbacks):
  rocks.glb   Rock_0 .. Rock_3       shoreline / cliff boulders (vertex-coloured, PBR)
  props.glb   LifeRing, Barrel, Buoy, Crate, Jerrycan   floating debris for wreck sites

With --heli it also writes guardian_base.glb: an HR-60 Guardian authoring base mesh with the
node hierarchy the game expects (MainRotor, TailRotor, Searchlight, Winch, Gear), as a
starting point for hand-modelled replacements of the procedural in-game helicopter.
"""
import math
import os
import random
import sys

import bpy
import bmesh
from mathutils import Vector, Matrix, noise


# ---------------------------------------------------------------------------- helpers
def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def pbr(name, color, rough=0.6, metal=0.0, emissive=None):
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*color, 1.0)
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = metal
    if emissive:
        bsdf.inputs["Emission Color"].default_value = (*emissive, 1.0)
        bsdf.inputs["Emission Strength"].default_value = 1.0
    return m


def vertex_colored(name, rough=0.92):
    """Material whose base colour comes from the COLOR_0 attribute (exported as glTF vertex colours)."""
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    attr = nt.nodes.new("ShaderNodeVertexColor")
    attr.layer_name = "Col"
    nt.links.new(attr.outputs["Color"], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = rough
    return m


def new_object(name, bm, mats=(), parent=None):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    for m in mats:
        me.materials.append(m)
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    if parent:
        ob.parent = parent
    return ob


def shade_smooth(ob, angle=0.6):
    for p in ob.data.polygons:
        p.use_smooth = True
    # Blender 4.1+ removed auto-smooth; add the "Smooth by Angle" behaviour via sharp edges instead
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    for e in bm.edges:
        if len(e.link_faces) == 2 and e.calc_face_angle(0) > angle:
            e.smooth = False
    bm.to_mesh(ob.data)
    bm.free()


def export(path, objects):
    bpy.ops.object.select_all(action="DESELECT")
    for ob in objects:
        ob.select_set(True)
        for c in ob.children_recursive:
            c.select_set(True)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format="GLB",
        use_selection=True,
        export_apply=True,
        export_yup=True,
        export_normals=True,
        export_materials="EXPORT",
    )
    print("wrote", path, os.path.getsize(path), "bytes")


# ---------------------------------------------------------------------------- rocks
def make_rock(i, rnd):
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=4, radius=1.0)
    off = Vector((rnd.uniform(-50, 50), rnd.uniform(-50, 50), rnd.uniform(-50, 50)))
    squash = Vector((rnd.uniform(0.9, 1.25), rnd.uniform(0.85, 1.15), rnd.uniform(0.55, 0.8)))
    for v in bm.verts:
        p = v.co.copy()
        # broad shape + ridged detail + flat cleavage planes
        d = 0.75 + 0.35 * noise.fractal(p * 1.1 + off, 0.6, 2.0, 4)
        d += 0.08 * (1.0 - abs(noise.noise(p * 4.0 + off)))
        v.co = Vector((p.x * squash.x, p.y * squash.y, p.z * squash.z)) * d
        for k in range(3):
            n = Vector((math.sin(k * 2.1 + i), math.cos(k * 1.7 + i), 0.4 + 0.3 * k)).normalized()
            lim = 0.75 + 0.1 * k
            dist = v.co.dot(n)
            if dist > lim:
                v.co -= n * (dist - lim) * 0.85
    bm.normal_update()
    # vertex colour: darker in cavities, lichen tint on top, wet dark base
    col = bm.loops.layers.color.new("Col")
    for f in bm.faces:
        for loop in f.loops:
            v = loop.vert
            up = max(0.0, v.normal.z)
            cav = 0.75 + 0.25 * noise.noise(v.co * 3.0 + off)
            base = Vector((0.2, 0.19, 0.175)) * cav
            lichen = Vector((0.2, 0.21, 0.13))
            c = base.lerp(lichen, max(0.0, up - 0.6) * 0.8 * (0.5 + 0.5 * noise.noise(v.co * 2.0 + off)))
            if v.co.z < -0.2:
                c *= 0.7
            loop[col] = (c.x, c.y, c.z, 1.0)
    ob = new_object(f"Rock_{i}", bm, [vertex_colored("Rock", 0.9)])
    shade_smooth(ob, 0.9)
    ob.location.x = i * 3.0
    return ob


# ---------------------------------------------------------------------------- props
def life_ring():
    orange = pbr("RingOrange", (0.8, 0.22, 0.04), 0.55)
    white = pbr("RingWhite", (0.85, 0.85, 0.82), 0.5)
    rope = pbr("Rope", (0.7, 0.66, 0.55), 0.9)
    bm = bmesh.new()
    R, r, nu, nv = 0.38, 0.09, 48, 16
    verts = []
    for i in range(nu):
        a = i / nu * math.tau
        row = []
        for j in range(nv):
            b = j / nv * math.tau
            row.append(bm.verts.new(((R + r * math.cos(b)) * math.cos(a), (R + r * math.cos(b)) * math.sin(a), r * math.sin(b))))
        verts.append(row)
    for i in range(nu):
        for j in range(nv):
            f = bm.faces.new((verts[i][j], verts[(i + 1) % nu][j], verts[(i + 1) % nu][(j + 1) % nv], verts[i][(j + 1) % nv]))
            f.material_index = 0 if (i // 6) % 2 == 0 else 1
    ob = new_object("LifeRing", bm, [orange, white])
    shade_smooth(ob, 1.2)
    # grab-line loops
    bm = bmesh.new()
    for k in range(4):
        a = k / 4 * math.tau + math.tau / 16
        m = Matrix.Translation((math.cos(a) * (R + r), math.sin(a) * (R + r), 0)) @ Matrix.Rotation(a, 4, "Z") @ Matrix.Rotation(math.pi / 2, 4, "X")
        bmesh.ops.create_cone(bm, cap_ends=True, segments=8, radius1=0.012, radius2=0.012, depth=0.22, matrix=m)
    new_object("LifeRingRope", bm, [rope], parent=ob)
    return ob


def barrel():
    blue = pbr("BarrelBlue", (0.05, 0.16, 0.38), 0.45, 0.6)
    rust = pbr("Rust", (0.28, 0.12, 0.05), 0.85, 0.3)
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=28, radius1=0.29, radius2=0.29, depth=0.88)
    for v in bm.verts:  # slight belly + rolling hoops
        z = v.co.z
        s = 1.0 + 0.03 * math.cos(z / 0.44 * math.pi / 2)
        if abs(abs(z) - 0.15) < 0.02:
            s += 0.02
        v.co.x *= s
        v.co.y *= s
    for f in bm.faces:
        f.material_index = 1 if abs(f.calc_center_median().z) > 0.42 else 0
    ob = new_object("Barrel", bm, [blue, rust])
    shade_smooth(ob, 0.7)
    return ob


def buoy():
    orange = pbr("BuoyOrange", (0.85, 0.3, 0.05), 0.5)
    dark = pbr("BuoyDark", (0.05, 0.05, 0.05), 0.6, 0.4)
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=32, v_segments=16, radius=0.45)
    for v in bm.verts:
        v.co.z *= 0.8
    ob = new_object("Buoy", bm, [orange])
    shade_smooth(ob, 1.2)
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=10, radius1=0.035, radius2=0.025, depth=0.9, matrix=Matrix.Translation((0, 0, 0.75)))
    bmesh.ops.create_cone(bm, cap_ends=True, segments=10, radius1=0.12, radius2=0.12, depth=0.08, matrix=Matrix.Translation((0, 0, 1.18)))
    new_object("BuoyMast", bm, [dark], parent=ob)
    return ob


def crate():
    wood = pbr("Wood", (0.36, 0.25, 0.14), 0.85)
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=0.8)
    bmesh.ops.bevel(bm, geom=bm.edges[:], offset=0.03, segments=2, affect="EDGES")
    # plank grooves as slats
    ob = new_object("Crate", bm, [wood])
    bm = bmesh.new()
    for z in (-0.25, 0.0, 0.25):
        for s in (-1, 1):
            bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Translation((0, s * 0.405, z)) @ Matrix.Diagonal((0.82, 0.03, 0.08, 1.0)))
            bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Translation((s * 0.405, 0, z)) @ Matrix.Diagonal((0.03, 0.82, 0.08, 1.0)))
    new_object("CrateSlats", bm, [pbr("WoodDark", (0.22, 0.15, 0.08), 0.9)], parent=ob)
    return ob


def jerrycan():
    red = pbr("CanRed", (0.55, 0.06, 0.04), 0.4, 0.3)
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Diagonal((0.17, 0.35, 0.47, 1.0)))
    bmesh.ops.bevel(bm, geom=bm.edges[:], offset=0.025, segments=2, affect="EDGES")
    bmesh.ops.create_cone(bm, cap_ends=True, segments=10, radius1=0.03, radius2=0.03, depth=0.08, matrix=Matrix.Translation((0, 0.12, 0.26)))
    ob = new_object("Jerrycan", bm, [red])
    shade_smooth(ob, 0.8)
    return ob


# ---------------------------------------------------------------------------- helicopter base mesh
GUARDIAN_STATIONS = [  # z (forward), width, height, centre y, superellipse exponents (from src/models/HelicopterModel.js)
    (-10.6, 0.22, 0.32, 3.62, 2.2, 2.2), (-8.6, 0.42, 0.56, 3.38, 2.3, 2.3), (-5.6, 0.62, 0.8, 3.05, 2.4, 2.4),
    (-3.3, 1.1, 1.3, 2.62, 2.6, 2.8), (-2.2, 1.95, 1.95, 2.05, 3.0, 3.6), (-1.2, 2.32, 2.15, 1.7, 3.6, 4.2),
    (0.4, 2.36, 2.18, 1.68, 3.6, 4.2), (1.6, 2.3, 2.1, 1.62, 3.6, 4.2), (2.7, 2.16, 1.98, 1.56, 3.0, 3.6),
    (3.5, 1.95, 1.72, 1.45, 2.6, 3.0), (4.3, 1.55, 1.28, 1.3, 2.3, 2.6), (4.85, 1.05, 0.86, 1.2, 2.1, 2.3),
    (5.15, 0.5, 0.42, 1.14, 2.0, 2.0), (5.28, 0.05, 0.05, 1.12, 2.0, 2.0),
]


def superellipse_ring(bm, z, w, h, cy, nt, nb, n=32):
    ring = []
    for k in range(n):
        a = k / n * math.tau
        c, s = math.cos(a), math.sin(a)
        e = nt if s > 0 else nb
        x = (w / 2) * math.copysign(abs(c) ** (2 / e), c)
        y = (h / 2) * math.copysign(abs(s) ** (2 / e), s)
        # Blender: X left, Y forward (glTF -Z.. converted on export), Z up
        ring.append(bm.verts.new((x, z, cy + y)))
    return ring


def guardian():
    orange = pbr("Paint_Orange", (0.58, 0.14, 0.035), 0.38, 0.0)
    white = pbr("Paint_White", (0.82, 0.82, 0.8), 0.4)
    glass = pbr("Glass", (0.02, 0.03, 0.035), 0.05, 0.0)
    metal = pbr("Metal", (0.5, 0.5, 0.52), 0.35, 1.0)
    dark = pbr("DarkMetal", (0.06, 0.06, 0.065), 0.5, 0.6)
    rubber = pbr("Rubber", (0.02, 0.02, 0.02), 0.85)
    lamp = pbr("Lamp", (1.0, 0.97, 0.9), 0.1, 0.0, emissive=(1.0, 0.95, 0.85))

    root = bpy.data.objects.new("HR60_Guardian", None)
    bpy.context.scene.collection.objects.link(root)
    # modelled nose toward +Y; turning the root 180 degrees puts the nose on glTF +Z and the
    # starboard side on -X, matching the game's model space (+Z forward, +X port)
    root.rotation_euler = (0.0, 0.0, math.pi)

    # fuselage loft
    bm = bmesh.new()
    rings = [superellipse_ring(bm, *st) for st in GUARDIAN_STATIONS]
    for i in range(len(rings) - 1):
        a, b = rings[i], rings[i + 1]
        n = len(a)
        for k in range(n):
            f = bm.faces.new((a[k], a[(k + 1) % n], b[(k + 1) % n], b[k]))
            zc = f.calc_center_median().y
            up = f.calc_center_median().z
            if zc < -9.0:
                f.material_index = 1  # white tail band
            elif zc > 3.2 and up > 1.55:
                f.material_index = 2  # windscreen
            else:
                f.material_index = 0
    bm.faces.new(rings[0][::-1])
    body = new_object("Fuselage", bm, [orange, white, glass], parent=root)
    shade_smooth(body, 0.8)

    # engine cowling hump + exhausts
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Translation((0, -0.35, 2.95)) @ Matrix.Diagonal((1.45, 4.6, 0.72, 1.0)))
    bmesh.ops.bevel(bm, geom=bm.edges[:], offset=0.22, segments=4, affect="EDGES")
    for sx in (-0.74, 0.74):
        bmesh.ops.create_cone(bm, cap_ends=True, segments=16, radius1=0.34, radius2=0.3, depth=2.9, matrix=Matrix.Translation((sx, -0.5, 2.86)) @ Matrix.Rotation(math.pi / 2, 4, "X"))
    hump = new_object("EngineCowling", bm, [orange], parent=root)
    shade_smooth(hump, 0.7)

    # vertical fin
    bm = bmesh.new()
    prof = [(-9.25, 3.3), (-10.75, 3.6), (-10.9, 4.95), (-10.2, 4.95)]
    top = [bm.verts.new((0.09, z, y)) for z, y in prof]
    bot = [bm.verts.new((-0.09, z, y)) for z, y in prof]
    bm.faces.new(top)
    bm.faces.new(bot[::-1])
    for k in range(4):
        bm.faces.new((top[k], bot[k], bot[(k + 1) % 4], top[(k + 1) % 4]))
    new_object("TailFin", bm, [orange], parent=root)

    # main rotor: hub + 4 blades under an empty named MainRotor (spins about local Z / glTF Y)
    mr = bpy.data.objects.new("MainRotor", None)
    bpy.context.scene.collection.objects.link(mr)
    mr.parent = root
    mr.location = (0, 0.25, 3.72)
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=20, radius1=0.42, radius2=0.3, depth=0.36)
    bmesh.ops.create_cone(bm, cap_ends=True, segments=12, radius1=0.12, radius2=0.12, depth=0.7, matrix=Matrix.Translation((0, 0, -0.4)))
    new_object("MainRotorHub", bm, [dark], parent=mr)
    for k in range(4):
        bm = bmesh.new()
        a = k / 4 * math.tau
        rot = Matrix.Rotation(a, 4, "Z")
        bmesh.ops.create_cube(bm, size=1.0, matrix=rot @ Matrix.Translation((4.3, 0, 0.05)) @ Matrix.Rotation(-0.08, 4, "X") @ Matrix.Diagonal((7.9, 0.53, 0.07, 1.0)))
        bl = new_object(f"Blade_{k}", bm, [dark], parent=mr)
        bm = bmesh.new()
        bmesh.ops.create_cube(bm, size=1.0, matrix=rot @ Matrix.Translation((8.05, 0, 0.05)) @ Matrix.Diagonal((0.32, 0.54, 0.075, 1.0)))
        new_object(f"BladeTip_{k}", bm, [white], parent=bl)

    # tail rotor (spins about local X)
    tr = bpy.data.objects.new("TailRotor", None)
    bpy.context.scene.collection.objects.link(tr)
    tr.parent = root
    tr.location = (0.42, -10.05, 4.05)
    for k in range(4):
        bm = bmesh.new()
        a = k / 4 * math.tau
        bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Rotation(a, 4, "X") @ Matrix.Translation((0, 0, 0.85)) @ Matrix.Diagonal((0.04, 0.2, 1.6, 1.0)))
        new_object(f"TailBlade_{k}", bm, [dark], parent=tr)

    # landing gear
    gear = bpy.data.objects.new("Gear", None)
    bpy.context.scene.collection.objects.link(gear)
    gear.parent = root
    bm = bmesh.new()
    for sx in (-1.28, 1.28):
        bmesh.ops.create_cone(bm, cap_ends=True, segments=24, radius1=0.38, radius2=0.38, depth=0.24, matrix=Matrix.Translation((sx, 2.85, 0.38)) @ Matrix.Rotation(math.pi / 2, 4, "Y"))
    bmesh.ops.create_cone(bm, cap_ends=True, segments=18, radius1=0.2, radius2=0.2, depth=0.14, matrix=Matrix.Translation((0, -8.55, 0.95)) @ Matrix.Rotation(math.pi / 2, 4, "Y"))
    new_object("Wheels", bm, [rubber], parent=gear)
    bm = bmesh.new()
    for sx in (-1.0, 1.0):
        bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Translation((sx * 1.05, 2.85, 0.75)) @ Matrix.Rotation(sx * 0.6, 4, "Y") @ Matrix.Diagonal((0.1, 0.12, 0.9, 1.0)))
    new_object("GearStruts", bm, [metal], parent=gear)

    # searchlight turret + winch
    sl = bpy.data.objects.new("Searchlight", None)
    bpy.context.scene.collection.objects.link(sl)
    sl.parent = root
    sl.location = (0.32, 4.15, 0.5)
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=16, v_segments=10, radius=0.2)
    new_object("SearchlightHead", bm, [dark], parent=sl)
    bm = bmesh.new()
    bmesh.ops.create_circle(bm, cap_ends=True, segments=16, radius=0.15, matrix=Matrix.Translation((0, 0.19, 0)) @ Matrix.Rotation(-math.pi / 2, 4, "X"))
    new_object("SearchlightLens", bm, [lamp], parent=sl)

    wn = bpy.data.objects.new("Winch", None)
    bpy.context.scene.collection.objects.link(wn)
    wn.parent = root
    wn.location = (1.02, -0.35, 2.62)
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Translation((0.2, 0, 0)) @ Matrix.Diagonal((0.55, 0.22, 0.18, 1.0)))
    bmesh.ops.create_cone(bm, cap_ends=True, segments=14, radius1=0.16, radius2=0.16, depth=0.4, matrix=Matrix.Translation((0.5, 0, -0.1)) @ Matrix.Rotation(math.pi / 2, 4, "X"))
    new_object("WinchArm", bm, [white], parent=wn)
    return root


# ---------------------------------------------------------------------------- main
def main():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else sys.argv[1:]
    out = "public/models"
    if "--out" in argv:
        out = argv[argv.index("--out") + 1]
    here = os.path.dirname(os.path.abspath(__file__))
    if not os.path.isabs(out):
        out = os.path.join(os.path.dirname(here), out)

    rnd = random.Random(7)
    reset_scene()
    rocks = [make_rock(i, rnd) for i in range(4)]
    export(os.path.join(out, "rocks.glb"), rocks)

    reset_scene()
    props = [life_ring(), barrel(), buoy(), crate(), jerrycan()]
    for i, p in enumerate(props):
        p.location.x = i * 1.5
    export(os.path.join(out, "props.glb"), props)

    if "--heli" in argv:
        reset_scene()
        g = guardian()
        export(os.path.join(here, "out", "guardian_base.glb"), [g])


if __name__ == "__main__":
    main()
