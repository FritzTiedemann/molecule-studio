"""One quantum request per process: reads it from stdin, prints the result (qm_core.py does the work).
quantum.py uses it when the long-lived process (qm_server.py) is not available, e.g. in the Python checks."""
import sys, json, pathlib

try:
    sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
    import qm_core  # before numpy: sets DLL folders and threads

    import i18n

    qm_core.setup(pathlib.Path.cwd())
    job = json.load(sys.stdin)
    i18n.set_language(job.get('language'))
    print(json.dumps({'ok': True, 'result': qm_core.run(job, qm_core.new_state())}, allow_nan=False))
except Exception as error:
    print(json.dumps({'ok': False, 'error': str(error)}))
