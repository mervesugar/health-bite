---
description: Son değişiklikleri isterlere ve kritik kurallara göre denetle
agent: plan
---

Aşağıdaki değişiklikleri AGENTS.md'deki "İhlal edilemez kurallar" ve `docs/isterler_raporu.txt` isterlerine göre denetle. Kod yazma, yalnızca bulgu ver.

Denetim listesi:
1. Dış servise (OCR/LLM/OFF) giden her istekte ad, e-posta, kullanıcı/profil id'si var mı?
2. Rıza ve veli beyanı kontrolü olmadan sağlık verisi yazan/okuyan yol var mı? Sağlık alanı şifresiz saklanıyor mu?
3. LLM çıktısı uyum motorundan geçmeden istemciye dönüyor mu?
4. Yönetici rolü sağlık verisine veya fiş harcamasına erişebiliyor mu?
5. Sabit Türkçe metin, `# TODO`, `...`, eksik hata biçimi (code/message/field), 50'den büyük sayfa, eksik rate limit var mı?
6. Zaman damgası UTC değil mi, tarih/para biçimi LOC-6.3.x'e uymuyor mu?
7. Testi olmayan yeni endpoint var mı?

Her bulgu: önem (Kritik/Yüksek/Orta), dosya:satır, ihlal edilen ister numarası, önerilen düzeltme.

Henüz commit edilmemiş değişiklikler (yeni dosyalar dahil):
!`git add --intent-to-add . && git diff HEAD --stat`
!`git diff HEAD`

Değişiklik boşsa son commit'i denetle: `git show HEAD` çıktısını kendin al.
