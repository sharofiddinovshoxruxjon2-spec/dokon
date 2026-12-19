# ASR narx hisobi: yorliqdagi narx / 1.20 = naqd narx; muddatli: naqd * (1 + 2.75% * oy)
import json, math, sys
FOIZ = {3: 8.25, 6: 16.5, 9: 24.75, 12: 33.0}
fmt = lambda n: f"{n:,}".replace(',', ' ')
def hisobla(p):
    if 'yorliq' not in p and p.get('naqd'): p['yorliq'] = p['naqd']
    if 'yorliq' not in p: return False
    naqd = round(p['yorliq'] / 1.20)
    p['naqd'] = naqd
    p['tolov'] = {str(m): math.ceil(naqd * (1 + f/100) / m / 100) * 100 for m, f in FOIZ.items()}
    for row in p.get('xususiyatlar', []):
        if row[0] == 'Naqd narxi': row[1] = fmt(naqd) + " so'm"
    return True
for pid in json.load(open('mahsulotlar.json')):
    f = f'mahsulotlar/{pid}.json'; p = json.load(open(f))
    if hisobla(p):
        json.dump(p, open(f, 'w'), ensure_ascii=False, indent=2)
        print(pid, 'naqd', fmt(p['naqd']), {m: fmt(v) for m, v in p['tolov'].items()})
    else: print(pid, "o'zgarmadi (naqd narx yo'q)")
