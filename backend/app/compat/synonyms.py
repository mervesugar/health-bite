# backend/app/compat/synonyms.py — LR-6.2.5, LOC-6.3.8, BR-5.5.5
"""Türk Gıda Kodeksi alerjen anahtarı → içerik listesinde aranacak eş anlamlı terimler.

Terimler normalleştirilmiş biçimde karşılaştırılır (casefold + aksan kaldırma), böylece
"Buğday unu", "BUGDAY" ve "buğdayı" aynı terimle eşleşir. İngilizce karşılıklar OFF
kayıtlarında Türkçe içerik listesi bulunmadığında devreye girer (LOC-6.3.8).
Bu liste eşleştirme sözlüğüdür; kullanıcıya gösterilen metin değildir.
"""
ALLERGEN_TERMS: dict[str, tuple[str, ...]] = {
    "gluten_iceren_tahillar": (
        "gluten", "buğday", "arpa", "çavdar", "yulaf", "kamut", "spelt", "irmik",
        "bulgur", "malt ekstrakt", "malt extract", "wheat", "barley", "rye", "oat",
    ),
    "kabuklular": (
        "karides", "yengeç", "ıstakoz", "kerevit", "kabuklu deniz", "crustacean", "shrimp",
        "crab", "lobster",
    ),
    "yumurta": ("yumurta", "albümin", "lizozim", "egg"),
    "balik": ("balık", "ançüez", "hamsi", "ton balığı", "somon", "fish", "anchovy"),
    "yerfistigi": ("yerfıstığı", "yer fıstığı", "peanut"),
    "soya": ("soya", "edamame", "tofu"),
    "sut": (
        "süt", "laktoz", "peynir", "tereyağ", "krema", "kazein", "kazeinat", "yoğurt",
        "kefir", "milk", "whey", "lactose", "cheese",
    ),
    "sert_kabuklu_meyveler": (
        "fındık", "badem", "ceviz", "kaju", "antep fıstığı", "fıstık", "pekan",
        "makadamya", "hazelnut", "almond", "walnut", "cashew", "pistachio", "nuts",
    ),
    "kereviz": ("kereviz", "celery"),
    "hardal": ("hardal", "mustard"),
    "susam": ("susam", "tahin", "sesame"),
    "kukurt_dioksit_sulfit": (
        "sülfit", "kükürt dioksit", "metabisülfit", "e220", "e221", "e222", "e223",
        "e224", "e225", "e226", "e227", "e228", "sulphite", "sulfite",
    ),
    "aci_bakla": ("acı bakla", "lupin"),
    "yumusakcalar": (
        "midye", "kalamar", "ahtapot", "salyangoz", "istiridye", "mollusc", "squid",
    ),
}

# BR-5.5.5: "içerebilir" ibaresini belirten kalıplar (normalleştirilmiş).
TRACE_MARKERS: tuple[str, ...] = (
    "icerebilir",
    "eser miktarda",
    "eser miktar",
    "iz miktarda",
    "may contain",
    "traces",
)

# Terimle başlayan ama içerik anlamına gelmeyen kelimeler (yanlış uyarıyı azaltır, NFR-5.2.3).
EXCLUDED_WORDS: dict[str, frozenset[str]] = {
    "arpa": frozenset({"arpacik"}),
    "susam": frozenset({"susamis"}),
}

# "-siz/-suz" eki "içermez" anlamı taşır ("glutensiz", "laktozsuz") → eşleşme sayılmaz.
NEGATING_SUFFIXES: tuple[str, ...] = ("siz", "suz")
