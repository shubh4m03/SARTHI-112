"""The four Gemini tasks.

Each returns an Outcome: a validated model (or None to fail closed) plus the AI metadata
recorded on the card.
"""

import asyncio

import structlog
from google.genai import types

from app.gemini import prompts
from app.gemini.client import LLM
from app.gemini.structured import Outcome, structured, unavailable, wrap_user_text
from app.schemas import ClaimExtraction, ExtractionResult, ImageAnalysis, Transcript

log = structlog.get_logger()
FFMPEG_TIMEOUT_S = 15


async def extract_claims(llm: LLM, text: str) -> Outcome[ClaimExtraction]:
    """Check mode: extract the claims in the user's text (wrapped as data)."""
    return await structured(
        llm,
        task="extract_claims",
        system=prompts.EXTRACT_CLAIM,
        parts=[wrap_user_text(text)],
        model=ClaimExtraction,
    )


async def extract_incident(llm: LLM, text: str) -> Outcome[ExtractionResult]:
    """Witness mode: extract incident fields, each with its quote, from the user's text."""
    return await structured(
        llm,
        task="extract_incident",
        system=prompts.EXTRACT_INCIDENT,
        parts=[wrap_user_text(text)],
        model=ExtractionResult,
    )


async def analyze_image(llm: LLM, jpeg: bytes) -> Outcome[ImageAnalysis]:
    """Independent call: gets ONLY the image, never the user's words."""
    return await structured(
        llm,
        task="vision",
        system=prompts.VISION,
        parts=[types.Part.from_bytes(data=jpeg, mime_type="image/jpeg"), "Describe this photo."],
        model=ImageAnalysis,
    )


async def to_flac(audio: bytes) -> bytes | None:
    """Transcode with fixed arguments, no shell, max 60 s, 16 kHz mono FLAC. None on failure."""
    try:
        proc = await asyncio.create_subprocess_exec(
            "ffmpeg",
            "-hide_banner",
            "-loglevel",
            "error",
            "-i",
            "pipe:0",
            "-t",
            "60",
            "-ac",
            "1",
            "-ar",
            "16000",
            "-f",
            "flac",
            "pipe:1",
            stdin=asyncio.subprocess.PIPE,
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.DEVNULL,
        )
    except (FileNotFoundError, OSError):
        log.warning("ffmpeg_unavailable")
        return None
    try:
        out, _ = await asyncio.wait_for(proc.communicate(audio), FFMPEG_TIMEOUT_S)
    except TimeoutError:
        proc.kill()
        await proc.wait()
        log.warning("ffmpeg_timeout")
        return None
    return out if proc.returncode == 0 and out else None


async def transcribe(llm: LLM, audio: bytes) -> Outcome[Transcript]:
    """Transcode audio to FLAC, then transcribe it; fails closed if transcoding fails."""
    flac = await to_flac(audio)
    if flac is None:
        return Outcome(None, unavailable(busy=False))
    return await structured(
        llm,
        task="transcribe",
        system=prompts.TRANSCRIBE,
        parts=[types.Part.from_bytes(data=flac, mime_type="audio/flac"), "Transcribe this audio."],
        model=Transcript,
    )
