"""Relocatable Windows runtime paths."""
import os
import pathlib
import platform

RESOURCE = pathlib.Path(__file__).resolve().parent
ARCHITECTURE = platform.machine()
if ARCHITECTURE.lower() not in ('amd64', 'x86_64'):
    raise RuntimeError('Diese Prozessorarchitektur wird nicht unterstützt.')
RUNTIME = pathlib.Path(os.environ.get('MOLECULE_STUDIO_RUNTIME_ROOT', str(RESOURCE.parent / 'runtime')))
# Source-only checks of older working copies may still use the legacy resource layout.
if not RUNTIME.is_dir() and not (RESOURCE / 'Runtimes').exists() and not os.environ.get('MOLECULE_STUDIO_RUNTIME_ROOT'):
    RUNTIME = RESOURCE
JAVA = RUNTIME / 'java/bin/java.exe'
QUANTUM_DEPS = RUNTIME / 'quantum'

# Optional AI reaction models (FlowER prediction and ONNX precursor search) are a separate add-on installer.
# The app passes its folder in MOLECULE_STUDIO_ML_ROOT; source checkouts keep them in runtime/.
_ml_root = os.environ.get('MOLECULE_STUDIO_ML_ROOT')
ML_RUNTIME = pathlib.Path(_ml_root) if _ml_root and pathlib.Path(_ml_root).is_dir() else RUNTIME
ML_MISSING = ('Die KI-Reaktionsmodelle sind nicht installiert. Bitte das Zusatzpaket "Molecule Studio KI-Reaktionsmodelle" '
              'installieren (Einstellungen > KI-Assistent).')
