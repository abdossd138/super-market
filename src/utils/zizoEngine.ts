import type { Category, Product } from '../types/store';

export interface ZizoReplyPayload {
  reply: string;
  suggestedProductIds: string[];
  autoAdd: boolean;
}

export interface ProductMatchOptions {
  allowedCategoryIds?: string[];
  excludedCategoryIds?: string[];
  excludeKeywords?: string[];
}

export function normalizeArabic(text: string): string {
  return (text || '')
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '') // Remove Arabic diacritics & tatweel
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function stripDescriptionBoilerplate(desc: string): string {
  return (desc || '')
    .replace(/—\s*متوفر طازج وبأفضل سعر في قسم[^.]*\.?/g, '')
    .replace(/—\s*Fresh Egyptian supermarket staple in[^.]*\.?/gi, '')
    .trim();
}

function tokenizeQuery(query: string): string[] {
  const norm = normalizeArabic(query);
  const stopWords = new Set([
    'عايز', 'عاوز', 'ابغي', 'محتاج', 'ممكن', 'لو', 'سمحت', 'اعمل', 'عمل',
    'وصفه', 'طريقه', 'مقادير', 'طلبات', 'من', 'في', 'علي', 'إلي', 'الى',
    'عن', 'مع', 'او', 'و', 'يا', 'زيزو', 'هات', 'جيب', 'اشتري', 'شراء',
    'سعر', 'اسعار', 'بكام', 'ايه', 'ازاي', 'فين', 'عشان', 'علشان', 'كل',
    'حله', 'صينيه', 'طبق', 'اكله', 'النهارده', 'دلوقتي', 'بسرعه',
  ]);
  const tokens: string[] = [];
  for (const raw of norm.split(' ')) {
    if (raw.length < 2 || stopWords.has(raw)) continue;
    tokens.push(raw);
    if (raw.startsWith('ال') && raw.length > 3) {
      tokens.push(raw.slice(2));
    }
  }
  return Array.from(new Set(tokens));
}

function matchesToken(words: string[], fullText: string, token: string): boolean {
  if (!token) return false;
  if (token.length <= 3) {
    return words.includes(token);
  }
  return words.some((w) => w === token || w.startsWith(token) || w.includes(token)) || fullText.includes(token);
}

interface IngredientSpec {
  term: string;
  allowedCategoryIds?: string[];
  excludeKeywords?: string[];
  preferredKeywords?: string[];
}

export interface RecipeTemplate {
  id: string;
  keywords: string[];
  excludedCategoryIds: string[];
  reply: string;
  ingredientSpecs: IngredientSpec[];
}

export const RECIPE_TEMPLATES: RecipeTemplate[] = [
  {
    id: 'mahshi',
    keywords: ['محشي', 'كرنب', 'ورق عنب', 'باذنجان', 'كوسه', 'ممبار'],
    excludedCategoryIds: ['cat-chips', 'cat-biscuits', 'cat-care', 'cat-drinks', 'cat-bakery'],
    reply:
      'يا خطير! أحلى حلة محشي مشكل على أصله 🫓🌶️:\n' +
      'المقادير والخطوات بالتفصيل:\n' +
      '1. أرز مصري مغسول ومصفى (1 كيلو) — ويفضل بدون نقع كتير.\n' +
      '2. عصير طماطم فريش + صلصة طماطم مركزة + بصل مفروم وتوم.\n' +
      '3. زيت ذرة أو عباد شمس + معلقة سمنة بلدي لتلميع الخلطة.\n' +
      '4. خضار المحشي (باذنجان مقور، كوسة مقورة، فلفل رومي، أو كرنب / ورق عنب) + فلفل أسود وكمون وملح.\n' +
      'دي المكونات المتوفرة عندنا في السوبر ماركت — تقدر تضيفها بضغطة واحدة للعربة:',
    ingredientSpecs: [
      { term: 'ارز', allowedCategoryIds: ['cat-pantry'], excludeKeywords: ['كفته', 'خلطه', 'توابل', 'بسمتي', 'مكرون', 'باللبن'], preferredKeywords: ['مصري', 'ابيض'] },
      { term: 'باذنجان مقور', allowedCategoryIds: ['cat-produce'], preferredKeywords: ['مقور'] },
      { term: 'كوسه مقوره', allowedCategoryIds: ['cat-produce'], preferredKeywords: ['مقور'] },
      { term: 'صلصه طماطم', allowedCategoryIds: ['cat-pantry'], excludeKeywords: ['فول', 'فاصولياء', 'شيبسي'] },
      { term: 'طماطم', allowedCategoryIds: ['cat-produce'], excludeKeywords: ['شيبسي', 'صلصه'] },
      { term: 'بصل', allowedCategoryIds: ['cat-produce'], excludeKeywords: ['شيبسي', 'سناكس'] },
      { term: 'كرنب بلدي حشو', allowedCategoryIds: ['cat-produce'], preferredKeywords: ['حشو'] },
      { term: 'ورق عنب', allowedCategoryIds: ['cat-frozen', 'cat-produce', 'cat-pantry'] },
      { term: 'زيت', allowedCategoryIds: ['cat-pantry'], excludeKeywords: ['زيتون', 'شيبسي'] },
      { term: 'سمن', allowedCategoryIds: ['cat-pantry'] },
    ],
  },
  {
    id: 'bechamel',
    keywords: ['بشاميل', 'مكرونه بشاميل', 'نجرسكو', 'لازانيا'],
    excludedCategoryIds: ['cat-chips', 'cat-biscuits', 'cat-care', 'cat-drinks', 'cat-bakery'],
    reply:
      'صينية المكرونة بالبشاميل الخطيرة 🍝 (حسب ميزانيتك):\n' +
      '🔥 لو عايزها **جامدة جداً ومظبوطة على الآخر**:\n' +
      '• مكرونة فرن + لحمة مفرومة متعصجة بالبصل والتوابل + سمنة بلدي/زبدة + لتر حليب كامل الدسم + 4 معالق دقيق + جبنة موتزاريلا أو شيدر على الوش للتحمير.\n' +
      '💰 لو عايزها **على قد الإيد وتوفر فلوسك**:\n' +
      '• شيل الجبنة الموتزاريلا (تقدر تدهن الوش بيضة أو معلقة قشطة/زيت بس وتتحمر تحفة!)، واستخدم نص كمية اللحمة أو بدّلها بفراخ/تونة أو خضار مشكل، واعمل البشاميل بزيت بدل الزبدة أو بنص لبن ونص شوربة!\n' +
      'تفضل المكونات المتوفرة عندنا (من الأوفر للأفخم):',
    ingredientSpecs: [
      { term: 'مكرونه فرن', allowedCategoryIds: ['cat-pantry'] },
      { term: 'حليب', allowedCategoryIds: ['cat-dairy'] },
      { term: 'دقيق', allowedCategoryIds: ['cat-pantry'] },
      { term: 'سمن', allowedCategoryIds: ['cat-pantry', 'cat-dairy'] },
      { term: 'موتزاريلا', allowedCategoryIds: ['cat-dairy'] },
      { term: 'لحم', allowedCategoryIds: ['cat-frozen'] },
    ],
  },
  {
    id: 'koshari',
    keywords: ['كشري'],
    excludedCategoryIds: ['cat-chips', 'cat-biscuits', 'cat-care', 'cat-drinks', 'cat-bakery'],
    reply:
      'أحلى طبق كشري مصري زي بتاع المحلات 🔥🍲:\n' +
      'المقادير والخطوات:\n' +
      '1. أرز مصري + عدس بجبة مسلوق + مكرونة (اسباجتي وصغيرة).\n' +
      '2. بصل مقرمش محمر في زيت غزير.\n' +
      '3. الصلصة والدقة: طماطم وصلصة وخل وثوم وكمون.\n' +
      'جمعنا لك مكونات الكشري الموجودة في المتجر:',
    ingredientSpecs: [
      { term: 'ارز', allowedCategoryIds: ['cat-pantry'], excludeKeywords: ['كفته', 'خلطه', 'توابل', 'بسمتي'] },
      { term: 'عدس', allowedCategoryIds: ['cat-pantry'] },
      { term: 'مكرونه', allowedCategoryIds: ['cat-pantry'] },
      { term: 'صلصه طماطم', allowedCategoryIds: ['cat-pantry'], excludeKeywords: ['فول', 'فاصولياء'] },
      { term: 'زيت', allowedCategoryIds: ['cat-pantry'], excludeKeywords: ['زيتون'] },
      { term: 'بصل', allowedCategoryIds: ['cat-produce'] },
    ],
  },
  {
    id: 'kabsa',
    keywords: ['كبسه', 'برياني', 'مندي'],
    excludedCategoryIds: ['cat-chips', 'cat-biscuits', 'cat-care', 'cat-drinks', 'cat-bakery'],
    reply:
      'الكبسة السعودي على أصولها 🍗🍚:\n' +
      'المقادير والخطوات:\n' +
      '1. أرز بسمتي هندي طويل الحبة (مغسول ومنقوع 20 دقيقة).\n' +
      '2. فراخ أو لحم + بصل + صلصة طماطم.\n' +
      '3. بهارات كبسة/مندي + سمن أو زيت للتحمير.\n' +
      'كل الطلبات اللي هتحتاجها أهي:',
    ingredientSpecs: [
      { term: 'بسمتي', allowedCategoryIds: ['cat-pantry'] },
      { term: 'فراخ', allowedCategoryIds: ['cat-frozen'] },
      { term: 'بهارات', allowedCategoryIds: ['cat-pantry'] },
      { term: 'صلصه طماطم', allowedCategoryIds: ['cat-pantry'], excludeKeywords: ['فول', 'فاصولياء'] },
      { term: 'سمن', allowedCategoryIds: ['cat-pantry'] },
      { term: 'بصل', allowedCategoryIds: ['cat-produce'] },
    ],
  },
  {
    id: 'breakfast',
    keywords: ['فطار', 'افطار', 'فول', 'بيض', 'جبنه'],
    excludedCategoryIds: ['cat-chips', 'cat-care'],
    reply:
      'أحلى فطار سريع يشحن يومك ⚡🧀:\n' +
      'مقاضي الفطار الأساسية:\n' +
      '• جبن متنوعة (بيضاء، شيدر، رومي، كريمي).\n' +
      '• لبن وزبادي ومربى أو عسل نحل.\n' +
      '• بيض وتوست أو عيش طازة + شاي أو نسكافيه.\n' +
      'اختر من المنتجات الطازجة اللي قدامك:',
    ingredientSpecs: [
      { term: 'جبنه', allowedCategoryIds: ['cat-dairy'] },
      { term: 'حليب', allowedCategoryIds: ['cat-dairy'] },
      { term: 'بيض', allowedCategoryIds: ['cat-dairy'] },
      { term: 'توست', allowedCategoryIds: ['cat-bakery'] },
      { term: 'فول', allowedCategoryIds: ['cat-pantry'] },
      { term: 'شاي', allowedCategoryIds: ['cat-drinks'] },
    ],
  },
  {
    id: 'snacks',
    keywords: ['عشاء', 'سناكس', 'تسالي', 'شيبسي', 'سهره'],
    excludedCategoryIds: ['cat-care'],
    reply:
      'سهرة رايقة أو تسالي سريعة 🌙🍿:\n' +
      'جمعنالك حاجات سريعة ولذيذة (سناكس، أجبان، عصائر، ومقرمشات) توصل لك في دقائق:',
    ingredientSpecs: [
      { term: 'شيبسي', allowedCategoryIds: ['cat-chips'] },
      { term: 'بيبسي', allowedCategoryIds: ['cat-drinks'] },
      { term: 'عصير', allowedCategoryIds: ['cat-drinks'] },
      { term: 'بسكويت', allowedCategoryIds: ['cat-biscuits'] },
      { term: 'جبنه', allowedCategoryIds: ['cat-dairy'] },
      { term: 'مولتو', allowedCategoryIds: ['cat-bakery'] },
    ],
  },
  {
    id: 'pizza',
    keywords: ['بيتزا', 'فطير'],
    excludedCategoryIds: ['cat-chips', 'cat-biscuits', 'cat-care', 'cat-drinks'],
    reply:
      'بيتزا بيتي أحلى من المطاعم 🍕:\n' +
      'المقادير:\n' +
      '1. دقيق فاخر + خميرة فورية + زيت.\n' +
      '2. صلصة طماطم + فلفل ألوان وزيتون.\n' +
      '3. جبنة موتزاريلا وشيدر.\n' +
      'المكونات المتاحة عندنا:',
    ingredientSpecs: [
      { term: 'دقيق', allowedCategoryIds: ['cat-pantry'] },
      { term: 'موتزاريلا', allowedCategoryIds: ['cat-dairy'] },
      { term: 'صلصه طماطم', allowedCategoryIds: ['cat-pantry'], excludeKeywords: ['فول', 'فاصولياء'] },
      { term: 'زيتون', allowedCategoryIds: ['cat-pantry', 'cat-produce'] },
      { term: 'فلفل الوان', allowedCategoryIds: ['cat-produce'] },
      { term: 'زيت', allowedCategoryIds: ['cat-pantry'], excludeKeywords: ['زيتون'] },
    ],
  },
  {
    id: 'molokhia',
    keywords: ['ملوخيه', 'فراخ', 'بانيه'],
    excludedCategoryIds: ['cat-chips', 'cat-biscuits', 'cat-care', 'cat-drinks', 'cat-bakery'],
    reply:
      'أكلة مصرية أصيلة تفتح النفس 🍲🌿:\n' +
      '• ملوخية + ثوم + كزبرة + سمنة للطشة.\n' +
      '• فراخ أو بانيه + أرز مصري بالشعرية.\n' +
      'تفضل المكونات المتوفرة:',
    ingredientSpecs: [
      { term: 'ملوخيه', allowedCategoryIds: ['cat-frozen', 'cat-produce'] },
      { term: 'بانيه', allowedCategoryIds: ['cat-frozen'] },
      { term: 'ارز', allowedCategoryIds: ['cat-pantry'], excludeKeywords: ['كفته', 'خلطه', 'توابل', 'بسمتي'] },
      { term: 'ثوم', allowedCategoryIds: ['cat-produce'] },
      { term: 'سمن', allowedCategoryIds: ['cat-pantry'] },
      { term: 'فراخ', allowedCategoryIds: ['cat-frozen'] },
    ],
  },
  {
    id: 'drinks',
    keywords: ['قهوه', 'نسكافيه', 'شاي', 'كاكاو', 'مشروبات', 'عصير'],
    excludedCategoryIds: ['cat-care', 'cat-chips'],
    reply:
      'وقتك المفضل مع أحلى مشروبات ساخنة وباردة ☕🥤:\n' +
      'جبنالك أفضل أنواع القهوة والشاي والعصائر والمشروبات:',
    ingredientSpecs: [
      { term: 'قهوه', allowedCategoryIds: ['cat-drinks'] },
      { term: 'نسكافيه', allowedCategoryIds: ['cat-drinks'] },
      { term: 'شاي', allowedCategoryIds: ['cat-drinks'] },
      { term: 'عصير', allowedCategoryIds: ['cat-drinks'] },
      { term: 'حليب', allowedCategoryIds: ['cat-dairy'] },
    ],
  },
  {
    id: 'cleaning',
    keywords: ['منظفات', 'غسيل', 'صابون', 'كلور', 'تنظيف', 'برسيل', 'اريال'],
    excludedCategoryIds: ['cat-chips', 'cat-biscuits', 'cat-produce', 'cat-bakery'],
    reply:
      'تجهيزات النظافة والغسيل كلها هنا 🫧✨:\n' +
      'تفضل أفضل منتجات المنظفات والعناية بالبيت:',
    ingredientSpecs: [
      { term: 'برسيل', allowedCategoryIds: ['cat-care'] },
      { term: 'اريال', allowedCategoryIds: ['cat-care'] },
      { term: 'فيري', allowedCategoryIds: ['cat-care'] },
      { term: 'كلور', allowedCategoryIds: ['cat-care'] },
      { term: 'ديتول', allowedCategoryIds: ['cat-care'] },
      { term: 'مناديل', allowedCategoryIds: ['cat-care'] },
    ],
  },
  {
    id: 'dessert',
    keywords: ['كيك', 'حلويات', 'تورته', 'شوكولاته', 'كريب', 'بان كيك'],
    excludedCategoryIds: ['cat-chips', 'cat-care'],
    reply:
      'وقت الحلو! مكونات الحلويات والكيك اللذيذة 🍰🍫:\n' +
      '1. دقيق + سكر + بيكنج باودر + فانيليا.\n' +
      '2. حليب + زبدة أو زيت + بيض + كاكاو أو شوكولاتة.\n' +
      'تفضل الطلبات المتوفرة:',
    ingredientSpecs: [
      { term: 'دقيق', allowedCategoryIds: ['cat-pantry'] },
      { term: 'سكر', allowedCategoryIds: ['cat-pantry'] },
      { term: 'حليب', allowedCategoryIds: ['cat-dairy'] },
      { term: 'زبده', allowedCategoryIds: ['cat-dairy', 'cat-pantry'] },
      { term: 'شوكولاته', allowedCategoryIds: ['cat-biscuits', 'cat-pantry'] },
      { term: 'بيض', allowedCategoryIds: ['cat-dairy'] },
    ],
  },
];

export function matchRecipeTemplate(query: string): RecipeTemplate | null {
  const norm = normalizeArabic(query);
  for (const tpl of RECIPE_TEMPLATES) {
    if (tpl.keywords.some((kw) => norm.includes(normalizeArabic(kw)))) {
      return tpl;
    }
  }
  return null;
}

export function isSavoryCookingQuery(query: string): boolean {
  const norm = normalizeArabic(query);
  return /(محشي|كرنب|ورق عنب|باذنجان|كوسه|بشاميل|كشري|كبسه|برياني|مندي|ملوخيه|طاجن|صينيه|طبخ|غدا|غداء|مكرونه|ارز|شوربه|مسقعه|باميه|فتة|فته|كفته|شاورما|فراخ|لحمه|سمك)/.test(
    norm
  );
}

export function isCasualChatQuery(query: string, products: Product[]): boolean {
  const norm = normalizeArabic(query);
  if (!norm) return true;
  if (matchRecipeTemplate(query) || isSavoryCookingQuery(query)) return false;
  if (/(توفر|توفير|وفر|رخيص|ارخص|قد الايد|ميزانيه|سعر|بكام|عروض|خصم|سله|عربه|طلب|مقاضي|اشتري|هات|جيب|عايز اعمل|اكل|فطار|عشا|غدا|شيبسي|جبنه|لبن|زيت|ارز|سكر|شاي|قهوه|منظفات)/.test(norm)) {
    return false;
  }
  const directHit = findMatchingProducts(query, products, 1);
  if (directHit.length > 0) return false;
  return true;
}

export function findMatchingProducts(
  query: string,
  products: Product[],
  limit = 6,
  options: ProductMatchOptions = {}
): Product[] {
  const normQuery = normalizeArabic(query);
  const tokens = tokenizeQuery(query);
  if (!normQuery && tokens.length === 0) return [];

  const allowedSet = options.allowedCategoryIds?.length ? new Set(options.allowedCategoryIds) : null;
  const excludedSet = options.excludedCategoryIds?.length ? new Set(options.excludedCategoryIds) : null;
  const excludeNorms = (options.excludeKeywords || []).map(normalizeArabic).filter(Boolean);

  const scored: Array<{ product: Product; score: number }> = [];

  for (const p of products) {
    if (!p.inStock) continue;
    if (allowedSet && !allowedSet.has(p.categoryId)) continue;
    if (excludedSet && excludedSet.has(p.categoryId)) continue;

    const nameNorm = normalizeArabic(`${p.name} ${p.nameEn}`);
    const brandNorm = normalizeArabic(`${p.brand || ''} ${p.brandEn || ''}`);
    const cleanedDesc = normalizeArabic(stripDescriptionBoilerplate(`${p.description || ''} ${p.descriptionEn || ''}`));

    if (excludeNorms.length > 0 && excludeNorms.some((ex) => nameNorm.includes(ex))) {
      continue;
    }

    const nameWords = nameNorm.split(' ');
    const brandWords = brandNorm.split(' ');
    const descWords = cleanedDesc.split(' ');

    let score = 0;

    if (normQuery.length >= 2 && nameNorm.includes(normQuery)) {
      score += 20;
    }

    let matchedTokenCount = 0;
    for (const tok of tokens) {
      if (matchesToken(nameWords, nameNorm, tok)) {
        score += tok.length >= 4 ? 12 : 9;
        matchedTokenCount += 1;
      } else if (matchesToken(brandWords, brandNorm, tok)) {
        score += 4;
        matchedTokenCount += 1;
      } else if (cleanedDesc && matchesToken(descWords, cleanedDesc, tok)) {
        score += 1;
      }
    }

    if (tokens.length > 1 && matchedTokenCount === tokens.length) {
      score += 8;
    }

    if (score > 0) {
      if (p.featured) score += 1;
      scored.push({ product: p, score });
    }
  }

  scored.sort((a, b) => b.score - a.score || a.product.price - b.product.price);
  return scored.slice(0, limit).map((item) => item.product);
}

export function selectCatalogContextForAI(
  query: string,
  products: Product[],
  maxItems = 90,
  categories: Category[] = []
): Array<{ id: string; name: string; category: string; categoryId: string; price: number; unit: string }> {
  const selected = new Map<string, Product>();
  const catNameMap = new Map<string, string>();
  for (const c of categories) {
    catNameMap.set(c.id, c.name);
  }

  const matchedTpl = matchRecipeTemplate(query);
  const savoryCooking = isSavoryCookingQuery(query);
  const excludedForFiller = new Set<string>(
    matchedTpl?.excludedCategoryIds ||
      (savoryCooking ? ['cat-chips', 'cat-biscuits', 'cat-care', 'cat-drinks', 'cat-bakery'] : [])
  );

  // 1. Include targeted ingredient matches (both top relevant AND cheapest budget option)
  if (matchedTpl) {
    for (const spec of matchedTpl.ingredientSpecs) {
      const matches = findMatchingProducts(spec.term, products, 8, {
        allowedCategoryIds: spec.allowedCategoryIds,
        excludedCategoryIds: matchedTpl.excludedCategoryIds,
        excludeKeywords: spec.excludeKeywords,
      });
      if (matches.length > 0) {
        selected.set(matches[0].id, matches[0]);
        const cheapest = [...matches].sort((a, b) => a.price - b.price)[0];
        if (cheapest) selected.set(cheapest.id, cheapest);
      }
    }
  }

  // 2. Direct keyword matches from query (top match + cheapest options for budget saving)
  const directMatches = findMatchingProducts(query, products, 16, {
    excludedCategoryIds: excludedForFiller.size > 0 ? Array.from(excludedForFiller) : undefined,
  });
  for (const match of directMatches) {
    selected.set(match.id, match);
  }

  // 3. Fill remaining slots up to maxItems with compact staples & budget deals
  const preferredCookingCats = ['cat-produce', 'cat-pantry', 'cat-dairy', 'cat-frozen'];
  const seenCats = new Map<string, number>();

  for (const p of products) {
    if (selected.size >= maxItems) break;
    if (!p.inStock || selected.has(p.id)) continue;
    if (excludedForFiller.has(p.categoryId)) continue;
    if (savoryCooking && normalizeArabic(p.name).includes('مولتو')) continue;

    const isCookingCat = preferredCookingCats.includes(p.categoryId);
    const catLimit = savoryCooking ? (isCookingCat ? 6 : 1) : 4;
    const catCount = seenCats.get(p.categoryId) || 0;
    if (catCount < catLimit && (p.featured || isCookingCat || catCount < 2)) {
      selected.set(p.id, p);
      seenCats.set(p.categoryId, catCount + 1);
    }
  }

  return Array.from(selected.values())
    .slice(0, maxItems)
    .map((p) => ({
      id: p.id,
      name: p.name,
      category: catNameMap.get(p.categoryId) || p.categoryId,
      categoryId: p.categoryId,
      price: p.price,
      unit: p.unit,
    }));
}

export function buildLocalZizoResponse(query: string, products: Product[]): ZizoReplyPayload {
  const norm = normalizeArabic(query);
  const autoAddIntent = /(اضف|أضف|حطهم|ضيفهم|اشتريهم|اطلبهم).*(سله|عربه|كارت)/.test(norm);

  // Friendly Egyptian conversational banter (family/well-being/greetings/jokes)
  if (/(امك|والدتك|ماما|اهلك|اسرتك|اخبارك|عامل ايه|ازيك|عامله ايه)/.test(norm) && !isSavoryCookingQuery(query)) {
    return {
      reply:
        'الحمد لله بخير يا غالي وتسلم على سؤالك! 😄\n' +
        'أنا زيزو، دايماً جاهز أدردش معاك أو أظبطلك مقاضي البيت بأحسن سعر — تحب نعمل أكلة جامدة النهاردة ولا نوفر ونمشيها على قد الإيد؟',
      suggestedProductIds: [],
      autoAdd: false,
    };
  }

  if (
    /^(اهلا|سلام|السلام عليكم|هاي|هلو|صباح الخير|مساء الخير|مرحبا)/.test(norm) &&
    norm.length < 28
  ) {
    return {
      reply:
        'يا أهلاً بيك يا باشا! منور الدنيا كلها 😊\n' +
        'احكيلي ناوي تطبخ إيه النهاردة، أو لو عايز توفر في الميزانية قولي معاك كام أو عايز أكلة على قد الإيد وهظبطلك كل حاجة!',
      suggestedProductIds: [],
      autoAdd: false,
    };
  }

  if (/(شكرا|تسلم|حبيبي|ممتاز|جامد|عاش)/.test(norm) && norm.length < 30) {
    return {
      reply: 'حبيبي تحت أمرك في أي وقت! 🙌 لو احتجت أي وصفة أو بدائل موفرة قول لي فوراً.',
      suggestedProductIds: [],
      autoAdd: false,
    };
  }

  // Recipe / scenario template match
  const tpl = matchRecipeTemplate(query);
  if (tpl) {
    const picked: Product[] = [];
    const seenIds = new Set<string>();

    // Prioritize specific sub-dish items mentioned by user first (e.g. ورق عنب or كرنب)
    const prioritizedSpecs = [...tpl.ingredientSpecs].sort((a, b) => {
      const aHit = norm.includes(normalizeArabic(a.term.split(' ')[0])) ? 1 : 0;
      const bHit = norm.includes(normalizeArabic(b.term.split(' ')[0])) ? 1 : 0;
      return bHit - aHit;
    });

    for (const spec of prioritizedSpecs) {
      const matches = findMatchingProducts(spec.term, products, 4, {
        allowedCategoryIds: spec.allowedCategoryIds,
        excludedCategoryIds: tpl.excludedCategoryIds,
        excludeKeywords: spec.excludeKeywords,
      });

      // Prefer preferredKeywords if present
      const preferred = spec.preferredKeywords?.length
        ? matches.find((m) =>
            spec.preferredKeywords!.some((kw) => normalizeArabic(m.name).includes(normalizeArabic(kw)))
          )
        : undefined;
      const chosen = preferred || matches[0];
      if (chosen && !seenIds.has(chosen.id)) {
        seenIds.add(chosen.id);
        picked.push(chosen);
      }
      if (picked.length >= 6) break;
    }

    return {
      reply: tpl.reply,
      suggestedProductIds: picked.map((p) => p.id),
      autoAdd: autoAddIntent,
    };
  }

  // Direct product search across all items (avoid snacks on savory cooking words)
  const excludedForDirect = isSavoryCookingQuery(query)
    ? ['cat-chips', 'cat-biscuits', 'cat-care', 'cat-bakery']
    : undefined;
  const directMatches = findMatchingProducts(query, products, 6, {
    excludedCategoryIds: excludedForDirect,
  });
  if (directMatches.length > 0) {
    return {
      reply: `أمرك يا غالي! لقيتلك أفضل ${directMatches.length} منتجات مطابقة لـ "${query.trim()}" في السوبر ماركت 👇:`,
      suggestedProductIds: directMatches.map((p) => p.id),
      autoAdd: autoAddIntent,
    };
  }

  // Budget / money-saving general request
  if (/(توفر|توفير|وفر|قد الايد|رخيص|ارخص|ميزانيه)/.test(norm)) {
    const budgetOffers = products
      .filter((p) => p.inStock && ((p.oldPrice && p.oldPrice > p.price) || p.price <= 40))
      .sort((a, b) => a.price - b.price)
      .slice(0, 5);
    return {
      reply:
        'أكيد! التوفير لعبتي 💰✨\n' +
        'لو عايز توفر في مصاريف الأكل:\n' +
        '• بدّل الجبن المستوردة والموتزاريلا في الصواني ببيضة أو رشة بقسماط للوش.\n' +
        '• اختار الأحجام الاقتصادية والسلع اللي عليها خصم دلوقتي.\n' +
        'ودي أرخص العروض والأساسيات المتوفرة حالياً:',
      suggestedProductIds: budgetOffers.map((p) => p.id),
      autoAdd: false,
    };
  }

  return {
    reply:
      `فهمتك يا غالي بخصوص "${query.trim()}"! 😊\n` +
      'أقدر أساعدك تدبر مقادير أي أكلة (سواء عايزها فخمة وجامدة جداً أو على قد الإيد وبأقل تكلفة) أو أرشحلك أرخص البدائل في السوبر ماركت. قولي تحب نبدأ بإيه؟',
    suggestedProductIds: [],
    autoAdd: false,
  };
}
