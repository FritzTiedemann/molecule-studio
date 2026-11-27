"""German chemical names → English names OPSIN can read (structure search without the online services).

OPSIN parses English IUPAC and common English trivial names. Many German names differ only in a few endings
(Propan → propane, Butan-2-on → butan-2-one, Chlorbenzol → chlorobenzene, Propansäure → propanoic acid); trivial names
come from a short table. The translation only proposes names: every structure still comes from OPSIN (or the local
catalogue) and is shown with the name the user typed. Checked by tests/names_de.py.
"""
import re

# Trivial names whose English name is not a simple respelling (lower case keys).
TRIVIAL = {
    'ameisensäure': 'formic acid', 'essigsäure': 'acetic acid', 'propionsäure': 'propionic acid',
    'buttersäure': 'butyric acid', 'valeriansäure': 'valeric acid', 'capronsäure': 'hexanoic acid',
    'benzoesäure': 'benzoic acid', 'milchsäure': 'lactic acid', 'zitronensäure': 'citric acid',
    'citronensäure': 'citric acid', 'oxalsäure': 'oxalic acid', 'weinsäure': 'tartaric acid',
    'brenztraubensäure': 'pyruvic acid', 'salpetersäure': 'nitric acid', 'salpetrige säure': 'nitrous acid',
    'schwefelsäure': 'sulfuric acid', 'schweflige säure': 'sulfurous acid', 'phosphorsäure': 'phosphoric acid',
    'salzsäure': 'hydrogen chloride', 'kohlensäure': 'carbonic acid', 'malonsäure': 'malonic acid',
    'bernsteinsäure': 'succinic acid', 'glutarsäure': 'glutaric acid', 'adipinsäure': 'adipic acid',
    'fumarsäure': 'fumaric acid', 'maleinsäure': 'maleic acid', 'äpfelsäure': 'malic acid', 'apfelsäure': 'malic acid',
    'harnsäure': 'uric acid', 'salicylsäure': 'salicylic acid', 'acrylsäure': 'acrylic acid', 'zimtsäure': 'cinnamic acid',
    'ölsäure': 'oleic acid', 'stearinsäure': 'stearic acid', 'palmitinsäure': 'palmitic acid',
    'glutaminsäure': 'glutamic acid', 'asparaginsäure': 'aspartic acid', 'blausäure': 'hydrogen cyanide',
    'flusssäure': 'hydrogen fluoride', 'ameisensäuremethylester': 'methyl formate',
    'harnstoff': 'urea', 'nikotin': 'nicotine', 'glykol': 'ethane-1,2-diol', 'ethylenglykol': 'ethane-1,2-diol',
    'ethandiol': 'ethane-1,2-diol', 'glyzerin': 'glycerol', 'glycerin': 'glycerol', 'glyzerol': 'glycerol',
    'tetrachlorkohlenstoff': 'tetrachloromethane', 'chloroform': 'trichloromethane', 'traubenzucker': 'D-glucose',
    'fruchtzucker': 'D-fructose', 'xylol': 'o-xylene', 'kresol': 'o-cresol', 'brenzcatechin': 'catechol',
    'hydrochinon': 'hydroquinone', 'resorcin': 'resorcinol', 'pyrogallol': 'pyrogallol', 'phenanthren': 'phenanthrene',
    'naphthalin': 'naphthalene', 'anthracen': 'anthracene', 'kohlenmonoxid': 'carbon monoxide',
    'kohlendioxid': 'carbon dioxide', 'schwefeldioxid': 'sulfur dioxide', 'ammoniak': 'ammonia', 'wasser': 'water',
    'benzylalkohol': 'benzyl alcohol', 'isopropanol': 'propan-2-ol', 'essigester': 'ethyl acetate',
    'aceton': 'acetone', 'ether': 'diethyl ether', 'diethylether': 'diethyl ether', 'formalin': 'formaldehyde',
    'acetylen': 'ethyne', 'ethylen': 'ethene', 'propylen': 'propene',
}

ALKYL = r'(methyl|ethyl|propyl|isopropyl|butyl|isobutyl|sec-butyl|tert-butyl|pentyl|hexyl|phenyl|benzyl|vinyl|allyl)'


def _acid(stem):
    """'propansäure' → 'propanoic acid', 'essigsäure' → 'acetic acid'; None when unknown."""
    if stem in TRIVIAL and TRIVIAL[stem].endswith('acid'):
        return TRIVIAL[stem]
    m = re.fullmatch(r'(.*?)(an|en|in)(di|tri)?säure', stem)
    if m:
        ending = {'an': 'an', 'en': 'en', 'in': 'yn'}[m.group(2)] + ('e' + m.group(3) if m.group(3) else '')
        return _rest(m.group(1)) + ending + 'oic acid'
    return None


def _rest(text):
    """Prefixes inside a name: halogens and substituents in English spelling."""
    text = re.sub(r'(chlor|brom|iod|jod|fluor)(?![oi])', lambda m: {'jod': 'iod'}.get(m.group(1), m.group(1)) + 'o', text)
    return text


def candidates(name):
    """English names to try for a German name, best first (may be empty)."""
    text = re.sub(r'\s+', ' ', name.strip().lower())
    out = []

    def add(value):
        if value and value not in out and value != text:
            out.append(value)

    if text in TRIVIAL:
        add(TRIVIAL[text])
    # Esters: Essigsäureethylester → ethyl acetate, Ethansäuremethylester → methyl ethanoate
    m = re.fullmatch(r'(.+säure)' + ALKYL + 'ester', text)
    if m and _acid(m.group(1)):
        add(m.group(2) + ' ' + _acid(m.group(1)).replace('ic acid', 'ate'))
    # Acids
    if text.endswith('säure'):
        add(_acid(text))
    # Methylethanoat → methyl ethanoate
    m = re.fullmatch(ALKYL + r'(\S+)oat', text)
    if m:
        add(m.group(1) + ' ' + _rest(m.group(2)) + 'oate')
    # Benzylalkohol → benzyl alcohol
    m = re.fullmatch(r'(\S+)alkohol', text)
    if m:
        add(m.group(1) + ' alcohol')
    # Salts and binary compounds: -chlorid → -chloride
    word = re.sub(r'(chlorid|bromid|iodid|jodid|fluorid|hydroxid|oxid|sulfid|nitrid|hydrid|cyanid)\b', lambda m: m.group(1).replace('jod', 'iod') + 'e', text)
    word = _rest(word)
    word = word.replace('benzol', 'benzene').replace('toluol', 'toluene').replace('naphthalin', 'naphthalene')
    word = word.replace('aldehyd', 'aldehyde').replace('keton', 'ketone').replace('nitril', 'nitrile')
    # Endings of the last part: -an → -ane, -en → -ene, -on → -one, -amin → -amine, -amid → -amide
    word = re.sub(r'(amin|amid|imid)$', r'\1e', word)
    word = re.sub(r'(?<=[a-z])an$', 'ane', word)
    word = re.sub(r'(?<=[a-z0-9-])en$', 'ene', word)
    word = re.sub(r'(?<=[a-z0-9-])on$', 'one', word)
    add(word)
    # -in: alkyne (Ethin → ethyne, Prop-1-in → prop-1-yne) or amine/alkaloid (Glycin → glycine)
    if re.search(r'in$', word):
        add(re.sub(r'in$', 'yne', word))
        add(word + 'e')
    return out


def similar(name, known, count=3):
    """Up to `count` known names that look like `name` (for a suggestion instead of a dead end)."""
    import difflib
    lower = {k.lower(): k for k in known}
    return [lower[k] for k in difflib.get_close_matches(name.strip().lower(), list(lower), n=count, cutoff=0.75)]
