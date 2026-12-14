"""Build the neo-city props in Blender: an aerocar for the sky lanes, a
security drone, a mech dragon and an advertising airship.

Each is a signed-distance sculpt (the same toolkit as the hero), polygonized,
then decimated in Blender. Per-vertex attributes tell the shaders what each
part is (_PART) and, on the dragon, where it sits along the spine (_SPINE)
and out along a wing (_WING), so the body can undulate and the wings beat
in the vertex shader.

    python scripts/props.py art/props.glb      (bpy 4.2 and scikit-image)
"""
import json
import math
import struct
import sys
from pathlib import Path

import numpy as np
from skimage.measure import marching_cubes

import bpy

sys.path.insert(0, str(Path(__file__).parent))
from hero import ellipsoid, round_cone, box, smin, smax, rot_z, unit, GLB  # noqa: E402


def rot_x(deg):
    t = math.radians(deg)
    c, s = math.cos(t), math.sin(t)
    return np.array(((1, 0, 0), (0, c, -s), (0, s, c)))


def rot_y(deg):
    t = math.radians(deg)
    c, s = math.cos(t), math.sin(t)
    return np.array(((c, 0, s), (0, 1, 0), (-s, 0, c)))


class Sculpt:
    """A list of signed-distance primitives, smooth-unioned in order."""
    def __init__(self, voxel, lo, hi):
        self.voxel, self.lo, self.hi = voxel, np.asarray(lo, float), np.asarray(hi, float)
        self.prims = []

    def add(self, fn, lo, hi, k, part, op='union'):
        self.prims.append(dict(fn=fn, lo=np.asarray(lo, float), hi=np.asarray(hi, float), k=k, part=part, op=op))

    def ellipsoid(self, c, r, k, part, basis=None, op='union'):
        c = np.asarray(c, float)
        m = max(r)
        self.add(lambda p: ellipsoid(p, c, r, basis), c - m, c + m, k, part, op)

    def cone(self, a, b, r1, r2, k, part, op='union'):
        a, b = np.asarray(a, float), np.asarray(b, float)
        m = max(r1, r2)
        self.add(lambda p: round_cone(p, a, b, r1, r2), np.minimum(a, b) - m, np.maximum(a, b) + m, k, part, op)

    def box(self, c, half, basis, r, k, part, op='union'):
        c = np.asarray(c, float)
        m = max(half)*1.75
        self.add(lambda p: box(p, c, half, basis, r), c - m, c + m, k, part, op)

    def build(self, ratio_faces):
        v = self.voxel
        shape = np.ceil((self.hi - self.lo)/v).astype(int) + 1
        D = np.full(shape, 1., np.float32)
        for prim in self.prims:
            pad = prim['k']*1.5 + 4*v
            i0 = np.clip(np.floor((prim['lo'] - pad - self.lo)/v).astype(int), 0, shape - 1)
            i1 = np.clip(np.ceil((prim['hi'] + pad - self.lo)/v).astype(int) + 1, 0, shape)
            axes = [self.lo[j] + v*np.arange(i0[j], i1[j]) for j in range(3)]
            X, Y, Z = np.meshgrid(*axes, indexing='ij')
            p = np.stack((X.ravel(), Y.ravel(), Z.ravel()), axis=-1)
            d = prim['fn'](p).reshape(X.shape).astype(np.float32)
            block = D[i0[0]:i1[0], i0[1]:i1[1], i0[2]:i1[2]]
            if prim['op'] == 'subtract':
                block[...] = smax(block, -d, prim['k'])
            elif prim['op'] == 'intersect':
                block[...] = smax(block, d, prim['k'])
            else:
                block[...] = smin(block, d, prim['k'])
        verts, faces, _, _ = marching_cubes(D, 0., spacing=(v,)*3, allow_degenerate=False)
        verts += self.lo
        tri = verts[faces]
        if np.einsum('ij,ij->i', tri[:, 0], np.cross(tri[:, 1], tri[:, 2])).sum() < 0:
            faces = faces[:, ::-1]
        return decimate(verts, faces, ratio_faces)

    def parts(self, points):
        best = np.full(len(points), np.inf)
        part = np.zeros(len(points))
        for prim in self.prims:
            if prim['op'] != 'union':
                continue
            d = prim['fn'](points)
            closer = d < best - 1e-5
            best = np.where(closer, d, best)
            part = np.where(closer, prim['part'], part)
        return part


def decimate(verts, faces, target):
    mesh = bpy.data.meshes.new('prop')
    mesh.from_pydata([(x, -z, y) for x, y, z in verts], [], faces.tolist())
    mesh.validate()
    obj = bpy.data.objects.new('prop', mesh)
    bpy.context.scene.collection.objects.link(obj)
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    relax = obj.modifiers.new('relax', 'CORRECTIVE_SMOOTH')
    relax.iterations = 3
    relax.use_only_smooth = True
    reduce = obj.modifiers.new('reduce', 'DECIMATE')
    reduce.ratio = min(1., target/len(faces))
    reduce.use_collapse_triangulate = True
    bpy.ops.object.modifier_apply(modifier='relax')
    bpy.ops.object.modifier_apply(modifier='reduce')
    for poly in mesh.polygons:
        poly.use_smooth = True
    mesh.calc_loop_triangles()
    points = np.array([(v.co.x, v.co.z, -v.co.y) for v in mesh.vertices], np.float32)
    normals = np.array([(v.normal.x, v.normal.z, -v.normal.y) for v in mesh.vertices], np.float32)
    tris = np.array([t.vertices[:] for t in mesh.loop_triangles], np.uint32).ravel()
    bpy.data.objects.remove(obj)
    return points, normals, tris


# ------------------------------------------------------------------ aerocar
# Parts: 0 paint, 1 canopy glass, 2 headlight strip, 3 thrusters, 4 underglow.
def aerocar():
    s = Sculpt(.045, (-1.3, -.1, -2.7), (1.3, 1.5, 2.7))
    flat = np.eye(3)
    s.ellipsoid((0, .55, .05), (.98, .36, 2.35), .25, 0)
    s.box((0, .5, -.2), (.9, .26, 1.9), flat, .22, .3, 0)
    s.ellipsoid((0, .9, .25), (.66, .34, 1.15), .12, 1)
    for x in (-1, 1):
        s.cone((x*.88, .42, -1.0), (x*.92, .42, -2.45), .3, .26, .1, 0)
        s.ellipsoid((x*.93, .42, -2.45), (.2, .2, .06), .03, 3)
        s.box((x*.55, .55, 2.12), (.26, .04, .08), flat, .03, .02, 2)
        s.box((x*.7, .62, -2.28), (.22, .06, .05), flat, .03, .02, 3)
        s.box((x*.45, .2, .2), (.2, .05, 1.4), flat, .04, .05, 4)
    # A wedge nose: cut the top front away at a slant.
    s.box((0, 1.25, 2.3), (1.4, .5, 1.0), rot_x(-24), .05, .08, 0, op='subtract')
    s.box((0, .73, -2.38), (.9, .08, .2), rot_x(18), .03, .05, 0)
    return s, s.build(1400)


# -------------------------------------------------------------------- drone
# Parts: 0 shell, 1 dark rotor ring, 2 red lamp, 3 cyan eye.
def drone():
    s = Sculpt(.02, (-.8, -.35, -.8), (.8, .35, .8))
    flat = np.eye(3)
    s.ellipsoid((0, 0, 0), (.3, .16, .38), .05, 0)
    s.ellipsoid((0, -.1, .22), (.11, .07, .1), .03, 3)
    for a in range(4):
        t = math.radians(45 + 90*a)
        tip = np.array((math.sin(t)*.55, .05, math.cos(t)*.55))
        s.cone((0, .02, 0), tip, .05, .035, .04, 0)
        s.box(tip, (.22, .025, .22), flat, .02, .02, 1)
        s.box(tip, (.19, .04, .19), flat, .02, .01, 1, op='subtract')
    s.ellipsoid((0, .17, -.1), (.05, .04, .05), .02, 2)
    return s, s.build(500)


# ------------------------------------------------------------------- dragon
# Parts: 0 armour, 1 dark joints, 2 glowing eyes and vents, 3 wing membrane,
# 4 wing struts. Length about 40 m, head toward +Z, wingspan about 46 m.
def dragon():
    s = Sculpt(.16, (-24, -6, -24), (24, 7.2, 23.6))
    flat = np.eye(3)
    # Torso and chest plates.
    s.ellipsoid((0, 0, 4), (2.6, 2.1, 6.2), .8, 0)
    s.ellipsoid((0, -.9, 6.5), (2.0, 1.4, 3.4), .6, 0)
    for z in np.linspace(-1, 9, 6):
        s.ellipsoid((0, 1.9, z), (1.4, .5, .95), .3, 0)
        s.cone((0, 2.1, z), (0, 3.3, z - 1.2), .45, .05, .2, 0)
    # Neck: armoured rings and dorsal spikes.
    neck = [np.array((0, .8 + .55*i, 10 + 1.35*i)) for i in range(7)]
    for i, c in enumerate(neck):
        r = 1.35 - .07*i
        s.ellipsoid(c, (r, r*.9, .75), .25, 0)
        s.ellipsoid(c + (0, 0, .7), (r*.75, r*.7, .5), .15, 1)
        s.cone(c + (0, r*.8, 0), c + (0, r*.8 + 1.0, -.9), .3, .04, .15, 0)
    # Head: a long armoured skull, jaw, horns and glowing eyes.
    h = np.array((0, 4.8, 19.8))
    s.ellipsoid(h, (1.25, 1.0, 2.2), .35, 0)
    s.ellipsoid(h + (0, -.55, 1.2), (.85, .5, 1.9), .3, 0)
    s.ellipsoid(h + (0, -1.05, .7), (.7, .35, 1.6), .25, 1)
    for x in (-1, 1):
        s.cone(h + (x*.8, .7, -.6), h + (x*1.6, 1.9, -3.6), .32, .04, .2, 0)
        s.cone(h + (x*.5, .9, -.9), h + (x*.7, 1.7, -3.1), .2, .03, .15, 0)
        s.ellipsoid(h + (x*.72, .35, .9), (.22, .12, .35), .05, 2)
    # Tail: tapering rings to a blade.
    for i in range(16):
        z = -2.2 - 1.3*i
        r = 1.8*(1 - i/17.5) + .2
        c = np.array((0, .2 - .08*i, z))
        s.ellipsoid(c, (r, r*.85, .8), .22, 0)
        s.ellipsoid(c + (0, 0, -.65), (r*.7, r*.65, .4), .1, 1)
        if i % 2 == 0:
            s.cone(c + (0, r*.8, 0), c + (0, r*.8 + .9*(1 - i/18), -.8), .25*(1 - i/20) + .05, .03, .1, 0)
    tip = np.array((0, -1.1, -23.2))
    s.box(tip, (1.6, .12, .9), flat, .08, .2, 0)
    # Legs, folded for flight.
    for x in (-1, 1):
        s.cone((x*1.9, -1.2, 7.5), (x*2.3, -3.0, 8.8), .7, .45, .3, 0)
        s.cone((x*2.3, -3.0, 8.8), (x*2.1, -3.6, 10.2), .45, .3, .2, 1)
        s.cone((x*2.0, -1.0, 1.0), (x*2.5, -2.8, -.8), .9, .55, .35, 0)
        s.cone((x*2.5, -2.8, -.8), (x*2.2, -2.6, -3.4), .55, .35, .25, 1)
        # Vents along the flanks.
        for z in (2.0, 4.0, 6.0):
            s.box((x*2.45, -.2, z), (.12, .5, .25), flat, .05, .1, 2)
    # Wings: a forearm and three long fingers carry membrane panels.
    for x in (-1, 1):
        shoulder = np.array((x*2.0, 1.6, 7.0))
        elbow = np.array((x*9.5, 3.2, 5.5))
        wrist = np.array((x*15.0, 2.6, 7.5))
        s.cone(shoulder, elbow, .8, .55, .3, 4)
        s.cone(elbow, wrist, .55, .4, .25, 4)
        fingers = [np.array((x*23.0, 1.4, 4.0)), np.array((x*20.5, .4, -3.0)), np.array((x*13.5, .3, -7.5))]
        for f in fingers:
            s.cone(wrist, f, .32, .08, .15, 4)
        s.cone(wrist, wrist + (x*.4, 1.6, 1.4), .3, .03, .1, 4)
        # Membrane: thin slabs filling the triangles between struts.
        panels = [(elbow, wrist, fingers[0]), (wrist, fingers[0], fingers[1]),
                  (wrist, fingers[1], fingers[2]), (elbow, wrist, fingers[2]),
                  (shoulder, elbow, fingers[2]), (shoulder, fingers[2], np.array((x*2.2, .6, -1.5)))]
        for a, b, c in panels:
            add_panel(s, a, b, c, .14, 3)
    return s, s.build(16000)


def add_panel(s, a, b, c, half, part):
    a, b, c = map(np.asarray, (a, b, c))
    n = unit(np.cross(b - a, c - a))

    def fn(p):
        q = p - a
        dist = np.abs(q @ n) - half
        # Inside the triangle, measured in its plane, slightly scalloped.
        edges = []
        for u, v in ((a, b), (b, c), (c, a)):
            e = v - u
            inward = unit(np.cross(n, e))
            if np.dot(inward, (a + b + c)/3 - u) < 0:
                inward = -inward
            edges.append(-((p - u) @ inward))
        inside = np.maximum.reduce(edges)
        return np.maximum(dist, inside)
    lo = np.minimum.reduce((a, b, c)) - .5
    hi = np.maximum.reduce((a, b, c)) + .5
    s.add(fn, lo, hi, .12, part)


# ------------------------------------------------------------------ airship
# Parts: 0 hull, 1 dark gondola and fins, 2 screens, 3 lamps.
def airship():
    s = Sculpt(.3, (-8.5, -8.5, -24), (8.5, 7.5, 24))
    flat = np.eye(3)
    s.ellipsoid((0, 0, 0), (6.2, 6.0, 22.0), 1.0, 0)
    for x, y in ((1, 0), (-1, 0), (0, 1), (0, -1)):
        s.box((x*5.2, y*5.0, -17.5), (max(.25, abs(x)*2.6), max(.25, abs(y)*2.6), 2.8), flat, .2, .8, 1)
    s.box((0, -6.6, 2.0), (1.4, .9, 4.5), flat, .5, .8, 1)
    for x in (-1, 1):
        s.box((x*5.75, .3, 1.5), (.35, 3.2, 8.5), flat, .2, .4, 2)
    s.ellipsoid((0, 0, 21.6), (.5, .5, .5), .2, 3)
    return s, s.build(4200)


# ------------------------------------------------------------------ greenery
# Parts: 0 leaves, 1 bark. Rooftop gardens: a round shrub and a small tree.
def bush():
    s = Sculpt(.05, (-1.2, -.1, -1.2), (1.2, 1.5, 1.2))
    for (x, y, z, r) in ((0, .55, 0, .62), (.45, .45, .2, .45), (-.4, .5, -.25, .48), (.1, .95, -.1, .42), (-.2, .4, .45, .4)):
        s.ellipsoid((x, y, z), (r, r*.85, r), .18, 0)
    return s, s.build(170)


def tree():
    s = Sculpt(.08, (-2.4, -.1, -2.4), (2.4, 6.2, 2.4))
    s.cone((0, 0, 0), (.15, 2.8, .1), .2, .12, .1, 1)
    s.cone((.1, 2.2, .05), (1.0, 3.4, .4), .1, .06, .08, 1)
    for (x, y, z, r) in ((0, 3.9, 0, 1.5), (1.0, 3.5, .5, 1.0), (-.9, 3.4, -.4, 1.05), (.2, 4.8, -.3, 1.0), (-.3, 3.3, .9, .9)):
        s.ellipsoid((x, y, z), (r, r*.75, r), .35, 0)
    return s, s.build(300)


def main(out):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    glb = GLB()
    glb.data['nodes'] = []
    glb.data['scenes'] = [{'nodes': []}]
    for name, make in (('Aerocar', aerocar), ('Drone', drone), ('Dragon', dragon), ('Airship', airship),
                       ('Bush', bush), ('Tree', tree)):
        sculpt, (points, normals, tris) = make()
        attributes = dict(POSITION=glb.array(points, 'VEC3', bounds=True), NORMAL=glb.array(normals, 'VEC3'),
                          _PART=glb.array(sculpt.parts(points.astype(float)).astype(np.float32), 'SCALAR'))
        if name == 'Dragon':
            # Spine: 0 at the snout, 1 at the tail tip. Wing: how far out along a wing.
            spine = np.clip((23. - points[:, 2])/(23. + 23.5), 0, 1)
            wing = np.clip((np.abs(points[:, 0]) - 2.0)/21.0, 0, 1)*np.sign(points[:, 0])
            attributes['_SPINE'] = glb.array(spine.astype(np.float32), 'SCALAR')
            attributes['_WING'] = glb.array(wing.astype(np.float32), 'SCALAR')
        index = glb.array(tris, 'SCALAR', '<u2' if len(points) < 65536 else '<u4')
        glb.data['meshes'].append(dict(name=name, primitives=[dict(attributes=attributes, indices=index)]))
        glb.data['nodes'].append(dict(name=name, mesh=len(glb.data['meshes']) - 1))
        glb.data['scenes'][0]['nodes'].append(len(glb.data['nodes']) - 1)
        print(name, len(points), 'vertices', len(tris)//3, 'triangles', flush=True)
    out.parent.mkdir(parents=True, exist_ok=True)
    glb.write(out)
    print('props', len(glb.blob)//1024, 'KiB', flush=True)


if __name__ == '__main__':
    main(Path(sys.argv[1] if len(sys.argv) > 1 else 'art/props.glb').resolve())
