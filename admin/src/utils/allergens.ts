// admin/src/utils/allergens.ts — LR-6.2.5 (Türk Gıda Kodeksi 14 alerjen anahtarı)
/** Anahtarlar backend health_catalog ile aynıdır; görünen adlar tr.json → allergens.* */
export const ALLERGEN_KEYS = [
  'gluten_iceren_tahillar',
  'kabuklular',
  'yumurta',
  'balik',
  'yerfistigi',
  'soya',
  'sut',
  'sert_kabuklu_meyveler',
  'kereviz',
  'hardal',
  'susam',
  'kukurt_dioksit_sulfit',
  'aci_bakla',
  'yumusakcalar',
] as const;
