# backend/Dockerfile — NFR-5.4.14; tesseract-ocr + tesseract-ocr-tur ve zbar Faz 11 (fiş OCR) ve Faz 6 (barkod) için
FROM python:3.12-slim

ENV PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    PIP_NO_CACHE_DIR=1

# tesseract-ocr-tur: Türkçe OCR; zbar: barkod çözme (pyzbar'in bağımlılığı)
RUN apt-get update \
    && apt-get install -y --no-install-recommends \
        tesseract-ocr \
        tesseract-ocr-tur \
        libzbar0 \
        zbar-tools \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt

COPY . .

EXPOSE 8000

# Önce migration'lar DDL yetkili migrator rolüyle çalışır (DB-6.1.3), sonra API DML rolüyle ayağa kalkar.
CMD ["sh", "-c", "alembic upgrade head && python -m app.seed && uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000} --proxy-headers --forwarded-allow-ips='*'"]
