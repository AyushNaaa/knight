"""Build the Vanta Sable in Blender, in metres with Y up and forward +Z.
Run python scripts/car.py art/car.glb. One shared tyre mesh is fitted four
times in the vehicle renderer. Keep hydraulic and illuminated parts grouped
by motion instead of material so the entire car costs seven opaque draws.
"""
from math import cos, sin, pi, tau
from pathlib import Path
import sys

import bpy
import numpy as np

from flightkit import Shells, X, Y, Z
from hero import GLB

ARMOUR, CARBON, BRIGHT, RUBBER, GLASS, LAMP, TAIL, PAINT, BRAKE, RUNNER, DASH, INTAKE = range(12)


def rib(m, material, a, b, r, n=8):
    v = np.subtract(b, a)
    length = np.linalg.norm(v)
    m.tube(material, a, v/length, [(0., r), (length, r)], n)


def sill(m, material, c, dx, dy, dz):
    c, a, b, d = np.asarray(c), dx*X, dy*Y, dz*Z
    m.panel(material, [c-a-b+d, c+a-b+d, c+a+b+d, c-a+b+d], 2*d, .075)


def spine(m, material, rings):
    # A flattened hexagonal shoulder with a narrow rolled lip, a crisp
    # longitudinal crease and a slightly convex bonnet.
    sections = []
    for z, w, floor, roof in rings:
        h = roof-floor
        sections.append([(s*w*k, floor+h*t, z)
                         for s in (-1, 1)
                         for k, t in ([(.73, 0), (.96, .11), (1, .45), (.99, .74),
                                       (.915, .94), (.88, .965), (.44, 1)][:: -s])])
    m.loft(material, sections)


def wheels(m):
    # Left wheel, origin through axle. Shoulder tread, dished forged rim,
    # floating rotor, ten swept spokes, lock ring and five wheel nuts.
    m.tube(RUBBER, (0, 0, 0), X, [(-.195, .36), (-.19, .432), (-.155, .462),
                                    (.155, .462), (.19, .432), (.195, .362)], 56)
    for i in range(38):
        a = tau*i/38
        u, v = Y*cos(a)+Z*sin(a), Z*cos(a)-Y*sin(a)
        for s in (-1, 1):
            m.panel(RUBBER, [u*.465+v*y+s*X*x for x, y in
                            [(.014, -.03), (.165, .006), (.16, .035), (.014, -.009)]], u*.014)
    m.tube(CARBON, (0, 0, 0), X, [(.191, .367), (.209, .355), (.206, .315)], 48)
    m.tube(BRIGHT, (0, 0, 0), X, [(.204, .342), (.212, .338), (.214, .321)], 48)
    m.tube(INTAKE, (0, 0, 0), X, [(.213, .322), (.216, .316)], 48)
    m.tube(BRIGHT, (0, 0, 0), X, [(.218, .254), (.221, .245)], 36)
    for i in range(10):
        a = tau*i/10
        u, v = Y*cos(a)+Z*sin(a), Z*cos(a)-Y*sin(a)
        m.panel(ARMOUR, [u*r+v*l+X*x for r, l, x in [(.05, -.033, .237), (.245, -.05, .249),
                (.326, -.115, .243), (.335, -.049, .241), (.273, .012, .245), (.07, .017, .236)]],
                X*.019)
        if i % 2 == 0:
            rib(m, PAINT, u*.145-v*.026+.248*X, u*.265-v*.032+.252*X, .009)
            m.tube(BRIGHT, u*.073, X, [(.233, .013), (.254, .011)], 6)
        for k in range(2):
            m.tube(INTAKE, u*(.21-k*.043)+v*.058, X, [(.219, .011), (.223, .009)], 6)
    m.tube(CARBON, (0, 0, 0), X, [(.222, .105), (.246, .093), (.249, .062)], 20)
    m.tube(PAINT, (0, 0, 0), X, [(.249, .055), (.252, .044)], 12)
    m.tube(BRIGHT, (0, 0, 0), X, [(.252, .032), (.26, .026)], 6)


def cabin(m):
    # Single canopy on a forward hinge. The glass is a continuous sweep,
    # framed by a longitudinal roof rib and paired pressure seals.
    rows = [(-1.25, .46, .823), (-1.14, .59, 1.02), (-.82, .71, 1.245),
            (-.57, .723, 1.333), (-.22, .716, 1.371), (.12, .69, 1.336),
            (.48, .65, 1.23), (.94, .58, 1.045), (1.26, .5, .884), (1.31, .44, .811)]
    m.loft(GLASS, [[(w*cos(a), .771+(h-.771)*sin(a), z) for a in np.linspace(0, pi, 15)]
                   for z, w, h in rows])
    for s in (-1, 1):
        for a in (.48, 1.41):
            points = [(s*w*cos(a), .771+(h-.771)*sin(a), z) for z, w, h in rows]
            for i in range(len(points)-1):
                rib(m, ARMOUR, points[i], points[i+1], .028 if a < 1 else .018)
        rib(m, CARBON, (s*.62, .784, -.92), (s*.56, .779, 1.18), .047)
        rib(m, PAINT, (s*.702, .863, -.66), (s*.44, .835, -1.21), .022)
        # Cast side frame attached to glass hinge
        m.panel(ARMOUR, [(s*.69, .789, -.94), (s*.73, .85, -.86),
                         (s*.63, .859, .69), (s*.51, .79, 1.21)], s*X*.04)
    spine(m, ARMOUR, [(z, .16, h-.041, h+.014) for z, w, h in rows[2:-3]])
    rib(m, PAINT, (0, 1.26, -.8), (0, 1.374, -.22), .017)


def spoiler(m):
    # Movable trailing air brake, pivot at its leading edge.
    m.loft(CARBON, [[(s*x, .095*x*x+y, z-.18*x) for z, y in
                     [(-.32, .033), (-.32, .068), (-.11, .062), (.02, .026), (0, 0)]]
                    for s, x in [(-1, 1.09), (-1, .9), (-1, .28), (1, .28), (1, .9), (1, 1.09)]])
    for s in (-1, 1):
        m.panel(ARMOUR, [(s*1.094, .081, -.65), (s*1.094, .34, -.56),
                         (s*1.094, .163, -.22), (s*1.094, .054, -.12)], s*X*.035)
        rib(m, BRAKE, (s*.05, .048, -.34), (s*.91, .137, -.495), .015)


def quarter(m, s, fore):
    # Closing wheel arches use the actual wheel radius and fore/aft axle
    # positions. Caps flare out over the sidewalls, with a separate lip.
    z0 = 1.57*fore
    rings = []
    for a in np.linspace(-.11, pi+.11, 23):
        lean = .06*sin(a)
        rings.append([(s*x, .465+r*sin(a), z0+r*cos(a)) for x, r in
                      [(.67, .524), (1.158, .524), (1.17, .552),
                       (1.165, .574), (1.103, .591+lean), (.81, .605+lean), (.65, .564)]])
    m.loft(ARMOUR, rings)
    m.loft(CARBON, [[(s*x, .465+r*sin(a), z0+r*cos(a)) for x, r in
                     [(.94, .509), (1.17, .509), (1.19, .538), (1.176, .549), (1.084, .553)]]
                    for a in np.linspace(-.28, pi+.28, 23)])
    for sign in (1, -1):
        # Short structural carry-throughs under the sills
        z = z0+.59*sign
        rib(m, BRIGHT, (s*.87, .365, z), (s*1.12, .473, z), .028)
    for i in range(4):
        a = 1.51+i*.144
        z = z0+.645*cos(a)
        y = .465+.654*sin(a)
        rib(m, CARBON, (s*.825, y, z), (s*1.08, y-.016, z+.032), .024)
    # Protective transverse ski on each end of the car
    m.panel(ARMOUR, [(s*1.13, .229, 2.143*fore), (s*1.14, .627, 2.151*fore),
                     (s*1.075, .702, 2.33*fore), (s*.91, .43, 2.5*fore),
                     (s*.92, .183, 2.501*fore)], s*X*.44)


def flank(m, s):
    for end in (-1, 1):
        quarter(m, s, end)
    m.panel(CARBON, [(s*1.123, .196, -.997), (s*1.083, .467, -.963),
                     (s*1.133, .383, .959), (s*1.129, .167, 1.003)], s*X*.487)
    m.panel(ARMOUR, [(s*1.05, .3, -.87), (s*.98, .84, -.373),
                     (s*.762, .854, .996), (s*1.063, .417, .925)], s*X*.29)
    m.panel(INTAKE, [(s*1.085, .367, -.948), (s*1.092, .83, -.988),
                     (s*.996, .824, -.458), (s*1.074, .469, -.676)], s*X*.157)
    for i in range(5):
        y = .453+i*.063
        rib(m, BRIGHT, (s*1.102, y, -.917), (s*1.083, y+.012, -.715+i*.043), .016)
    m.panel(PAINT, [(s*1.104, .334, -.912), (s*1.127, .409, -.742),
                    (s*1.151, .251, .893), (s*1.144, .231, .851)], s*X*.04)
    rib(m, RUNNER, (s*1.13, .219, -.801), (s*1.14, .194, .83), .009)
    m.panel(ARMOUR, [(s*1.003, .73, -.53), (s*.975, .861, -.641),
                     (s*.839, .898, .783), (s*.879, .812, .823)], s*X*.16)
    for i in (-1, 1):
        m.tube(BRIGHT, (0, .332, i*.859), s*X, [(1.11, .032), (1.131, .026)], 6)
    # Mirrors with amber-red marker strobes
    rib(m, CARBON, (s*.7, .826, .472), (s*.942, .982, .42), .026)
    m.tube(ARMOUR, (0, .988, .421), s*X, [(.903, .055), (1.043, .072), (1.136, .028)], 10)
    rib(m, RUNNER, (s*1.003, .982, .487), (s*1.105, .983, .461), .014)


def face(m, s):
    # Split inverse trapezoid lower intake
    m.panel(INTAKE, [(s*.053, .306, 2.611), (s*.184, .56, 2.584),
                     (s*.914, .515, 2.546), (s*.88, .32, 2.581)], Z*.105)
    for i in range(10):
        x = s*(.197+.065*i)
        rib(m, CARBON, (x, .334, 2.62-i*.003), (x+s*.039, .535, 2.599-i*.003), .014)
    m.panel(CARBON, [(s*.061, .192, 2.676), (s*.932, .218, 2.637),
                     (s*1.134, .233, 2.318), (s*.168, .25, 2.277)], .083*Y)
    m.panel(ARMOUR, [(s*.029, .557, 2.659), (s*.459, .495, 2.582), (s*.709, .918, 1.387),
                     (s*.473, .894, 1.259), (s*.093, .883, 1.284)], Y*.114)
    m.panel(CARBON, [(s*.391, .553, 2.631), (s*1.107, .547, 2.413),
                     (s*1.119, .797, 2.167), (s*.647, .751, 2.43)], Z*.094)
    # Paired matrix headlights and a white eyebrow
    rib(m, LAMP, (s*.395, .584, 2.644), (s*1.042, .711, 2.417), .024)
    for i in range(4):
        m.tube(LAMP, (s*(.682+.086*i), .59+.017*i, 2.555-.03*i), Z,
               [(-.033, .031), (.036, .029)], 8)
    rib(m, LAMP, (s*1.042, .711, 2.417), (s*1.112, .783, 2.183), .021)
    rib(m, PAINT, (s*.05, .563, 2.663), (s*.211, .803, 1.817), .018)
    for i in range(3):
        rib(m, CARBON, (s*.318, .837-.028*i, 1.621+.092*i),
            (s*.56, .862-.027*i, 1.569+.092*i), .022)


def rear(m, s):
    # Radiator, vanes, twin exhaust bells and mirrored stepped light blades.
    m.panel(INTAKE, [(s*.009, .344, -2.54), (s*.963, .287, -2.576),
                     (s*1.104, .68, -2.473), (s*.183, .812, -2.534)], -Z*.087)
    for i in range(13):
        x = s*(.063+.071*i)
        rib(m, CARBON, (x, .396, -2.576), (x+s*.046, .732, -2.563), .011)
    for k in range(3):
        rib(m, ARMOUR, (s*(.05+.231*k), .329, -2.641),
            (s*(.05+.231*k), .146, -2.26), .046, 6)
    m.panel(CARBON, [(s*.017, .309, -2.625), (s*.929, .212, -2.611),
                     (s*1.12, .253, -2.42), (s*.736, .194, -2.094), (s*.023, .154, -2.11)], Y*.059)
    c = (s*.697, .466, 0)
    m.tube(BRIGHT, c, -Z, [(2.463, .184), (2.568, .183), (2.654, .15)], 16, .89)
    m.tube(CARBON, c, -Z, [(2.651, .14), (2.676, .133)], 16, .88)
    m.tube(INTAKE, c, -Z, [(2.667, .114), (2.679, .116)], 16, .88)
    for i in range(6):
        rib(m, PAINT, (s*.63, .42+i*.018, -2.681), (s*.766, .42+i*.018, -2.681), .006)
    m.panel(ARMOUR, [(s*.025, .546, -2.625), (s*.21, .853, -2.543),
                     (s*1.114, .907, -2.225), (s*1.108, .717, -2.481)], -Z*.181)
    for j in range(2):
        y = j*.065
        rib(m, TAIL if j == 0 else BRAKE, (s*.097, .601+y, -2.65), (s*.855, .731+y, -2.573), .022)
        rib(m, TAIL, (s*.855, .731+y, -2.573), (s*1.124, .776+y, -2.411), .022)
        rib(m, TAIL, (s*1.124, .776+y, -2.411), (s*1.121, .827+y, -2.217), .017)
    rib(m, ARMOUR, (s*.529, .883, -2.154), (s*.574, 1.051, -2.039), .043)
    # Top radiator fan with red blades visible between slats.
    m.tube(INTAKE, (s*.453, 0, -1.672), Y, [(.91, .292), (.984, .281)], 26)
    for i in range(10):
        a = i*tau/10
        rib(m, PAINT, (s*.453+.246*cos(a), .992, -1.672+.246*sin(a)),
            (s*.453+.051*cos(a+.5), .992, -1.672+.051*sin(a+.5)), .037, 5)
    for i in range(7):
        z = -1.942+i*.094
        rib(m, CARBON, (s*.153, 1.016, z), (s*.748, 1.029, z), .022, 6)
    m.panel(ARMOUR, [(s*.012, .977, -2.321), (s*.149, 1.052, -1.711),
                     (s*.21, 1.066, -1.205), (s*.012, 1.078, -1.211)], Y*.132)
    rib(m, RUNNER, (s*.042, .989, -2.304), (s*.182, 1.078, -1.229), .012)


def chassis(m):
    spine(m, CARBON, [(-2.511, .95, .229, .733), (-2.095, .688, .147, .817),
                       (-.924, .699, .131, .64), (.919, .733, .126, .722),
                       (2.047, .697, .173, .633), (2.58, .228, .279, .529)])
    spine(m, ARMOUR, [(-2.467, .813, .429, .875), (-2.071, .691, .671, .936),
                       (-1.113, .728, .632, 1.004), (-.926, .729, .555, .944)])
    spine(m, ARMOUR, [(.784, .714, .5, .839), (1.373, .729, .456, .866),
                       (1.862, .723, .467, .788), (2.238, .751, .381, .688),
                       (2.592, .307, .347, .556)])
    sill(m, CARBON, (0, .594, -.017), .747, .125, .937)
    for s in (-1, 1):
        flank(m, s)
        face(m, s)
        rear(m, s)
        # Bucket seat shell, harness, sill and dash instrument pane
        rib(m, CARBON, (s*.339, .643, -.36), (s*.32, 1.048, -.695), .111)
        rib(m, PAINT, (s*.2, .712, -.196), (s*.181, 1.085, -.634), .028)
        rib(m, DASH, (s*.035, .859, .464), (s*.378, .83, .438), .031)
        rib(m, BRIGHT, (s*.699, .79, -.91), (s*.619, .809, .781), .025)
    sill(m, CARBON, (0, .876, -.57), .274, .201, .091)
    sill(m, RUBBER, (0, 1.096, -.608), .191, .088, .065)
    rib(m, CARBON, (0, .694, .517), (0, .887, .318), .047)
    rib(m, ARMOUR, (-.231, .89, .307), (.231, .89, .307), .037)
    for s in (-1, 1):
        rib(m, PAINT, (s*.231, .89, .307), (s*.203, .966, .354), .029)
        rib(m, RUNNER, (s*.035, .55, -2.642), (s*.191, .49, -2.622), .016)


def build(path):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    glb = GLB()
    glb.data['asset']['generator'] = 'Vanta Sable, Blender'
    glb.data['nodes'] = []
    glb.data['scenes'] = [dict(nodes=[])]
    for i, (name, make) in enumerate((('Hull', chassis), ('Tyre', wheels),
                                      ('Canopy', cabin), ('Brake', spoiler))):
        mesh = Shells(name)
        make(mesh)
        g = mesh.geometry()
        # Angle-sharpen the large panels without adding a draw per bevel.
        points = g.points[g.indices].reshape(-1, 3, 3)
        f = np.cross(points[:, 1]-points[:, 0], points[:, 2]-points[:, 0])
        lengths = np.linalg.norm(f, axis=1)
        assert min(lengths) > 1.e-10, name
        face = np.repeat(f/lengths[:, None], 3, axis=0)
        smooth = g.normals[g.indices]
        k = np.where((smooth*face).sum(axis=1) > .72, -.05, .76)[:, None]
        normals = smooth+(face-smooth)*k
        normals /= np.linalg.norm(normals, axis=1)[:, None]
        data = np.column_stack([points.reshape(-1, 3), np.round(normals, 4),
                                np.asarray(g.parts)[g.indices]])
        verts, idx = np.unique(data, axis=0, return_inverse=True)
        attr = dict(POSITION=glb.array(verts[:, :3], 'VEC3', bounds=True),
                    NORMAL=glb.array(verts[:, 3:6], 'VEC3'),
                    _PART=glb.array(verts[:, 6], 'SCALAR'))
        primitive = dict(attributes=attr, indices=glb.array(idx.ravel(), 'SCALAR', '<u2'))
        glb.data['meshes'].append(dict(name=name, primitives=[primitive]))
        glb.data['nodes'].append(dict(name=name, mesh=i))
        glb.data['scenes'][0]['nodes'].append(i)
        print(name, len(verts), 'vertices', len(g.indices)//3, 'triangles')
    path.parent.mkdir(exist_ok=True, parents=True)
    glb.write(path)
    print(len(glb.blob)//1024, 'KiB')


if __name__ == '__main__':
    build(Path(sys.argv[1] if len(sys.argv) > 1 else 'art/car.glb'))
