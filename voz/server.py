"""Voz local (Piper) para o leitor em voz alta da Feira de Notícias.

GET  /vozes  -> lista das vozes disponíveis e se já foram baixadas
POST /falar  -> {"texto", "voz", "velocidade"} devolve audio/wav

A velocidade é aplicada na própria síntese (length_scale), então a fala fica
mais rápida sem o som "esticado" de acelerar um áudio já pronto.
Cada voz (~60 MB) é baixada do repositório oficial do Piper na primeira vez.
"""

import io
import json
import os
import threading
import urllib.request
import wave
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from piper import PiperVoice, SynthesisConfig

DATA = Path(os.environ.get("VOZ_DIR", "/data"))
BASE_URL = "https://huggingface.co/rhasspy/piper-voices/resolve/main"
PRELOAD = [v for v in os.environ.get("VOZ_PRELOAD", "pt_BR-faber-medium,en_US-lessac-medium").split(",") if v]

# id -> (idioma, nome amigável)
VOZES = {
    "pt_BR-faber-medium": ("pt-BR", "Faber (português BR)"),
    "pt_BR-cadu-medium": ("pt-BR", "Cadu (português BR)"),
    "en_US-lessac-medium": ("en-US", "Lessac (inglês EUA)"),
    "en_US-ryan-medium": ("en-US", "Ryan (inglês EUA)"),
    "en_GB-alan-medium": ("en-GB", "Alan (inglês UK)"),
    "es_ES-davefx-medium": ("es-ES", "Davefx (espanhol)"),
    "fr_FR-siwis-medium": ("fr-FR", "Siwis (francês)"),
    "de_DE-thorsten-medium": ("de-DE", "Thorsten (alemão)"),
    "it_IT-paola-medium": ("it-IT", "Paola (italiano)"),
}

_loaded: dict[str, PiperVoice] = {}
_locks = {vid: threading.Lock() for vid in VOZES}


def _paths(vid: str) -> tuple[Path, Path]:
    model = DATA / f"{vid}.onnx"
    return model, Path(f"{model}.json")


def _download(vid: str) -> None:
    code, name, quality = vid.split("-")
    family = code.split("_")[0]
    for path in _paths(vid):
        if path.exists():
            continue
        url = f"{BASE_URL}/{family}/{code}/{name}/{quality}/{path.name}"
        tmp = path.with_suffix(path.suffix + ".part")
        with urllib.request.urlopen(url, timeout=120) as res, open(tmp, "wb") as out:
            while chunk := res.read(1 << 20):
                out.write(chunk)
        tmp.rename(path)


def voice(vid: str) -> PiperVoice:
    if vid not in VOZES:
        raise KeyError(vid)
    with _locks[vid]:
        if vid not in _loaded:
            _download(vid)
            model, config = _paths(vid)
            _loaded[vid] = PiperVoice.load(model, config_path=config)
        return _loaded[vid]


def speak(text: str, vid: str, speed: float) -> bytes:
    v = voice(vid)
    speed = min(max(speed, 0.5), 3.0)
    base = v.config.length_scale or 1.0
    cfg = SynthesisConfig(length_scale=base / speed)
    buf = io.BytesIO()
    with _locks[vid], wave.open(buf, "wb") as wav:  # uma síntese por voz de cada vez
        v.synthesize_wav(text, wav, syn_config=cfg)
    return buf.getvalue()


class Handler(BaseHTTPRequestHandler):
    def _send(self, status: int, body: bytes, ctype: str = "application/json") -> None:
        self.send_response(status)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _json(self, status: int, data) -> None:
        self._send(status, json.dumps(data, ensure_ascii=False).encode())

    def do_GET(self):
        if self.path != "/vozes":
            return self._json(404, {"error": "não encontrado"})
        self._json(
            200,
            [
                {"id": vid, "lang": lang, "nome": nome, "pronta": all(p.exists() for p in _paths(vid))}
                for vid, (lang, nome) in VOZES.items()
            ],
        )

    def do_POST(self):
        if self.path != "/falar":
            return self._json(404, {"error": "não encontrado"})
        try:
            size = int(self.headers.get("Content-Length") or 0)
            req = json.loads(self.rfile.read(min(size, 20000)) or b"{}")
            text = str(req.get("texto") or "").strip()[:2000]
            if not text:
                return self._json(400, {"error": "texto vazio"})
            audio = speak(text, str(req.get("voz") or ""), float(req.get("velocidade") or 1))
        except KeyError:
            return self._json(404, {"error": "voz desconhecida"})
        except Exception as err:  # noqa: BLE001 - devolve o erro para o painel mostrar
            return self._json(500, {"error": str(err)})
        self._send(200, audio, "audio/wav")

    def log_message(self, *_args):  # silencioso: o painel faz muitas chamadas curtas
        pass


def _preload() -> None:
    for vid in PRELOAD:
        try:
            voice(vid)
            print(f"[voz] {vid} pronta", flush=True)
        except Exception as err:  # noqa: BLE001
            print(f"[voz] falha ao preparar {vid}: {err}", flush=True)


if __name__ == "__main__":
    DATA.mkdir(parents=True, exist_ok=True)
    threading.Thread(target=_preload, daemon=True).start()
    print("[voz] servidor Piper em :5000", flush=True)
    ThreadingHTTPServer(("0.0.0.0", 5000), Handler).serve_forever()
