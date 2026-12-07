---
description: Uygulamanın ekran görüntüsünü taslakla karşılaştır (iki görseli ekleyerek çalıştır)
agent: plan
---

Sana iki görsel ekledim: birincisi `docs/ui/$1.png` taslağı, ikincisi uygulamanın şu anki ekran görüntüsü.

`docs/UI_SPEC.md` içindeki ilgili ekran bölümünü ve "Taslak düzeltmeleri"ni oku. Sonra şu tabloyu çıkar:

| # | Bölge (üstten alta) | Taslakta | Uygulamada | Fark türü (eksik öğe / sıra / boşluk / renk / metin / boyut) | İster gereği mi? (evet → bilerek farklı, numara) | Düzeltme (dosya + somut değişiklik) |

Kurallar: Yalnızca gördüğün farkları yaz, tahmin yürütme. Renk farklarını belirteç adıyla söyle (örn. "color.primary yerine color.text kullanılmış"). İster gereği olan farkları düzeltme listesine koyma. En sonda önem sırasına göre en fazla 10 düzeltme maddesi ver. Kod yazma.
