**Zusätzliche Assistentenkomponenten, Version 4.5**

Die lokale LLM-Laufzeit ist ein optionaler Download innerhalb der Anwendung. Sie ist nicht Voraussetzung für die Grundfunktionen. Es wird kein Ollama installiert oder verwendet.

- llama.cpp b11906: MIT, Originalquelle https://github.com/ggml-org/llama.cpp/tree/b11906. Die unveränderten Windows-Archive werden mit den vom Originalanbieter veröffentlichten SHA-256-Werten geprüft. Ursprüngliche Dateien und enthaltene Hinweise werden im verwalteten Paket erhalten.
- Qwen3-8B-GGUF, Q4_K_M: Apache-2.0; Originalmodell und Lizenz https://huggingface.co/Qwen/Qwen3-8B-GGUF. Exakte Revision, Datei, Größe und SHA-256 stehen in desktop/ai-manifest.json. Die Gewichte werden nicht in das Setup aufgenommen, sondern nur nach ausdrücklicher Installation heruntergeladen.
- Optionale CUDA-DLLs: unverändertes Laufzeitarchiv aus derselben llama.cpp-Veröffentlichung. NVIDIA-Treiber werden nicht installiert oder verändert.
- Die zusätzlichen Python-Abhängigkeiten für JSON-Schema-Prüfung stehen mit den tatsächlich installierten Versionen in assistant-python-4.5.json. Die zugehörigen Lizenzdateien sind in den mitgelieferten dist-info-Verzeichnissen der Python-Laufzeit enthalten.

Das Modell erhält selbst formulierte Fachregeln und die konkret benötigten Reaktionsinformationen. Es werden keine Lehrbücher als Modellkontext gebündelt. JSON-Format, formale Elektronenprüfung und chemische beziehungsweise experimentelle Evidenz sind getrennte Ebenen.
