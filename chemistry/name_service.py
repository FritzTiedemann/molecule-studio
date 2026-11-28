"""Online-first structure naming with explicit, non-interchangeable evidence."""
import urllib.parse
from i18n import tr
from rdkit import Chem
import inorganic_names as inorganic


# --- Names derived locally and read back by OPSIN (audit F11, 27.11.2026) ---------------------------------------------
# The generator names neither salts of organic anions nor isotope-labelled molecules. Candidates are built here from
# the name of the parent (the acid, the unlabelled molecule) and only kept when OPSIN reads one back into exactly the
# drawn structure, so nothing unchecked is shown as a name.
CATIONS={'[Li+]':'lithium','[Na+]':'sodium','[K+]':'potassium','[Rb+]':'rubidium','[Cs+]':'caesium','[NH4+]':'ammonium',
         '[Mg+2]':'magnesium','[Ca+2]':'calcium','[Sr+2]':'strontium','[Ba+2]':'barium','[Zn+2]':'zinc'}
COUNT={1:'',2:'di',3:'tri',4:'tetra'}
CATIONS_DE={'lithium':'Lithium','sodium':'Natrium','potassium':'Kalium','rubidium':'Rubidium','caesium':'Caesium','ammonium':'Ammonium',
            'magnesium':'Magnesium','calcium':'Calcium','strontium':'Strontium','barium':'Barium','zinc':'Zink'}

def _german_salt(name):
 """The German form of a checked English salt name: sodium benzoate → Natriumbenzoat, calcium dibenzoate →
 Calciumdibenzoat (the cation and anion in one word, the final e of -ate and of -ane/-ene/-yne before a consonant gone)."""
 import re
 words=name.split(' ',1)
 if len(words)!=2:return name
 prefix=next((c for c in ('tetra','tri','di') if words[0].startswith(c) and words[0][len(c):] in CATIONS_DE),'')
 cation=CATIONS_DE.get(words[0][len(prefix):])
 if not cation:return name
 anion=re.sub(r'(an|en|yn)e(?=[bcdfghjklmnpqrstvwxz-])',lambda m:{'yn':'in'}.get(m.group(1),m.group(1)),words[1])
 anion=re.sub(r'(at|it)e$',lambda m:m.group(1),anion)
 anion=re.sub(r'yn(?=o)','in',anion)
 return (prefix.capitalize()+cation.lower() if prefix else cation)+anion

def _opsin_many(core,names):
 """OPSIN's structures for several names in one Java run (None where a name is not read)."""
 import subprocess
 java=core.JAVA;jar=core.RESOURCE/'opsin.jar'
 if not names or not java.exists() or not jar.exists():return [None]*len(names)
 p=subprocess.run([str(java),'-Xmx256m','-jar',str(jar),'-osmi'],input=chr(10).join(names)+chr(10),text=True,capture_output=True,timeout=60)
 lines=p.stdout.splitlines()
 if len(lines)!=len(names):return [None]*len(names)
 return [Chem.MolFromSmiles(line.strip()) if line.strip() else None for line in lines]

def _parent_name(core,m):
 try:return core._legacy_resolve_structure(core.to_graph(m),False,None).get('iupac') or ''
 except Exception:return ''

def _salt_names(core,m):
 parts=Chem.GetMolFrags(m,asMols=True);cations=[];anions=[]
 for part in parts:
  key=Chem.MolToSmiles(Chem.RemoveHs(part))
  if key in CATIONS:cations.append(key)
  elif Chem.GetFormalCharge(part)<0:anions.append(part)
  else:return []
 if not cations or not anions or len({Chem.MolToSmiles(a) for a in anions})!=1:return []
 if len(set(cations))!=1:return []
 acid=Chem.RWMol(anions[0])
 for atom in acid.GetAtoms():
  if atom.GetFormalCharge()<0 and atom.GetSymbol() in ('O','S','N'):
   atom.SetNumExplicitHs(atom.GetTotalNumHs()-atom.GetFormalCharge());atom.SetFormalCharge(0);atom.SetNoImplicit(True)
 try:
  acid=acid.GetMol();Chem.SanitizeMol(acid)
 except Exception:return []
 parent=_parent_name(core,acid)
 if not parent:return []
 if parent.endswith('ic acid'):anion=[parent[:-7]+'ate']
 elif parent.endswith('ous acid'):anion=[parent[:-8]+'ite']
 elif parent.endswith('ol'):anion=[parent+'ate']
 else:return []
 cation=CATIONS[cations[0]];k=len(cations);n=len(anions)
 out=[]
 for a in anion:
  # The explicit counts first (calcium dibenzoate rather than calcium benzoate).
  out+=[f'{COUNT.get(k,"")}{cation} {COUNT.get(n,"")}{a}',f'{cation} {COUNT.get(n,"")}{a}',f'{COUNT.get(k,"")}{cation} {a}',f'{cation} {a}']
 return list(dict.fromkeys(out))

def _isotope_names(core,m):
 labelled=[a for a in m.GetAtoms() if a.GetIsotope()]
 if not labelled or len(labelled)>3 or m.GetNumHeavyAtoms()>24:return []
 kinds={(a.GetIsotope(),a.GetSymbol()) for a in labelled}
 if len(kinds)!=1:return []
 mass,el=next(iter(kinds));plain=Chem.Mol(m)
 for a in plain.GetAtoms():a.SetIsotope(0)
 parent=_parent_name(core,plain)
 if not parent:return []
 k=len(labelled);tag=f'{mass}{el}';heavy=m.GetNumHeavyAtoms();out=[]
 import itertools
 for locs in itertools.combinations(range(1,heavy+1),k):
  text=','.join(map(str,locs));out+=[f'({text}-{tag}{k if k>1 else ""}){parent}',f'({text}-{tag}{k}){parent}']
 # With locants first: "(13C)propan-1-ol" is read by OPSIN, but a reader cannot tell where the label is.
 out=out[:398]+[f'({tag}{k if k>1 else ""}){parent}']
 return list(dict.fromkeys(out))

def _derived(core,m):
 candidates=_salt_names(core,m) or _isotope_names(core,m)
 if not candidates:return None
 target=core.name_identity(m)
 for name,parsed in zip(candidates,_opsin_many(core,candidates)):
  try:
   if parsed is not None and core.name_identity(parsed)==target:
    shown=tr(_german_salt(name),name) if ' ' in name else name
    return dict(name=shown,iupac=name,source=tr('Lokal abgeleitet · OPSIN rückgeprüft','Derived locally · checked back with OPSIN'),verified=True,local=True,
                verification=dict(method='opsin-roundtrip',label=tr('Name lokal in die vollständige Struktur zurückübersetzt','Name translated back locally into the complete structure'),fullStructure=True),
                **core.information(m))
  except Exception:continue
 return None

def _why_not(m):
 """The cause when no checked local name exists, for the cases the generator cannot name (audit F11)."""
 if any(a.GetNumRadicalElectrons() for a in m.GetAtoms()):
  return tr('Für Radikale gibt es lokal keinen rückprüfbaren Namen: Der Namensprüfer (OPSIN) liest Radikalnamen nicht in eine Struktur zurück. Der Online-Abgleich (PubChem) kann einen bestätigten Namen liefern.','There is no locally checkable name for radicals: the name checker (OPSIN) does not read radical names back into a structure. The online comparison (PubChem) can give a confirmed name.')
 if any(a.GetIsotope() for a in m.GetAtoms()):
  return tr('Für diese Isotopenmarkierung gibt es lokal keinen rückprüfbaren Namen (z. B. ¹⁸O in einer Carboxygruppe: Der Namensprüfer setzt die Markierung an das andere O). Der Online-Abgleich (PubChem) kann einen bestätigten Namen liefern.','There is no locally checkable name for this isotope label (e.g. ¹⁸O in a carboxy group: the name checker puts the label on the other O). The online comparison (PubChem) can give a confirmed name.')
 return None

def _local(core,g,m,known):
 # The existing sources first (their names may be German); derived names only where they have none.
 if inorganic.inorganic(m):
  value=inorganic.name(m)
  if value:return dict(value,**core.information(m))
  derived=_derived(core,m)
  if derived:return derived
  raise ValueError(tr('Für diese anorganische oder Koordinationsstruktur ist lokal kein geprüfter Name verfügbar. Ladungen, Gegenionen und Ligandenanbindung prüfen; ein bestätigter Online-Datensatz kann weitere Namen liefern.','No checked name is available locally for this inorganic or coordination structure. Check charges, counter-ions and ligand attachment; a confirmed online record can give further names.'))
 try:value=core._legacy_resolve_structure(g,False,known)
 except Exception as error:
  derived=_derived(core,m)
  if derived:return derived
  cause=_why_not(m)
  raise ValueError(cause or str(error)) from error
 value['verification']=dict(method='opsin-roundtrip',label=tr('Name lokal in die vollständige Struktur zurückübersetzt','Name translated back locally into the complete structure'),fullStructure=True)
 return value


def _online(core,m):
 smiles=inorganic.identity(m)
 query=core.PUB+'fastidentity/smiles/'+urllib.parse.quote(smiles,safe='')+'/cids/JSON?identity_type=same_stereo_isotope&MaxRecords=5'
 identifiers=core.fetch(query)['IdentifierList']['CID'][:5]
 if not identifiers:raise ValueError(tr('Kein passender Strukturdatensatz gefunden.','No matching structure record found.'))
 props=core.fetch(core.PUB+'cid/'+','.join(map(str,identifiers))+'/property/IUPACName,Title,SMILES,MolecularFormula,Charge/JSON')['PropertyTable']['Properties']
 failures=[]
 for p in props:
  remote=Chem.MolFromSmiles(p.get('SMILES') or p.get('ConnectivitySMILES',''))
  if remote is None or not inorganic.equivalent(m,remote):
   failures.append(tr('Die Online-Struktur stimmt nicht vollständig überein.','The online structure does not match completely.'));continue
  proposed=p.get('IUPACName','')
  if not isinstance(proposed,str) or not proposed.strip() or len(proposed)>2000 or any(ord(c)<32 for c in proposed):continue
  if 'Charge' in p and p['Charge']!=Chem.GetFormalCharge(m):continue
  try:
   parsed=core.opsin(proposed)
  except Exception:
   parsed=None
  if parsed is not None and not inorganic.equivalent(m,parsed):
   failures.append(tr('Der Online-Name ergibt bei der Rückübersetzung eine andere Struktur.','The online name gives a different structure when translated back.'));continue
  if parsed is None and not inorganic.inorganic(m):
   failures.append(tr('Der organische Online-Name konnte nicht unabhängig zurückübersetzt werden.','The organic online name could not be translated back independently.'));continue
  exact=inorganic.identity(m)==inorganic.identity(remote)
  method='pubchem+opsin' if parsed is not None else 'pubchem-structure' if exact else 'pubchem-ionic-representation'
  label=tr('Online-Struktur und Name lokal rückgeprüft','Online structure and name checked back locally') if parsed is not None else tr('Online-Datensatz zur vollständigen Struktur bestätigt','Online record confirmed for the complete structure') if exact else tr('Online-Datensatz und Ionenstöchiometrie bestätigt','Online record and ion stoichiometry confirmed')
  value=dict(name=proposed,iupac=proposed,commonName=p.get('Title',''),source=tr('PubChem · bevorzugter bestätigter Online-Name','PubChem · preferred confirmed online name'),
             cid=p['CID'],url='https://pubchem.ncbi.nlm.nih.gov/compound/'+str(p['CID']),verified=True,local=False,
             verification=dict(method=method,label=label,fullStructure=exact,opsin=parsed is not None,ionicRepresentation=not exact),
             **core.information(m))
  local=inorganic.name(m) if inorganic.inorganic(m) else None
  if local and local['name']!=proposed:value['localAlternative']=dict(name=local['name'],iupac=local['iupac'],source=local['source'])
  value['comparison']=dict(confirmed=True,verified=True,name=proposed,iupac=proposed,source=value['source'],cid=p['CID'],url=value['url'])
  return value
 raise ValueError('; '.join(dict.fromkeys(failures)) or tr('Kein strukturell bestätigter Namensdatensatz.','No structurally confirmed name record.'))


# Checked local names of this session, by structure, language and stored names (audit F13: naming the same structure
# again, e.g. after switching tabs, ran the generator and the Java check again). Online results are not kept.
_CACHE={}

def identify(core,g,online,known=None):
 m=core.naming_target(g)
 if not online:
  import copy,i18n
  key=(core.name_identity(m),getattr(i18n,'LANGUAGE',''),tuple(n for n in known if isinstance(n,str)) if isinstance(known,list) else ())
  if key in _CACHE:return copy.deepcopy(_CACHE[key])
  value=_identify(core,g,m,online,known)
  if len(_CACHE)>=256:_CACHE.pop(next(iter(_CACHE)))
  _CACHE[key]=copy.deepcopy(value)
  return value
 return _identify(core,g,m,online,known)

def _identify(core,g,m,online,known):
 online_error=None
 if online:
  try:
   result=_online(core,m);result['onlineAttempted']=True;return _names(core,m,result)
  except Exception as error:online_error=str(error)
 try:result=_local(core,g,m,known)
 except Exception as local_error:
  raise ValueError(str(local_error)+(tr(' Online-Abgleich: ',' Online comparison: ')+str(online_error) if online_error else ''))
 result['onlineAttempted']=bool(online)
 if online:
  result['comparison']=dict(confirmed=False,note=tr('Kein bestätigter Online-Name verfügbar. Der geprüfte lokale Name wird verwendet.','No confirmed online name available. The checked local name is used.'))
  result['onlineError']=online_error
 return _names(core,m,result)


def _names(core,m,result):
 """Expose available systematic alternatives without additional web requests."""
 names=[];seen={result.get('name','').casefold()}
 def add(name,source):
  if name and name.casefold() not in seen:
   seen.add(name.casefold());names.append(dict(name=name,source=source))
 add(result.get('iupac'),tr('Systematischer Name','Systematic name'))
 add((result.get('localAlternative') or {}).get('iupac'),tr('Lokale Fachbezeichnung','Local technical name'))
 # The catalog associates the complete structure with an independently readable
 # systematic name. Round-trip before presenting it as an alternative.
 for n,i,s,_ in core.CATALOG:
  if len(names)>=3:break
  if not i or i.casefold() in seen:continue
  try:
   if core.name_identity(Chem.MolFromSmiles(s))!=core.name_identity(m):continue
   if core.name_identity(core.opsin(i))!=core.name_identity(m):continue
   add(i,tr('Stoffkatalog · Struktur rückgeprüft','Substance catalogue · structure checked back'))
  except Exception:continue
 common=[]
 for n,i,text,_ in core.CATALOG:
  try:
   if inorganic.equivalent(m,Chem.MolFromSmiles(text)) and n not in common:common.append(n)
  except Exception:pass
 if result.get('commonName') and result['commonName'] not in common:common.append(result['commonName'])
 result['systematicName']=result.get('name') if result.get('verification',{}).get('method')=='coordination-additive' else result.get('iupac') or result.get('name')
 result['commonNames']=common
 result['systematicNames']=names
 return result
