// Adapted from swing (https://github.com/earthtojake/swing), (c) 2026 Thompson Labs LLC, MIT License.
// Placeholder poses for the newer moves. Each move borrows the mode whose
// pose reads closest until it has an animation of its own: read
// `action.move` and `action.moveAge` instead, then drop the entry here.
//
// zip     a flat burst along a web line        (anchor set, about 0.3 s)
// point   pulled to a perch on a line          (anchor is the perch)
// launch  the spring off a perch               (about 0.4 s)
// corner  whipping round a building's edge     (anchor is the corner)
// skid    feet planted, sliding to a stop
// roll    a fast landing rolled out
const poses = {
  zip:'air', point:'air', launch:'jump', corner:'swing', skid:'land', roll:'land'
}

export const stance = move => poses[move]
