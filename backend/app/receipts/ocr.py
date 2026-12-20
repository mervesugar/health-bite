# backend/app/receipts/ocr.py — FR-4.3.2–4.3.3, CI-3.4.11, SI-3.3.4, NFR-5.3.12, TBD-6.4.2
"""Fiş OCR: Google Cloud Vision (birincil) ve Tesseract 5 tur (yedek).

CI-3.4.11: Vision 15 sn içinde yanıt vermezse ya da hata verirse Tesseract kullanılır ve
sonuçta fallback=True döner (FR-4.3.x alternatif akışı). TBD-6.4.2: OCR_PRIMARY=tesseract
ile Vision hiç çağrılmaz. NFR-5.3.12 / SI-3.3.4: Vision'a yalnızca görüntü baytları ve
özellik listesi gider; kullanıcı adı, e-posta veya kimlik gönderilmez (istek gövdesi
gönderilmeden önce taranır).
"""
import asyncio
import base64
import io
import logging
from dataclasses import dataclass, field
from typing import Any

import httpx2 as httpx
import pytesseract
from PIL import Image

from app.core.config import get_settings
from app.integrations.anonymizer import assert_no_personal_data

logger = logging.getLogger(__name__)


@dataclass(frozen=True)
class OcrLine:
    text: str
    confidence: float


@dataclass
class OcrResult:
    lines: list[OcrLine] = field(default_factory=list)
    engine: str = "tesseract"
    fallback: bool = False


class OcrEngineUnavailable(Exception):
    """Tesseract kurulu değil ya da çalıştırılamadı (Docker dışında çalışan sunucu)."""


class VisionUnavailable(Exception):
    """Vision zaman aşımı, ağ hatası veya geçersiz yanıt."""


_LINE_BREAKS = {"LINE_BREAK", "EOL_SURE_SPACE"}


def parse_vision_response(payload: dict[str, Any]) -> list[OcrLine]:
    """Vision DOCUMENT_TEXT_DETECTION yanıtını satırlara ve satır güvenine çevirir."""
    responses = payload.get("responses") or []
    if not responses:
        raise VisionUnavailable("boş yanıt")
    first = responses[0]
    if "error" in first:
        raise VisionUnavailable(str(first["error"].get("code")))
    annotation = first.get("fullTextAnnotation") or {}
    lines: list[OcrLine] = []
    text_parts: list[str] = []
    confidences: list[float] = []

    def _flush() -> None:
        text = "".join(text_parts).strip()
        if text:
            confidence = sum(confidences) / len(confidences) if confidences else 0.0
            lines.append(OcrLine(text=text, confidence=round(confidence, 3)))
        text_parts.clear()
        confidences.clear()

    for page in annotation.get("pages") or []:
        for block in page.get("blocks") or []:
            for paragraph in block.get("paragraphs") or []:
                for word in paragraph.get("words") or []:
                    confidences.append(float(word.get("confidence", 0.0)))
                    for symbol in word.get("symbols") or []:
                        text_parts.append(symbol.get("text", ""))
                        detected = ((symbol.get("property") or {}).get("detectedBreak") or {})
                        kind = detected.get("type")
                        if kind in ("SPACE", "SURE_SPACE"):
                            text_parts.append(" ")
                        elif kind in _LINE_BREAKS:
                            _flush()
                _flush()
    if not lines and annotation.get("text"):
        lines = [OcrLine(text=row.strip(), confidence=0.9)
                 for row in annotation["text"].splitlines() if row.strip()]
    return lines


class VisionClient:
    def __init__(self, transport: httpx.AsyncBaseTransport | None = None) -> None:
        settings = get_settings()
        self._url = settings.GOOGLE_VISION_URL
        self._key = settings.GOOGLE_VISION_API_KEY.strip()
        self._timeout = settings.VISION_TIMEOUT_SECONDS
        self._transport = transport

    @property
    def configured(self) -> bool:
        return bool(self._key) and not get_settings().PRESENTATION_MODE

    async def read(self, image: bytes) -> list[OcrLine]:
        request_meta = {
            "features": [{"type": "DOCUMENT_TEXT_DETECTION"}],
            "imageContext": {"languageHints": ["tr"]},
        }
        # NFR-5.3.12: görüntü dışındaki her alan kişisel veri için taranır.
        assert_no_personal_data(request_meta)
        body = {"requests": [{"image": {"content": base64.b64encode(image).decode()},
                              **request_meta}]}
        try:
            async with httpx.AsyncClient(
                timeout=self._timeout, transport=self._transport
            ) as client:
                response = await client.post(
                    self._url, headers={"X-Goog-Api-Key": self._key}, json=body
                )
        except httpx.HTTPError as exc:
            raise VisionUnavailable(type(exc).__name__) from exc
        if response.status_code != 200:
            raise VisionUnavailable(str(response.status_code))
        try:
            lines = parse_vision_response(response.json())
            if not lines:
                raise VisionUnavailable("boş metin")
            return lines
        except (ValueError, TypeError, AttributeError, KeyError, IndexError) as exc:
            raise VisionUnavailable("geçersiz JSON") from exc


def tesseract_read(image: bytes) -> list[OcrLine]:
    """Tesseract 5 (tur) ile satır ve ortalama kelime güveni (0–1)."""
    try:
        with Image.open(io.BytesIO(image)) as picture:
            data = pytesseract.image_to_data(
                picture, lang="tur", config="--psm 6", output_type=pytesseract.Output.DICT,
                timeout=get_settings().VISION_TIMEOUT_SECONDS,
            )
    except (pytesseract.TesseractNotFoundError, RuntimeError, OSError) as exc:
        raise OcrEngineUnavailable(type(exc).__name__) from exc
    grouped: dict[tuple[int, int, int], list[tuple[str, float]]] = {}
    for i, word in enumerate(data["text"]):
        if not word or not word.strip():
            continue
        key = (data["block_num"][i], data["par_num"][i], data["line_num"][i])
        confidence = max(float(data["conf"][i]), 0.0) / 100.0
        grouped.setdefault(key, []).append((word.strip(), confidence))
    lines = []
    for key in sorted(grouped):
        words = grouped[key]
        lines.append(OcrLine(text=" ".join(w for w, _ in words),
                             confidence=round(sum(c for _, c in words) / len(words), 3)))
    return lines


async def read_receipt(image: bytes, vision: VisionClient) -> OcrResult:
    """OCR_PRIMARY'ye göre motoru seçer; Vision başarısızsa Tesseract'a düşer."""
    settings = get_settings()
    if settings.OCR_PRIMARY == "vision" and vision.configured:
        try:
            return OcrResult(lines=await vision.read(image), engine="vision", fallback=False)
        except VisionUnavailable as exc:
            logger.warning("Vision kullanılamadı, Tesseract'a geçiliyor: %s", exc)
    fallback = settings.OCR_PRIMARY == "vision"
    lines = await asyncio.to_thread(tesseract_read, image)
    return OcrResult(lines=lines, engine="tesseract", fallback=fallback)


def get_vision_client() -> VisionClient:
    """FastAPI bağımlılığı; testlerde sahte transport'lu istemciyle ezilir."""
    return VisionClient()
