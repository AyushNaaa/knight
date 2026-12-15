"""Build Vanta's sky fleet and roof plants, including distance variants.

All cross sections and panel edges are authored in metres, with Y up and the
nose toward +Z. Blender orients and triangulates each disconnected shell.
Outputs are consumed directly by world/neo.js and world/wilds.js.

    python scripts/props.py art/props.glb
"""
from math import cos, pi, sin, tau
from pathlib import Path
from random import Random
import sys

import bpy
import numpy as np

from flightkit import Shells, X, Y, Z
from hero import GLB, unit

O = np.zeros(3)


def beam(m, mat, a, b, r, tip=None, n=6):
    a, b = np.asarray(a), np.asarray(b)
    m.tube(mat, a, unit(b-a), [(0, r), (np.linalg.norm(b-a), r if tip is None else tip)], n)


def hull(m, mat, rows, n, power=.7):
    """Rounded rectangular sections of a fuselage along its Z axis."""
    power_curve = lambda v: np.sign(v)*abs(v)**power
    ring = [(power_curve(cos(i*tau/n)), power_curve(sin(i*tau/n))) for i in range(n)]
    m.loft(mat, [[(x*rx, cy+y*ry, z) for x, y in ring] for z, cy, rx, ry in rows])


def duct(m, mat, hub, count, profile):
    """Revolve a closed nacelle section, welding the last sector to the first."""
    base = len(m.vertices)
    stride = len(profile)
    for j in range(count):
        direction = X*cos(j*tau/count)+Z*sin(j*tau/count)
        for r, h in profile:
            m.vertices.append(hub+direction*r+Y*h)
            m.parts.append(mat)
            m.bones.append(m.bone)
    for j in range(count):
        a, b = base+j*stride, base+(j+1)%count*stride
        for k in range(stride):
            l = (k+1)%stride
            m.faces.append((a+k, a+l, b+l, b+k))


def aerocar(m, low):
    # Paint, smoked glass, white bars, brake lights, crimson lift cells,
    # brushed metal. Distinct upper and underbody so a fly-by reads below.
    steps = 8 if low else 16
    hull(m, 0, [(-2.33, .47, .81, .15), (-1.96, .52, .96, .29),
                (-.93, .49, 1.02, .33), (.48, .48, .95, .31),
                (1.58, .49, .91, .22), (2.36, .42, .76, .108)], steps)
    hull(m, 1, [(-1.76, .74, .76, .085), (-.72, .93, .71, .31),
                (.35, .96, .65, .29), (1.57, .66, .71, .078)], steps)
    for sign in (-1, 1):
        side = sign*X
        hub = side*.87+Y*.434
        m.tube(0, hub, Z, [(-2.45, .21), (-2.2, .32), (-1.03, .245), (-.21, .13)], steps)
        m.tube(3, hub, Z, [(-2.54, .155), (-2.45, .21)], steps)
        m.panel(2, [(x*sign, y, z) for x, y, z in [
            (.34, .527, 2.394), (.73, .54, 2.379), (.88, .59, 2.02), (.826, .514, 2.04),
            (.71, .47, 2.389), (.32, .46, 2.398)]], .088*Z)
        beam(m, 4, (sign*.55, .175, 1.37), (sign*.55, .164, -1.8), .044)
        m.panel(0, [(sign*x, y, z) for x, y, z in [
            (.71, .68, -.81), (1.09, .68, -2.09), (1.2, 1.14, -2.57), (.98, 1.06, -1.94)]],
            side*.09)
        if low:
            continue
        for r, z, material in [(.213, -2.445, 5), (.27, -2.37, 1), (.297, -2.29, 5)]:
            m.tube(material, hub, Z, [(z-.02, r), (z, r+.02), (z+.046, r+.017)], 12)
        m.tube(1, hub, Z, [(-2.56, .083), (-2.53, .109)], 10)
        m.tube(2, hub, Z, [(-2.565, .046), (-2.555, .046)], 12)
        # Wing fences, split canopy frame, air intakes and door sills.
        m.panel(5, [side*x+Y*y+Z*z for x, y, z in [
            (.871, .34, 1.88), (1.11, .5, .05), (1.16, .49, -.9), (1.06, .23, -1.3)]], side*.18)
        m.panel(1, [side*x+Y*y+Z*z for x, y, z in [
            (1.017, .62, .3), (1.11, .7, -.81), (1.12, .51, -.79),
            (1.062, .5, -.16)]], side*.15)
        # Pinstriped sills, canopy rails and inset cooling channels.
        beam(m, 5, (sign*.524,1.171,-.59), (sign*.489,1.173,.343), .028, n=5)
        beam(m, 0, (sign*.708,.716,-1.5), (sign*.69,.72,1.44), .037, n=5)
        m.panel(1, [side*x+Y*y+Z*z for x,y,z in [
            (.227,.725,1.6),(.549,.706,1.6),(.651,.579,2.11),(.302,.602,2.11)]], Y*.047)
        for i in range(4):
            z = -.66+.14*i
            beam(m, 5, (sign*1.109, .52, z), (sign*1.107, .68, z-.067), .017)
        beam(m, 0, (sign*.75, .73, -.31), (sign*.53, 1.229, -.57), .057)
        beam(m, 5, (sign*.69, .72, 1.44), (sign*.514, 1.18, .32), .036)
        beam(m, 2, (sign*.975, .53, .393), (sign*.87, .526, 1.44), .014)
        beam(m, 1, (sign*.432, .24, 1.72), (sign*.43, .19, -2.), .119)
        for z in (-1.7, -.28, .86):
            m.tube(4, side*.45+Z*z, Y, [(.096, .115), (.142, .153)], 8)
    beam(m, 3, (-.71, .514, -2.34), (.71, .514, -2.34), .038)
    if not low:
        hull(m, 0, [(-.916, 1.17, .516, .056), (-.47, 1.23, .563, .064),
                    (.357, 1.199, .467, .076)], 12)
        hull(m, 1, [(1.58, .305, .878, .087), (2.42, .297, .779, .032)], 10)


def drone(m, low):
    n = 7 if low else 12
    hull(m, 0, [(-.41, .04, .11, .06), (-.23, .055, .29, .101),
                (.093, .023, .31, .128), (.4, .002, .182, .074)], n)
    m.tube(1, O, Y, [(-.184, .093), (-.121, .218), (.029, .242)], n)
    m.tube(2, O, Y, [(.136, .097), (.178, .058)], n)
    axis = unit((0, -.52, 1))
    eye = np.array([0., -.088, .266])
    m.tube(1, eye, axis, [(-.05, .134), (.065, .144), (.098, .127)], n)
    m.tube(3, eye, axis, [(.096, .096), (.125, .078)], n)
    if not low:
        # Recessed optical glass and the central scan emitter share the
        # beam direction. The bearings below the cheeks carry the gimbal.
        m.tube(5, eye, axis, [(.081, .141), (.112, .128)], n)
        m.tube(1, eye, axis, [(.117, .074), (.137, .061), (.149, .029)], n)
        m.tube(3, eye, axis, [(.145, .029), (.152, .023)], n)
        hull(m, 1, [(-.425,.032,.094,.04),(-.307,.047,.228,.071)], 8)
        for i in range(3):
            z = -.29+i*.063
            beam(m, 5, (-.101, .133+i*.009, z), (.101, .133+i*.009, z), .012, n=4)
        for sign in (1, -1):
            side = X*sign
            m.tube(0, eye, side, [(.09,.073),(.154,.066)], 8)
            m.tube(5, eye, side, [(.149,.039),(.165,.029)], 8)
            beam(m, 5, (sign*.13, .021, -.31), (sign*.216, .246, -.451), .014, .008)
            beam(m, 2, (sign*.16, .027, .373), (sign*.062, .027, .412), .016)
    for i in range(4):
        a = pi*.25+pi*.5*i
        radial = X*sin(a)+Z*cos(a)
        hub = radial*.58+Y*.038
        # Keep the rotating disc clear. The fixed arm seats in the outer
        # shroud and continues *under* the blades to support the motor.
        beam(m, 0, radial*.204, hub-radial*.19, .054, .029, 5)
        beam(m, 1, hub-radial*.197-Y*.032, hub-Y*.05, .014, .011, 4)
        lip = [(.172,-.039),(.214,-.029),(.217,.025),(.18,.037)]
        duct(m, 1, hub, 10 if low else 20, lip)
        m.tube(5, hub, Y, [(-.06,.035),(.034,.043),(.057,.021)], 6 if low else 10)
        if low:
            # Keep one rotating pair at distance so the ducts still read
            # as occupied without the separate near-field blade surfaces.
            tangent = np.cross(radial, Y)
            m.loft(6+i, [[hub+radial*r+tangent*w+Y*h for w,h in
                         [(-.021,0),(0,.007),(.021,0),(0,-.007)]]
                         for r in (-.157,.157)])
            continue
        m.tube(1, hub, Y, [(.052,.023),(.063,.016)], 6)
        for j in range(4):
            e = X*cos(j*pi*.5)+Z*sin(j*pi*.5)
            tangent = np.cross(e, Y)
            # Opposite pairs spin in opposite directions. Mirror both the
            # leading edge sweep and the pitch to keep thrust upwards.
            across = tangent*(-1 if i%2 else 1)
            blade = []
            for r, sweep, chord, pitch in [(.022,0,.015,.011),(.108,.004,.024,.007),(.16,.017,.012,.003)]:
                p = hub+r*e+sweep*across
                tilt = chord*across+pitch*Y
                blade.append([p-tilt,p+Y*.006,p+tilt,p-Y*.004])
            m.loft(6+i, blade)
            # Four small status lamps set into the shroud.
            beam(m, 4, hub+e*.199-tangent*.026+Y*.031,
                 hub+e*.199+tangent*.026+Y*.031, .007, n=4)
        beam(m, 4, hub-radial*.224+Y*.046, radial*.21+Y*.078, .011, n=4)


def dragon(m, low):
    # Body axis is a chain of hinged plates. Each ring carries its own energy
    # gasket. The vertex shader animates all parts from the same spine.
    n = 6 if low else 12
    def center(z):
        return np.array([0., np.interp(z, [-24,-10,3,8,14,18], [-1.7,-.3,.1,.12,2.75,4.7]), z])
    def radius(z):
        return np.interp(z, [-24,-10,1,6,10,16,18], [.22,1.,2.27,2.8,1.54,1.06,.99])
    rings = np.linspace(-22.5, 18.2, 27)
    for i, z in enumerate(rings):
        c, r = center(z), radius(z)
        dr = unit(center(z+.7)-center(z-.7))
        m.tube(1, c, dr, [(-1.01, r*.66), (1.04, r*.64)], 6 if low else 8, .88)
        m.tube(0, c, dr, [(-.729, r*.93), (-.4, r), (.54, r*.94), (.695, r*.839)], n, .88)
        if i%2 == 0 or not low:
            m.tube(2, c, dr, [(-.822, r*.761), (-.731, r*.761)], 6 if low else 10, .87)
        if i%2 == 0 or z>6:
            # The keel sweeps back in profile and tapers into fine points.
            # On the rising neck, lean away from the following scale.
            anchor = c+Y*.747*r
            fin = Y*(r*.63+.5)-Z*(.66*r+.41)
            sections = []
            for t, width, chord in [(0,.19,.53),(.47,.123,.34),(1,.009,.022)]:
                p = anchor+fin*t+Y*(.37*r*t*(1-t))
                sections.append([p+X*x*r*width+Z*z*r*chord for x,z in
                                 [(0,1),(1,0),(0,-1),(-1,0)]])
            m.loft(4, sections)
        if low:
            continue
        for sign in (-1, 1):
            side = X*sign
            m.panel(5, [c+(x*side+y*Y)*r+Z*d for x,y,d in [
                (.61,.7,.53), (.985,.31,.56), (1.12,.03,-.57),
                (.93,.37,-1.23), (.53,.74,-.41)]], side*r*.21)
            m.panel(4, [c+(x*side+y*Y)*r+Z*d for x,y,d in [
                (.99,.04,.48), (.9,-.48,.31), (.78,-.49,-.53),
                (1.13,-.36,-1.36), (1.06,-.05,-.68)]], side*r*.16)
            beam(m, 2, c+side*r*.971+Y*.31*r+Z*.451,
                 c+side*r*1.07+Y*.18*r-Z*.429, min(.039,r*.09), n=4)
            if z>0:
                beam(m, 4, c+side*.37*r-Y*.755*r, c+side*.76*r-Y*.46*r-Z*.62, .196, .077)
    # Split crown, cheek louvers, an articulated jaw and heat-sink teeth.
    h = center(19.55)
    hull(m, 0, [(17.21, 4.77, 1.28, .885), (18.6, 4.91, 1.67, 1.39),
                (20.19, 4.787, 1.374, 1.172), (21.61,4.51, .94,.66), (23.15,4.27,.73,.441)], n*2)
    hull(m, 1, [(18.23,3.88,1.08,.54), (20.47,3.36,1.04,.441),
                (22.,3.02,.791,.263), (23.12,3.06,.62,.147)], n)
    for sign in (-1, 1):
        side = sign*X
        # Set the narrow eye into a bevelled recess beneath the brow. Its
        # swept lens sits proud of the cheek even when seen from below.
        for material, x, height in [(1, 1.769, .31), (2, 1.801, .166)]:
            m.panel(material, [side*(x-dx)+Y*(5.02+y*height)+Z*z for dx,y,z in [
                (0,1.38,19.07),(.16,1.02,19.92),(.52,-.43,20.92),
                (.221,-.57,20.14),(.062,-.26,19.52)]], side*(.24 if material==1 else .099), .04)
        m.panel(4, [side*x+Y*y+Z*z for x,y,z in [
            (.61,6.04,19.26),(1.737,5.87,17.21),(1.879,5.22,19.47),(.856,5.085,21.615)]],
            Y*.31)
        for i in (0,1):
            anchor = h+side*(.68+.509*i)+Y*(.98-.39*i)-Z*.418
            horn = anchor+side*(1.13+.9*i)+Y*(2.-i*.5)-Z*(4.283+i)
            edge=unit(horn-anchor)
            across=unit(np.cross(edge,Y))
            up=unit(np.cross(across,edge))
            def horn_center(t):
                return anchor+(horn-anchor)*t+(side*1.55-Y*1.13)*(t-t*t)
            crest=[]
            for t in np.linspace(0,1,4 if low else 7):
                radius=.51*(1.-t)**1.16+.024
                crest.append([horn_center(t)+radius*(across*cos(a)+up*1.12*sin(a))
                              for a in (j*tau/8 for j in range(8))])
            m.loft(4,crest)
            if not low:
                for k in range(4):
                    t=k*.146
                    r=.61*(1.-t)**1.16
                    tangent=unit(horn_center(t+.06)-horn_center(t))
                    m.tube(5 if k!=1 else 2,horn_center(t),tangent,[(0,r),(.196,r*.91)],8)
        m.panel(0, [side*x+Y*y+Z*z for x,y,z in [
            (1.43,4.89,19.89),(1.271,4.837,20.969),(.946,4.337,21.73),
            (1.289,3.72,20.63),(1.948,3.54,17.441)]],side*.376)
        if not low:
            # Enclose the heat exchangers in a swept cowl that joins the jaw.
            m.panel(1,[side*x+Y*y+Z*z for x,y,z in [
                (1.501,4.919,19.97),(2.031,4.904,16.16),(2.176,3.663,15.93),
                (1.767,3.782,18.72)]],side*.893,.035)
            for i in range(5):
                z=19.-i*.53
                beam(m,2,(sign*(1.687+i*.083),4.62,z),(sign*(1.811+i*.083),4.04,z-.59),.069)
            for i in range(7):
                z=21.22+i*.278
                x=sign*(.968-i*.052)
                beam(m,5,(x,4.067,z),(x*.934,3.51-.164*(i%3==0),z+.09),.119,.018)
                beam(m,5,(x,3.181,z),(x*.987,3.479,z-.069),.088,.012)
            # Tapered intake flares on the snout, cheek whiskers, jaw hinge.
            nostril = side*.443+Y*4.546+Z*23.076
            nose = unit(side*.21+Y*.54+Z)
            m.tube(4,nostril,nose,[(-.23,.221),(.089,.166)],9,.75)
            m.tube(1,nostril,nose,[(.078,.135),(.104,.121)],9,.68)
            m.tube(2,nostril,nose,[(.101,.089),(.112,.074)],8,.54)
            hinge = side*1.456+Y*3.966+Z*19.247
            m.tube(5,hinge,side,[(-.211,.391),(.279,.419),(.347,.327)],10)
            m.tube(1,hinge,side,[(.339,.277),(.372,.248)],10)
            m.tube(2,hinge,side,[(.369,.117),(.391,.096)],8)
            whisker = []
            for x,y,z,r in [(.67,4.12,22.42,.124),(1.54,4.14,22.51,.112),(2.46,4.39,21.6,.08),
                            (3.28,4.89,19.83,.067),(4.31,5.74,17.19,.041),(4.56,6.28,15.01,.011)]:
                whisker.append([side*(x+dx*r)+Y*(y+dy*r)+Z*(z+dx*r)
                                for dx,dy in [(1,0),(0,1),(-1,0),(0,-1)]])
            m.loft(5,whisker)
        beam(m,2,(sign*.331,3.648,20.04),(sign*.411,3.217,22.819),.103,.037)
        # Folded limbs with exposed pushrods, bearings and hooked toes.
        for forward in (1,-1):
            base=side*1.94-Y*.82+Z*(7.14 if forward>0 else 1.)
            knee=base+side*1.149-Y*2.061+Z*forward*1.589
            ankle=knee-side*.591-Y*.389+Z*forward*1.937
            beam(m,0,base,knee,.89,.581,n)
            beam(m,1,knee,ankle,.485,.29,n)
            m.tube(4,knee,side,[(-.419,.677),(.451,.674)],n)
            m.tube(2,knee,side,[(.433,.378),(.523,.377)],n)
            for i in range(-1,2):
                talon=ankle+side*.346*i
                joint=talon+Z*.421*forward-Y*.36
                beam(m,4,talon,joint,.238,.131)
                if not low:
                    beam(m,5,joint,joint-Y*.41-Z*.317*forward,.135,.013)
            if not low:
                beam(m,5,knee+side*.296,ankle+side*.28,.146,.099)
                beam(m,4,base-Y*.661,knee-side*.46,.193,.112)
        # Swept fins stabilize the flexible tail.
        m.panel(4,[(sign*x,y,z) for x,y,z in [
            (0,-1.12,-21.21),(2.63,-.882,-24.51),(.411,-1.619,-23.691),(0,-1.738,-25.276)]],Y*.18)
        beam(m,2,(0,-1.102,-21.36),(sign*2.52,-.879,-24.481),.086,.038)
        # Tendons, folding plates and swept sails. The trailing corners
        # stagger toward the tail instead of forming a straight fan.
        shoulder=side*1.92+Y*1.05+Z*7.62
        elbow=side*8.86+Y*3.43+Z*5.51
        wrist=side*14.89+Y*3.091+Z*8.574
        spars=[(shoulder,elbow,.97,.546),(elbow,wrist,.611,.426)]
        tips=[side*x+Y*y+Z*z for x,y,z in [
            (24.98,1.687,3.928),(23.946,.687,-2.768),(19.63,.116,-8.127),
            (13.127,-.136,-11.19),(6.719,.26,-8.864),(2.092,.326,-4.122)]]
        for p, q, r, end in spars:
            beam(m,4,p,q,r,end,n)
            beam(m,2,p+Y*r*.976,q+Y*end*.976,.136,.082)
            if not low:
                axis=unit(q-p)
                beam(m,5,p-Z*r,q-Z*end,r*.28,end*.28)
                for j in range(5):
                    w=j/5
                    width=(r*(1-w)+end*w)*1.073
                    m.tube(5,p*(1-w)+q*w,axis,[(0,width),(.25,width*.981)],10)
        for hinge in (wrist,elbow):
            m.tube(1,hinge,Y,[(-.781,.547),(-.389,.891),(.359,.941),(.778,.669)],n)
            m.tube(2,hinge,Y,[(.774,.57),(.812,.447)],n)
            beam(m,5,hinge+Z*.413,hinge+Z*2.35+Y*.731,.31,.043)
        for i, p in enumerate(tips):
            start=wrist if i<4 else elbow if i==4 else shoulder
            divisions = 2 if low else 4
            axis = unit(p-start)
            length = np.linalg.norm(p-start)
            m.tube(4,start,axis,[(w*length,.44-.354*w) for w in np.linspace(0,1,divisions+1)],n)
            if not low:
                beam(m,2,start+Y*.374,p+Y*.107,.067,.027)
        # Identical spacing on all three edges keeps adjacent sectors in
        # register when the wing bends. The trailing edges scallop inwards.
        def sail(a,b,c,bow=0):
            sections=[]
            bend=unit(a-(b+c)*.5)*bow
            for v in np.linspace(0,1,divisions+1):
                v=max(.003,v)
                row=[]
                for u in np.linspace(0,1,divisions+1):
                    # Loaded membranes bow between spars, with smaller
                    # tension folds trailing from the root of each panel.
                    fold=.54 if low else .59+.112*cos(4*pi*u)
                    curve=bend*sin(pi*u)*v*v+Y*fold*sin(pi*u)*sin(pi*v)
                    row.append((1-v)*a+v*((1-u)*b+u*c)+curve)
                sections.append(row+[p-Y*.126 for p in reversed(row)])
            m.loft(3,sections)
        sail(shoulder,elbow,tips[4])
        sail(elbow,wrist,tips[3])
        for i in range(3):
            sail(wrist,tips[i],tips[i+1],1.11)
        sail(elbow,tips[3],tips[4],1.611)
        sail(shoulder,tips[4],tips[5],1.018)
        if not low:
            # Exposed outer edge of the wing. The slot between these spars
            # frames a narrow red light even when the wing banks away.
            beam(m, 5, wrist+Y*.286, tips[0]+Y*.046,.081,.029)
            # Additional articulated lamellae along the leading edge.
            for i in range(7):
                origin=wrist+(tips[0]-wrist)*(i+.32)/8
                m.panel(5,[origin+side*x+Y*y+Z*z for x,y,z in [
                    (-.346,.267,.1),(.343,.16,-.136),(.86,.127,-1.66),(-.111,.197,-1.146)]],Y*.26)


def airship(m, low):
    n = 12 if low else 24
    sections = [(-21.91,.66),(-19.489,2.69),(-14.68,4.32),(-9.14,5.41),(-3.23,6.04),
                (2.31,6.15),(7.54,5.98),(13.44,5.01),(18.9,3.342),(21.27,1.69),(22.08,.324)]
    m.tube(0,O,Z,sections,n,.959)
    hull(m,1,[(-5.,-5.48,.671,.504),(-2.,-6.059,1.49,1.185),
              (6.,-6.317,1.64,1.211),(9.73,-5.64,.84,.919)],n)
    m.tube(3,O,Z,[(22.,.427),(22.518,.236)],n)
    for side in (-X,X,-Y,Y):
        thick=np.cross(side,Z)
        m.panel(1,[side*r+Z*z+thick*.246 for r,z in [
            (2.57,-20.73),(7.76,-22.31),(7.14,-18.94),(3.84,-12.484)]],thick*.492)
        beam(m,3,side*7.731-Z*22.29,side*7.206-Z*19.232,.13)
    for side in (-X,X):
        m.panel(1,[side*6.33+Y*y+Z*z for y,z in [
            (-3.29,-7.66),(3.841,-7.66),(3.841,10.76),(-3.29,10.76)]],side*2.56)
        m.panel(2,[side*6.39+Y*y+Z*z for y,z in [
            (-2.9,-7.),(3.5,-7.),(3.5,10.),(-2.9,10.)]],side*.25,.009)
        pod=side*3.56-Y*4.024
        m.tube(1,pod,Z,[(-12.96,.986),(-11.65,1.21),(-6.681,.857)],n)
        m.tube(3,pod,Z,[(-13.164,.653),(-12.944,.761)],n)
        if not low:
            for i in range(3):
                z=-12.89+i*.433
                m.tube(4,pod,Z,[(z,1.103+.07*i),(z+.156,1.132+.08*i)],n)
            beam(m,4,side*2.44-Y*3.743-Z*7.765,side*3.58-Y*4.043-Z*11.114,.164)
            for i in range(8):
                z=-.64+i*.87
                m.panel(5,[side*1.602+Y*y+Z*(z+d) for y,d in [
                    (-6.621,0),(-6.109,0),(-6.109,.532),(-6.59,.461)]],side*.328)
    if low:
        return
    for z,r in sections[1:-1]:
        m.tube(4,O,Z,[(z-.166,r+.061),(z,r+.133),(z+.166,r+.061)],n,.96)
    # Continuous stringers across the envelope, with no internal caps.
    for a in np.arange(0,tau,tau/8):
        axis=X*cos(a)+Y*.96*sin(a)
        across=np.cross(axis,Z)
        m.loft(1,[[axis*(r+dr)+Z*z+across*w for dr,w in
                   [(-.046,-.077),(.056,-.047),(.056,.047),(-.046,.077)]]
                  for z,r in sections])
    for side in (-X,X):
        # Wrap the raised bridge glass around the front of the gondola.
        for i in range(3):
            p = side*(1.58-.18*i)+Z*(6.19+.88*i)-Y*(6.42-.156*i)
            m.panel(5,[p+side*dx+Y*y+Z*z for dx,y,z in
                       [(0,0,0),(0,.56,0),(-.15,.675,.734),(-.15,.163,.734)]],side*.22)
        beam(m,4,side*1.42-Y*6.95+Z*5.4,side*.76-Y*6.12+Z*9.56,.079,n=5)
        beam(m,4,side*6.33+Y*3.7-Z*7.43,side*6.33+Y*3.7+Z*10.5,.13,n=6)
        beam(m,4,side*6.33-Y*3.16-Z*7.43,side*6.33-Y*3.16+Z*10.5,.13,n=6)
    for y in (1,-1):
        mast=Y*y*5.8+Z*1.2
        beam(m,4,mast,mast+Y*y*3.3,.144,.056)
        beam(m,3,mast+Y*y*3.3,mast+Y*y*3.6,.199)


def crown(m,rng,center,radius,low):
    # Irregular leaf masses: spiralling polar rings break up each clump
    # instead of treating every branch termination as a sphere.
    n = 4 if low else 6
    spin = rng.random()*tau
    levels = [(.26,-.52),(1,0),(.264,.72)] if low else [(.267,-.59),(.964,-.183),
                                                           (.91,.331),(.36,.693)]
    rings=[]
    for i,(w,y) in enumerate(levels):
        row=[]
        for j in range(n):
            a=spin+tau*j/n+.43*i
            spread=(X*cos(a)+Z*sin(a))*rng.uniform(.786,1.2)*w
            row.append(center+radius*(spread+Y*(y+rng.uniform(-.142,.142))))
        rings.append(row)
    m.loft(0,rings)
    if not low:
        # Flattened sprays taper outside the crown, catching slivers of
        # backlight. Spend the vertices saved on each inner ring here.
        p = rings[1][0]
        direction = unit(p-center)
        cross = unit(np.cross(direction,Y))
        m.loft(0, [[p+radius*(direction*t+cross*x+Y*(y+dy))
                    for t,x,y in [(-.31,0,.11),(.09,.167,.19),(.33,0,.158),(.12,-.226,.17)]]
                    for dy in (0,-.052)])


def tree(m, low):
    rng=Random(318)
    trunk=[(0,-.066,0,.271),(.02,.334,.061,.176),(.153,1.749,.081,.126),
           (.068,2.47,.113,.102),(-.104,3.554,.178,.064),(.151,4.694,-.124,.025)]
    n=5 if low else 9
    m.loft(1,[[(x+r*cos(j*tau/n),y,z+r*sin(j*tau/n)) for j in range(n)] for x,y,z,r in trunk])
    for i in range(8):
        a=i*2.39996
        d=X*sin(a)+Z*cos(a)
        root=np.array([.112,1.811+.267*i,.083])
        knee=root+d*(.662-.032*i)+Y*.667
        fork=knee+d*(.611-.023*i)+Y*.367
        beam(m,1,root,knee,.083,.055,4)
        beam(m,1,knee,fork,.059,.026,4)
        crown(m,rng,fork+Y*.407,1.089-.052*i,low)
        if not low:
            second=knee+np.cross(Y,d)*.572+Y*.52
            beam(m,1,knee,second,.043,.018,4)
            crown(m,rng,second+Y*.166,.568,False)
            if i<5:
                beam(m,1,(.03,.335,.021),d*.469,.106,.035,5)
    crown(m,rng,np.array([.028,4.287,.051]),1.464,low)
    crown(m,rng,np.array([.193,5.101,-.134]),.912,low)


def bush(m, low):
    rng=Random(31)
    for i in range(6):
        a=i*2.39996
        d=X*sin(a)+Z*cos(a)
        end=d*(.56-i*.088)+Y*(.35+i*.129)
        beam(m,1,Y*.012,end,.049,.014,4)
        crown(m,rng,end,.51-i*.014,low)
        if not low:
            crown(m,rng,end+d*.274,.273,False)


def main(out):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    from landscape import crown as observatory
    glb=GLB()
    glb.data['asset']['generator'] = 'vanta props.py'
    glb.data['nodes']=[]
    glb.data['scenes']=[{'nodes':[]}]
    for name,make in [('Aerocar',aerocar),('Drone',drone),('Dragon',dragon),
                      ('Airship',airship),('Bush',bush),('Tree',tree),
                      ('Observatory',observatory)]:
        for low in (False,True):
            label=name+('Low' if low else '')
            shells=Shells(label)
            make(shells,low)
            mesh=shells.geometry()
            points=mesh.points
            attributes=dict(POSITION=glb.array(points,'VEC3',bounds=True),
                            NORMAL=glb.array(mesh.normals,'VEC3'),
                            _PART=glb.array(mesh.parts,'SCALAR'))
            if name=='Dragon':
                spine=np.clip((23.2-points[:,2])/48.5,0,1)
                wing=np.clip((np.abs(points[:,0])-2.15)/22.85,0,1)*np.sign(points[:,0])
                attributes['_SPINE']=glb.array(spine,'SCALAR')
                attributes['_WING']=glb.array(wing,'SCALAR')
            index=glb.array(mesh.indices,'SCALAR','<u2' if len(points)<65536 else '<u4')
            glb.data['meshes'].append(dict(name=label,primitives=[dict(attributes=attributes,indices=index)]))
            glb.data['nodes'].append(dict(name=label,mesh=len(glb.data['meshes'])-1))
            glb.data['scenes'][0]['nodes'].append(len(glb.data['nodes'])-1)
            print(label,len(points),'vertices',len(mesh.indices)//3,'triangles',flush=True)
    out.parent.mkdir(parents=True, exist_ok=True)
    glb.write(out)
    print('props',len(glb.blob)//1024,'KiB',flush=True)


if __name__ == '__main__':
    main(Path(sys.argv[1] if len(sys.argv)>1 else 'art/props.glb').resolve())
