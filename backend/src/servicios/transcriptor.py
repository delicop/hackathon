"""Amazon Transcribe. El trabajo se llama como la audiencia, para reconocerla al terminar."""
import os

import boto3

from servicios import almacen

IDIOMA = os.environ.get("IDIOMA_TRANSCRIPCION", "es-US")
MAXIMO_HABLANTES = 6

transcribe = boto3.client("transcribe", region_name=os.environ.get("AWS_REGION", "us-east-1"))


def iniciar(audiencia_id, video_key):
    """La salida queda en transcripciones/{audiencia_id}/crudo.json del mismo bucket."""
    transcribe.start_transcription_job(
        TranscriptionJobName=audiencia_id,
        LanguageCode=IDIOMA,
        Media={"MediaFileUri": f"s3://{almacen.BUCKET}/{video_key}"},
        OutputBucketName=almacen.BUCKET,
        OutputKey=almacen.clave_crudo(audiencia_id),
        Settings={"ShowSpeakerLabels": True, "MaxSpeakerLabels": MAXIMO_HABLANTES},
    )


def motivo_de_falla(audiencia_id):
    trabajo = transcribe.get_transcription_job(TranscriptionJobName=audiencia_id)
    return trabajo["TranscriptionJob"].get("FailureReason", "sin detalle")
