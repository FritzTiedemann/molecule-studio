"""Online-first structure naming with explicit, non-interchangeable evidence."""
import urllib.parse
from i18n import tr
from rdkit import Chem
import inorganic_names as inorganic


def _local(core,g,m,known):
 if inorganic.inorganic(m):
  value=inorganic.name(m)
  if value:return dict(value,**core.information(m))
  raise ValueError(tr('Für diese anorganische oder Koordinationsstruktur ist lokal kein geprüfter Name verfügbar. Ladungen, Gegenionen und Ligandenanbindung prüfen; ein bestätigter Online-Datensatz kann weitere Namen liefern.','No checked name is available locally for this inorganic or coordination structure. Check charges, counter-ions and ligand attachment; a confirmed online record can give further names.'))
 value=core._legacy_resolve_structure(g,False,known)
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


def identify(core,g,online,known=None):
 m=core.naming_target(g)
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
