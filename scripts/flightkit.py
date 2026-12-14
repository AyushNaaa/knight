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


def silhouette(arms, mesh):
    """Fit the sharp cowl tips, light apertures and gauntlet fins to the knit."""
    from mathutils.bvhtree import BVHTree
    from mathutils import Vector

    skin=BVHTree.FromPolygons([v.co for v in mesh.data.vertices],
                              [p.vertices[:] for p in mesh.data.polygons])
    def surface(x,y):
        hit=skin.ray_cast(Vector((x,-.25,y)),Vector((0,1,0)),.3)[0]
        assert hit is not None
        return -hit.y

    m=Shells('Silhouette')
    for side in (-1,1):
        m.bone='head'
        # Sweep the leading ridge up from the cheekbone. A diamond
        # cross-section gives a single crisp edge in profile.
        rings=[]
        for y,x,z,w,d in [(1.645,.057,.005,.004,.012),(1.684,.061,.002,.012,.04),
                          (1.732,.066,-.006,.013,.045),(1.767,.068,-.016,.012,.032),
                          (1.825,.075,-.025,.006,.017),(1.912,.078,-.037,.0006,.0008)]:
            rings.append([(side*(x+w*a),y,z+d*b) for a,b in
                          [(0,1),(.85,.34),(1,-.51),(.56,-1),(-1,-.85),(-.94,.42)]])
        m.loft(PLATE,rings)
        # Follow the actual sculpt, including the overhanging brow.
        # Each lens has a knife point at the inner and outer canthus.
        rings=[]
        for x,top,bottom in [(.014,1.669,1.668),(.019,1.673,1.667),
                             (.029,1.68,1.666),(.038,1.685,1.668),
                             (.046,1.689,1.673),(.052,1.691,1.681),
                             (.055,1.692,1.691)]:
            section=[]
            for t,relief in [(0,-.006),(0,.001),(.22,.0025),(.5,.003),(.8,.0025),(1,.001),(1,-.006)]:
                y=bottom+(top-bottom)*t
                section.append((x*side,y,surface(side*x,y)+relief))
            rings.append(section)
        m.loft(LENS,rings)

        # Short swept hooks sit in the dorsal tendon line of each glove.
        a=arms[side]
        m.bone='lowerarm'+('_l' if side==1 else '_r')
        for start,height,length in [(.127,.111,.062),(.20,.084,.055)]:
            def ring(u,v,half,thick):
                p=a['E']+a['d']*u-a['n']*v-Z*.012
                return [p+a['d']*x*half+Z*z*thick for x,z in
                        [(-1,0),(-.23,1),(.83,.72),(1,0),(.83,-.72),(-.23,-1)]]
            m.loft(PLATE,[ring(start,.015,.031,.008),ring(start-.015,.05,.025,.006),
                          ring(start-length*.63,height*.8,.011,.004),
                          ring(start-length,height,.0008,.0006)])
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
