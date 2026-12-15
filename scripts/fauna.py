"""Build the two street-sweeper and fruit-bat LODs for world/fauna.js.

Lengths are metres, Y is up and the heading is +Z. Joint indices are kept
separate from the paint index so rigid assemblies can move as a unit inside
one instanced draw call.

    python scripts/fauna.py art/fauna.glb
"""
from math import cos, sin, tau
from pathlib import Path
import sys

import bpy
import numpy as np

from flightkit import Shells, X, Y, Z
from hero import GLB
from props import beam, hull

O = np.zeros(3)
CERAMIC, GRAPHITE, STEEL, VERMILION, MARKER, GLASS, DISPLAY, RUBBER = range(8)


def sweeper(m, low):
    # A tapering, enameled vacuum tank over an exposed differential. The
    # rear nacelle takes the fine dust filter. The mast turns separately.
    n = 8 if low else 15
    m.bone = 0
    hull(m, GRAPHITE, [(-.55, .38, .31, .112), (-.36, .38, .42, .18),
                       (.33, .4, .39, .142), (.52, .41, .28, .092)], n, .44)
    hull(m, CERAMIC, [(-.55, .613, .301, .144), (-.391, .659, .431, .224),
                       (.061, .674, .42, .24), (.373, .648, .372, .189),
                       (.539, .603, .309, .121)], n, .44)
    hull(m, VERMILION, [(.399, .574, .391, .143), (.499, .584, .364, .149),
                         (.56, .581, .299, .125)], n, .45)
    # Rear filter, towing bumper and inspection strip.
    hull(m, GRAPHITE, [(-.62, .646, .271, .092), (-.542, .632, .32, .135)], n, .36)
    for z in (-.55, .553):
        beam(m, GRAPHITE, (-.339, .398, z), (.339, .398, z), .051, n=n)
        for x in (-.182, .182):
            beam(m, STEEL, (x, .398, z*.75), (x, .398, z), .034)
    if not low:
        for i in range(4):
            y = .591+i*.037
            beam(m, STEEL, (-.197, y, -.625), (.197, y, -.625), .009, n=5)
        for x in (-.206, .206):
            beam(m, MARKER, (x, .488, -.573), (x*.58, .488, -.573), .018)
            beam(m, MARKER, (x, .553, .566), (x*.53, .553, .568), .019)
        for x in (-.093, 0., .093):
            m.panel(GRAPHITE, [X*x+X*dx+Y*y+Z*z for dx, y, z in [
                (-.02, .813, .427), (.026, .813, .427),
                (.031, .873, .308), (-.02, .873, .308)]], Y*.036)
        # A small caster visible behind the main wheels.
        m.tube(RUBBER, Y*.106-Z*.413, X, [(-.106, .106), (.106, .106)], 10)
        beam(m, STEEL, (0, .118, -.413), (0, .336, -.413), .081)
    for sign in (-1, 1):
        d = X*sign
        m.bone = 0
        hub = d*.394+Y*.223-Z*.071
        # Mud guards and structural rails above the scrubbing arms.
        arcs = []
        for angle in np.linspace(-1.31, 1.44, 7 if low else 13):
            radial = Y*cos(angle)+Z*sin(angle)
            arcs.append([hub+d*a+radial*r for a, r in [
                (-.12, .251), (.193, .251), (.204, .281), (.126, .313), (-.125, .31)]])
        m.loft(VERMILION, arcs)
        for y in (.51, .745):
            beam(m, GRAPHITE, d*.419+Y*y-Z*.383, d*.417+Y*y+Z*.171, .024)
        pivot = d*.339+Y*.117+Z*.517
        beam(m, STEEL, d*.313+Y*.343+Z*.221, pivot, .077, .043)
        if low:
            m.tube(GRAPHITE, pivot, Y, [(-.053, .16), (.037, .101)], 6)
        else:
            m.panel(VERMILION, [d*x+Y*y+Z*z for x, y, z in [
                (.449, .765, -.298), (.44, .761, .068),
                (.445, .532, .247), (.442, .522, -.386)]], d*.07)
            for j in range(3):
                z = -.223+j*.086
                beam(m, CERAMIC, d*.452+Y*.717+Z*z, d*.455+Y*.56+Z*(z+.074), .017)
            beam(m, STEEL, d*.287+Y*.411+Z*.294, pivot+Y*.076, .019)
            m.tube(GRAPHITE, pivot, Y, [(-.055, .174), (.05, .162), (.085, .083)], 14)
            m.tube(VERMILION, pivot, Y, [(.012, .173), (.035, .171)], 14)
        # _joint 1 rolls forward around the axle. Alternating ticks on
        # the tyres and spokes make the rotation legible at walking speed.
        m.bone = 1
        m.tube(RUBBER, hub, d, [(-.081, .196), (-.061, .223), (.145, .223), (.177, .193)], n)
        m.tube(STEEL, hub, d, [(.169, .131), (.191, .127)], n)
        if not low:
            m.tube(GRAPHITE, hub, d, [(.19, .099), (.196, .095)], 14)
            m.tube(VERMILION, hub, d, [(.197, .047), (.204, .044)], 14)
            for i in range(8):
                a = i*tau/8
                direction = Y*sin(a)+Z*cos(a)
                beam(m, STEEL, hub+d*.196+direction*.041, hub+d*.192+direction*.118, .012, n=4)
                if i % 2 == 0:
                    beam(m, CERAMIC, hub+d*.178+direction*.151, hub+d*.178+direction*.181, .014, n=4)
        # The two bristle cups counter-rotate about vertical pins.
        m.bone = 2
        m.tube(GRAPHITE, pivot, Y, [(-.114, .235), (-.064, .203), (-.031, .169)], n)
        if not low:
            for i in range(12):
                a = i*tau/12
                direction = X*cos(a)+Z*sin(a)
                tangent = Z*cos(a)-X*sin(a)
                beam(m, RUBBER if i%4 else VERMILION, pivot+direction*.167-Y*.035,
                     pivot+direction*.259-Y*.111+tangent*.067, .029, .044, 4)
    m.bone = 0
    m.tube(GRAPHITE, O, Y, [(.802, .18), (.914, .211), (.963, .147)], n)
    m.tube(STEEL, O, Y, [(.94, .107), (1.148, .101)], n)
    # _joint 3 is an inspection head with a pair of independently shaded
    # lenses behind the black fascia and a ring of status lights.
    m.bone = 3
    hull(m, CERAMIC, [(-.223, 1.223, .186, .103), (-.142, 1.227, .274, .162),
                       (.082, 1.223, .301, .155), (.238, 1.215, .264, .115)], n, .45)
    hull(m, GLASS, [(.165, 1.211, .283, .124), (.254, 1.211, .267, .114),
                    (.28, 1.211, .219, .097)], n, .46)
    m.tube(GRAPHITE, O, Y, [(.998, .124), (1.101, .138)], n)
    m.tube(MARKER, O, Y, [(1.025, .126), (1.05, .129)], n)
    for sign in (-1, 1):
        d = X*sign
        eye = d*.107+Y*1.221+Z*.28
        m.tube(DISPLAY, eye, Z, [(-.016, .046), (.006, .044)], n, 1.25)
        if not low:
            # Lens guard over the forward display and an optical sensor
            # on the rotating cheek share the head joint.
            beam(m, GRAPHITE, d*.025+Y*1.306+Z*.263, d*.224+Y*1.303+Z*.254, .018, n=5)
            m.tube(STEEL,d*.207+Y*1.218+Z*.274,Z,[(-.018,.031),(.008,.026)],8)
            m.tube(GLASS,d*.207+Y*1.218+Z*.274,Z,[(.005,.024),(.016,.016)],8)
            m.tube(GRAPHITE, Y*1.207, d, [(.218, .084), (.324, .081)], 14)
            m.tube(STEEL, Y*1.207, d, [(.324, .061), (.329, .053)], 14)
            m.tube(VERMILION, Y*1.207, d, [(.33, .028), (.335, .026)], 10)
            beam(m, GRAPHITE, d*.227+Y*1.352-Z*.082, d*.238+Y*1.482-Z*.178, .013, .008)
            m.tube(MARKER, d*.238+Y*1.482-Z*.178, Y, [(-.016, .018), (.023, .016)], 8)
    if not low:
        m.tube(GRAPHITE, O, Y, [(1.343, .137), (1.409, .112)], 14)
        m.tube(MARKER, O, Y, [(1.409, .079), (1.449, .05)], 14)
        beam(m, MARKER, (-.135, 1.253, -.222), (.135, 1.253, -.222), .018)


def bat(m, low):
    # Body, neck ruff and a compact muzzle. The wing membranes are actual
    # closed, scalloped surfaces joined to the arms and extended fingers.
    m.bone = 0
    n = 5 if low else 10
    hull(m, 0, [(-.151, -.037, .022, .018), (-.046, .002, .054, .047),
                (.052, 0., .055, .053), (.137, .012, .027, .031)], n, 1.)
    if not low:
        hull(m, 1, [(.038, .005, .061, .051), (.071, .011, .055, .06),
                    (.096, .016, .043, .043)], 10, 1.)
        hull(m, 0, [(.079, .021, .039, .042), (.118, .026, .05, .047),
                    (.156, .017, .032, .026), (.182, .018, .017, .013)], 10, 1.)
    for sign in (-1, 1):
        d = X*sign
        if low:
            beam(m, 0, d*.017+Y*.019+Z*.095, d*.053+Y*.113+Z*.108, .027, .001, 4)
        else:
            m.panel(0, [d*x+Y*y+Z*z for x, y, z in [
                (.014, .051, .133), (.057, .115, .105), (.062, .062, .096),
                (.038, .027, .109)]], Z*.014)
            m.panel(2, [d*x+Y*y+Z*z for x, y, z in [
                (.023, .057, .135), (.052, .097, .114), (.047, .048, .117)]], Z*.004)
            m.tube(3, d*.031+Y*.037+Z*.148, Z, [(-.011, .011), (.008, .005)], 7)
            m.tube(2, d*.009+Y*.02+Z*.179, Z, [(-.006,.009),(.007,.005)],5)
            ankle = d*.071-Y*.041-Z*.187
            beam(m, 0, d*.025-Z*.078, ankle, .021, .007)
            for toe in (-1,1):
                beam(m, 1, ankle, ankle+d*.008*toe-Y*.015-Z*.01,.004,.001,4)
            m.loft(2, [[d*x+Y*y-Z*z for x, z in [(0., .05), (.069, .185), (0., .214)]]
                       for y in (-.041, -.046)])
        m.bone = 1
        root = d*.029+Z*.042
        wrist = d*.296+Y*.072+Z*.115
        tips = [d*x+Y*y+Z*z for x, y, z in [
            (.629, -.001, -.072), (.478, -.013, -.179), (.288, -.026, -.208),
            (.154, -.027, -.173), (.048, -.037, -.145)]]
        # Fan from the wrist; retain the same silhouette on the far mesh.
        def membrane(rim):
            m.loft(2, [rim, [p-Y*.006 for p in rim]])
        membrane([root, wrist, tips[-1]])
        for i in range(4):
            b, c = tips[i:i+2]
            midpoint = (b+c)*.5+Z*(.051-i*.004)
            if low:
                membrane([wrist,b,midpoint,c])
            else:
                # A shallow belly between fingers gives the membrane
                # curvature while both edges stay attached to the bones.
                belly = (wrist+midpoint)*.5+Y*.024
                membrane([wrist,b,midpoint,belly])
                membrane([wrist,belly,midpoint,c])
        if not low:
            elbow = d*.16+Y*.031+Z*.068
            beam(m, 0, root, elbow, .024, .017, 6)
            beam(m, 0, elbow, wrist, .018, .012, 6)
            beam(m, 0, wrist, wrist+Z*.043, .009, .001, 5)
            for i, p in enumerate(tips):
                beam(m, 0 if i == 0 else 1, wrist, p, .012 if i == 0 else .006, .002, 5)
        m.bone = 0


def main(out):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    glb = GLB()
    glb.data['asset']['generator'] = 'vanta fauna.py'
    glb.data['nodes'] = []
    glb.data['scenes'] = [{'nodes': []}]
    for name, make in [('Sweeper', sweeper), ('Bat', bat)]:
        for low in (False, True):
            label = name+('Low' if low else '')
            shells = Shells(label)
            make(shells, low)
            mesh = shells.geometry()
            attributes = dict(POSITION=glb.array(mesh.points, 'VEC3', bounds=True),
                              NORMAL=glb.array(mesh.normals, 'VEC3'),
                              _PART=glb.array(mesh.parts, 'SCALAR'),
                              _JOINT=glb.array(mesh.bones, 'SCALAR'))
            index = glb.array(mesh.indices, 'SCALAR', '<u2')
            glb.data['meshes'].append(dict(name=label, primitives=[dict(attributes=attributes, indices=index)]))
            glb.data['nodes'].append(dict(name=label, mesh=len(glb.data['meshes'])-1))
            glb.data['scenes'][0]['nodes'].append(len(glb.data['nodes'])-1)
            print(label, len(mesh.points), 'vertices', len(mesh.indices)//3, 'triangles', flush=True)
    out.parent.mkdir(parents=True, exist_ok=True)
    glb.write(out)
    print('fauna', len(glb.blob)//1024, 'KiB', flush=True)


if __name__ == '__main__':
    main(Path(sys.argv[1] if len(sys.argv)>1 else 'art/fauna.glb').resolve())
