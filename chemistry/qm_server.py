"""A long-lived Psi4 process for one program session (desktop/quantum-service.cjs starts it).

Reads one JSON line per request, {"id": …, "request": {…}} (a job from quantum.plan), and answers one line,
{"id": …, "ok": true, "result": …} or {"id": …, "ok": false, "error": "…"}. It keeps the last wavefunctions
(qm_core.KEEP), so another orbital of the same calculation needs only its grid: about a second instead of a new
process and SCF (5–8 s, measured 20.11.2026). Every request runs in its own empty folder (Psi4 writes cube files
into the current folder).
"""
import os, sys, json, pathlib, shutil, tempfile

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import qm_core  # before numpy: sets DLL folders and threads
import i18n
from i18n import tr

work = pathlib.Path.cwd()
qm_core.setup(work)
state = qm_core.new_state()
for line in sys.stdin:
    if not line.strip():
        continue
    try:
        message = json.loads(line)
    except ValueError:
        continue
    ident = message.get('id')
    i18n.set_language(message.get('request', {}).get('language'))
    folder = pathlib.Path(tempfile.mkdtemp(prefix='qm-', dir=work))
    os.chdir(folder)
    try:
        reply = {'id': ident, 'ok': True, 'result': qm_core.run(message['request'], state)}
    except Exception as error:
        reply = {'id': ident, 'ok': False, 'error': str(error)}
    finally:
        os.chdir(work)
        shutil.rmtree(folder, ignore_errors=True)
    try:
        text = json.dumps(reply, allow_nan=False)
    except ValueError as error:
        text = json.dumps({'id': ident, 'ok': False, 'error': tr('Das Ergebnis enthält ungültige Zahlen: ','The result contains invalid numbers: ') + str(error)})
    sys.stdout.write(text + '\n')
    sys.stdout.flush()
