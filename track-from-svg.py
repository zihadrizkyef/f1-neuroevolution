import re, math, json, os

SRC = os.path.expandvars(r'%USERPROFILE%/Downloads/drawing.svg')
TX, TY = -38.884523, -92.252124   # transform grup di SVG
WIDTH, HEIGHT, PAD = 960, 640, 34

def parse(d):
    toks = re.findall(r'[A-Za-z]|-?\d*\.?\d+(?:e-?\d+)?', d)
    i = 0; cmd = None; cur = (0.0, 0.0); start = cur; pts = []
    def num():
        nonlocal i
        v = float(toks[i]); i += 1; return v
    def cubic(p0, p1, p2, p3, n=8):
        out = []
        for k in range(1, n + 1):
            u = k / n; a = 1 - u
            out.append((a**3*p0[0] + 3*a*a*u*p1[0] + 3*a*u*u*p2[0] + u**3*p3[0],
                        a**3*p0[1] + 3*a*a*u*p1[1] + 3*a*u*u*p2[1] + u**3*p3[1]))
        return out
    while i < len(toks):
        t = toks[i]
        if re.match(r'[A-Za-z]', t):
            cmd = t; i += 1
            if cmd in 'zZ':
                cur = start; continue
        if cmd == 'm':
            x, y = num(), num(); cur = (cur[0]+x, cur[1]+y); start = cur; pts.append(cur); cmd = 'l'
        elif cmd == 'M':
            x, y = num(), num(); cur = (x, y); start = cur; pts.append(cur); cmd = 'L'
        elif cmd == 'c':
            p0 = cur
            p1 = (p0[0]+num(), p0[1]+num()); p2 = (p0[0]+num(), p0[1]+num()); p3 = (p0[0]+num(), p0[1]+num())
            pts += cubic(p0, p1, p2, p3); cur = p3
        elif cmd == 'C':
            p0 = cur; p1 = (num(), num()); p2 = (num(), num()); p3 = (num(), num())
            pts += cubic(p0, p1, p2, p3); cur = p3
        elif cmd == 'l':
            cur = (cur[0]+num(), cur[1]+num()); pts.append(cur)
        elif cmd == 'L':
            cur = (num(), num()); pts.append(cur)
        elif cmd == 'v':
            cur = (cur[0], cur[1]+num()); pts.append(cur)
        elif cmd == 'V':
            cur = (cur[0], num()); pts.append(cur)
        elif cmd == 'h':
            cur = (cur[0]+num(), cur[1]); pts.append(cur)
        elif cmd == 'H':
            cur = (num(), cur[1]); pts.append(cur)
        elif cmd == 's':
            p0 = cur
            p2 = (p0[0]+num(), p0[1]+num()); p3 = (p0[0]+num(), p0[1]+num())
            p1 = (2*p0[0]-last_ctrl[0], 2*p0[1]-last_ctrl[1])
            pts += cubic(p0, p1, p2, p3); cur = p3; last_ctrl = p2
        elif cmd == 'S':
            p0 = cur; p2 = (num(), num()); p3 = (num(), num())
            p1 = (2*p0[0]-last_ctrl[0], 2*p0[1]-last_ctrl[1])
            pts += cubic(p0, p1, p2, p3); cur = p3; last_ctrl = p2
        else:
            raise SystemExit('cmd tidak didukung: ' + repr(cmd))
        if cmd in 'cC': last_ctrl = p2
        elif cmd in 'sS': last_ctrl = p2
        else: last_ctrl = cur
    return pts

def resample(P, step):
    # panjang kumulatif
    cum = [0.0]
    for i in range(1, len(P)):
        cum.append(cum[-1] + math.hypot(P[i][0]-P[i-1][0], P[i][1]-P[i-1][1]))
    total = cum[-1]
    count = max(8, int(total / step))
    step = total / count
    out = []
    j = 0
    for k in range(count):
        target = k * step
        while j < len(cum) - 2 and cum[j+1] < target:
            j += 1
        seg = cum[j+1] - cum[j]
        t = 0 if seg == 0 else (target - cum[j]) / seg
        out.append((P[j][0] + (P[j+1][0]-P[j][0])*t,
                    P[j][1] + (P[j+1][1]-P[j][1])*t))
    return out

def smooth(P, k=2):
    n = len(P)
    for _ in range(k):
        P = [((P[(i-1) % n][0] + 2*P[i][0] + P[(i+1) % n][0]) / 4,
              (P[(i-1) % n][1] + 2*P[i][1] + P[(i+1) % n][1]) / 4) for i in range(n)]
    return P

s = open(SRC, encoding='utf-8').read()
d = re.search(r'<path[^>]*\sd="([^"]*)"', s, re.S).group(1)
P = [(x + TX, y + TY) for x, y in parse(d)]
print('titik mentah', len(P))

xs = [p[0] for p in P]; ys = [p[1] for p in P]
bw, bh = max(xs)-min(xs), max(ys)-min(ys)
sc = min((WIDTH - 2*PAD)/bw, (HEIGHT - 2*PAD)/bh)
ox = (WIDTH - bw*sc)/2 - min(xs)*sc
oy = (HEIGHT - bh*sc)/2 - min(ys)*sc
P = [(x*sc + ox, y*sc + oy) for x, y in P]
print('bbox asli %.1f x %.1f -> skala %.2f' % (bw, bh, sc))

P = resample(P, 9.0)
P = smooth(P, 3)
P = resample(P, 9.5)

def gap_pairs(Q, sep=8):
    n = len(Q); out = []
    for a in range(n):
        for b in range(a+1, n):
            if min(b-a, n-(b-a)) < sep: continue
            out.append((math.hypot(Q[a][0]-Q[b][0], Q[a][1]-Q[b][1]), a, b))
    return out

def relax(Q, min_gap, iters=80):
    n = len(Q); Q = [list(p) for p in Q]
    for _ in range(iters):
        for d, a, b in gap_pairs(Q):
            if d >= min_gap or d < 1e-6: continue
            ux = (Q[b][0]-Q[a][0])/d; uy = (Q[b][1]-Q[a][1])/d
            push = (min_gap - d) * 0.16
            # pengaruh melebar beberapa titik di sekitarnya
            for k in range(-3, 4):
                w = 1 - abs(k)/4.0
                ia = (a+k) % n; ib = (b+k) % n
                Q[ia][0] -= ux*push*w; Q[ia][1] -= uy*push*w
                Q[ib][0] += ux*push*w; Q[ib][1] += uy*push*w
        Q = [((Q[(i-1) % n][0] + 2*Q[i][0] + Q[(i+1) % n][0])/4,
              (Q[(i-1) % n][1] + 2*Q[i][1] + Q[(i+1) % n][1])/4) for i in range(n)]
        Q = [[min(WIDTH-4, max(4, p[0])), min(HEIGHT-4, max(4, p[1]))] for p in Q]
    return Q

g0 = min(gap_pairs(P))
print('sebelum relax: gap %.1f (idx %d,%d)' % g0)
P = relax(P, 50)
P = resample(P, 9.5)
gp = sorted(gap_pairs(P))[:3]
print('sesudah relax: gap %.1f  (3 tersempit: %s)' % (gp[0][0], [round(x[0], 1) for x in gp]))

n = len(P)

# start/finish di straight terpanjang, tapi jauh dari titik sempit
def curv(i, w=6):
    a = P[(i-w) % n]; b = P[i]; c = P[(i+w) % n]
    v1 = (b[0]-a[0], b[1]-a[1]); v2 = (c[0]-b[0], c[1]-b[1])
    return abs(math.atan2(v1[0]*v2[1]-v1[1]*v2[0], v1[0]*v2[0]+v1[1]*v2[1]))

pinch = {p[1] for p in gp} | {p[2] for p in gp}
def far(i):
    return all(min(abs(i-p), n-abs(i-p)) > 14 for p in pinch)
cands = [i for i in range(n) if far(i)] or list(range(n))
best_i = min(cands, key=lambda i: sum(curv((i+k) % n) for k in range(-8, 9)))
print('start idx', best_i, [round(v) for v in P[best_i]])

length = sum(math.hypot(P[i][0]-P[i-1][0], P[i][1]-P[i-1][1]) for i in range(n))
print('panjang lintasan %.0f px' % length)

out = [[round(x, 1), round(y, 1)] for x, y in P]
json.dump({'pts': out, 'start': best_i, 'minGap': round(gp[0][0], 1), 'len': round(length)},
          open('track_data.json', 'w'))
print('tersimpan track_data.json')
