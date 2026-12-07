---
description: Yol haritasındaki bir fazı uygula (örn. /faz 3)
agent: build
---

`docs/YOL_HARITASI.md` dosyasında "Faz $1" başlığını bul ve o fazın "İstem" bloğundaki görevi uygula.

Adımlar:
1. Önce fazın listelediği ister numaralarının tam metnini `docs/isterler_raporu.txt` içinde bul ve kısa bir uygulama planı yaz (dosya listesi + her dosyanın karşıladığı isterler). Plan onayı bekleme, uygula.
2. Yalnızca bu fazın kapsamındaki dosyaları oluştur/değiştir. AGENTS.md kurallarına uy.
3. Fazın "Kabul ölçütleri"ndeki her madde için test yaz ve testleri çalıştır.
4. Sonunda: değişen dosyalar, çalıştırılan komutlar, test çıktısı özeti, karşılanan ister numaraları ve karşılanamayan madde varsa nedeni.

Mevcut durum:
!`git status --short`
