"""Lambda `iniciar_transcripcion`: la invoca `api` en la ruta 2 y arranca Transcribe."""
from servicios import repositorio, transcriptor


def handler(evento, contexto=None):
    audiencia_id = evento["audiencia_id"]
    meta = repositorio.leer_meta(audiencia_id)
    if not meta or meta["estado"] != "transcribiendo":
        print(f"Iniciar: {audiencia_id} no está esperando transcripción; no se hace nada")
        return
    try:
        transcriptor.iniciar(audiencia_id, meta["video_key"])
        print(f"Iniciar: transcripción de {audiencia_id} en marcha")
    except Exception as e:
        print(f"ERROR al iniciar la transcripción de {audiencia_id}: {e!r}")
        repositorio.cambiar_estado(
            meta, "error", mensaje_error="No se pudo iniciar la transcripción del video"
        )
