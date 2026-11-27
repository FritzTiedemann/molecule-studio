"""Versioned teaching rules. No downloaded patent templates or model weights.

Each recipe declares its graph edits and its electron moves together. Net rules
deliberately have no invented catalytic electron-flow cycle.
"""
VERSION = 1
RULES = {}
def A(n): return ('atom',n)
def E(n): return ('electron',n)
def P(a,b): return ('bond',a,b)
def B(a,b,n): return ('bond',a,b,n)
def Q(a,n): return ('charge',a,n)
def S(label,edits,flows=()): return dict(label=label,edits=edits,flows=flows)
def R(key,label,family,roles,patterns,example,expected,steps,**extra):
    RULES[key]=dict(id=key,label=label,family=family,roles=roles,patterns=patterns,
        example=example,expected=expected,steps=steps,mode=extra.pop('mode','mechanism'),**extra)

CARBONYL='[C;X3;+0:1](=[O;+0:2])([#6,#1])[#6,#1]'
BASE='[O,N,S;-1:10]'
ALCOHOL='[O;X2;+0;!$(O-[C,S,P]=[O,S,N]):10]([H:11])[#6,#1]'
WATER='[O;X2;+0:20]([H:21])[H:22]'
ALKENE='[C;X3;+0:1]=[C;X3;+0:2]'
ACYL='[C;X3:1](=[O:2])-[Cl:3]'
attack=lambda nu=10:S('Nukleophiler Angriff',[B(1,2,1),B(1,nu,1),Q(2,-1),Q(nu,1)],[(E(nu),A(1)),(P(1,2),A(2))])
collapse=lambda lg=3,nu=10:S('Tetraedrische Zwischenstufe: Abgangsgruppe tritt aus',[B(1,2,2),B(1,lg,0),Q(2,1),Q(lg,-1)],[(E(2),P(1,2)),(P(1,lg),A(lg))])
deprot=lambda donor,h,base:S('Protonenübertragung',[B(donor,h,0),B(base,h,1),Q(donor,-1),Q(base,1)],[(E(base),A(h)),(P(donor,h),A(donor))])

R('sn1','SN1-Solvolyse','Substitution / Eliminierung',['Alkylhalogenid','Wasser / Alkohol','Wasser als Base'],
  ['[C;X4:1]-[Cl,Br,I:2]',ALCOHOL,WATER],['CC(C)(C)Br','O','O'],['CC(C)(C)O','[Br-]','[OH3+]'],[
  S('Ionisierung zum Carbokation',[B(1,2,0),Q(1,1),Q(2,-1)],[(P(1,2),A(2))]),
  S('Angriff des Lösungsmittels',[B(1,10,1),Q(1,-1),Q(10,1)],[(E(10),A(1))]),deprot(10,11,20)],
  gate='sn1',conditions='Polar-protisches Medium',note='Sekundäre/tertiäre Zentren. Umlagerungen und SN1/E1-Konkurrenz werden nicht vorhergesagt; ein festgelegtes angegriffenes Zentrum verliert seine Konfiguration.')
R('e1','E1-Eliminierung','Substitution / Eliminierung',['Alkylhalogenid','Wasser als Base'],
  ['[C;X4:1]([Cl,Br,I:2])-[C;X4:3]-[H:4]','[O;X2;+0:10]([H])[H]'],['CC(C)(C)Br','O'],['C=C(C)C','[Br-]','[OH3+]'],[
  S('Ionisierung',[B(1,2,0),Q(1,1),Q(2,-1)],[(P(1,2),A(2))]),
  S('β-Deprotonierung',[B(3,4,0),B(10,4,1),B(1,3,2),Q(1,-1),Q(10,1)],[(E(10),A(4)),(P(3,4),P(1,3))])],gate='sn1',note='Keine Umlagerung oder Zaitsev/Hofmann-Selektivität. β-Stelle ist wählbar.')
R('epoxide','Basische Epoxidöffnung','Substitution / Eliminierung',['Epoxid','Anionisches Nukleophil'],
  ['[C;R:1]1[O:2][C:3]1',BASE],['CC1CO1','[OH-]'],['CC([O-])CO'],[
  S('Rückseitenangriff und Ringöffnung',[B(1,2,0),B(1,10,1),Q(2,-1),Q(10,1)],[(E(10),A(1)),(P(1,2),A(2))])],invert=1,rank='lessSubstituted',note='Angriffsstelle wählbar; Inversion eines festgelegten angegriffenen C. Gezeigt wird das Alkoxid vor dem Protonieren.')
R('hx','Hydrohalogenierung von Alkenen','Alkene / Alkine',['Alken','Halogenwasserstoff'],
  [ALKENE,'[Cl,Br,I:10]-[H:11]'],['C=CC','Br'],['CC(C)Br'],[
  S('Protonierung der Doppelbindung',[B(1,2,1),B(1,11,1),B(10,11,0),Q(2,1),Q(10,-1)],[(P(1,2),A(11)),(P(10,11),A(10))]),
  S('Abfangen des Carbokations',[B(2,10,1),Q(2,-1),Q(10,1)],[(E(10),A(2))])],rank='carbocation',note='Beide unterscheidbaren Regiozuordnungen sind wählbar. Keine Carbokation-Umlagerungen; eine neue absolute Konfiguration bleibt offen.')
R('halogenation','Bromierung / Chlorierung eines Alkens','Alkene / Alkine',['Alken','Br₂ oder Cl₂'],
  [ALKENE,'[Br,Cl:10]-[Br,Cl:11]'],['C=C','BrBr'],['BrCCBr'],[
  S('Haloniumion bilden',[B(1,2,1),B(10,11,0),B(1,10,1),B(2,10,1),Q(10,1),Q(11,-1)],[(P(1,2),A(10)),(P(10,11),A(11)),(E(10),A(2))]),
  S('Haloniumring öffnen',[B(2,10,0),B(2,11,1),Q(10,-1),Q(11,1)],[(E(11),A(2)),(P(2,10),A(10))])],sameElements=(10,11),note='Halonium-Zwischenstufe. Die neue relative/absolute Konfiguration wird noch nicht zugewiesen; für substituierte Alkene fachlich festlegen.')
R('hydration','Säurekatalysierte Alkenhydratisierung','Alkene / Alkine',['Alken','Wasser','Proton (Katalysator)'],
  [ALKENE,'[O:10]([H:11])[H:12]','[H+:20]'],['C=CC','O','[H+]'],['CC(C)O','[H+]'],[
  S('Alken protonieren',[B(1,2,1),B(1,20,1),Q(2,1),Q(20,-1)],[(P(1,2),A(20))]),
  S('Wasser greift an',[B(2,10,1),Q(2,-1),Q(10,1)],[(E(10),A(2))]),
  S('Katalysator regenerieren',[B(10,11,0),Q(10,-1),Q(11,1)],[(P(10,11),A(10))])],rank='carbocation',note='H⁺ steht verkürzt für die Säure im Lösungsmittel. Regiozuordnung wählbar; Umlagerungen und neue Konfiguration nicht vorausgesagt.')
R('hydrogenation','Alkenhydrierung','Redox',['Alken','Wasserstoff'],
  [ALKENE,'[H:10]-[H:11]'],['C=CC','[H][H]'],['CCC'],[
  S('Katalytische Gesamtumwandlung',[B(1,2,1),B(10,11,0),B(1,10,1),B(2,11,1)])],mode='net',conditions='H₂ · geeigneter Metallkatalysator',note='Katalytischer Oberflächenmechanismus und neue Stereochemie werden nicht berechnet.')
R('alkyne_hydrogenation','Alkin-Teilhydrierung','Alkene / Alkine',['Alkin','Ein Äquivalent H₂'],
  ['[C:1]#[C:2]','[H:10]-[H:11]'],['CC#C','[H][H]'],['C=CC'],[
  S('Teilhydrierung: Gesamtumwandlung',[B(1,2,2),B(10,11,0),B(1,10,1),B(2,11,1)])],mode='net',note='Ein Äquivalent H₂. E/Z und syn/anti hängen vom Verfahren ab und bleiben hier offen.')
R('epoxidation','Prileschajew-Epoxidierung','Alkene / Alkine',['Alken','Persäure'],
  [ALKENE,'[O:10]([H:12])-[O:11]-[C:13]=[O:14]'],['C=C','CC(=O)OO'],['C1CO1','CC(=O)O'],[
  S('Sauerstoffübertragung: Gesamtumwandlung',[B(1,2,1),B(1,10,1),B(2,10,1),B(10,11,0),B(10,12,0),B(11,12,1)])],mode='net',note='Neue relative/absolute Stereochemie wird nicht zugewiesen. Vorhandene E/Z-Angaben an der reagierenden Doppelbindung sind für diese vereinfachte Vorlage ausgeschlossen.',rejectDoubleStereo=True)
R('dihydroxylation','Alken-Dihydroxylierung','Alkene / Alkine',['Alken','H₂O₂ als Redoxäquivalent'],
  [ALKENE,'[O:10]([H:12])-[O:11]-[H:13]'],['C=C','OO'],['OCCO'],[
  S('Dihydroxylierung: Gesamtbilanz',[B(1,2,1),B(10,11,0),B(1,10,1),B(2,11,1)])],mode='net',conditions='Geeigneter Katalysator, z. B. OsO₄',note='H₂O₂ bilanziert das Oxidationsäquivalent; Katalysatorzyklus und neue syn-Stereochemie sind nicht berechnet.',rejectDoubleStereo=True)

R('cyanohydrin','Cyanhydrinbildung','Carbonyle',['Aldehyd / Keton','Cyanid','Wasser'],
  [CARBONYL,'[C-:10]#[N:11]',WATER],['CC=O','[C-]#N','O'],['CC(O)C#N','[OH-]'],[
  attack(),deprot(20,21,2)],note='Cyanid-Addition und Protonierung; neue Konfiguration bleibt unbestimmt. Keine Gleichgewichtsvorhersage.')
R('hydride','Hydrid-Addition an ein Carbonyl','Carbonyle',['Aldehyd / Keton','Hydridäquivalent'],
  [CARBONYL,'[H-:10]'],['CC=O','[H-]'],['CC[O-]'],[attack()],note='Formaler Hydrid-Übertragungsschritt zum Alkoxid. H⁻ ist ein Äquivalent für das gebundene Hydrid eines Reagenzes, kein frei beständiger Stoff.')
R('organometal','Carbonyladdition eines C-Nukleophils','Carbonyle',['Aldehyd / Keton','Carbanion / ionisches Organometallmodell'],
  [CARBONYL,'[C-:10]'],['CC=O','[CH3-].[Li+]'],['CC(C)[O-]','[Li+]'],[attack()],note='Ionisches C-Nukleophil-Modell für Grignard/Organolithium. Metallkoordination und Aufarbeitung werden nicht vorgetäuscht.')
R('hemiacetal','Halbacetal / Halbketal','Carbonyle',['Aldehyd / Keton','Alkohol'],
  [CARBONYL,ALCOHOL],['CC=O','CO'],['COC(C)O'],[attack(),deprot(10,11,2)],note='Formaler Additions- und Protonentransferschritt. Der Lösungsmittel-/Säure-Base-Protonenshuttle ist vereinfacht; kein pH- oder Gleichgewichtsmodell.')

def imine_steps(enamine=False):
    steps=[S('Carbonyl aktivieren',[B(2,20,1),Q(2,1),Q(20,-1)],[(E(2),A(20))]),
        S('Amin greift an',[B(1,2,1),B(1,10,1),Q(2,-1),Q(10,1)],[(E(10),A(1)),(P(1,2),A(2))]),
        S('Carbinolamin deprotonieren',[B(10,11,0),Q(10,-1),Q(11,1)],[(P(10,11),A(10))]),
        S('OH-Gruppe aktivieren',[B(2,11,1),Q(2,1),Q(11,-1)],[(E(2),A(11))]),
        S('Wasser abspalten',[B(1,2,0),B(1,10,2),Q(2,-1),Q(10,1)],[(E(10),P(1,10)),(P(1,2),A(2))])]
    steps.append(S('Enamin bilden' if enamine else 'Imin bilden',
        [B(3,4,0),B(1,3,2),B(1,10,1),Q(10,-1),Q(4,1)] if enamine else [B(10,12,0),Q(10,-1),Q(12,1)],
        [(P(3,4),P(1,3)),(P(1,10),A(10))] if enamine else [(P(10,12),A(10))]))
    return steps
R('imine','Iminbildung','Carbonyle',['Aldehyd / Keton','Primäres Amin','Proton (Katalysator)'],
  [CARBONYL,'[N;X3;+0:10]([H:11])([H:12])[#6]','[H+:20]'],['CC=O','CN','[H+]'],['CC=NC','O','[H+]'],imine_steps(),note='Sechs Schritte einschließlich Carbinolamin und Iminium. H⁺ verkürzt die Lösungsmittelvermittlung; E/Z des Imins bleibt offen.')
R('enamine','Enaminbildung','Carbonyle',['Carbonyl mit α-H','Sekundäres Amin','Proton (Katalysator)'],
  ['[O:2]=[C:1]-[C;X4:3]-[H:4]','[N;X3;+0:10]([H:11])([#6])[#6]','[H+:20]'],['CC(C)=O','CNC','[H+]'],['C=C(C)N(C)C','O','[H+]'],imine_steps(True),note='Iminium-Zwischenstufe und wählbare α-Deprotonierung; E/Z und Konkurrenzreaktionen nicht vorhergesagt.')

for key,label,pattern,example,expected in [
    ('acyl_hydrolysis','Säurechlorid-Hydrolyse','[O:10]([H:11])[H:12]',['CC(=O)Cl','O'],['CC(=O)O','Cl']),
    ('acyl_alcohol','Säurechlorid-Alkoholyse',ALCOHOL,['CC(=O)Cl','CO'],['CC(=O)OC','Cl']),
]: R(key,label,'Acylsubstitution',['Säurechlorid','Wasser' if key.endswith('hydrolysis') else 'Alkohol'],[ACYL,pattern],example,expected,[attack(),collapse(),deprot(10,11,3)],note='Addition, tetraedrische Zwischenstufe, Eliminierung und Deprotonierung. HCl wird in der Gesamtbilanz ausdrücklich erhalten.')
R('acyl_amine','Säurechlorid-Aminolyse','Acylsubstitution',['Säurechlorid','Amin mit N–H','Tertiäres Amin als Base'],
  [ACYL,'[N;X3;+0:10]([H:11])','[N;X3;H0;+0:20]'],['CC(=O)Cl','CN','CCN(CC)CC'],['CNC(C)=O','CC[NH+](CC)CC','[Cl-]'],[attack(),collapse(),deprot(10,11,20)])
for key,label,nu,ex,expected in [
    ('anhydride_alcohol','Anhydrid-Alkoholyse',ALCOHOL,['CC(=O)OC(C)=O','CO'],['CC(=O)O','COC(C)=O']),
    ('anhydride_amine','Anhydrid-Aminolyse','[N;X3;+0:10]([H:11])',['CC(=O)OC(C)=O','CN'],['CC(=O)O','CNC(C)=O']),
]: R(key,label,'Acylsubstitution',['Carbonsäureanhydrid','Alkohol' if key.endswith('alcohol') else 'Amin'],['[C:1](=[O:2])-[O:3]-[C](=O)',nu],ex,expected,[attack(),collapse(),deprot(10,11,3)])
for key,label,pattern,ex,expected in [
    ('saponification','Esterverseifung','[C:1](=[O:2])-[O:3]-[#6]',['CC(=O)OC','[OH-]'],['CC(=O)[O-]','CO']),
    ('thioester','Thioester-Hydrolyse','[C:1](=[O:2])-[S:3]-[#6]',['CC(=O)SC','[OH-]'],['CC(=O)[O-]','CS']),
    ('amide_hydrolysis','Basische Amidhydrolyse','[C:1](=[O:2])-[N:3]',['CC(=O)N','[OH-]'],['CC(=O)[O-]','N']),
]: R(key,label,'Acylsubstitution',['Ester / Thioester / Amid','Hydroxid'],[pattern,'[O-:10]-[H:11]'],ex,expected,[attack(),collapse(),deprot(10,11,3)],conditions='Basisch · geeignete Temperatur',note='Gezeigt ist der formale Additions-Eliminierungsweg. Reaktivität und erforderliche Temperatur unterscheiden sich stark zwischen den Stoffklassen.')
R('transesterification','Basische Umesterung','Acylsubstitution',['Ester','Alkoxid'],
  ['[C:1](=[O:2])-[O:3]-[#6]','[O-:10]-[#6]'],['CC(=O)OC','CC[O-]'],['CCOC(C)=O','C[O-]'],[attack(),collapse()],note='Ein Additions-Eliminierungszyklus mit Alkoxid; kein Gleichgewicht oder Stoffüberschussmodell.')
R('fischer','Fischer-Veresterung','Acylsubstitution',['Carbonsäure','Alkohol','Proton (Katalysator)'],
  ['[C:1](=[O:2])-[O:3]-[H:4]',ALCOHOL,'[H+:20]'],['CC(=O)O','CO','[H+]'],['COC(C)=O','O','[H+]'],[
  S('Carbonyl protonieren',[B(2,20,1),Q(2,1),Q(20,-1)],[(E(2),A(20))]),
  S('Alkohol addieren',[B(1,2,1),B(1,10,1),Q(2,-1),Q(10,1)],[(E(10),A(1)),(P(1,2),A(2))]),
  S('Addiertes O deprotonieren',[B(10,11,0),Q(10,-1),Q(11,1)],[(P(10,11),A(10))]),
  S('Wasser-Abgang vorbereiten',[B(3,11,1),Q(3,1),Q(11,-1)],[(E(3),A(11))]),
  S('Wasser abspalten',[B(1,3,0),B(1,2,2),Q(3,-1),Q(2,1)],[(E(2),P(1,2)),(P(1,3),A(3))]),
  S('Säurekatalysator regenerieren',[B(2,20,0),Q(2,-1),Q(20,1)],[(P(2,20),A(2))])],note='Sechs Schritte mit tetraedrischer Zwischenstufe. H⁺ ist die Kurzform für den Protonenshuttle; Gleichgewicht und Wasserentzug nicht berechnet.')
R('nitrile_hydrolysis','Nitrilhydrolyse','Acylsubstitution',['Nitril','Wasser','Zweites Wasseräquivalent'],
  ['[C:1]#[N:2]','[O:10]([H:11])[H:12]',WATER],['CC#N','O','O'],['CC(=O)O','N'],[
  S('Hydrolyse: neutrale Gesamtbilanz',[B(1,2,0),B(10,11,0),B(10,12,0),B(20,22,0),B(1,10,2),B(1,20,1),B(2,11,1),B(2,12,1),B(2,22,1)])],mode='net',note='Neutrale Bilanz nach Aufarbeitung. Säure/Base legt die tatsächlichen Protonierungsformen fest; der mehrstufige Hydrolysemechanismus ist hier nicht aufgelöst.')

ENOLATE='[O:1]=[C:2]-[C;X4:3]-[H:4]'
def enolize(base=10):return S('Enolat bilden',[B(3,4,0),B(base,4,1),B(1,2,1),B(2,3,2),Q(1,-1),Q(base,1)],[(E(base),A(4)),(P(3,4),P(2,3)),(P(1,2),A(1))])
R('enolate','Enolatbildung','Enolate / Kondensation',['Carbonyl mit α-H','Anionische Base'],[ENOLATE,BASE],['CC(C)=O','[NH2-]'],['C=C(C)[O-]','N'],[enolize()],note='Wählbare α-Stelle. Eine passende Basenstärke und kinetische/thermodynamische Enolatverteilung müssen fachlich festgelegt werden.')
R('aldol','Basenkatalysierte Aldoladdition','Enolate / Kondensation',['Carbonyl als Enolatdonor','Carbonyl als Elektrophil','Hydroxid (Katalysator)'],
  [ENOLATE,'[C;X3:10](=[O:11])([#6,#1])[#6,#1]','[O-:20]-[H:21]'],['CC=O','CC=O','[OH-]'],['CC(O)CC=O','[OH-]'],[
  enolize(20),S('C–C-Bindung knüpfen',[B(1,2,2),B(2,3,1),B(3,10,1),B(10,11,1),Q(1,1),Q(11,-1)],[(E(1),P(1,2)),(P(2,3),A(10)),(P(10,11),A(11))]),deprot(20,4,11)],note='Drei Schritte; auch gekreuzte Zuordnungen sind möglich. Keine Vorhersage, welches von mehreren enolisierbaren Edukten tatsächlich bevorzugt reagiert.')
R('aldol_dehydration','Aldolkondensation / E1cb','Enolate / Kondensation',['β-Hydroxycarbonyl','Anionische Base'],
  ['[O:1]=[C:2]-[C;X4:3]([H:4])-[C:5]-[O:6]-[H:7]',BASE],['CC(O)CC=O','[OH-]'],['CC=CC=O','O','[OH-]'],[
  enolize(),S('E1cb-Wasserabspaltung',[B(1,2,2),B(2,3,1),B(3,5,2),B(5,6,0),Q(1,1),Q(6,-1)],[(E(1),P(1,2)),(P(2,3),P(3,5)),(P(5,6),A(6))])],note='E1cb-Schritte und Stoffbilanz; E/Z der neuen Doppelbindung bleibt offen.')
R('michael','Michael-Addition','Enolate / Kondensation',['Carbonyl als Enolatdonor','α,β-Ungesättigtes Carbonyl','Hydroxid (Katalysator)'],
  [ENOLATE,'[O:11]=[C:10]-[C:12]=[C:13]','[O-:20]-[H:21]'],['CC(C)=O','C=CC(C)=O','[OH-]'],['CC(=O)CCCC(C)=O','[OH-]'],[
  enolize(20),S('Konjugierte 1,4-Addition',[B(1,2,2),B(2,3,1),B(3,13,1),B(12,13,1),B(10,12,2),B(10,11,1),Q(1,1),Q(11,-1)],[(E(1),P(1,2)),(P(2,3),A(13)),(P(12,13),P(10,12)),(P(10,11),A(11))]),
  S('Enolat protonieren',[B(10,11,2),B(10,12,1),B(20,4,0),B(12,4,1),Q(11,1),Q(20,-1)],[(E(11),P(10,11)),(P(10,12),A(4)),(P(20,4),A(20))])],note='Formaler 1,4-Weg; keine automatische Konkurrenzentscheidung zwischen 1,2- und 1,4-Addition.')

AROMATIC='[c:1]([H:3]):[c:2]'
def aromatic_finish():return S('Aromatizität wiederherstellen',[B(1,3,0),B(20,3,1),B(1,2,2),Q(2,-1),Q(20,1)],[(E(20),A(3)),(P(1,3),P(1,2))])
R('nitration','Aromatische Nitrierung','Aromaten',['Aromat mit C–H','Nitroniumion','Wasser als Base'],
  [AROMATIC,'[N+:10](=[O:11])=[O:12]',WATER],['c1ccccc1','O=[N+]=O','O'],['O=[N+]([O-])c1ccccc1','[OH3+]'],[
  S('σ-Komplex bilden',[B(1,2,1),B(1,10,1),B(10,11,1),Q(2,1),Q(11,-1)],[(P(1,2),A(10)),(P(10,11),A(11))]),aromatic_finish()],requiresDouble=(1,2),conditions='Elektrophil NO₂⁺ · Säuregemisch',note='Angriffsstelle ist wählbar. Dirigierende Effekte und die Bildung von NO₂⁺ aus dem Säuregemisch werden nicht vorhergesagt.')
R('aromatic_bromination','Elektrophile aromatische Bromierung','Aromaten',['Aromat mit C–H','Brom','Wasser als Base'],
  [AROMATIC,'[Br:10]-[Br:11]',WATER],['c1ccccc1','BrBr','O'],['Brc1ccccc1','[Br-]','[OH3+]'],[
  S('σ-Komplex bilden',[B(1,2,1),B(1,10,1),B(10,11,0),Q(2,1),Q(11,-1)],[(P(1,2),A(10)),(P(10,11),A(11))]),aromatic_finish()],requiresDouble=(1,2),conditions='Lewis-Säure, z. B. FeBr₃',note='Formaler EAS-Weg; Aktivierung durch die Lewis-Säure ist in der Bedingungszeile zusammengefasst.')
for key,label,pattern,ex,expected in [
    ('friedel_alkyl','Friedel–Crafts-Alkylierung','[C+:10]',['c1ccccc1','C[C+](C)C','O'],['CC(C)(C)c1ccccc1','[OH3+]']),
    ('friedel_acyl','Friedel–Crafts-Acylierung','[C+:10]=[O:11]',['c1ccccc1','C[C+]=O','O'],['CC(=O)c1ccccc1','[OH3+]']),
]:R(key,label,'Aromaten',['Aromat mit C–H','Aktiviertes Elektrophil','Wasser als Base'],[AROMATIC,pattern,WATER],ex,expected,[S('Wheland-Zwischenstufe bilden',[B(1,2,1),B(1,10,1),Q(2,1),Q(10,-1)],[(P(1,2),A(10))]),aromatic_finish()],requiresDouble=(1,2),note='Ausgangspunkt ist das ausdrücklich gewählte aktivierte Elektrophil. Lewis-Säure-Zyklus, dirigierende Effekte und Umlagerungen sind nicht berechnet.')
R('snar','SNAr an einem Nitroaromaten','Aromaten',['Nitroaktiviertes Arylhalogenid','Anionisches Nukleophil'],
  ['[c:1]([F,Cl,Br:3]):[c:2]',BASE],['O=[N+]([O-])c1ccc(F)cc1','[OH-]'],['O=[N+]([O-])c1ccc(O)cc1','[F-]'],[
  S('Meisenheimer-Zwischenstufe',[B(1,2,1),B(1,10,1),Q(2,-1),Q(10,1)],[(E(10),A(1)),(P(1,2),A(2))]),
  S('Halogenid eliminieren',[B(1,2,2),B(1,3,0),Q(2,1),Q(3,-1)],[(E(2),P(1,2)),(P(1,3),A(3))])],requiresDouble=(1,2),gate='snar',note='Auf sechsringige Carbocyclen mit ortho/para-Nitroaktivierung begrenzt. Die negative Ladung ist eine Resonanzform der Zwischenstufe.')
R('sandmeyer','Sandmeyer-Halogenierung','Aromaten',['Aryldiazoniumion','Chlorid / Bromid'],
  ['[c:1]-[N+:2]#[N:3]','[Cl,Br;-1:10]'],['c1ccccc1[N+]#N','[Cl-]'],['Clc1ccccc1','N#N'],[
  S('Sandmeyer: Gesamtumwandlung',[B(1,2,0),B(1,10,1),Q(2,-1),Q(10,1)])],mode='net',conditions='Cu(I)-Halogenid',note='Radikalischer Kupferzyklus ist nicht durch Elektronenpaarpfeile ersetzt.')

R('alcohol_oxidation','Primärer / sekundärer Alkohol → Carbonyl','Redox',['Alkohol mit C–H','H₂O₂ als Redoxäquivalent'],
  ['[C;X4:1]([H:3])-[O:2]-[H:4]','[O:10]([H:12])-[O:11]-[H:13]'],['CCO','OO'],['CC=O','O','O'],[
  S('Oxidation: Gesamtbilanz',[B(1,3,0),B(2,4,0),B(1,2,2),B(10,11,0),B(10,3,1),B(11,4,1)])],mode='net',conditions='Geeignetes Oxidationssystem / Katalysator',note='H₂O₂ dient als vollständig bilanziertes Redoxäquivalent, nicht als allgemeine Vorschrift für jeden Alkohol.')
R('aldehyde_oxidation','Aldehyd → Carbonsäure','Redox',['Aldehyd','H₂O₂ als Redoxäquivalent'],
  ['[C:1](=[O:2])-[H:3]','[O:10]([H:12])-[O:11]-[H:13]'],['CC=O','OO'],['CC(=O)O','O'],[
  S('Aldehydoxidation: Gesamtbilanz',[B(1,3,0),B(10,11,0),B(1,10,1),B(11,3,1)])],mode='net',note='Das Oxidationssystem muss fachlich gewählt werden; keine automatische Reaktivitätsvorhersage.')
for key,label,pattern,ex,expected in [
    ('carbonyl_hydrogenation','Carbonylhydrierung','[C:1]=[O:2]',['CC(C)=O','[H][H]'],['CC(C)O']),
    ('imine_reduction','Iminhydrierung','[C:1]=[N:2]',['CC=NC','[H][H]'],['CCNC']),
]:R(key,label,'Redox',['Carbonyl / Imin','Wasserstoff'],[pattern,'[H:10]-[H:11]'],ex,expected,[S('Hydrierung: Gesamtumwandlung',[B(1,2,1),B(10,11,0),B(1,10,1),B(2,11,1)])],mode='net',conditions='H₂ · geeigneter Katalysator',note='Katalyse und neue absolute Stereochemie bleiben offen.')
R('azide_reduction','Organische Azidreduktion','Redox',['Organisches Azid','Wasserstoff'],
  ['[#6]-[N:1]=[N+:2]=[N-:3]','[H:10]-[H:11]'],['CN=[N+]=[N-]','[H][H]'],['CN','N#N'],[
  S('Azidreduktion: Gesamtbilanz',[B(1,2,0),B(2,3,3),B(10,11,0),B(1,10,1),B(1,11,1),Q(2,-1),Q(3,1)])],mode='net')
R('disulfide_reduction','Disulfidreduktion','Redox',['Disulfid','Wasserstoffäquivalent'],
  ['[#6]-[S:1]-[S:2]-[#6]','[H:10]-[H:11]'],['CSSC','[H][H]'],['CS','CS'],[
  S('Disulfidreduktion: Gesamtbilanz',[B(1,2,0),B(10,11,0),B(1,10,1),B(2,11,1)])],mode='net',note='Formale Wasserstoffbilanz. Praktisches Reduktionsmittel und Katalyse werden nicht vorhergesagt.')
R('disulfide_oxidation','Disulfidbildung aus Thiolen','Redox',['Thiol','Zweites Thiol','Wasserstoffperoxid'],
  ['[#6]-[S:1]-[H:2]','[#6]-[S:10]-[H:11]','[O:20]([H:22])-[O:21]-[H:23]'],['CS','CS','OO'],['CSSC','O','O'],[
  S('Disulfidbildung: Gesamtbilanz',[B(1,2,0),B(10,11,0),B(1,10,1),B(20,21,0),B(20,2,1),B(21,11,1)])],mode='net')
R('diels_alder','Diels–Alder-[4+2]-Cycloaddition','C–C-Knüpfung / Cycloaddition',['Acyclisches konjugiertes Dien','Dienophil'],
  ['[C:1]=[C:2]-[C:3]=[C:4]', '[C:10]=[C:11]'],['C=CC=C','C=C'],['C1=CCCCC1'],[
  S('Konzertierte [4+2]-Cycloaddition',[B(1,2,1),B(3,4,1),B(2,3,2),B(10,11,1),B(1,10,1),B(4,11,1)],[(P(1,2),A(10)),(P(10,11),A(4)),(P(3,4),P(2,3))])],gate='diene',rejectDoubleStereo=True,note='Acyclische Diene ohne festgelegtes E/Z an reagierenden Bindungen. Endo/exo und neue relative/absolute Konfiguration müssen anschließend festgelegt werden.')
R('suzuki','Suzuki–Miyaura-Kupplung','C–C-Knüpfung / Cycloaddition',['Aryl-/Vinylhalogenid','Aryl-/Vinylboronsäure','Hydroxidäquivalent'],
  ['[c,C;X3:1]-[Br,I:2]','[c,C;X3:10]-[B:11]([O:12][H])[O:13][H]','[O-:20]-[H:21]'],['Brc1ccccc1','OB(O)c1ccccc1','[OH-]'],['c1ccc(-c2ccccc2)cc1','OB(O)O','[Br-]'],[
  S('Kupplung: Gesamtbilanz',[B(1,2,0),B(10,11,0),B(1,10,1),B(11,20,1),Q(2,-1),Q(20,1)])],mode='net',conditions='Pd-Katalysator · Base',note='Oxidative Addition, Transmetallierung und reduktive Eliminierung werden nicht als frei erfundener Metallzyklus gezeichnet.')
R('sonogashira','Sonogashira-Kupplung','C–C-Knüpfung / Cycloaddition',['Aryl-/Vinylhalogenid','Terminales Alkin','Tertiäres Amin als Base'],
  ['[c,C;X3:1]-[Br,I:2]','[C:10]#[C:11]-[H:12]','[N;X3;H0;+0:20]'],['Brc1ccccc1','CC#C','CCN(CC)CC'],['CC#Cc1ccccc1','[Br-]','CC[NH+](CC)CC'],[
  S('Kupplung: Gesamtbilanz',[B(1,2,0),B(11,12,0),B(1,11,1),B(20,12,1),Q(2,-1),Q(20,1)])],mode='net',conditions='Pd/Cu-Katalyse · Base')
R('cuaac','CuAAC-Clickreaktion','C–C-Knüpfung / Cycloaddition',['Organisches Azid','Terminales Alkin'],
  ['[#6]-[N:1]=[N+:2]=[N-:3]','[C:10]#[C:11]-[H:12]'],['CN=[N+]=[N-]','CC#C'],['Cc1cn(C)nn1'],[
  S('1,4-Triazolbildung: Gesamtumwandlung',[B(1,2,1),B(2,3,2),B(10,11,2),B(3,10,1),B(1,11,1),Q(2,-1),Q(3,1)])],mode='net',conditions='Cu(I)-Katalyse',note='1,4-Regiozuordnung. Der Cu-Zyklus wird nicht durch einen thermischen konzertierten Mechanismus ersetzt.')
R('wittig','Wittig-Olefinierung','C–C-Knüpfung / Cycloaddition',['Aldehyd / Keton','Phosphoniumylid'],
  [CARBONYL,'[C-:10]-[P+:11]'],['CC=O','[CH2-][P+](C)(C)C'],['C=CC','CP(C)(C)=O'],[
  S('Wittig: Gesamtumwandlung',[B(1,2,0),B(10,11,0),B(1,10,2),B(11,2,2),Q(10,1),Q(11,-1)])],mode='net',note='Oxaphosphetan-/Betain-Details und E/Z-Selektivität hängen vom Ylid und den Bedingungen ab und werden nicht behauptet.')
R('decarboxylation','β-Ketosäure-Decarboxylierung','Enolate / Kondensation',['β-Ketosäure'],
  ['[O:1]=[C:2]-[C:3]-[C:4](=[O:5])-[O:6]-[H:7]'],['CC(=O)CC(=O)O'],['CC(C)=O','O=C=O'],[
  S('Decarboxylierung zum Enol',[B(1,2,1),B(2,3,2),B(3,4,0),B(4,6,2),B(6,7,0),B(1,7,1)]),
  S('Enol–Keto-Tautomerisierung',[B(1,7,0),B(1,2,2),B(2,3,1),B(3,7,1)])],mode='net',conditions='Erwärmen',note='Enol und anschließende Ketoform werden getrennt gezeigt. Die Lösungsmittelvermittlung der Tautomerisierung ist nicht als direkter intramolekularer Elementarschritt behauptet.')
R('claisen','Claisen-Kondensation','Enolate / Kondensation',['Ester mit mindestens zwei α-H','Ester als Elektrophil','Alkoxidbase'],
  ['[O:1]=[C:2]([O]-[#6])-[C;X4:3]([H:4])[H:5]','[C:10](=[O:11])-[O:12]-[#6]','[O-:20]-[#6]'],['CC(=O)OC','CC(=O)OC','C[O-]'],['COC(=O)C=C(C)[O-]','CO','CO'],[
  enolize(20),S('Ester-Enolat acyliert den Partner',[B(1,2,2),B(2,3,1),B(3,10,1),B(10,11,1),Q(1,1),Q(11,-1)],[(E(1),P(1,2)),(P(2,3),A(10)),(P(10,11),A(11))]),
  S('Alkoxid tritt aus',[B(10,11,2),B(10,12,0),Q(11,1),Q(12,-1)],[(E(11),P(10,11)),(P(10,12),A(12))]),
  S('β-Dicarbonyl deprotonieren',[B(3,5,0),B(12,5,1),B(10,11,1),B(3,10,2),Q(11,-1),Q(12,1)],[(E(12),A(5)),(P(3,5),P(3,10)),(P(10,11),A(11))])],note='Endpunkt ist das β-Dicarbonyl-Enolat vor der sauren Aufarbeitung. Alkoxid und Ester-Alkoxygruppe sollten zusammenpassen; keine Vorhersage gekreuzter Selektivität.')
R('acetal','Säurekatalysierte Acetal-/Ketalbildung','Carbonyle',['Aldehyd / Keton','Erstes Alkoholäquivalent','Proton (Katalysator)','Zweites Alkoholäquivalent'],
  [CARBONYL,ALCOHOL,'[H+:20]','[O;X2;+0:30]([H:31])[#6]'],['CC=O','CO','[H+]','CO'],['COC(C)OC','O','[H+]'],[
  S('Carbonyl protonieren',[B(2,20,1),Q(2,1),Q(20,-1)],[(E(2),A(20))]),
  S('Ersten Alkohol addieren',[B(1,2,1),B(1,10,1),Q(2,-1),Q(10,1)],[(E(10),A(1)),(P(1,2),A(2))]),
  S('Halbacetal deprotonieren',[B(10,11,0),Q(10,-1),Q(11,1)],[(P(10,11),A(10))]),
  S('Wasser-Abgang aktivieren',[B(2,11,1),Q(2,1),Q(11,-1)],[(E(2),A(11))]),
  S('Oxocarbenium und Wasser bilden',[B(1,2,0),B(1,10,2),Q(2,-1),Q(10,1)],[(E(10),P(1,10)),(P(1,2),A(2))]),
  S('Zweiten Alkohol addieren',[B(1,10,1),B(1,30,1),Q(10,-1),Q(30,1)],[(E(30),A(1)),(P(1,10),A(10))]),
  S('Acetal deprotonieren',[B(30,31,0),Q(30,-1),Q(31,1)],[(P(30,31),A(30))])],note='Sieben Schritte vom Carbonyl über das Halbacetal und Oxocarbenium. H⁺ verkürzt den Protonenshuttle; Wasserentzug und Gleichgewicht sind nicht berechnet.')
R('aldol_condensation','Aldolkondensation (vollständige Folge)','Enolate / Kondensation',['Carbonyl mit mindestens zwei α-H','Carbonyl als Elektrophil','Hydroxid (Katalysator)'],
  ['[O:1]=[C:2]-[C;X4:3]([H:4])[H:5]','[C;X3:10](=[O:11])([#6,#1])[#6,#1]','[O-:20]-[H:21]'],['CC=O','CC=O','[OH-]'],['CC=CC=O','O','[OH-]'],[
  *RULES['aldol']['steps'],
  S('Aldol erneut deprotonieren',[B(3,5,0),B(20,5,1),B(1,2,1),B(2,3,2),Q(1,-1),Q(20,1)],[(E(20),A(5)),(P(3,5),P(2,3)),(P(1,2),A(1))]),
  S('E1cb-Eliminierung zum Enon / Enal',[B(1,2,2),B(2,3,1),B(3,10,2),B(10,11,0),Q(1,1),Q(11,-1)],[(E(1),P(1,2)),(P(2,3),P(3,10)),(P(10,11),A(11))])],aliases=['Claisen–Schmidt','Knoevenagel mit aktivierter C-H-Gruppe'],note='Addition und anschließende E1cb-Dehydratisierung. Gekreuzte Zuordnung und neue E/Z-Konfiguration müssen fachlich gewählt werden.')

ALKYL='[C;X4:1]-[Cl,Br,I:2]'
AMINE='[N;X3;+0;!$(N-[C,S,P]=[O,S,N]):10]([H:11])'
R('amine_alkylation','Alkylierung eines Amins','Substitution / Eliminierung',['Alkylhalogenid','Amin mit N–H','Weiteres Amin als Base'],
  [ALKYL,AMINE,'[N;X3;+0;!$(N-[C,S,P]=[O,S,N]):20]'],['CBr','CN','N'],['CNC','[NH4+]','[Br-]'],[
  S('SN2-Angriff des Amins',[B(1,2,0),B(1,10,1),Q(10,1),Q(2,-1)],[(E(10),A(1)),(P(1,2),A(2))]),deprot(10,11,20)],invert=1,gate='sn2',note='Methyl-, primäre und sekundäre Zentren; Inversion bei festgelegtem angegriffenem C. Mehrfachalkylierung wird nicht automatisch ausgeschlossen.')
R('menshutkin','Menshutkin-Quaternisierung','Substitution / Eliminierung',['Alkylhalogenid','Tertiäres Amin'],
  [ALKYL,'[N;X3;H0;+0;!$(N-[C,S,P]=[O,S,N]):10]'],['CBr','CCN(CC)CC'],['CC[N+](C)(CC)CC','[Br-]'],[
  S('Quaternäres Ammoniumsalz bilden',[B(1,2,0),B(1,10,1),Q(10,1),Q(2,-1)],[(E(10),A(1)),(P(1,2),A(2))])],invert=1,gate='sn2')
R('sulfonate_sn2','Tosylat-/Mesylat-Substitution','Substitution / Eliminierung',['Alkylsulfonat','Anionisches Nukleophil'],
  ['[C;X4:1]-[O:2]-[S](=[O])(=[O])-[#6]',BASE],['COS(C)(=O)=O','[OH-]'],['CO','CS(=O)(=O)[O-]'],[
  S('Sulfonat durch Nukleophil ersetzen',[B(1,2,0),B(1,10,1),Q(2,-1),Q(10,1)],[(E(10),A(1)),(P(1,2),A(2))])],invert=1,gate='sn2',aliases=['Tosylat','Mesylat','Williamson mit Sulfonat'])
R('ether_cleavage','Etherspaltung mit HI / HBr','Substitution / Eliminierung',['Ether mit zugänglicher Alkylgruppe','Halogenwasserstoff'],
  ['[C;X4:1]-[O:2]-[#6:3]','[Br,I:10]-[H:11]'],['COC','I'],['CI','CO'],[
  S('Ether protonieren',[B(2,11,1),Q(2,1),B(10,11,0),Q(10,-1)],[(E(2),A(11)),(P(10,11),A(10))]),
  S('SN2-Spaltung',[B(1,2,0),B(1,10,1),Q(2,-1),Q(10,1)],[(E(10),A(1)),(P(1,2),A(2))])],invert=1,gate='sn2',note='Methyl-, primäre und sekundäre Alkylgruppe; keine Aryl-C–O-Spaltung oder tertiäre SN1-Spaltung in dieser Vorlage.')
R('alcohol_halide','Alkohol → Alkylhalogenid (SN2)','Substitution / Eliminierung',['Primärer / sekundärer Alkohol','HBr oder HI'],
  ['[C;X4:1]-[O:2]-[H:3]','[Br,I:10]-[H:11]'],['CCO','Br'],['CCBr','O'],[
  S('OH-Gruppe als Wasser aktivieren',[B(2,11,1),Q(2,1),B(10,11,0),Q(10,-1)],[(E(2),A(11)),(P(10,11),A(10))]),
  S('Halogenid verdrängt Wasser',[B(1,2,0),B(1,10,1),Q(2,-1),Q(10,1)],[(E(10),A(1)),(P(1,2),A(2))])],invert=1,gate='sn2',note='Formal ausgewählter SN2-Weg. Bei sekundären Alkoholen können SN1/Eliminierung konkurrieren; keine Vorhersage des Hauptwegs.')
R('alcohol_sn1','Alkohol → Alkylhalogenid (SN1)','Substitution / Eliminierung',['Sekundärer / tertiärer Alkohol','HCl, HBr oder HI'],
  ['[C;X4:1]-[O;X2:2]-[H:4]','[Cl,Br,I:10]-[H:11]'],['CC(C)(C)O','Cl'],['CC(C)(C)Cl','O'],[
  S('Hydroxygruppe protonieren',[B(2,11,1),Q(2,1),B(10,11,0),Q(10,-1)],[(E(2),A(11)),(P(10,11),A(10))]),
  S('Wasser tritt aus; Carbokation entsteht',[B(1,2,0),Q(1,1),Q(2,-1)],[(P(1,2),A(2))]),
  S('Halogenid fängt das Carbokation ab',[B(1,10,1),Q(1,-1),Q(10,1)],[(E(10),A(1))])],gate='sn1',conditions='Sauer · polar-protisch',note='Für sekundäre/tertiäre Alkohole unter geeigneten sauren Bedingungen. Tertiäre Zentren sind typische SN1-Substrate; bei sekundären Zentren hängen Geschwindigkeit und Konkurrenz von Medium, Säure und gegebenenfalls Aktivierung ab. Umlagerung, E1-Konkurrenz und Produktanteile werden nicht berechnet; keine neue absolute Konfiguration behauptet.')
R('alkyne_hx','Alkin-Hydrohalogenierung (2 Äquivalente)','Alkene / Alkine',['Alkin','Zwei Äquivalente HX'],
  ['[C:1]#[C:2]','[Br,Cl,I:10]-[H:11].[Br,Cl,I:12]-[H:13]'],['CC#C','Br.Br'],['CC(C)(Br)Br'],[
  S('Erstes Proton addieren',[B(1,2,2),B(1,11,1),B(10,11,0),Q(2,1),Q(10,-1)],[(P(1,2),A(11)),(P(10,11),A(10))]),
  S('Vinylhalogenid bilden',[B(2,10,1),Q(2,-1),Q(10,1)],[(E(10),A(2))]),
  S('Zweites Proton addieren',[B(1,2,1),B(1,13,1),B(12,13,0),Q(2,1),Q(12,-1)],[(P(1,2),A(13)),(P(12,13),A(12))]),
  S('Geminales Dihalogenid bilden',[B(2,12,1),Q(2,-1),Q(12,1)],[(E(12),A(2))])],rank='carbocation',sameElements=(10,12),note='Ionischer, formal gewählter Regioweg ohne Peroxide. Die alternative Regiozuordnung bleibt wählbar.')
R('ozonolysis','Reduktive Ozonolyse','Alkene / Alkine',['Alken','Ozon','Dimethylsulfid zur Aufarbeitung'],
  [ALKENE,'[O-:10]-[O+:11]=[O:12]','[#6]-[S:20]-[#6]'],['CC=CC','[O-][O+]=O','CSC'],['CC=O','CC=O','CS(C)=O'],[
  S('Ozonolyse mit reduktiver Aufarbeitung: Gesamtbilanz',[B(1,2,0),B(10,11,0),B(11,12,0),B(1,10,2),B(2,12,2),B(20,11,2),Q(10,1),Q(11,-1)])],mode='net',note='Die Ozonid-/Criegee-Zwischenstufen sind nicht aufgelöst. Dimethylsulfid wird zu Sulfoxid umgesetzt und in der Bilanz erhalten.')
R('carbonyl_reduction','Carbonylreduktion mit Protonierung','Carbonyle',['Aldehyd / Keton','Hydridäquivalent','Wasser zur Protonierung'],
  [CARBONYL,'[H-:10]',WATER],['CC=O','[H-]','O'],['CCO','[OH-]'],[attack(),deprot(20,21,2)],note='Hydridübertragung und anschließende Protonierung. H⁻ ist ein formales Reagenzäquivalent, keine Behauptung eines freien Hydridions in Wasser.')
R('wolff_kishner','Wolff–Kishner-Reduktion','Redox',['Aldehyd / Keton','Hydrazin'],
  [CARBONYL,'[N:10]([H:12])([H:13])-[N:11]([H:14])[H:15]'],['CC(C)=O','NN'],['CCC','N#N','O'],[
  S('Wolff–Kishner: Gesamtbilanz',[B(1,2,0),B(10,11,3),B(10,12,0),B(10,13,0),B(11,14,0),B(11,15,0),B(1,12,1),B(1,13,1),B(2,14,1),B(2,15,1)])],mode='net',conditions='Base · Erwärmen',note='Hydrazonbildung, Protonentransfers und N₂-Abspaltung sind nicht als Detailmechanismus berechnet.')
H2X2='[H:10]-[H:11].[H:12]-[H:13]'
R('ester_reduction','Esterreduktion zu Alkoholen','Redox',['Ester','Zwei H₂-Äquivalente'],
  ['[C:1](=[O:2])-[O:3]-[#6]',H2X2],['CC(=O)OC','[H][H].[H][H]'],['CCO','CO'],[
  S('Esterreduktion: Gesamtbilanz',[B(1,2,1),B(1,3,0),B(10,11,0),B(12,13,0),B(1,10,1),B(1,12,1),B(2,11,1),B(3,13,1)])],mode='net',note='Wasserstoffbilanz der Reduktion. Ein geeignetes Reduktionsmittel bzw. Hydrierkatalysator muss fachlich gewählt werden.')
R('amide_reduction','Amidreduktion zum Amin','Redox',['Amid','Zwei H₂-Äquivalente'],
  ['[C:1](=[O:2])-[N:3]',H2X2],['CC(=O)N','[H][H].[H][H]'],['CCN','O'],[
  S('Amidreduktion: Gesamtbilanz',[B(1,2,0),B(10,11,0),B(12,13,0),B(1,10,1),B(1,12,1),B(2,11,1),B(2,13,1)])],mode='net',note='Netto-Wasserstoffbilanz; die selektive Reagenzienwahl und ein Metallzyklus sind nicht berechnet.')
R('nitrile_reduction','Nitrilreduktion zum primären Amin','Redox',['Nitril','Zwei H₂-Äquivalente'],
  ['[C:1]#[N:2]',H2X2],['CC#N','[H][H].[H][H]'],['CCN'],[
  S('Nitrilhydrierung: Gesamtbilanz',[B(1,2,1),B(10,11,0),B(12,13,0),B(1,10,1),B(1,12,1),B(2,11,1),B(2,13,1)])],mode='net',conditions='H₂ · geeigneter Hydrierkatalysator')
R('nitro_reduction','Nitrogruppe → Amin','Redox',['Organische Nitroverbindung','Drei H₂-Äquivalente'],
  ['[#6]-[N+:1](=[O:2])-[O-:3]','[H:10]-[H:11].[H:12]-[H:13].[H:14]-[H:15]'],['O=[N+]([O-])c1ccccc1','[H][H].[H][H].[H][H]'],['Nc1ccccc1','O','O'],[
  S('Nitroreduktion: Gesamtbilanz',[B(1,2,0),B(1,3,0),B(10,11,0),B(12,13,0),B(14,15,0),B(1,10,1),B(1,11,1),B(2,12,1),B(2,13,1),B(3,14,1),B(3,15,1),Q(1,-1),Q(3,1)])],mode='net',conditions='H₂ · geeigneter Hydrierkatalysator')

# Search aliases are metadata, not duplicated reaction counts.
RULES['fischer']['aliases']=['Fischer–Speier','Veresterung']
RULES['epoxidation']['aliases']=['Prileschajew','Prilezhaev','Epoxid']
RULES['saponification']['aliases']=['Verseifung','Esterhydrolyse']
RULES['suzuki']['aliases']=['Suzuki','Kreuzkupplung']
RULES['cuaac']['aliases']=['Click','Huisgen mit Cu(I)','Azid-Alkin-Cycloaddition']
for key in ('acyl_amine','anhydride_amine'):RULES[key]['patterns'][1]=AMINE
