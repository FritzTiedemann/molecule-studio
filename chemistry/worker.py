"""Chemistry worker entry points.

Isolated mode (default): one JSON request on stdin, one JSON answer on stdout, then exit.
Used for long or memory-hungry jobs (quantum chemistry, reaction planning, AI context).

Persistent mode (``--serve``): one JSON message per line on stdin, one JSON answer per line on stdout.
Used for the many short requests of the editor (validation, names, import), so that RDKit and the
chemistry modules are loaded once instead of for every request. See desktop/chemistry-service.cjs.
"""
import json
import os
import sys
import tempfile

# Answers go to the real stdout; anything a library prints goes to stderr so it cannot corrupt the protocol.
PROTOCOL = sys.stdout
sys.stdout = sys.stderr

import chemistry  # noqa: E402  (after the stdout redirect on purpose)
import i18n  # noqa: E402


def handle(request, language=None):
    # The interface language comes with the message (persistent mode) or inside the request (isolated mode); it is not
    # part of the request itself, so caches keyed on requests stay the same for both languages.
    i18n.set_language(language or request.pop('language', 'de'))
    action = request.get('action')
    if action == 'periodicTable':
        table = chemistry.Chem.GetPeriodicTable()
        return [dict(number=i, symbol=table.GetElementSymbol(i), name=table.GetElementName(i)) for i in range(1, 119)]
    if action == 'runtime':
        import rdkit, numpy, scipy
        return {'rdkit': rdkit.__version__, 'numpy': numpy.__version__, 'scipy': scipy.__version__, 'python': sys.version.split()[0]}
    return i18n.localize(chemistry.run(request))


def answer(payload):
    try:
        text = json.dumps(payload, ensure_ascii=False, allow_nan=False)
    except ValueError as error:  # NaN/Infinity in a result
        text = json.dumps({**{k: v for k, v in payload.items() if k != 'result'}, 'ok': False, 'error': str(error)}, ensure_ascii=False)
    PROTOCOL.write(text + '\n')
    PROTOCOL.flush()


def run_once():
    try:
        answer({'ok': True, 'result': handle(json.load(sys.stdin))})
    except Exception as error:
        answer({'ok': False, 'error': i18n.localize(str(error))})


def serve():
    while True:
        line = sys.stdin.readline()
        if not line:  # the app closed the pipe
            return
        line = line.strip()
        if not line:
            continue
        ident = None
        try:
            message = json.loads(line)
            ident = message.get('id')
            work = message.get('work')
            if work:
                os.chdir(work)
                tempfile.tempdir = work
            answer({'id': ident, 'ok': True, 'result': handle(message['request'], message.get('language'))})
        except Exception as error:
            answer({'id': ident, 'ok': False, 'error': i18n.localize(str(error))})


if __name__ == '__main__':
    serve() if '--serve' in sys.argv[1:] else run_once()
