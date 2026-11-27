"""Independent identity checks around a qualitative language-model name review."""
from rdkit import Chem
from i18n import tr

def clean_name(value):
 if not isinstance(value,str) or not value.strip() or len(value)>500 or any(ord(c)<32 for c in value):raise ValueError(tr('Ungültiger Namenskandidat.','Invalid name candidate.'))
 return value.strip()

def check(core,m,name):
 name=clean_name(name)
 try:
  same=core.name_identity(core.opsin(name))==core.name_identity(m)
  return dict(name=name,verified=same,status='match' if same else 'mismatch',method='opsin-roundtrip',note=tr('Vollständige Struktur einschließlich Ladung, Isotopen und Stereochemie zurückgeprüft.','Complete structure including charge, isotopes and stereochemistry checked back.') if same else tr('Der Name beschreibt eine andere Struktur.','The name describes a different structure.'))
 except Exception:
  return dict(name=name,verified=False,status='unparsed',method='not-confirmed',note=tr('Die lokale Rückübersetzung dieses Namens ist nicht verfügbar. Der Vorschlag ist nicht bestätigt.','The local back-translation of this name is not available. The suggestion is not confirmed.'))

def context(core,req):
 from assistant_chemistry import structure_context
 result=structure_context(core,req);m=core.naming_target(req['graph']);ident=req.get('identification') or {}
 names=list(dict.fromkeys(clean_name(ident[k]) for k in ('name','iupac') if ident.get(k)))
 if not names:raise ValueError(tr('Zuerst einen Namen ermitteln.','Determine a name first.'))
 checks=[check(core,m,n) for n in names]
 result['description'].update(names=names,identityChecks=checks,reportedSource=str(ident.get('source',''))[:300],sourceClaim=ident.get('verification',{}),namingGuidance='Several names may be valid. Distinguish composition-only inorganic names from molecular connectivity, salts from neutral molecules, charge, isotopes and stereochemistry. A database name is not necessarily the sole preferred IUPAC name. OPSIN failure for an inorganic or German name is NOT evidence of an incorrect name. Exact local identity mismatches are authoritative. Do not replace names, invent certainty or silently change the structure.')
 result['nameChecks']=checks
 return result

def alternatives(core,req):
 m=core.naming_target(req['graph']);values=req.get('names',[])
 if not isinstance(values,list) or len(values)>2:raise ValueError(tr('Höchstens zwei Namensalternativen prüfen.','Check at most two name alternatives.'))
 return [check(core,m,n) for n in dict.fromkeys(values)]
