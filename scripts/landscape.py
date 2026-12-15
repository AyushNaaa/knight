"""Vanta harbour silhouettes. Coordinates in metres, Y up."""
from math import cos, sin, tau
from flightkit import X, Y, Z

def crown(m,low):
    # Glazed observatory with reeded copper fluting and a lantern cupola.
    n=12 if low else 24
    m.tube(2,Y*0,Y,[(-.6,7.4),(1,7.4),(2,6.5),(11,6.5),(12,7),(13,7)],n)
    m.tube(3,Y*0,Y,[(12,6.6),(19,5.5),(23,3),(24,2.8)],n)
    m.tube(1,Y*0,Y,[(23,3.3),(24,3.3),(24.7,2.7),(29,2.7),(30,3.3),(31,3.3)],n)
    m.tube(0,Y*0,Y,[(31,2.9),(35,1.2),(47,.25)],8)
    m.tube(4,Y*0,Y,[(46,.28),(48,.19)],6)
    for h,r in [(1.8,6.76),(11,7.05),(24,3.49),(30,3.49)]:
        m.tube(4 if h==11 else 5,Y*h,Y,[(0,r),(.22,r)],n)
    for j in range(12):
        a=j*tau/12
        u=X*cos(a)+Z*sin(a)
        v=Z*cos(a)-X*sin(a)
        m.tube(0,u*6.53,Y,[(0,.54),(10,.37),(11.9,.52),(15,.09)],6)
        m.tube(0,u*2.75,Y,[(24,.21),(30,.21)],5)
        m.tube(4,u*6.96,Y,[(3,.081),(9,.081)],4)
        rib=[(u*r+Y*h) for h,r in [(12,6.7),(19,5.64),(23,3.14),(24,3)]]
        m.loft(1,[[p+v*d+u*e for d,e in [(-.096,-.13),(.096,-.13),(.096,.13),(-.096,.13)]] for p in rib])
        if low: continue
        # Fascia and a tapered inset follow each facet of the roof.
        m.panel(3,[u*r+v*d+Y*h for r,d,h in [(6.57,.14,12.53),(6.37,1.46,12.53),
                  (5.53,1.04,18.48),(5.68,.14,18.48)]],u*.17)
        for h in [3,5,7,9]:
            m.panel(1,[u*6.53+v*d+Y*(h+y) for d,y in [(-1.64,0),(1.64,0),(1.64,.13),(-1.64,.13)]],u*.24)
        for side in [-1,1]:
            m.tube(5,u*6.46+v*(side*1.1),Y,[(2.3,.041),(8.12,.041)],4)
