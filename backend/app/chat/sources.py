# backend/app/chat/sources.py — FR-4.7.4–4.7.5, BR-5.5.14
"""Sohbet yanıtlarında gösterilebilecek güvenilir kaynaklar.

LLM yalnızca bu listedeki anahtarlarla kaynak gösterebilir; listede olmayan kaynak atılır.
Geriye kaynak kalmazsa yanıt gösterilmez ve "güvenilir kaynak bulamadım" denir (FR-4.7.5).
"""
ALLOWED_SOURCES: dict[str, str] = {
    "TGK_ETIKETLEME": "Türk Gıda Kodeksi Gıda Etiketleme ve Tüketicileri Bilgilendirme "
                      "Yönetmeliği (Ek-1 alerjenler)",
    "TGK_BESIN_DESTEK": "Türk Gıda Kodeksi Takviye Edici Gıdalar Yönetmeliği",
    "TUBER_2022": "T.C. Sağlık Bakanlığı Türkiye Beslenme Rehberi (TÜBER) 2022",
    "TITCK_KUB": "TİTCK onaylı Kısa Ürün Bilgisi / Kullanma Talimatı",
    "WHO_BESLENME": "Dünya Sağlık Örgütü (WHO) Sağlıklı Beslenme bilgi notu",
    "OFF": "Open Food Facts ürün verisi (ODbL)",
}


def resolve(keys: list[str]) -> list[str]:
    labels: list[str] = []
    for key in keys:
        label = ALLOWED_SOURCES.get(key.strip().upper())
        if label and label not in labels:
            labels.append(label)
    return labels
