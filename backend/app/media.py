"""Audio helpers. WhatsApp voice notes are OGG/Opus; STT providers want WAV."""
import asyncio
import shutil


async def ogg_to_wav(data: bytes) -> bytes:
    if not shutil.which("ffmpeg"):
        raise RuntimeError("ffmpeg is not installed in this image (rebuild: make build)")
    p = await asyncio.create_subprocess_exec("ffmpeg", "-loglevel", "error", "-i", "pipe:0", "-ac", "1", "-ar", "16000", "-f", "wav", "pipe:1",
                                             stdin=asyncio.subprocess.PIPE, stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.PIPE)
    out, err = await p.communicate(data)
    if p.returncode != 0:
        raise RuntimeError(f"ffmpeg failed: {err.decode()[:200]}")
    return out
