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
from scipy.interpolate import PchipInterpolator

ONYX, CARBON, BRIGHT, RUBBER, GLASS, LAMP, TAIL, PAINT, BRAKE, RUNNER, DASH, INTAKE = range(12)


def rib(m, material, a, b, r, n=8):
    v = np.subtract(b, a)
    length = np.linalg.norm(v)
    m.tube(material, a, v/length, [(0., r), (length, r)], n)


def sill(m, material, c, dx, dy, dz):
    c, a, b, d = np.asarray(c), dx*X, dy*Y, dz*Z
    m.panel(material, [c-a-b+d, c+a-b+d, c+a+b+d, c-a+b+d], 2*d, .075)


def line(m, part, path, radius, n=6):
    for a, b in zip(path, path[1:]):
        rib(m, part, a, b, radius, n)


def curve(rows):
    rows = np.asarray(rows)
    return PchipInterpolator(rows[:, 0], rows[:, 1:], axis=0)


# Longitudinal sections in metres: half breadth, shoulder, bonnet height.
# Both wings, the tapered waist and the hood are one continuous steel skin.
profile = curve([
    (-2.53, .96, .806, .755), (-2.47, 1.056, .858, .786),
    (-2.15, 1.148, .978, .846), (-1.72, 1.172, 1.114, .902),
    (-1.36, 1.156, 1.103, .917), (-.89, 1.105, .931, .843),
    (-.52, 1.02, .808, .749), (.27, .968, .754, .716),
    (.79, 1.051, .829, .76), (1.25, 1.138, 1.047, .829),
    (1.56, 1.151, 1.091, .803), (1.86, 1.135, 1.035, .741),
    (2.14, 1.086, .913, .65), (2.38, 1.016, .768, .562),
    (2.51, .946, .672, .521), (2.565, .866, .618, .491)
])


def section(z):
    w, shoulder, centre = profile(z)
    delta = abs(abs(z)-1.57)
    floor = .158
    arch = .465+np.sqrt(max(0, .526**2-delta**2))
    outer = np.interp(delta, [.526, .561, .68], [arch, .196, .171])
    # The outer lip climbs over the tyres. Don't hard-edge the wheel
    # wells at the front or rear of the arch where the tread turns in.
    clear = np.interp(delta, [.45, .59, .77], [1, .88, 0])
    inner = .551+.015*clear
    rise = shoulder-outer
    return [(inner-.058, floor), (inner, floor+.012), (inner+.023, outer),
            (w-.133, outer+.003), (w-.044, outer+.008), (w-.019, outer+.009),
            (w-.007, outer+.022), (w-.059+.054*clear, outer+rise*.34),
            (w-.022+.021*clear, outer+rise*.765), (w, outer+rise*.843),
            (w-.011, outer+rise*.876), (w-.092, shoulder-.012),
            (w-.118, shoulder), (w-.146, shoulder-.001),
            (w-.223, shoulder-.033), (.69, centre+.037),
            (.626, centre+.003), (.524, centre-.013),
            (.332, centre-.006), (.071, centre+.028), (.013, centre+.04)]


def unibody(m):
    sections = []
    stations = list(np.linspace(-2.53, 2.565, 49))
    for s in (-1, 1):
        stations.extend([s*(1.57+.526*cos(a)) for a in np.linspace(0, pi, 29)])
        stations.extend([s*(1.57+d) for d in [-.561, -.541, .541, .561]])
    for z in sorted(stations):
        side = section(z)
        sections.append([(x, y, z) for x, y in side]+[(-x, y, z) for x, y in reversed(side)])
    m.loft(ONYX, sections)
    # Inset undertray and wheel return lips.
    sill(m, CARBON, (0, .146, 0), .532, .026, 2.31)
    for s in (-1, 1):
        for end in (-1, 1):
            arcs = []
            for a in np.linspace(-.105, pi+.105, 32):
                z = 1.57*end+.529*cos(a)
                w = profile(z)[0]
                arcs.append([(s*(w+x), .465+r*sin(a), 1.57*end+r*cos(a)) for x, r in
                             [(-.094, .508), (-.006, .508), (.007, .513),
                              (.009, .535), (.002, .541), (-.047, .543)]])
            m.loft(CARBON, arcs)


def wheels(m):
    # A grooved low-profile tyre, asymmetric shoulder blocks and a raised
    # sidewall bead. Retain the chassis axle/radius for all poses.
    origin = (0, 0, 0)
    tread = [(-.191,.331),(-.199,.39),(-.18,.436),(-.15,.458)]
    for x in [-.08, 0, .08]:
        tread.extend([(x-.009,.462),(x-.005,.449),(x+.005,.449),(x+.009,.462)])
    tread += [(.15,.458),(.18,.436),(.194,.405),(.196,.382),(.192,.358)]
    m.tube(RUBBER, origin, X, tread, 56)
    for i in range(32):
        a = tau*i/32
        u, v = Y*cos(a)+Z*sin(a), Z*cos(a)-Y*sin(a)
        for s in (-1,1):
            m.panel(RUBBER,[s*x*X+u*r+v*l for x,r,l in
                           [(.092,.463,-.025),(.151,.459,.007),(.175,.449,.014),
                            (.159,.458,.031),(.09,.463,-.008)]],u*.011)
    # Forged rim and dark ceramic floating disc.
    m.tube(CARBON, origin, X, [(.182,.37),(.207,.364),(.214,.352),(.214,.322)], 56)
    m.tube(BRIGHT, origin, X, [(.211,.35),(.217,.346),(.218,.338)], 56)
    m.tube(INTAKE, origin, X, [(.217,.334),(.219,.331)], 56)
    m.tube(BRIGHT, origin, X, [(.219,.265),(.223,.253)], 48)
    m.tube(CARBON, origin, X, [(.223,.153),(.229,.145)], 32)
    for i in range(5):
        a = tau*i/5
        u, v = Y*cos(a)+Z*sin(a), Z*cos(a)-Y*sin(a)
        # A split swept blade opens onto the brake disc.
        for s in (-1,1):
            edge = [(.069, .016, .248), (.155, .023, .249), (.32, .057, .234),
                    (.329,.06,.234), (.325,.11,.238), (.145,.06,.256), (.068,.044,.256)]
            m.panel(ONYX, [u*r+v*(l*s-.13*r)+X*x for r,l,x in edge], X*.029, .06)
        rib(m, BRIGHT, u*.126-.062*v+.257*X, u*.301-.134*v+.24*X, .006, 4)
        m.tube(BRIGHT, u*.073, X, [(.235,.013),(.259,.011)],6)
        for angle in [.32,.48,.64,.8,.96]:
            m.tube(INTAKE,(u*cos(angle)+v*sin(angle))*.226,X,[(.221,.009),(.225,.008)],5)
    m.tube(CARBON, origin, X, [(.224,.107),(.241,.105),(.251,.094)],24)
    m.tube(PAINT, origin, X, [(.25,.062),(.257,.057)],24)
    m.tube(ONYX, origin, X, [(.256,.05),(.265,.044)],8)
    m.tube(BRIGHT, origin, X, [(.264,.018),(.268,.016)],6)


def cabin(m):
    # A single teardrop windshield with a dark bonded edge. The front
    # end is the pivot, allowing the long roof to lift clear of the deck.
    linework = curve([
        (-1.36,.36,.926),(-1.15,.548,1.026),(-.86,.633,1.197),
        (-.52,.691,1.302),(-.25,.713,1.335),(.01,.704,1.332),
        (.39,.665,1.25),(.85,.61,1.067),(1.22,.534,.873),(1.31,.443,.814)])
    rows = []
    for z in np.linspace(-1.36, 1.31, 28):
        w,h = linework(z)
        y = min(h-.032, profile(z)[2]-.024)
        arc = [(s*k*w,y+(h-y)*l,z) for s in (-1,1) for k,l in
               [(1,.08),(.989,.279),(.932,.561),(.803,.796),(.719,.87),(.617,.921),
                (.442,.97),(.186,.995),(.031,1)][::-s]]
        rows.append(arc)
    m.loft(GLASS,rows)
    for i in [0,4,13,17]:
        line(m, CARBON, [row[i] for row in rows], .024 if i in (0,17) else .014)
    m.loft(ONYX,[[(s*k*w, h+y,z) for s in (-1,1) for k,y in
                  [(.12,-.047),(.125,-.004),(.107,.01),(.072,.014)][::-s]]
                 for z in np.linspace(-1.338,.663,15) for w,h in [linework(z)]])
    for row in [rows[6],rows[17]]:
        line(m,CARBON,row[3:-3],.012)


def spoiler(m):
    # Split trailing flaps mirror the V of the centre light.
    for s in (-1,1):
        m.loft(ONYX,[[(s*x,y+lift,z+offset) for z,y in
                     [(-.355,.019),(-.348,.046),(-.18,.059),(.024,.037),(.012,.007),(-.11,.001)]]
                     for x,lift,offset in [(.016,0,0),(.25,.012,-.046),(.627,.101,-.118),(.732,.122,-.153)]])
        line(m,BRAKE,[(s*.025,.026,-.356),(s*.25,.038,-.403),(s*.627,.127,-.474),(s*.727,.148,-.509)],.011)
        rib(m,CARBON,(s*.252,.015,-.071),(s*.64,.094,-.31),.024)


def fin(m,s):
    # Through-fenders sweep into a pair of canted rear blades. A faceted
    # leading edge carries the cool city light from the sill to the tip.
    rows = [
        (-.318,.908,.71,.809,.03,.012),(-.75,.909,.8,.953,.084,.024),
        (-1.09,.955,.908,1.094,.111,.041),(-1.49,.954,1.008,1.168,.139,.069),
        (-1.93,.925,.896,1.242,.193,.099),(-2.13,.931,.821,1.306,.155,.122),
        (-2.34,.948,.755,1.408,.113,.129),(-2.475,.996,.797,1.498,.079,.116),
        (-2.538,1.071,1.092,1.536,.047,.071),(-2.608,1.145,1.541,1.606,.013,.017)]
    def at(row,t,k):
        z,x,b,h,w,lean=row
        return (s*(x+t*lean+w*k),b+t*(h-b),z)
    m.loft(ONYX,[[at(row,t,k) for t,k in
                 [(0,-1),(0,.93),(.29,1),(.33,.99),(.62,.62),(.96,.16),(1,.09),
                  (1,-.14),(.89,-.23),(.54,-.38),(.27,-.68)]] for row in rows])
    # The outer crease doubles as a tapering sidelight at night.
    m.loft(TAIL,[[at(row,t,k) for t,k in [(.29,.99),(.293,1.042),(.331,1.021),(.331,.94)]]
                 for row in rows[4:9]])
    line(m,TAIL,[at(row,.985,.067) for row in rows[5:]],.009)
    line(m,CARBON,[at(row,.44,-.49) for row in rows[3:8]],.014)


def flank(m,s):
    # Recessed side ducts pull air in behind the door and over the rear axle.
    m.loft(CARBON, [ [(s*(w+x),y,z) for x,y in
                    [(-.21,.144),(.03,.137),(.05,.156),(.047,.186),(-.032,.27),(-.23,.24)]]
                    for w,z in [(1.11,-1.028),(1.102,-.871),(1.047,-.344),
                                (1.006,.42),(1.067,.83),(1.103,1.023)]])
    line(m,RUNNER, [(s*1.164,.184,-.987),(s*1.121,.172,-.47),
                    (s*1.068,.16,.343),(s*1.11,.153,.861)],.007)
    m.panel(INTAKE,[(s*1.108,.242,-.925),(s*1.147,.756,-.968),
                    (s*1.067,.732,-.685),(s*.99,.493,-.136),(s*1.039,.323,-.406)],s*.142*X,.03)
    for i in range(6):
        y=.352+i*.059
        rib(m,CARBON,(s*1.139,y,-.91),(s*1.094,y+.046,-.61-i*.022),.017,5)
    m.panel(ONYX,[(s*1.158,.185,-.988),(s*1.148,.33,-.879),(s*1.056,.468,-.309),
                  (s*.964,.583,.446),(s*1.118,.214,.94)],s*X*.099)
    m.panel(ONYX,[(s*1.062,.76,-.72),(s*.947,.738,.033),(s*1.058,.831,.831),
                  (s*1.067,.783,.855),(s*.986,.657,.027),(s*1.002,.543,-.388)],s*X*.109)
    # Compact stalks carrying smoked rear-view optics.
    rib(m,CARBON,(s*.798,.749,.423),(s*1.009,.862,.388),.014)
    m.loft(ONYX,[[(s*x,y,z) for y,z in [(.849,.355),(.89,.354),(.906,.384),(.881,.446),(.842,.427)]]
                 for x in [.995,1.083,1.138]])
    rib(m,BRIGHT,(s*1.013,.868,.349),(s*1.12,.868,.35),.013)
    # Deep brake ducts cut into the crown of each wheel arch.
    for end in (-1,1):
        for j in range(4):
            z=end*(1.28+j*.092)
            w,h,_=profile(z)
            y=profile(z+.046)[1]
            m.panel(INTAKE,[(s*(w-.207),h-.012,z),(s*(w-.071),h+.002,z),
                            (s*(w-.066),y+.01,z+.046),(s*(w-.201),y+.002,z+.046)],Y*.024)
            rib(m,CARBON,(s*(w-.211),y-.003,z+.046),(s*(w-.077),y+.005,z+.046),.009,5)


def nose(m,s):
    # Recessed radiator with a projecting centre keel, continuous chin
    # splitter and two corner turning vanes.
    m.panel(CARBON, [(s*.004,.162,2.623),(s*.695,.157,2.596),(s*.938,.168,2.516),
                     (s*1.107,.173,2.232),(s*1.134,.167,2.084),(s*.024,.196,2.164)], Y*.051)
    m.panel(INTAKE,[(s*.046,.183,2.595),(s*.198,.436,2.593),(s*.888,.56,2.561),
                    (s*.791,.214,2.582)],Z*.07,.05)
    for i in range(11):
        x=.159+i*.059
        rib(m,CARBON,(s*x,.213,2.597),(s*(x+.072),.394+.14*x,2.589),.008,5)
    m.panel(ONYX,[(s*.009,.143,2.616),(s*.216,.389,2.605),
                  (s*.319,.491,2.585),(s*.023,.526,2.583)],Z*.134)
    m.panel(CARBON,[(s*.723,.191,2.59),(s*.926,.608,2.499),
                    (s*1.028,.662,2.361),(s*.961,.197,2.51)],Z*.119)
    # Smoked lens pocket and sharply drawn white, inset matrix lights.
    aperture=[(.104,.453,2.601),(.489,.574,2.599),(.904,.707,2.552),
              (1.062,.827,2.279),(.958,.561,2.537),(.386,.409,2.607)]
    m.panel(INTAKE, [(s*x,y,z) for x,y,z in aperture],Z*.097,.032)
    blade=[(.154,.449,2.614,.005),(.443,.523,2.609,.029),(.825,.635,2.585,.035),
           (.922,.681,2.559,.031),(1.048,.805,2.32,.006)]
    m.loft(LAMP,[[(s*x,y+k*h,z+offset) for k,offset in
                  [(-.68,0),(.33,0),(.48,.012),(-.5,.012)]] for x,y,z,h in blade])
    for i in range(6):
        x=.483+i*.058
        y=.471+i*.018
        z=2.607-i*.003
        m.panel(LAMP,[(s*(x+.002),y-.008,z),(s*(x+.006),y+.019,z),
                      (s*(x+.047),y+.031,z),(s*(x+.033),y,z)],.021*Z)
    # Bonnet extraction vents recessed either side of the central spline.
    for j in range(5):
        z=1.371+j*.128
        h=profile(z)[2]
        m.panel(CARBON,[(s*.201,h+.035,z+.017),(s*.579,h+.006,z-.061),
                        (s*.556,h+.026,z+.012),(s*.231,h+.04,z+.079)],Y*.037)
    line(m,CARBON, [(s*.129,.55,2.532),(s*.151,.68,2.157),
                     (s*.178,.836,1.56),(s*.211,.858,1.273)],.014)


def stern(m,s):
    # Recessed radiator, forged strakes and deep vertical diffuser channels.
    m.panel(INTAKE,[(s*.068,.314,-2.587),(s*.169,.604,-2.586),
                    (s*.916,.744,-2.569),(s*1.08,.66,-2.453),
                    (s*.959,.293,-2.564),(s*.618,.224,-2.574)],-Z*.121,.05)
    for i in range(10):
        x=.387+i*.056
        rib(m,CARBON,(s*x,.327,-2.591),(s*(x+.038),.59+.094*x,-2.588),.01,5)
    m.panel(CARBON, [(s*.018,.201,-2.539),(s*.856,.236,-2.532),
                     (s*1.076,.269,-2.355),(s*1.042,.145,-2.281),
                     (s*.669,.113,-2.403),(s*.024,.121,-2.54)],-Z*.079)
    for x in [.247,.408,.548,.705,.89]:
        z=-2.634+.114*x
        m.panel(CARBON,[(s*x,.118,z+.425),(s*x,.087,z+.178),(s*x,.163,z),
                        (s*x,.321,z-.021),(s*x,.356,z+.097),(s*x,.192,z+.45)],s*X*.029)
    # Inverted wing signature. The trailing strip lights up under braking.
    trace=[(.006,.581,-2.632,.063),(.152,.667,-2.619,.038),
           (.616,.759,-2.598,.036),(.935,.852,-2.565,.053),
           (1.061,.929,-2.376,.038),(1.097,.963,-2.153,.006)]
    for k, offset, hmul, project in [(CARBON,-.021,2.8,.018),(TAIL,0,.98,-.009),(BRAKE,-.048,.51,-.008)]:
        m.loft(k, [[(s*x,y+a*h*hmul+offset,z+project+b) for a,b in
                    [(-.5,.026),(.5,.026),(.5,-.008),(-.5,-.008)]] for x,y,z,h in trace])
    # Cover the arch's inward slope with a tapered louvred deck.
    for i in range(7):
        z=-1.284-i*.091
        c=profile(z)[2]
        m.panel(CARBON,[(s*.107,c+.039,z),(s*.633,c+.03,z-.06),
                        (s*.686,c+.066,z-.005),(s*.096,c+.099,z+.069)],Y*.08)
    # A cross-pin ties each hydraulic ram to the rotating brake panel.
    m.panel(CARBON,[(s*.379,.834,-2.374),(s*.379,.888,-2.371),
                     (s*.379,.986,-2.162),(s*.379,.958,-2.059),
                     (s*.379,.819,-2.086)],s*.082*X)
    m.tube(BRIGHT, (0,.97,-2.132),s*X,[(.28,.025),(.401,.025)],12)
    rib(m,BRAKE,(s*.024,.542,-2.642),(s*.27,.655,-2.628),.011)
    # A trailing second skin leads into the pivot housing and louvres.
    m.loft(ONYX,[[(s*x,y+h,z) for x,y in
                 [(.025,-.055),(.61,-.042),(.692,.019),(.664,.039),(.249,.029),(.023,.061)]]
                 for z,h in [(-2.565,.743),(-2.392,.805),(-2.137,.852),(-1.918,.909)]])


def chassis(m):
    unibody(m)
    for s in (-1, 1):
        flank(m,s)
        nose(m,s)
        stern(m,s)
        fin(m,s)
        # Visible bucket, harness, steering yoke and dashboard.
        rib(m,CARBON,(s*.317,.692,-.332),(s*.287,1.047,-.689),.094)
        rib(m,PAINT,(s*.18,.756,-.168),(s*.161,1.06,-.612),.025)
        rib(m,DASH,(s*.028,.86,.467),(s*.39,.827,.477),.02)
        rib(m,ONYX,(s*.022,.887,.251),(s*.203,.886,.279),.022)
        rib(m,CARBON,(s*.203,.886,.279),(s*.193,.97,.297),.03)
    sill(m,CARBON,(0,.915,-.509),.26,.175,.078)
    sill(m,RUBBER,(0,1.09,-.569),.175,.087,.054)
    rib(m,CARBON,(0,.734,.52),(0,.887,.263),.047)
    # A recessed central turbine tailpipe with twin rolled lips.
    hub=(0,.421,0)
    for k,prof in [
        (CARBON,[(2.456,.293),(2.56,.28),(2.618,.245)]),
        (BRIGHT,[(2.611,.235),(2.63,.224),(2.629,.203)]),
        (INTAKE,[(2.622,.202),(2.632,.194)]),
        (PAINT,[(2.623,.16),(2.633,.158)]),
        (INTAKE,[(2.63,.146),(2.634,.14)]),
        (CARBON,[(2.633,.063),(2.639,.052)])]:
        m.tube(k,hub,-Z,prof,36,.76)
    for i in range(18):
        a=tau*i/18
        rib(m,CARBON,(.056*cos(a),.421+.039*sin(a),-2.637),
            (.188*cos(a+.27),.421+.139*sin(a+.27),-2.635),.008,5)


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
        assert len(verts)<65536, 'Mesh exceeds uint16 index range'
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
