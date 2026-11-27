"""Interface language for every text the chemistry worker sends to the program.

The program sends the language with each request (desktop/chemistry-service.cjs); worker.py sets it here before the
request runs. Texts the user can see are written as tr('Deutsch', 'English') – the same rule as in the interface
(ENTWICKLUNG.md, rule 5). Separate worker processes (quantum chemistry) get it the same way through their request.
"""

LANGUAGE = 'de'


def set_language(value):
    global LANGUAGE
    LANGUAGE = 'en' if value == 'en' else 'de'


def tr(de, en):
    return en if LANGUAGE == 'en' else de


def localize(value):
    """An answer with the fixed texts of module-level tables (texts_en.TEXTS) in the interface language. Only whole
    strings that match exactly are replaced; dictionary keys and data stay as they are."""
    if LANGUAGE != 'en':
        return value
    from texts_en import TEXTS

    def walk(v):
        if isinstance(v, str):
            return TEXTS.get(v, v)
        if isinstance(v, list):
            return [walk(x) for x in v]
        if isinstance(v, dict):
            return {k: walk(x) for k, x in v.items()}
        return v

    return walk(value)
