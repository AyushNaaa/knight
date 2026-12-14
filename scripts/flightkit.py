"""Blender hard surfaces for the pilot and the deployable three-jaw clutch.

Use metres and the rig's bind-space axes. Each disconnected shell has an
unambiguous material and attachment joint. Keep everything in the hero's
single skinned draw call so small details never cost extra render passes.
"""
from math import cos, pi, sin, tau
from types import SimpleNamespace

import bmesh
import bpy
import numpy as np

X, Y, Z = np.eye(3)
PLATE, TITANIUM, LENS, SIGNAL, GASKET, LIGHT = range(6, 12)


class Shells:
    def __init__(self, name):
        self.name = name
        self.vertices, self.faces, self.parts, self.bones = [], [], [], []
        self.bone = 'root'

    def loft(self, material, sections):
        # Closed rings, each in the same order. Cap the end rings even on
        # hidden faces, so Blender can consistently orient mirrored shells.
        start = len(self.vertices)
        n = len(sections[0])
        self.faces.append(tuple(range(start, start+n)))
        for j, section in enumerate(sections):
            assert len(section) == n
            self.vertices.extend(section)
            self.parts.extend([material]*n)
            self.bones.extend([self.bone]*n)
            if j == 0:
                continue
            top = start + j*n
            for k in range(n):
                a, b = top+k, top+(k+1) % n
                self.faces.append((a-n, b-n, b, a))
        end = len(self.vertices)
        self.faces.append(tuple(range(end-n, end)))

    def panel(self, mat, rim, depth, bevel=.10):
        # A sculpted face, closed underneath, with a rolled edge to pick up
        # thin vertical highlights in the city.
        rim = np.asarray(rim)
        inset = (rim.mean(axis=0)-rim)*bevel
        self.loft(mat, [rim-depth, rim-.28*depth, rim+inset])

    def tube(self, mat, c, axis, profile, n=16, ratio=1., across=None):
        c = np.asarray(c)
        axis = np.asarray(axis)
        if across is None:
            across = X if abs(axis[0]) < .95 else Y
        v = np.cross(axis, across)
        v /= np.linalg.norm(v)
        u = np.cross(v, axis)
        ring = [u*cos(i*tau/n)+v*ratio*sin(i*tau/n) for i in range(n)]
        self.loft(mat, [[c+d*axis+r*p for p in ring] for d, r in profile])

    def geometry(self):
        mesh = bpy.data.meshes.new(self.name)
        mesh.from_pydata([(x, -z, y) for x, y, z in self.vertices], [], self.faces)
        assert not mesh.validate(), 'Invalid shell in '+self.name
        bm = bmesh.new()
        bm.from_mesh(mesh)
        bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
        # Triangulate the concave beveled faces after normals are consistent.
        bmesh.ops.triangulate(bm, faces=list(bm.faces))
        bm.to_mesh(mesh)
        bm.free()
        mesh.update()
        bpy.context.scene.collection.objects.link(bpy.data.objects.new(self.name, mesh))
        mesh.calc_loop_triangles()
        points = np.array([(v.co.x, v.co.z, -v.co.y) for v in mesh.vertices])
        normals = np.array([(v.normal.x, v.normal.z, -v.normal.y) for v in mesh.vertices])
        assert np.allclose(points, self.vertices)
        assert np.isfinite(normals).all() and (np.linalg.norm(normals, axis=1) > .99).all()
        return SimpleNamespace(points=points, normals=normals, bones=self.bones, parts=self.parts,
                               indices=np.array([t.vertices[:] for t in mesh.loop_triangles]).ravel())


def helmet(m):
    m.bone = 'head'
    # A single uninterrupted tinted canopy. Windshield sill and brow sweep
    # back together over the temples. A separate crown overhangs the visor.
    def wrap(mat, rows):
        sections = []
        for y, rx, rz, z, rise in rows:
            sections.append([(rx*sin(a), y+rise*(1-cos(a))*.5, z+rz*cos(a))
                             for a in np.arange(32)*(tau/32)])
        m.loft(mat, sections)

    wrap(GASKET, [(1.569, .049, .069, .017, .036), (1.585, .064, .084, .013, .029),
                  (1.642, .084, .112, -.006, .01), (1.71, .086, .118, -.006, 0)])
    wrap(PLATE, [(1.641, .084, .108, -.003, .036), (1.65, .091, .121, -.005, .029),
                 (1.68, .095, .128, -.006, .021), (1.71, .094, .127, -.006, .012),
                 (1.736, .087, .122, -.007, 0)])

    # The cowl's face: angular white lenses slanting up and out under a
    # scowling brow, set on the curve of the mask.
    def face(x, y, lift=.004):
        rx, rz, z0 = .095, .128, -.006
        return (x, y, z0+rz*np.sqrt(max(0., 1-(x/rx)**2))+lift)
    for s in (-1, 1):
        m.panel(LENS, [face(s*.011, 1.678), face(s*.032, 1.671), face(s*.058, 1.678),
                       face(s*.071, 1.697), face(s*.05, 1.694), face(s*.016, 1.688)], Z*.006, .05)
        m.panel(PLATE, [face(s*.006, 1.693, .008), face(s*.074, 1.702, .008), face(s*.078, 1.714, .006),
                        face(s*.04, 1.71, .008), face(s*.008, 1.704, .009)], Z*.012, .08)
    wrap(PLATE, [(1.721, .096, .134, -.006, -.028), (1.73, .099, .136, -.006, -.024),
                 (1.758, .093, .125, -.014, -.012), (1.79, .077, .097, -.022, -.005),
                 (1.813, .045, .057, -.024, 0), (1.821, .018, .023, -.024, 0)])
    wrap(TITANIUM, [(1.717, .095, .132, -.006, -.028), (1.722, .098, .136, -.006, -.028),
                    (1.726, .097, .135, -.006, -.028)])
    # Long swept ears, the silhouette that reads from a block away: blade
    # sections rising from the crown, thinning to a point, leaning out.
    for s in (-1, 1):
        base, tip = np.array((s*.056, 1.765, -.02)), np.array((s*.088, 1.95, -.048))
        rings = []
        for t in np.linspace(0, 1, 9):
            c = base+(tip-base)*t+X*s*.012*sin(pi*t)
            w, th = .034*(1-t)**.85+.002, .015*(1-t)+.0015
            rings.append([c+Z*w, c+X*s*th-Z*.1*w, c-Z*w*1.15, c-X*s*th*.6-Z*.1*w])
        m.loft(PLATE, rings)
    # The chin bridge, airflow fins and recessed communication hubs.
    m.panel(PLATE, [(-.033, 1.625, .102), (0, 1.641, .112), (.033, 1.625, .102),
                    (.025, 1.577, .102), (0, 1.564, .098), (-.025, 1.577, .102)], Z*.027)
    for s in (-1, 1):
        m.panel(PLATE, [(s*.024, 1.627, .106), (s*.082, 1.667, .058),
                        (s*.086, 1.644, -.024), (s*.068, 1.612, -.006),
                        (s*.022, 1.571, .093)], X*s*.013)
        m.panel(PLATE, [(s*.1, 1.706, -.033), (s*.095, 1.701, -.109),
                        (s*.064, 1.677, -.144), (s*.091, 1.659, -.065)], s*X*.026)
        for i in range(3):
            z = .043+i*.011
            x = (.075-i*.009)*s
            m.panel(TITANIUM, [(x, 1.637-i*.006, z), (x, 1.636-i*.006, z+.005),
                               (x-.006*s, 1.616-i*.006, z+.003), (x-.006*s, 1.618-i*.006, z-.002)],
                    s*X*.022)
    for i in range(3):
        y = 1.589+i*.012
        m.panel(GASKET, [(-.017, y, .107), (.017, y, .107),
                         (.021, y+.006, .109), (-.021, y+.006, .109)], Z*.009)
    # An illuminated index at the back of the helmet, visible from chase view.
    m.panel(GASKET, [(-.029, 1.701, -.14), (.029, 1.701, -.14), (.021, 1.65, -.127),
                     (0, 1.643, -.118), (-.021, 1.65, -.127)], -Z*.04)
    for y in (1.674, 1.686):
        m.panel(SIGNAL, [(-.017, y, -.14), (.017, y, -.14), (.02, y+.005, -.141),
                         (-.02, y+.005, -.141)], -Z*.011)


def torso(m):
    m.bone = 'spine_03'
    m.tube(GASKET, (0, 1.48, -.019), Y, [(-.03, .098), (.008, .104), (.035, .095)], 24, .94)
    m.tube(TITANIUM, (0, 1.48, -.019), Y, [(.021, .10), (.031, .098), (.037, .091)], 24, .94)
    for s in (1, -1):
        # Floating pectoral plate and sternum seam.
        m.panel(PLATE, [(s*.005, 1.421, .094), (s*.095, 1.456, .066), (s*.162, 1.402, .065),
                        (s*.162, 1.333, .09), (s*.106, 1.294, .121), (s*.012, 1.269, .131),
                        (s*.002, 1.324, .134)], Z*.046, .065)
        m.panel(TITANIUM, [(s*.019, 1.449, .083), (s*.108, 1.463, .047),
                           (s*.146, 1.434, .052), (s*.068, 1.416, .085)], Z*.051)
        m.panel(PLATE, [(s*.016, 1.292, .13), (s*.153, 1.326, .065), (s*.14, 1.267, .064),
                        (s*.088, 1.239, .099), (s*.012, 1.224, .12)], Z*.032)
        # Captive tension buckles feeding the sail on the shoulder blades.
        m.panel(TITANIUM, [(s*.072, 1.48, -.104), (s*.16, 1.455, -.086), (s*.175, 1.429, -.091),
                           (s*.114, 1.385, -.138), (s*.06, 1.399, -.147)], -Z*.047)
        m.panel(PLATE, [(s*.016, 1.497, -.111), (s*.089, 1.47, -.106), (s*.124, 1.409, -.143),
                        (s*.038, 1.288, -.16), (s*.007, 1.312, -.158)], -Z*.066)
        m.panel(SIGNAL, [(s*.018, 1.47, -.121), (s*.076, 1.452, -.122),
                         (s*.079, 1.441, -.13), (s*.018, 1.451, -.13)], -Z*.014)
        # Exposed glider rails and ducts continue down both sides of the
        # spine. Leave space to store the folded membrane under the trim.
        m.panel(PLATE, [(s*.049, 1.413, -.164), (s*.139, 1.43, -.122),
                        (s*.135, 1.272, -.11), (s*.072, 1.196, -.132)], -Z*.058)
        m.panel(SIGNAL, [(s*.122, 1.398, -.136), (s*.136, 1.419, -.13),
                         (s*.129, 1.289, -.127), (s*.105, 1.268, -.134)], -Z*.016)
    for i in range(3):
        m.bone = 'spine_02' if i < 2 else 'spine_01'
        y = 1.213-i*.065
        z = -.148+i*.006
        m.panel(PLATE, [(0, y+.084, z-.012), (.058, y+.06, z+.009), (.048, y-.02, z+.01),
                        (0, y-.05, z), (-.048, y-.02, z+.01), (-.058, y+.06, z+.009)], -Z*.053)
        m.panel(SIGNAL, [(-.024, y+.022, z-.004), (.024, y+.022, z-.004),
                         (.011, y+.01, z-.006), (-.011, y+.01, z-.006)], -Z*.019)
        m.panel(PLATE, [(-.099, y+.049, .089), (0, y+.018, .122), (.099, y+.049, .089),
                        (.088, y-.018, .088), (0, y-.047, .114), (-.088, y-.018, .088)], Z*.032)
        for s in (-1, 1):
            m.panel(TITANIUM, [(s*.095, y+.044, .082), (s*.15, y+.069, .022),
                               (s*.137, y+.013, .024), (s*.096, y-.01, .077)], X*s*.024)
    m.bone = 'hip'
    for i in range(14):
        a = i*tau/14
        forward, across = X*sin(a)+Z*cos(a), X*cos(a)-Z*sin(a)
        center = np.array([.155*sin(a), 1., .121*cos(a)-.012])
        m.panel(TITANIUM if i % 3 == 0 else PLATE,
                [center+across*x+Y*y for x, y in [(-.028, .029), (.028, .029), (.029, -.022),
                                                   (.014, -.032), (-.026, -.032)]], forward*.025)
    m.panel(SIGNAL, [(-.018, 1.006, .112), (.018, 1.006, .112), (.01, .994, .112),
                     (-.01, .994, .112)], Z*.008)


def arm(m, s, suffix, a):
    U, E, H, d, outward = a['U'], a['E'], a['H'], a['d'], -a['n']
    m.bone = 'upperarm'+suffix
    # Independent deltoid cups, offset shells leave dark gasket lines.
    m.tube(PLATE, U, d, [(-.06, .036), (-.038, .069), (.013, .085), (.057, .082),
                         (.088, .072), (.094, .065)], 16, 1.04, outward)
    m.tube(TITANIUM, U, d, [(.091, .063), (.101, .07), (.114, .066)], 16, 1.03, outward)
    m.tube(PLATE, U, d, [(.111, .064), (.126, .068), (.15, .062)], 16, 1.04, outward)
    for t in (.024, .04):
        m.tube(SIGNAL, U, d, [(t, .085), (t+.006, .085)], 16, 1.055, outward)
    m.bone = 'lowerarm'+suffix
    m.tube(GASKET, E, d, [(.028, .049), (.069, .059), (.183, .049), (.234, .042)], 16)
    m.tube(PLATE, E, d, [(.035, .054), (.058, .066), (.097, .064), (.139, .056)], 12)
    m.tube(PLATE, E, d, [(.146, .055), (.202, .053), (.239, .041)], 12)
    m.tube(TITANIUM, E, d, [(.237, .041), (.25, .041), (.254, .033)])
    # The visible fairlead at the end of this cartridge is the cable origin
    # used by the animation rig in player/index.js.
    reel = H + outward*.059 + Z*.012
    m.tube(PLATE, reel, d, [(-.192, .017), (-.166, .032), (-.074, .032), (-.029, .022)], 12, .85, Z)
    for i in range(4):
        t = -.16+.019*i
        m.tube(TITANIUM, reel, d, [(t, .033), (t+.006, .035), (t+.009, .033)], 12, .85, Z)
    m.tube(SIGNAL, reel, d, [(-.041, .026), (-.034, .026)])
    m.tube(TITANIUM, reel, d, [(-.033, .025), (-.012, .024), (-.005, .019)])
    m.tube(GASKET, reel, d, [(-.006, .013), (-.004, .013)])
    m.bone = 'hand'+suffix
    m.panel(PLATE, [H+d*t+outward*w+Z*z for t, w, z in [
        (.015, .022, -.024), (.024, .023, .031), (.071, .02, .034), (.082, .017, -.031)]],
        outward*.008)
    for name, (base, direction, _) in a['digits'].items():
        if name == 'thumb':
            continue
        m.bone = name+'_01'+suffix
        m.tube(TITANIUM, base, direction, [(.003, .009), (.006, .011), (.016, .01)], 8)


def leg(m, s, suffix, a):
    P, K, A = a['P'], a['K'], a['A']
    m.bone = 'upperleg'+suffix
    outward = s*X
    m.panel(PLATE, [P+outward*x+Y*y+Z*z for x, y, z in [
        (-.022, -.086, .111), (.038, -.059, .109), (.089, -.111, .056),
        (.078, -.302, .035), (.029, -.356, .088), (-.017, -.317, .103)]], Z*.061)
    m.panel(TITANIUM, [P+outward*x+Y*y+Z*z for x, y, z in [
        (.097, -.069, .015), (.093, -.1, -.048), (.067, -.29, -.036),
        (.076, -.313, .032)]], outward*.034)
    m.tube(GASKET, P, -Y, [(.22, .08), (.256, .076)], 14, 1.22)
    m.tube(TITANIUM, P, -Y, [(.231, .08), (.24, .079)], 14, 1.23)
    m.bone = 'lowerleg'+suffix
    m.tube(GASKET, K, -Y, [(-.011, .048), (.018, .061), (.058, .062)], 14)
    m.panel(PLATE, [K+outward*x+Y*y+Z*z for x, y, z in [
        (0, .052, .061), (.05, .021, .036), (.047, -.037, .05), (0, -.072, .059),
        (-.045, -.037, .049), (-.05, .018, .032)]], Z*.032)
    m.panel(PLATE, [K+outward*x+Y*y+Z*z for x, y, z in [
        (0, -.092, .055), (.053, -.052, .025), (.033, -.302, .003),
        (0, -.356, .008), (-.033, -.309, -.004), (-.05, -.057, .026)]], Z*.039)
    # Turbine housing, stacked exhaust rings and tracer on each calf.
    motor = A-Z*.053
    m.tube(PLATE, motor, Y, [(.026, .024), (.088, .039), (.21, .047),
                              (.269, .046), (.295, .033)], 14)
    for i in range(3):
        t = .028+i*.014
        m.tube(TITANIUM, motor, Y, [(t, .034), (t+.008, .033)], 14)
    m.tube(SIGNAL, motor, Y, [(.012, .024), (.029, .031)])
    m.panel(SIGNAL, [motor+X*x+Y*y-Z*z for x, y, z in [
        (-.009, .234, .048), (.009, .234, .048), (0, .098, .041)]], -Z*.012)
    m.bone = 'foot'+suffix
    m.tube(PLATE, A, Y, [(-.061, .05), (-.029, .059), (.003, .055), (.038, .049)], 14, 1.25)
    m.tube(TITANIUM, A, Y, [(.012, .054), (.02, .055)], 14, 1.21)
    m.tube(GASKET, (s*.108, .004, -.01), Y, [(-.003, .036), (.008, .038)])
    m.tube(LIGHT, (s*.108, .004, -.01), Y, [(-.004, .026), (.001, .025)])


def pilot_armor(arms):
    m = Shells('Flight armor')
    helmet(m)
    torso(m)
    for s, suffix in ((1, '_l'), (-1, '_r')):
        arm(m, s, suffix, arms[s])
        leg(m, s, suffix, arms[s])
    return m


def grapple():
    m = Shells('Clutch')
    origin = np.zeros(3)
    # Y=0 is the target. The swivel extends back toward the cuff.
    m.tube(PLATE, origin, Y, [(-.235, .012), (-.196, .023), (-.076, .024),
                              (-.053, .046), (-.026, .043), (-.008, .022)], 18)
    m.tube(TITANIUM, origin, Y, [(-.256, .011), (-.248, .017), (-.222, .017), (-.215, .016)])
    m.tube(LIGHT, origin, Y, [(-.016, .016), (0., .011)], 12)
    for i in range(5):
        y = -.18+i*.019
        m.tube(TITANIUM if i % 2 == 0 else SIGNAL, origin, Y,
               [(y, .024), (y+.004, .028), (y+.011, .028), (y+.014, .024)], 12)
    m.tube(SIGNAL, origin, Y, [(-.065, .041), (-.056, .045)], 18)
    for i in range(3):
        a = tau*i/3
        outward, tangent = X*cos(a)+Z*sin(a), Z*cos(a)-X*sin(a)
        pivot = outward*.04-Y*.044
        m.tube(TITANIUM, pivot, tangent, [(-.021, .015), (-.017, .018), (.017, .018), (.021, .015)], 10)
        # Jaw IDs are separate to let the vertex shader fold them around
        # each hub while the hook travels to and from the contact.
        for sign in (-1, 1):
            m.tube(GASKET, pivot, tangent*sign, [(.021, .009), (.023, .009)], 8)
        m.panel(12+i, [pivot + outward*x + Y*y + tangent*.012 for x, y in [
            (-.002, .011), (.061, .033), (.087, .03), (.113, .0),
            (.119, -.061), (.099, -.039), (.087, -.009), (.069, .001),
            (.004, -.015)]], tangent*.024, .06)
    return m
