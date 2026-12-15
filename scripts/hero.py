"""Build the VANTA hero: a sculpted suit, rigged for swing's animation code.

The suit is a continuous signed-distance sculpt. Blender decimates and
weights it. The cowl fins, eyes and gloves use separate sharp edges
attached to the same rig. The bone names and bind pose follow the rig that
swing's procedural animation expects: an A-pose with the arms 45 degrees
below horizontal, feet on the floor, facing +Z.

    pip install bpy==4.2.0 scikit-image      (Python 3.11)
    python scripts/hero.py art/hero.glb

Coordinates are glTF metres: +Y up, +Z forward, +X the hero's left.
"""
import json
import math
import struct
import sys
import time
from pathlib import Path

import numpy as np
from skimage.measure import marching_cubes

import bpy
from flightkit import silhouette, grapple

VOXEL = .003
TARGET_FACES = 82000
C45 = math.cos(math.radians(45))
FORWARD = np.array((0., 0., 1.))


def unit(v):
    v = np.asarray(v, float)
    return v/np.linalg.norm(v)


# ---------------------------------------------------------------- skeleton
JOINTS = {}          # name -> (parent, position)
FRAMES = {}          # name -> 3x3 bind rotation (columns are the local axes)


def joint(name, parent, p):
    JOINTS[name] = (parent, np.asarray(p, float))


def skeleton():
    joint('root', None, (0, 0, 0))
    joint('hip', 'root', (0, .985, -.005))
    joint('spine_01', 'hip', (0, 1.06, -.01))
    joint('spine_02', 'spine_01', (0, 1.17, -.016))
    joint('spine_03', 'spine_02', (0, 1.30, -.012))
    joint('neck', 'spine_03', (0, 1.505, -.018))
    joint('head', 'neck', (0, 1.585, -.004))
    joint('head_end', 'head', (0, 1.80, 0))
    arms = {}
    for side, k in ((1, '_l'), (-1, '_r')):
        U = np.array((side*.185, 1.455, -.015))
        d = np.array((side*C45, -C45, 0.))
        n = np.array((-side*C45, -C45, 0.))       # palm normal
        E = U + d*.295
        H = E + d*.265
        joint('shoulder'+k, 'spine_03', (side*.028, 1.448, .022))
        joint('upperarm'+k, 'shoulder'+k, U)
        joint('lowerarm'+k, 'upperarm'+k, E)
        joint('hand'+k, 'lowerarm'+k, H)
        digits = {}
        for name, z, along, lens in (('index', .031, .094, (.043, .026, .022)),
                                     ('middle', .010, .097, (.047, .029, .023)),
                                     ('ring', -.011, .093, (.044, .027, .022)),
                                     ('pinky', -.030, .085, (.034, .022, .019))):
            base = H + d*along + FORWARD*z
            direction = unit(d + FORWARD*z*2.)
            digits[name] = (base, direction, lens)
        thumb = H + d*.03 + FORWARD*.026 + n*.01
        digits['thumb'] = (thumb, unit(d*.8 + FORWARD*.5 + n*.3), (.038, .031, .026))
        for name, (base, direction, lens) in digits.items():
            p = base
            parent = 'hand'+k
            for i, length in enumerate(lens + (0,)):
                key = f'{name}_0{i+1}{k}' if i < 3 else f'{name}_end{k}'
                joint(key, parent, p)
                parent = key
                p = p + direction*length
        P = np.array((side*.092, .935, 0.))
        K = np.array((side*.098, .50, .016))
        A = np.array((side*.104, .088, -.038))
        joint('upperleg'+k, 'hip', P)
        joint('lowerleg'+k, 'upperleg'+k, K)
        joint('lowerleg_twist'+k, 'lowerleg'+k, K + (A-K)*.5)
        joint('foot'+k, 'lowerleg'+k, A)
        joint('ball'+k, 'foot'+k, (side*.113, .026, .098))
        joint('foot_end'+k, 'ball'+k, (side*.118, .022, .182))
        arms[side] = dict(U=U, E=E, H=H, d=d, n=n, digits=digits, P=P, K=K, A=A)
    return arms


def children(name):
    return [k for k, (p, _) in JOINTS.items() if p == name]


def frames(arms):
    """Bind orientations. Only the digits rotate about their own axes in
    swing's code: they curl about local +Z toward the palm and spread about
    local Y, with the two hands mirrored. Every other bone is posed in
    world terms, so its axes just follow the bone."""
    for name, (parent, p) in JOINTS.items():
        kids = children(name)
        side = -1 if name.endswith('_r') else 1
        digit = name.split('_')[0] in ('thumb', 'index', 'middle', 'ring', 'pinky')
        if digit:
            tip = JOINTS[kids[0]][1] if kids else p + (p - JOINTS[parent][1])
            d = unit(tip - p)
            n = arms[side]['n']
            if name.startswith('thumb'):
                n = unit(arms[side]['n']*.5 - FORWARD*.85)
            n = unit(n - d*np.dot(n, d))
            z = unit(np.cross(d, n))
            # Left digits point +X to the tip with +Y toward the palm; the
            # right hand mirrors both (climb.js places the finger pads so).
            y = n if side > 0 else -n
            x = np.cross(y, z)
            FRAMES[name] = np.column_stack((x, y, z))
            continue
        if name == 'root' or not kids:
            FRAMES[name] = np.eye(3)
            continue
        x = unit(JOINTS[kids[0]][1] - p)
        ref = FORWARD if abs(x[2]) < .9 else np.array((0., 1., 0.))
        z = unit(ref - x*np.dot(ref, x))
        y = np.cross(z, x)
        FRAMES[name] = np.column_stack((x, y, z))


# -------------------------------------------------------------- the sculpt
def smin(a, b, k):
    h = np.clip(.5 + .5*(b - a)/k, 0, 1)
    return b + (a - b)*h - k*h*(1 - h)


def smax(a, b, k):
    return -smin(-a, -b, k)


def ellipsoid(p, c, r, basis=None):
    q = p - c
    if basis is not None:
        q = q @ basis
    r = np.asarray(r, float)
    k0 = np.linalg.norm(q/r, axis=-1)
    k1 = np.linalg.norm(q/(r*r), axis=-1)
    return k0*(k0 - 1)/np.maximum(k1, 1e-9)


def round_cone(p, a, b, r1, r2, squash=None):
    a = np.asarray(a, float)
    b = np.asarray(b, float)
    q = p - a
    if squash is not None:
        # Scale one axis about the cone's own axis.
        axis, factor = squash
        along = q @ axis
        q = q + np.outer(along, axis)*(1/factor - 1)
    ba = b - a
    l2 = ba @ ba
    rr = r1 - r2
    a2 = l2 - rr*rr
    il2 = 1/l2
    y = q @ ba
    z = y - l2
    x2 = np.sum((q*l2 - np.outer(y, ba))**2, axis=-1)
    y2 = y*y*l2
    z2 = z*z*l2
    k = np.sign(rr)*rr*rr*x2
    d = (np.sqrt(np.maximum(x2*a2*il2, 0)) + y*rr)*il2 - r1
    d = np.where(np.sign(y)*a2*y2 < k, np.sqrt(x2 + y2)*il2 - r1, d)
    d = np.where(np.sign(z)*a2*z2 > k, np.sqrt(x2 + z2)*il2 - r2, d)
    return d*(squash[1] if squash else 1)


def box(p, c, half, basis, r):
    q = np.abs((p - c) @ basis) - (np.asarray(half) - r)
    return np.linalg.norm(np.maximum(q, 0), axis=-1) + np.minimum(q.max(axis=-1), 0) - r


def rot_z(deg):
    t = math.radians(deg)
    c, s = math.cos(t), math.sin(t)
    return np.array(((c, -s, 0), (s, c, 0), (0, 0, 1.)))


def basis_from(x, y_hint):
    x = unit(x)
    y = unit(np.asarray(y_hint) - x*np.dot(y_hint, x))
    return np.column_stack((x, y, np.cross(x, y)))


PARTS = ('suit', 'mask', 'glove', 'boot', 'belt', 'sole')
PRIMS = []


def add(kind, k, part, *args, op='union', reach=None, **kw):
    PRIMS.append(dict(kind=kind, k=k, part=PARTS.index(part), args=args, kw=kw, op=op, reach=reach))


def bounds(prim):
    kind, args = prim['kind'], prim['args']
    if kind == 'ellipsoid':
        c, r = np.asarray(args[0]), max(args[1])
        lo, hi = c - r, c + r
    elif kind == 'cone':
        a, b, r1, r2 = np.asarray(args[0]), np.asarray(args[1]), args[2], args[3]
        r = max(r1, r2)*(2.2 if 'squash' in prim['kw'] else 1)
        lo, hi = np.minimum(a, b) - r, np.maximum(a, b) + r
    elif kind == 'box':
        c, half = np.asarray(args[0]), max(args[1])*1.8
        lo, hi = c - half, c + half
    elif kind == 'loft':
        t = args[0]
        r = t[:, 1].max()
        lo = np.array((-r, t[0, 0], (t[:, 3] - t[:, 2]).min()))
        hi = np.array((r, t[-1, 0], (t[:, 3] + t[:, 2]).max()))
    elif kind == 'band':
        c, rx, rz, h = args
        lo = np.array((c[0]-rx, c[1]-h, c[2]-rz)) - .01
        hi = np.array((c[0]+rx, c[1]+h, c[2]+rz)) + .01
    pad = prim['k']*1.5 + 4*VOXEL
    return lo - pad, hi + pad


def evaluate(prim, p):
    kind, args, kw = prim['kind'], prim['args'], prim['kw']
    if kind == 'ellipsoid':
        return ellipsoid(p, *args, **kw)
    if kind == 'cone':
        return round_cone(p, *args, **kw)
    if kind == 'box':
        return box(p, *args, **kw)
    if kind == 'band':
        c, rx, rz, h = args
        q = p - np.asarray(c)
        ring = (np.hypot(q[:, 0]/rx, q[:, 2]/rz) - 1)*min(rx, rz)
        return np.maximum(ring, np.abs(q[:, 1]) - h)
    if kind == 'loft':
        table = args[0]
        y = p[:, 1]
        rx, rz, cz = (np.interp(y, table[:, 0], table[:, j]) for j in (1, 2, 3))
        qx, qz = p[:, 0]/rx, (p[:, 2] - cz)/rz
        k0 = np.hypot(qx, qz)
        k1 = np.hypot(qx/rx, qz/rz)
        d = k0*(k0 - 1)/np.maximum(k1, 1e-9)
        return np.maximum(d, np.maximum(table[0, 0] - y, y - table[-1, 0]))


def spline(rows, step=.004):
    """Catmull-Rom through the profile rows, so the loft has no creases."""
    rows = np.asarray(rows, float)
    pts = np.vstack((rows[:1]*2 - rows[1:2], rows, rows[-1:]*2 - rows[-2:-1]))
    out = []
    for i in range(1, len(pts) - 2):
        p0, p1, p2, p3 = pts[i-1:i+3]
        n = max(2, int((p2[0] - p1[0])/step))
        for t in np.linspace(0, 1, n, endpoint=False):
            t2, t3 = t*t, t*t*t
            out.append(.5*((2*p1) + (-p0 + p2)*t + (2*p0 - 5*p1 + 4*p2 - p3)*t2 +
                           (-p0 + 3*p1 - 3*p2 + p3)*t3))
    out.append(pts[-2])
    return np.array(out)


def sculpt(arms):
    # A single section from the pelvic arch to the base of the neck.
    # Set the hip high, taper the ribcage to the obliques, keep the sternum
    # forward and pull the waist into the lumbar curve in profile.
    add('loft', .021, 'suit', spline([
        (.851, .041, .050, -.004),
        (.897, .114, .091, -.012),
        (.956, .124, .098, -.015),
        (1.005, .119, .097, -.009),
        (1.071, .112, .089, .001),
        (1.133, .115, .097, .002),
        (1.215, .136, .105, -.001),
        (1.296, .166, .114, -.005),
        (1.361, .175, .117, -.009),
        (1.422, .164, .106, -.012),
        (1.473, .124, .083, -.021),
        (1.505, .085, .066, -.022),
        (1.523, .064, .054, -.022)]))
    for s in (1, -1):
        # The obliques, lats and scapulae should merge at a grazing angle.
        add('ellipsoid', .033, 'suit', (s*.066, 1.355, .069), (.094, .058, .045), basis=rot_z(s*7))
        add('ellipsoid', .034, 'suit', (s*.111, 1.295, -.052), (.045, .12, .057), basis=rot_z(-s*13))
        add('ellipsoid', .041, 'suit', (s*.073, 1.392, -.08), (.068, .093, .04), basis=rot_z(-s*14))
        add('cone', .032, 'suit', (s*.025, 1.504, -.037), (s*.168, 1.463, -.03), .042, .035)
        add('ellipsoid', .05, 'suit', (s*.054, .933, -.058), (.066, .106, .041))
        for y,r in [(1.098,.076),(1.169,.081),(1.237,.084)]:
            add('ellipsoid', .022, 'suit', (s*.031, y, r), (.036, .034, .021))
        add('cone', .015, 'suit', (s*.013, 1.442, .078), (s*.145, 1.458, .03), .012, .017)
    add('ellipsoid', .014, 'suit', (0, 1.343, .116), (.007, .061, .01), op='subtract')
    # Taut hood. The brow flows into a long nasal ridge and the planes
    # under the cheeks meet a narrow chin. No separate helmet or collar.
    add('cone', .031, 'mask', (0, 1.456, -.025), (0, 1.637, -.012), .061, .052)
    add('loft', .014, 'mask', spline([
        (1.564, .019, .022, .054),
        (1.576, .033, .045, .032),
        (1.603, .049, .071, .007),
        (1.636, .058, .082, -.003),
        (1.663, .067, .088, -.01),
        (1.681, .07, .086, -.011),
        (1.703, .074, .093, -.012),
        (1.735, .074, .092, -.012),
        (1.765, .066, .081, -.013),
        (1.785, .05, .061, -.013),
        (1.797, .027, .034, -.013),
        (1.8, .006, .008, -.013)]))
    for s in (-1,1):
        add('cone', .009, 'mask', (s*.014,1.691,.077),(s*.057,1.708,.046),.009,.008)
        add('cone', .012, 'mask', (s*.028,1.657,.062),(s*.049,1.665,.042),.009,.009)
        add('cone', .011, 'mask', (s*.024,1.585,.044),(s*.045,1.619,-.014),.013,.011)
        add('cone', .01, 'mask', (s*.048,1.597,-.015),(s*.015,1.47,.045),.008,.013)
    add('cone', .009, 'mask', (0,1.694,.074),(0,1.646,.088),.008,.007)
    add('ellipsoid', .008, 'mask', (0,1.59,.067),(.026,.018,.013))
    add('ellipsoid', .003, 'mask', (0,1.615,.079),(.023,.004,.009),op='subtract')
    for s, a in arms.items():
        U, E, H, d, n = a['U'], a['E'], a['H'], a['d'], a['n']
        along = basis_from(d, n)
        # The clavicle rises toward the shoulder point, where a short,
        # flattened deltoid descends into the triceps.
        add('cone', .026, 'suit', (s*.101,1.454,-.015), U + d*.034, .061, .056)
        add('cone', .016, 'suit', (s*.077,1.485,-.016), (s*.198,1.477,-.011), .027, .021)
        add('cone', .035, 'suit', U, E, .052, .033)
        add('ellipsoid', .019, 'suit', U + d*.064 - n*.013, (.082, .042, .058), basis=along)
        add('ellipsoid', .023, 'suit', U + d*.166 + FORWARD*.014 + n*.01, (.089, .041, .043), basis=along)
        add('ellipsoid', .021, 'suit', U + d*.133 - FORWARD*.022 - n*.013, (.097, .037, .032), basis=along)
        add('cone', .018, 'glove', E, H, .036, .024)
        add('ellipsoid', .021, 'glove', E + d*.076 + FORWARD*.007, (.093, .045, .04), basis=along)
        add('cone', .014, 'glove', E + d*.092 - n*.015, H - d*.004, .032, .028)
        add('ellipsoid', .013, 'glove', H, (.026, .022, .031))
        add('box', .015, 'glove', H + d*.05 + n*.004, (.046, .015, .041),
            basis_from(d, n), .011)
        add('ellipsoid', .012, 'glove', H + d*.035 + FORWARD*.026 + n*.012, (.034, .017, .022),
            basis=basis_from(d, n))
        radii = dict(index=(.0089, .0084, .0078, .0071), middle=(.0092, .0087, .008, .0073),
                     ring=(.0087, .0082, .0076, .0069), pinky=(.0077, .0073, .0068, .0062),
                     thumb=(.0115, .0102, .0093, .0084))
        for name, (base, direction, lens) in a['digits'].items():
            p = base
            r = radii[name]
            for i, length in enumerate(lens):
                q = p + direction*length
                add('cone', .0025, 'glove', p, q, r[i], r[i+1])
                p = q
        first = a['digits']
        add('cone', .009, 'glove', first['index'][0], first['pinky'][0], .0112, .0105)
        # Legs and boots.
        P, K, A = a['P'], a['K'], a['A']
        add('cone', .041, 'suit', P + (-s*.013, .008, 0), K, .066, .044)
        add('ellipsoid', .035, 'suit', P + (K-P)*.4 + (-s*.008, 0, .024), (.062, .202, .060))
        add('ellipsoid', .026, 'suit', P + (K-P)*.78 + (-s*.022, 0, .023), (.034, .068, .036))
        add('ellipsoid', .038, 'suit', P + (K-P)*.415 + (-s*.01, 0, -.024), (.058, .179, .053))
        add('ellipsoid', .036, 'suit', P + (K-P)*.23 + (-s*.028, 0, -.002), (.047, .121, .053))
        add('ellipsoid', .016, 'suit', K + (0, 0, .022), (.035, .04, .029))
        add('cone', .027, 'boot', K, A, .041, .029)
        add('ellipsoid', .026, 'boot', K + (A-K)*.305 + (s*.005, 0, -.026), (.046, .119, .048))
        add('ellipsoid', .026, 'boot', K + (A-K)*.36 + (-s*.014, 0, -.024), (.04, .094, .041))
        add('ellipsoid', .02, 'boot', A, (.038, .038, .038))
        add('ellipsoid', .02, 'boot', (s*.104, .042, -.056), (.038, .042, .046))
        add('cone', .024, 'boot', (s*.105,.068,-.024), (s*.113,.037,.083), .036, .032)
        add('ellipsoid', .021, 'boot', (s*.114,.027,.103), (.046,.036,.081))
        add('ellipsoid', .016, 'boot', (s*.108,.022,.15), (.037,.026,.052))
        # The contact patch runs through a raised arch, with a round heel
        # and asymmetrical toe. Slice the field at floor height at the end.
        add('ellipsoid', .014, 'sole', (s*.104,.013,-.046), (.036,.024,.056))
        add('ellipsoid', .019, 'sole', (s*.111,.015,.045), (.033,.016,.074))
        add('ellipsoid', .012, 'sole', (s*.115,.012,.115), (.046,.02,.075))


def field():
    lo = np.array((-.75, -.006, -.2))
    hi = np.array((.75, 1.97, .25))
    shape = np.ceil((hi - lo)/VOXEL).astype(int) + 1
    D = np.full(shape, .05, np.float32)
    for prim in PRIMS:
        a, b = bounds(prim)
        i0 = np.clip(np.floor((a - lo)/VOXEL).astype(int), 0, shape - 1)
        i1 = np.clip(np.ceil((b - lo)/VOXEL).astype(int) + 1, 0, shape)
        axes = [lo[j] + VOXEL*np.arange(i0[j], i1[j]) for j in range(3)]
        X, Y, Z = np.meshgrid(*axes, indexing='ij')
        p = np.stack((X.ravel(), Y.ravel(), Z.ravel()), axis=-1)
        d = evaluate(prim, p).reshape(X.shape).astype(np.float32)
        block = D[i0[0]:i1[0], i0[1]:i1[1], i0[2]:i1[2]]
        if prim['op'] == 'subtract':
            block[...] = smax(block, -d, prim['k'])
        else:
            block[...] = smin(block, d, prim['k'])
    # Flat soles on the floor.
    ys = lo[1] + VOXEL*np.arange(shape[1])
    D = np.maximum(D, -ys[None, :, None].astype(np.float32))
    return D, lo


def part_of(points):
    best = np.full(len(points), np.inf)
    part = np.zeros(len(points), int)
    for prim in PRIMS:
        if prim['op'] == 'subtract':
            continue
        d = evaluate(prim, points)
        closer = d < best - 1e-4
        best = np.where(closer, d, best)
        part = np.where(closer, prim['part'], part)
    return part


# ----------------------------------------------------------- Blender steps
def to_blender(p):
    return (p[0], -p[2], p[1])


def from_blender(p):
    return (p[0], p[2], -p[1])


def build_mesh(verts, faces):
    mesh = bpy.data.meshes.new('Hero')
    mesh.from_pydata([to_blender(v) for v in verts], [], faces.tolist())
    mesh.validate()
    obj = bpy.data.objects.new('Hero', mesh)
    bpy.context.scene.collection.objects.link(obj)
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    smooth = obj.modifiers.new('relax', 'CORRECTIVE_SMOOTH')
    smooth.iterations = 4
    smooth.use_only_smooth = True
    smooth.smooth_type = 'LENGTH_WEIGHTED'
    decimate = obj.modifiers.new('reduce', 'DECIMATE')
    decimate.ratio = TARGET_FACES/len(faces)
    decimate.use_collapse_triangulate = True
    bpy.ops.object.modifier_apply(modifier='relax')
    bpy.ops.object.modifier_apply(modifier='reduce')
    for poly in mesh.polygons:
        poly.use_smooth = True
    return obj


def build_armature():
    arm_data = bpy.data.armatures.new('Rig')
    arm = bpy.data.objects.new('Rig', arm_data)
    bpy.context.scene.collection.objects.link(arm)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode='EDIT')
    edit = {}
    for name, (parent, p) in JOINTS.items():
        bone = arm_data.edit_bones.new(name)
        kids = children(name)
        if name.startswith('lowerleg') and not name.startswith('lowerleg_twist'):
            kids = [k for k in kids if k.startswith('foot')]
        if kids:
            tail = JOINTS[kids[0]][1]
        elif parent:
            tail = p + unit(p - JOINTS[parent][1])*.02
        else:
            tail = p + np.array((0, .1, 0))
        if np.linalg.norm(tail - p) < 1e-4:
            tail = p + np.array((0, .02, 0))
        bone.head = to_blender(p)
        bone.tail = to_blender(tail)
        bone.use_deform = name != 'root' and not name.endswith(('_end', '_end_l', '_end_r')) \
            and 'twist' not in name and name != 'head_end'
        edit[name] = bone
    for name, (parent, _) in JOINTS.items():
        if parent:
            edit[name].parent = edit[parent]
    bpy.ops.object.mode_set(mode='OBJECT')
    return arm


def ease(start, end, y):
    t = max(0., min(1., (y - start)/(end - start)))
    return t*t*(3 - 2*t)


def fit_pelvis(mesh):
    # Taper the top of the thighs into the waist. Flatten the posterior
    # contour without moving the abdomen or changing the socket spacing.
    for vertex in mesh.data.vertices:
        x, y, z = from_blender(vertex.co)
        if abs(x) < .18 and .60 < y < 1.14:
            taper = ease(.60, .81, y) * ease(1.09, .93, y)
            draw = ease(.68, .91, y) * ease(1.14, .96, y)
            vertex.co = to_blender((x*(1 - .065*taper), y, z*(1 - .145*draw*ease(.018, -.065, z))))
    mesh.data.update()


def weigh(mesh, arm):
    bpy.ops.object.select_all(action='DESELECT')
    mesh.select_set(True)
    arm.select_set(True)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.parent_set(type='ARMATURE_AUTO')
    names = list(JOINTS)
    groups = {g.index: names.index(g.name) for g in mesh.vertex_groups}
    hip = names.index('hip')
    thighs = [names.index('upperleg_l'), names.index('upperleg_r')]
    joints, weights = [], []
    unweighted = 0
    for v in mesh.data.vertices:
        influence = {groups[g.group]: g.weight for g in v.groups if g.weight > 1e-4}
        x, y, z = from_blender(v.co)
        if abs(x) < .18 and y > .78:
            # Blender's heat weights follow the long femurs well above
            # the hip joints. Let the back of the suit ride the pelvis,
            # retaining more flexion at the front for a raised knee.
            back = ease(.045, -.075, z)
            fixed = ease(.865 - .085*back, 1.045 - .085*back, y)
            for j in thighs:
                if j in influence:
                    transfer = influence[j]*fixed
                    influence[j] -= transfer
                    influence[hip] = influence.get(hip, 0.) + transfer
        pairs = sorted(((w, j) for j, w in influence.items() if w > 1e-4), reverse=True)[:4]
        total = sum(w for w, _ in pairs)
        if total <= 0:
            unweighted += 1
            pairs, total = [(1., names.index('spine_02'))], 1.
        pairs += [(0., 0)]*(4 - len(pairs))
        joints.append([j for _, j in pairs])
        weights.append([w/total for w, _ in pairs])
    print('vertices without weights:', unweighted, flush=True)
    return np.array(joints), np.array(weights, np.float32)


# --------------------------------------------------------------- the GLB
class GLB:
    def __init__(self):
        self.blob = bytearray()
        self.data = dict(asset={'version': '2.0', 'generator': 'vanta hero.py'}, scene=0,
                         scenes=[{'nodes': [0, 1]}], nodes=[dict(name='Hero', mesh=0, skin=0)],
                         bufferViews=[], accessors=[], meshes=[])

    def view(self, data):
        self.blob += bytes(-len(self.blob) % 4)
        views = self.data['bufferViews']
        views.append(dict(buffer=0, byteOffset=len(self.blob), byteLength=len(data)))
        self.blob += data
        return len(views) - 1

    def array(self, values, kind, dtype='<f4', bounds=False):
        a = np.ascontiguousarray(values, dtype=dtype)
        acc = dict(bufferView=self.view(a.tobytes()), type=kind, count=len(a),
                   componentType={'<f4': 5126, '<u2': 5123, '<u4': 5125}[dtype])
        if bounds:
            acc['min'] = a.reshape(len(a), -1).min(axis=0).tolist()
            acc['max'] = a.reshape(len(a), -1).max(axis=0).tolist()
        self.data['accessors'].append(acc)
        return len(self.data['accessors']) - 1

    def write(self, path):
        self.data['buffers'] = [dict(byteLength=len(self.blob))]
        self.blob += bytes(-len(self.blob) % 4)
        text = json.dumps(self.data, separators=(',', ':'), allow_nan=False).encode()
        text += b' '*(-len(text) % 4)
        with open(path, 'wb') as stream:
            stream.write(struct.pack('<4sIII4s', b'glTF', 2, 28 + len(text) + len(self.blob),
                                     len(text), b'JSON'))
            stream.write(text)
            stream.write(struct.pack('<I4s', len(self.blob), b'BIN\0'))
            stream.write(self.blob)


def quaternion(m):
    w = math.sqrt(max(0, 1 + m[0, 0] + m[1, 1] + m[2, 2]))/2
    x = math.sqrt(max(0, 1 + m[0, 0] - m[1, 1] - m[2, 2]))/2
    y = math.sqrt(max(0, 1 - m[0, 0] + m[1, 1] - m[2, 2]))/2
    z = math.sqrt(max(0, 1 - m[0, 0] - m[1, 1] + m[2, 2]))/2
    x = math.copysign(x, m[2, 1] - m[1, 2])
    y = math.copysign(y, m[0, 2] - m[2, 0])
    z = math.copysign(z, m[1, 0] - m[0, 1])
    q = np.array((x, y, z, w))
    return (q/np.linalg.norm(q)).tolist()


def export(path, mesh, joints, weights, arms):
    data = mesh.data
    data.calc_loop_triangles()
    points = np.array([from_blender(v.co) for v in data.vertices], np.float32)
    normals = np.array([from_blender(v.normal) for v in data.vertices], np.float32)
    tris = np.array([t.vertices[:] for t in data.loop_triangles], np.uint32).ravel()
    part = part_of(points.astype(float)).astype(np.float32)
    glb = GLB()
    names = list(JOINTS)
    details = silhouette(arms, mesh).geometry()
    tris = np.concatenate((tris, details.indices + len(points)))
    points = np.vstack((points, details.points))
    normals = np.vstack((normals, details.normals))
    part = np.concatenate((part, details.parts))
    rigid = np.zeros((len(details.points), 4), int)
    rigid[:, 0] = [names.index(bone) for bone in details.bones]
    joints = np.vstack((joints, rigid))
    weights = np.vstack((weights, np.tile([1, 0, 0, 0], (len(rigid), 1))))
    count = len(points)
    attributes = dict(POSITION=glb.array(points, 'VEC3', bounds=True),
                      NORMAL=glb.array(normals, 'VEC3'),
                      JOINTS_0=glb.array(joints, 'VEC4', '<u2'),
                      WEIGHTS_0=glb.array(weights, 'VEC4'),
                      _PART=glb.array(part, 'SCALAR'))
    index = glb.array(tris, 'SCALAR', '<u2' if count < 65536 else '<u4')
    glb.data['meshes'].append(dict(primitives=[dict(attributes=attributes, indices=index)]))
    world = {}
    for name, (parent, p) in JOINTS.items():
        m = np.eye(4)
        m[:3, :3] = FRAMES[name]
        m[:3, 3] = p
        world[name] = m
    inverse = [np.linalg.inv(world[n]) for n in names]
    glb.data['skins'] = [dict(skeleton=1, joints=list(range(1, len(names)+1)),
                              inverseBindMatrices=glb.array([m.T.ravel() for m in inverse], 'MAT4'))]
    for i, (name, (parent, _)) in enumerate(JOINTS.items(), 1):
        local = world[name] if not parent else np.linalg.inv(world[parent]) @ world[name]
        node = dict(name=name, translation=local[:3, 3].tolist(), rotation=quaternion(local[:3, :3]))
        kids = [names.index(c) + 1 for c in children(name)]
        if kids:
            node['children'] = kids
        glb.data['nodes'].append(node)
    glb.write(path)
    print('hero', count, 'vertices', len(tris)//3, 'triangles', len(glb.blob)//1024, 'KiB', flush=True)


def export_grapple(path):
    model = grapple().geometry()
    glb = GLB()
    glb.data.update(scenes=[dict(nodes=[0])], nodes=[dict(name='Clutch', mesh=0)])
    attributes = dict(POSITION=glb.array(model.points, 'VEC3', bounds=True),
                      NORMAL=glb.array(model.normals, 'VEC3'),
                      _PART=glb.array(model.parts, 'SCALAR'))
    index = glb.array(model.indices, 'SCALAR', '<u2')
    glb.data['meshes'].append(dict(primitives=[dict(attributes=attributes, indices=index)]))
    glb.write(path)
    print('grapple', len(model.points), 'vertices', len(model.indices)//3, 'triangles', flush=True)


def main(out):
    started = time.time()
    bpy.ops.wm.read_factory_settings(use_empty=True)
    arms = skeleton()
    frames(arms)
    sculpt(arms)
    D, lo = field()
    print('field', D.shape, round(time.time() - started, 1), 's', flush=True)
    verts, faces, _, _ = marching_cubes(D, 0., spacing=(VOXEL,)*3, allow_degenerate=False)
    verts += lo
    # Wind every face outward: the enclosed volume must come out positive.
    tri = verts[faces]
    if np.einsum('ij,ij->i', tri[:, 0], np.cross(tri[:, 1], tri[:, 2])).sum() < 0:
        faces = faces[:, ::-1]
    print('surface', len(verts), 'vertices', round(time.time() - started, 1), 's', flush=True)
    del D
    mesh = build_mesh(verts, faces)
    arm = build_armature()
    joints, weights = weigh(mesh, arm)
    fit_pelvis(mesh)
    out.parent.mkdir(parents=True, exist_ok=True)
    export(out, mesh, joints, weights, arms)
    export_grapple(out.with_name('grapple.glb'))
    print('done', round(time.time() - started, 1), 's', flush=True)


if __name__ == '__main__':
    main(Path(sys.argv[1] if len(sys.argv) > 1 else 'art/hero.glb').resolve())
