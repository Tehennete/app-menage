# Génère les cadres « de saison » : le cadre habituel (coins entaillés) avec un décor posé sur le bord du haut.
# Image 48 x 16 : 12 px de coin à gauche, 24 px de motif répété, 12 px de coin à droite ;
# 6 px au-dessus du cadre, 2 px de bord, 4 px dedans, puis les bords gauche/droit (2 px) et le bas (2 px).
import sys
LINE = '0f0d1a'
# En « pixels d'art » (2 px d'écran chacun, comme les bordures) : 48 colonnes (12 de coin, 24 de motif, 12 de coin),
# 14 rangées : 7 au-dessus du cadre, le bord du haut (rangée 7), 4 dedans, les bords de côté (12), le bord du bas (13).
W, H, TOP, U = 48, 14, 7, 2

def base():
    g = [[None] * W for _ in range(H)]
    for x in range(1, 47): g[TOP][x] = LINE
    for y in range(TOP + 1, 13): g[y][0] = g[y][47] = LINE
    for x in range(1, 48): g[13][x] = LINE
    return g

def put(g, rows, x0, y0, pal):
    for j, row in enumerate(rows):
        for i, ch in enumerate(row):
            if ch != '.' and 0 <= y0 + j < H and 0 <= x0 + i < W:
                g[y0 + j][x0 + i] = pal[ch]

def deposit(g, heights, main, top, low, speck=None):
    """Un dépôt (neige, sable) posé sur le bord du haut, haut de h pixels d'art."""
    for x in range(0, 48):
        h = heights[(x - 12) % 24] if 1 <= x <= 46 else 1
        for k in range(h):
            y = TOP - 1 - k
            g[y][x] = top if k == h - 1 else (low if k == 0 else main)
        if speck and (x * 7) % 11 == 0: g[TOP - 1][x] = speck

def svg(g):
    out = []
    for y in range(H):
        x = 0
        while x < W:
            c = g[y][x]
            if c is None:
                x += 1; continue
            x1 = x
            while x1 < W and g[y][x1] == c: x1 += 1
            out.append((c, f"M{x * U} {y * U}h{(x1 - x) * U}v{U}h-{(x1 - x) * U}z"))
            x = x1
    by = {}
    for c, d in out: by.setdefault(c, []).append(d)
    paths = ''.join(f"<path fill='%23{c}' d='{''.join(ds)}'/>" for c, ds in by.items())
    return f"url(\"data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' width='{W * U}' height='{H * U}' viewBox='0 0 {W * U} {H * U}' shape-rendering='crispEdges'>{paths}</svg>\")"

SNOW = [2, 2, 3, 3, 3, 2, 2, 2, 3, 4, 4, 3, 2, 2, 3, 3, 2, 2, 2, 3, 4, 3, 2, 2]
SAND = [1, 1, 1, 2, 1, 1, 1, 1, 2, 2, 1, 1, 1, 1, 1, 2, 2, 1, 1, 1, 1, 2, 1, 1]
themes = {}

# Noël : la neige sur tout le bord, et deux petits glaçons qui pendent
def noel():
    g = base(); deposit(g, SNOW, 'f6f9ff', 'ffffff', 'dfe9fb')
    for x, n in ((17, 2), (29, 1), (33, 2)):
        for k in range(n): g[TOP + 1 + k][x] = 'dfe9fb'
    return g
themes['noel'] = (noel(), noel())

# Été : du sable sur le bord ; dans les coins, une étoile de mer et un coquillage
def ete(corners):
    g = base(); deposit(g, SAND, 'f2d9a0', 'fbeac0', 'e3c485', 'd9b97a')
    if corners:
        put(g, ['..s..', 'sssss', '.sSs.', 'ss.ss'], 39, 2, {'s': 'ff7a6b', 'S': 'ffb09a'})
        put(g, ['.ww.', 'wpww', 'wwww'], 3, 3, {'w': 'fff4e6', 'p': 'ffb7d0'})
    return g
themes['ete'] = (ete(True), ete(False))

# Halloween : une citrouille assise sur le coin de droite, une toile d'araignée dans le coin de gauche
def halloween():
    g = base()
    put(g, ['....g....', '.ooogooo.', 'oooooooOO', 'ookoookOO', 'oooooooOO', 'ookokokOO', '.ooooooO.'], 36, 0, {'o': 'ff8a2a', 'O': 'd96a14', 'k': '2a1626', 'g': '5cbf6a'})
    put(g, ['wwwwww', 'w.w..w', 'ww.w..', 'w..w..'], 1, TOP + 1, {'w': '8f84ad'})
    return g
themes['halloween'] = (halloween(), None)

# Automne : des feuilles posées sur le bord
def automne():
    g = base()
    put(g, ['.ab', 'aab', 'ba.'], 37, 4, {'a': 'd9822b', 'b': 'b85c1e'})
    put(g, ['ya.', 'yya', '.ay'], 42, 4, {'y': 'c9a227', 'a': 'a8741a'})
    put(g, ['ab.', 'bab'], 3, 5, {'a': 'e8a04a', 'b': 'b85c1e'})
    return g
themes['automne'] = (automne(), None)

# Printemps : trois fleurs qui poussent sur le bord, une à gauche
def printemps():
    g = base()
    for x, c, h in ((38, 'ffb7d0', 2), (41, 'ffffff', 3), (44, 'ffd76a', 1), (4, 'ffb7d0', 2)):
        for k in range(h): g[TOP - 1 - k][x] = '5cbf6a'
        put(g, ['.c.', 'cyc', '.c.'], x - 1, TOP - 3 - h, {'c': c, 'y': 'f2994a' if c != 'ffd76a' else 'ffffff'})
        g[TOP - 1][x + 1] = '3a8f4b'
    return g
themes['printemps'] = (printemps(), None)

# Saint-Valentin : deux cœurs posés sur le coin de droite
def valentin():
    g = base()
    put(g, ['hh.hh', 'hhhhh', '.hhh.', '..h..'], 42, 3, {'h': 'ff6b9a'})
    put(g, ['h.h', 'hhh', '.h.'], 37, 4, {'h': 'ffb3c7'})
    return g
themes['valentin'] = (valentin(), None)

def check(name, g, deposit_rows):
    for y in range(H):
        for x in range(12, 36):
            c = g[y][x]
            if c is None or c == LINE: continue
            assert y in deposit_rows or name in ('noel',), f'{name} : décor dans le motif répété en ({x}, {y})'

lines = []
for name, (full, plain) in themes.items():
    check(name, full, range(0, TOP) if name in ('noel', 'ete') else ())
    lines.append(f"  --top-{name}: {svg(full)};")
    if plain is not None: lines.append(f"  --top-{name}-plain: {svg(plain)};")
open(sys.argv[1], 'w').write('\n'.join(lines) + '\n')
print(len(lines), 'cadres,', sum(len(l) for l in lines), 'caractères')
