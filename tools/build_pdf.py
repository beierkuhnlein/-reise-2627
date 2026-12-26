#!/usr/bin/env python3
"""Tagesblätter zum Ausdrucken: eine A4-Seite pro Reisetag (28.12.–08.01.).
Quelle: Live-Daten der App (KV "_plain"). Aufruf: python3 build_pdf.py [datei]
datei = _plain als JSON oder Tool-Ergebnis {"len":…, "b64":…}; ohne Angabe src/live_plain.json."""
import json, os, sys, html, base64
from datetime import datetime
from zoneinfo import ZoneInfo
from playwright.sync_api import sync_playwright

BASE = os.path.dirname(os.path.abspath(__file__))
SRC = sys.argv[1] if len(sys.argv) > 1 else os.path.join(BASE, 'src/live_plain.json')
D = json.load(open(SRC, encoding='utf-8'))
if 'b64' in D:
    s = base64.b64decode(D['b64']).decode('utf-8'); assert len(s) == D['len']
    D = json.loads(s)
    json.dump(D, open(os.path.join(BASE, 'src/live_plain.json'), 'w', encoding='utf-8'), ensure_ascii=False)
STAND = datetime.fromisoformat(D['updated'].replace('Z', '+00:00')).astimezone(ZoneInfo('Europe/Berlin')).strftime('%d.%m.%Y, %H:%M Uhr')
OUT = os.path.join(BASE, 'Indien Tagesblaetter 28.12.-08.01.pdf')
e = lambda s: html.escape(str(s or ''))
SHORT = {'delhi': 'Delhi', 'delhi2': 'Delhi', 'jodhpur': 'Jodhpur', 'jaipur': 'Jaipur', 'ranth': 'Ranthambore', 'agra': 'Agra', 'home': 'München', 'pre': 'München'}
STAT = {'book': ('gebucht', 'ok'), 'res': ('reserviert', 'ok'), 'open': ('offen', 'op'), 'info': ('Hinweis', 'in')}
DOCN = {d['id']: d['title'].split(' – ')[0] for d in D['docs']}

def place(d):
    f, s = d['from'], d['station']
    if f != s and SHORT.get(f) and SHORT.get(s) and SHORT[f] != SHORT[s]:
        return SHORT[f] + ' → ' + SHORT[s]
    st = D['stations'].get(s)
    return st['name'] if st else d['temp']['ort']

def ev_html(x):
    st = STAT.get(x['status'], STAT['info'])
    t = x['start'][11:16] + (' MEZ' if x['start'].endswith('+01:00') else '')
    end = (' – ' + x['end'][11:16] + (' MEZ' if x['end'].endswith('+01:00') and not x['start'].endswith('+01:00') else '')) if x.get('end') else ''
    det = ''.join(f'<li>{e(y)}</li>' for y in x.get('details', []) if 'Link zeigt' not in y)
    extra = []
    if x.get('code'): extra.append(f'Code <b class="mono">{e(x["code"])}</b>')
    for p in x.get('phones', []): extra.append(f'{e(p[0])}: <b>{e(p[1])}</b>')
    if x.get('docs'): extra.append('Unterlagen: ' + e(', '.join(dict.fromkeys(DOCN.get(i, i) for i in x['docs']))))
    return f'''<div class="ev"><div class="tm">{t}<span>{end}</span></div><div class="bd">
      <div class="ti">{e(x["title"])} <span class="st {st[1]}">{st[0]}</span></div>
      {f'<div class="sb">{e(x["sub"])}</div>' if x.get('sub') else ''}
      {f'<ul>{det}</ul>' if det else ''}{f'<div class="ex">{" · ".join(extra)}</div>' if extra else ''}</div></div>'''

def hotel_html(hid, label):
    h = D['hotels'][hid]
    return f'''<div class="box"><div class="lb">{label}</div><div class="hn">{e(h["name"])}</div>
      <div class="ad">{e(h["address"])}</div><div class="kv">Telefon <b>{e(h["phone"])}</b> · Check-in {e(h["checkin"])} · Check-out {e(h["checkout"])}</div>
      <div class="kv">Buchung: <b class="mono">{e(" · ".join(h["codes"]))}</b></div><div class="kv muted">{e(h["extra"])}</div></div>'''

pages = []
for d in D['days']:
    evs = sorted([x for x in D['timeline'] if x['start'][:10] == d['date']], key=lambda x: x['start'])
    if d['i'] == 0:
        evs = [x for x in D['timeline'] if x['id'] == 'lh-checkin'] + evs
    st = D['stations'].get(d['station'])
    first_at_station = d['i'] == 0 or D['days'][d['i'] - 1]['station'] != d['station']
    body = ''.join(ev_html(x) for x in evs) or '<p class="muted">Keine festen Termine.</p>'
    hotel = hotel_html(d['hotel'], 'Übernachtung heute') if d['hotel'] else (
        '<div class="box"><div class="lb">Übernachtung heute</div><div class="hn">Kein Hotel – Nachtflug LH 763 um 01:55 ab Delhi T3</div></div>' if d['i'] == 10 else '')
    need = ''
    if st and first_at_station:
        need = '<div class="sec">Bereithalten</div><ul class="nd">' + ''.join(f'<li>{e(y)}</li>' for y in st['need'][:7]) + '</ul>'
    elif st:
        see = [y for y in st['see'] if d['ddmm'][:5] in y or d['label'][:2] in y[:3]]
        if see:
            need = '<div class="sec">Programm laut Reiseseite</div><ul class="nd">' + ''.join(f'<li>{html.unescape(y) if "<a " not in y else e(y.split("(<a")[0])}</li>' for y in see) + '</ul>'
    phones = ['Notruf 112']
    if d['hotel']:
        phones.append(D['hotels'][d['hotel']]['name'].split(',')[0] + ' ' + D['hotels'][d['hotel']]['phone'])
    pages.append(f'''<section class="pg">
      <header><div><div class="dt">{e(d["label"])} · Tag {d["i"] + 1} von 12</div><h1>{e(place(d))}</h1><div class="tx">{e(d["text"])}</div></div>
      <div class="tp">{e(d["temp"]["ort"])}<br><b>{d["temp"]["tag"]}° / {d["temp"]["nacht"]}°</b><div class="tps">Januar-Mittel</div></div></header>
      <div class="sec">Termine (Ortszeit)</div>{body}{hotel}{need}
      <footer>{e(" · ".join(phones))} · Indien 2026/27 · Stand {e(STAND)}</footer></section>''')

css = '''@page{size:A4;margin:12mm 13mm}*{box-sizing:border-box}body{font-family:"Helvetica Neue",Arial,sans-serif;font-size:10.5pt;color:#1f1a15;margin:0;line-height:1.35}
.pg{page-break-after:always;position:relative;min-height:270mm}.pg:last-child{page-break-after:auto}
header{display:flex;justify-content:space-between;gap:12px;border-bottom:2.5pt solid #0F6E66;padding-bottom:6pt;margin-bottom:8pt}
h1{font-size:22pt;margin:1pt 0 2pt}.dt{font-size:10pt;color:#6b6158;font-weight:600}.tx{font-size:10.5pt}
.tp{text-align:right;font-size:10pt;white-space:nowrap}.tp b{font-size:15pt}.tps{font-size:7.5pt;color:#6b6158}
.sec{font-size:8.5pt;letter-spacing:.08em;text-transform:uppercase;color:#6b6158;font-weight:700;margin:9pt 0 3pt}
.ev{display:flex;gap:10pt;padding:5pt 0;border-top:.6pt solid #ddd3c6}.ev:first-of-type{border-top:0}
.tm{width:58pt;flex:none;font-weight:700;font-size:12.5pt}.tm span{display:block;font-size:8.5pt;font-weight:500;color:#6b6158}
.ti{font-weight:700;font-size:11pt}.sb{color:#4d453d}.bd ul{margin:2pt 0 0;padding-left:13pt}.bd li{margin:1pt 0}
.ex{margin-top:2pt;font-size:9.5pt}.mono{font-family:Menlo,Consolas,monospace}
.st{font-size:8pt;font-weight:700;padding:1pt 5pt;border-radius:6pt;margin-left:4pt;vertical-align:1pt}.ok{background:#e3f1e6;color:#1E7B34}.op{background:#fbe6dc;color:#B4410E}.in{background:#eee;color:#555}
.box{border:1pt solid #0F6E66;border-radius:5pt;padding:6pt 9pt;margin-top:9pt}.lb{font-size:8pt;text-transform:uppercase;letter-spacing:.08em;color:#0F6E66;font-weight:700}
.hn{font-size:13pt;font-weight:700}.ad{font-size:11.5pt;margin:1pt 0 2pt}.kv{font-size:9.5pt}.muted{color:#6b6158}
ul.nd{margin:0;padding-left:13pt;font-size:9.5pt}ul.nd li{margin:1.5pt 0}
footer{position:absolute;bottom:0;left:0;right:0;font-size:8pt;color:#6b6158;border-top:.6pt solid #ddd3c6;padding-top:3pt}'''
doc = f'<!DOCTYPE html><html lang="de"><head><meta charset="utf-8"><style>{css}</style></head><body>{"".join(pages)}</body></html>'
open(os.path.join(BASE, 'tagesblaetter.html'), 'w', encoding='utf-8').write(doc)
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page()
    pg.goto('file://' + os.path.join(BASE, 'tagesblaetter.html')); pg.wait_for_timeout(300)
    pg.pdf(path=OUT, format='A4', print_background=True, prefer_css_page_size=True)
    b.close()
from pypdf import PdfReader
n = len(PdfReader(OUT).pages)
print(OUT, '| Stand', STAND, '| Seiten', n, '' if n == len(D['days']) else '| WARNUNG: Seitenzahl passt nicht – ein Tag läuft über, Texte kürzen')
