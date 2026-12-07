# backend/app/receipts/preprocess.py — FR-4.3.2, NFR-5.4.7
"""OpenCV ile fiş ön işleme: döndürme düzeltme, kontrast artırma ve fiş alanına kırpma.

Ön işleme yalnızca okuma doğruluğunu artırır; başarısız olursa gri tonlu özgün görüntü
kullanılır (OCR yine çalışır).
"""
import logging

import cv2
import numpy as np

logger = logging.getLogger(__name__)


class InvalidImage(Exception):
    """Görüntü çözülemedi (bozuk veya desteklenmeyen dosya)."""


def decode(content: bytes) -> np.ndarray:
    array = np.frombuffer(content, dtype=np.uint8)
    image = cv2.imdecode(array, cv2.IMREAD_COLOR)
    if image is None:
        raise InvalidImage
    return image


def _crop_to_receipt(gray: np.ndarray) -> np.ndarray:
    """En büyük açık renkli alanı (fiş kâğıdı) kırpar; bulunamazsa görüntüyü aynen döner."""
    blurred = cv2.GaussianBlur(gray, (5, 5), 0)
    _, mask = cv2.threshold(blurred, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)
    contours, _ = cv2.findContours(mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    if not contours:
        return gray
    largest = max(contours, key=cv2.contourArea)
    x, y, w, h = cv2.boundingRect(largest)
    if w * h < 0.3 * gray.shape[0] * gray.shape[1]:
        return gray
    return gray[y:y + h, x:x + w]


def _deskew(gray: np.ndarray) -> np.ndarray:
    """Metin piksellerinin en küçük dikdörtgen açısına göre eğikliği düzeltir (±15°)."""
    inverted = cv2.bitwise_not(gray)
    _, binary = cv2.threshold(inverted, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)
    coords = np.column_stack(np.where(binary > 0))
    if len(coords) < 50:
        return gray
    angle = cv2.minAreaRect(coords.astype(np.float32))[-1]
    if angle > 45:
        angle -= 90
    if abs(angle) < 0.5 or abs(angle) > 15:
        return gray
    h, w = gray.shape
    matrix = cv2.getRotationMatrix2D((w / 2, h / 2), angle, 1.0)
    return cv2.warpAffine(gray, matrix, (w, h), flags=cv2.INTER_CUBIC,
                          borderMode=cv2.BORDER_REPLICATE)


def preprocess(content: bytes) -> bytes:
    """Gri ton → kırpma → eğiklik düzeltme → CLAHE kontrast; PNG baytları döner."""
    image = decode(content)
    gray = cv2.cvtColor(image, cv2.COLOR_BGR2GRAY)
    try:
        gray = _crop_to_receipt(gray)
        gray = _deskew(gray)
        clahe = cv2.createCLAHE(clipLimit=2.0, tileGridSize=(8, 8))
        gray = clahe.apply(gray)
    except cv2.error:
        logger.warning("Fiş ön işleme atlandı (OpenCV hatası)")
    ok, encoded = cv2.imencode(".png", gray)
    if not ok:
        raise InvalidImage
    return encoded.tobytes()
