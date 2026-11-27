"""Deterministic input notices, never experimental mechanism certification."""
from rdkit import Chem
from i18n import tr
import re
def inspect(core,req):
 rows=req.get('items',[]);notices=[];water=0;open_stereo=[];typed=False
 for row in rows:
  if not row.get('graph'):continue
  m=core.from_graph(row['graph']);typed|=any(b.get('kind','covalent')!='covalent' for b in row['graph'].get('bonds',[]))
  if row.get('role')=='product':
   if core.name_identity(m)==core.name_identity(Chem.MolFromSmiles('O')):water+=int(row.get('coefficient',1))
   if any(str(s.specified)=='Unspecified' for s in Chem.FindPotentialStereo(m)):open_stereo.append(row.get('name') or tr('Zielstruktur','Target structure'))
 if typed:notices.append(dict(code='coordination',severity='warning',message=tr('Koordinations- und Kontaktbindungen sind als Zeichnung unterstützt. Der allgemeine automatische Mechanismus ist dafür nicht fachlich abgesichert.','Coordination and contact bonds are supported as a drawing. The general automatic mechanism is not chemically safeguarded for them.')))
 if water:notices.append(dict(code='explicitWater',severity='info',message=tr(f'{water} × Wasser ist bereits als Produkt vorgegeben und bleibt Teil der geprüften Produktmenge.', f'{water} × water is already given as a product and stays part of the checked set of products.')))
 if open_stereo:notices.append(dict(code='stereoOpen',severity='warning',message=tr('Nicht festgelegte Stereochemie im Ziel: ','Undefined stereochemistry in the target: ')+', '.join(open_stereo[:3])+tr('. Der Vorschlag kann daraus keine experimentelle Selektivität ableiten.','. The suggestion cannot derive experimental selectivity from it.')))
 condition=req.get('condition','auto');text=str(req.get('conditionsText',''))
 if condition=='radical' and not re.search(r'licht|light|uv|hν|hv|wärm|wärme|heat|starter|peroxid|aibn',text,re.I):notices.append(dict(code='radicalStart',severity='warning',message=tr('Radikalische Bedingungen gewählt; die Initiierung ist noch nicht angegeben. Licht, Wärme oder einen passenden Starter im vorgeschlagenen Weg prüfen.','Radical conditions chosen; the initiation is not given yet. Check light, heat or a suitable initiator in the suggested route.')))
 if condition=='auto' and not text.strip():notices.append(dict(code='conditionsOpen',severity='info',message=tr('Bedingungen sind offen. Die Vorschläge gelten unter ihren jeweils angegebenen Annahmen.','Conditions are open. The suggestions apply under the assumptions stated for each.')))
 return dict(notices=notices,explicitProductWater=water,stereoSpecified=not bool(open_stereo),scope=tr('Lokale Eingabeprüfung und explizite Annahmen; keine Vorhersage von Ausbeute oder Selektivität.','Local input check and explicit assumptions; no prediction of yield or selectivity.'))
