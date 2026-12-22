<!-- backend/app/seed/data/OFF-TURKIYE.md -->
# Türkiye ürün seçkisi

off-turkiye.jsonl.gz dosyasındaki veriler [Open Food Facts](https://world.openfoodfacts.org/data)
katılımcılarından alınmıştır. Bu türetilmiş veritabanı [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/)
ile paylaşılır. Tekil içerikler [DbCL 1.0](https://opendatacommons.org/licenses/dbcl/1-0/) kapsamındadır.
Fotoğraflar ve kullanıcı kimlikleri aktarılmaz.

22 Aralık 2026 tarihinde alınan seçkinin ana kaynağı
[21 Ekim 2026 tarihli TSV dışa aktarımı](https://static.openfoodfacts.org/data/en.openfoodfacts.org.products.csv)
içindeki 868 ve 869 ile başlayan, satış ülkelerinde Türkiye bulunan ürünlerdir.
Ek olarak OFF v2 Türkiye aramasının tarama sıklığına göre ilk iki sayfası
ve 8683417002564 ile 8684000451011 barkodlarının doğrudan ürün kayıtları kullanıldı.
Ülke etiketi üretim yerini göstermez. Eksik alerjen bilgisi alerjen bulunmadığı anlamına gelmez.

## Yenileme

Backend dizininde özgün sütun başlıklarını koruyan bir OFF TSV dosyası ve
isteğe bağlı Türkiye filtreli OFF v2 JSON arama sayfalarıyla çalıştırın.
Tarihi veri alımına göre güncelleyin.

    python -m app.seed.turkey products.tsv tr-page1.json tr-page2.json --timestamp 2026-12-22T16:00:00+00:00
    python -m pytest tests/test_turkey.py -q
    python -m app.seed

İlk satır kaynak ve tarih bilgisidir. Sonraki her satır tek barkodun JSON kaydıdır.
Başlangıç yüklemesi yalnızca eksik ürünleri ekler. TSV kayıtları ilk barkod
sorgusunda canlı kaynaktan güncellenebilir. API kayıtlarında 30 günlük önbellek uygulanır.

## Kapsam

Derlenen dosyada 4.822 benzersiz barkod, 1.809 içerik metni ve 2.420 besin tablosu vardır.
İçerik metni ile tablonun ikisi de 1.380 kayıtta bulunur. Bu sayılar dosya kapsamını
gösterir. Daha önce sisteme eklenmiş barkodlar yeniden oluşturulmaz.

Uygulama ayrıca boş alanlar için [Tadelle ambalajını](https://images.openfoodfacts.org/images/products/868/341/700/2564/ingredients_tr.5.full.jpg)
ve [Yörsan ürün sayfasını](https://yorsan.com.tr/urun/yorsan-ayran-yarim-yagli-170-ml/) kullanır.
Yörsan barkodu [üreticinin 2025 kataloğunda](https://yorsan.com.tr/wp-content/uploads/2025/10/yorsan-katalog-tr-2025.pdf#page=25)
eşleşir. Katalogdaki besin değerleri farklı olduğundan uygulama 170 ml yarım yağlı
ayranın ürün sayfasındaki 100 ml başına değerleri gösterir. Bu ek bilgiler
sıkıştırılmış seçkiden ayrı tutulur ve yeni ürün etiketi varsa uygulanmaz.
