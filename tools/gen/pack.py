#!/usr/bin/env python3
"""Packs a solution source folder (as written by gen_xml.py) into an importable solution zip, without needing pac.
   python3 pack.py <folder> <out.zip>"""
import os, re, sys, zipfile
import xml.dom.minidom as md
folder, out = sys.argv[1], sys.argv[2]
def rd(p): return open(os.path.join(folder, p), encoding='utf-8').read()
ents = ''
for n in sorted(os.listdir(os.path.join(folder, 'Entities'))):
    x = rd('Entities/%s/Entity.xml' % n)
    ents += re.sub(r'^<\?xml[^>]*\?>\s*', '', x).rstrip() + '\n'
rel = re.search(r'<EntityRelationships>(.*)</EntityRelationships>', rd('Other/Relationships.xml'), re.S)
c = rd('Other/Customizations.xml').replace('<Entities />', '<Entities>\n' + ents + '</Entities>')
if rel and rel.group(1).strip(): c = c.replace('<EntityRelationships />', '<EntityRelationships>' + rel.group(1) + '</EntityRelationships>')
ct = '<?xml version="1.0" encoding="utf-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/octet-stream" /></Types>'
for name, body in (('customizations.xml', c), ('solution.xml', rd('Other/Solution.xml')), ('[Content_Types].xml', ct)): md.parseString(body.encode('utf-8'))   # must be well formed
with zipfile.ZipFile(out, 'w', zipfile.ZIP_DEFLATED) as z:
    z.writestr('[Content_Types].xml', ct); z.writestr('solution.xml', rd('Other/Solution.xml')); z.writestr('customizations.xml', c)
print('wrote', out)
