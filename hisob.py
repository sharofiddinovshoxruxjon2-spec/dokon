# ASR narx hisobi: yorliqdagi narx = 3 oylik jami narx; naqd = yorliq / 1.20;
# 6 oy +16.5%, 9 oy +24.75%, 12 oy +33% (yorliq narxiga); oylik = jami / oy (mingtagacha yaxlitlanadi)
import json, math, sys
FOIZ = {3: 0.0, 6: 16.5, 9: 24.75, 12: 33.0}
fmt = lambda n: f"{n:,}".replace(',', ' ')
def hisobla(p):
    if 'yorliq' not in p and p.get('naqd'): p['yorliq'] = p['naqd']
    if 'yorliq' not in p: return False
    if p.get('filial') == 2:
        naqd = p['yorliq']  # 2-filial (boshqa do'kon): naqd = yorliqdagi narx, 200 ming qo'shilmaydi
    else:
        naqd = round(p['yorliq'] / 1.20) + 200000  # 1-filial: +200 ming, mijoz chegirma so'rasa tushib beriladi
    p['naqd'] = naqd
    y = p.get('yaxlit', 1000)
    p['tolov'] = {str(m): round(p['yorliq'] * (1 + f/100) / m / y) * y for m, f in FOIZ.items()}
    for row in p.get('xususiyatlar', []):
        if row[0] == 'Naqd narxi': row[1] = fmt(naqd) + " so'm"
    return True
for pid in json.load(open('mahsulotlar.json')):
    f = f'mahsulotlar/{pid}.json'; p = json.load(open(f))
    if hisobla(p):
        json.dump(p, open(f, 'w'), ensure_ascii=False, indent=2)
        print(pid, 'naqd', fmt(p['naqd']), {m: fmt(v) for m, v in p['tolov'].items()})
    else: print(pid, "o'zgarmadi (naqd narx yo'q)")
