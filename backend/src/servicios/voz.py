"""Voz: leer un texto con Amazon Polly y pasar un clip hablado a texto con Transcribe Streaming."""
import asyncio
import os
import re

import boto3

VOZ = os.environ.get("VOZ_POLLY", "Mia")  # es-MX, la más natural de las latinoamericanas
MOTOR = os.environ.get("MOTOR_POLLY", "neural")  # generative suena mejor pero tarda 8-17 s
IDIOMA_ESCUCHA = os.environ.get("IDIOMA_ESCUCHA", "es-US")
MAXIMO_TEXTO = 1500
TROZO_SEG = 0.1  # el audio se manda en trozos de 100 ms, sin esperar entre uno y otro

_region = os.environ.get("AWS_REGION", "us-east-1")
_polly = None


def limpiar_para_leer(texto):
    """Sin marcas [1], comillas ni espacios de más: Polly las leería o haría pausas raras."""
    texto = re.sub(r"\s*\[\d+\]", "", texto)
    texto = re.sub(r"[\"“”«»‘’`]", "", texto)
    return " ".join(texto.split())


def hablar(texto):
    """MP3 con el texto leído. `texto` ya validado (máximo 1500 caracteres)."""
    global _polly
    if _polly is None:
        _polly = boto3.client("polly", region_name=_region)
    r = _polly.synthesize_speech(
        Text=limpiar_para_leer(texto), VoiceId=VOZ, Engine=MOTOR, OutputFormat="mp3",
    )
    return r["AudioStream"].read()


def escuchar(codificacion, hz, audio):
    """Texto de un clip ya preparado con logica/audio.preparar. Vacío si no se entendió nada."""
    return asyncio.run(_escuchar(codificacion, hz, audio))


async def _escuchar(codificacion, hz, audio):
    from amazon_transcribe.auth import StaticCredentialResolver
    from amazon_transcribe.client import TranscribeStreamingClient
    from amazon_transcribe.handlers import TranscriptResultStreamHandler

    credenciales = boto3.Session().get_credentials().get_frozen_credentials()
    cliente = TranscribeStreamingClient(
        region=_region,
        credential_resolver=StaticCredentialResolver(
            credenciales.access_key, credenciales.secret_key, credenciales.token
        ),
    )
    flujo = await cliente.start_stream_transcription(
        language_code=IDIOMA_ESCUCHA, media_sample_rate_hz=hz, media_encoding=codificacion,
    )
    frases = []

    class Recolector(TranscriptResultStreamHandler):
        async def handle_transcript_event(self, evento):
            for resultado in evento.transcript.results:
                if not resultado.is_partial and resultado.alternatives:
                    frases.append(resultado.alternatives[0].transcript)

    # En PCM, 100 ms son hz * 2 bytes / 10; en Ogg, trozos de 8 KB (el servicio arma las páginas).
    largo = int(hz * 2 * TROZO_SEG) if codificacion == "pcm" else 8192

    async def mandar():
        for i in range(0, len(audio), largo):
            await flujo.input_stream.send_audio_event(audio_chunk=audio[i:i + largo])
        await flujo.input_stream.end_stream()

    await asyncio.gather(mandar(), Recolector(flujo.output_stream).handle_events())
    return " ".join(" ".join(frases).split())
