import type { Product } from '../types/store';

export interface ZizoReplyPayload {
  reply: string;
  suggestedProductIds: string[];
  autoAdd: boolean;
}

export function normalizeArabic(text: string): string {
  return (text || '')
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670]/g, '') // Remove Arabic diacritics
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokenizeQuery(query: string): string[] {
  const norm = normalizeArabic(query);
  const stopWords = new Set([
    'عايز', 'عاوز', 'ابغي', 'محتاج', 'ممكن', 'لو', 'سمحت', 'اعمل', 'عمل',
    'وصفه', 'طريقه', 'مقادير', 'طلبات', 'من', 'في', 'علي', 'إلي', 'الى',
    'عن', 'مع', 'او', 'و', 'يا', 'زيزو', 'هات', 'جيب', 'اشتري', 'شراء',
    'سعر', 'اسعار', 'بكام', 'ايه', 'ازاي', 'فين', 'عشان', 'علشان', 'كل',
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

interface RecipeTemplate {
  keywords: string[];
  reply: string;
  ingredientTerms: string[];
}

const RECIPE_TEMPLATES: RecipeTemplate[] = [
  {
    keywords: ['محشي', 'كرنب', 'ورق عنب', 'باذنجان', 'كوسه'],
    reply:
      'يا خطير! أحلى حلة محشي مشكل على أصله 🫓🌶️:\n' +
      'المقادير والخطوات بالتفصيل:\n' +
      '1. أرز مصري مغسول ومصفى (1 كيلو).\n' +
      '2. عصير طماطم فريش + صلصة طماطم مركزة + بصل مفروم.\n' +
      '3. زيت ذرة أو عباد شمس + معلقة سمنة بلدي لتلميع الخلطة.\n' +
      '4. بهارات محشي، كمون، فلفل أسود، ملح، وخضرة (شبت وبقدونس وكزبرة).\n' +
      'دي الطلبات المتوفرة عندنا في السوبر ماركت — تقدر تضيفها كلها بضغطة واحدة للعربة:',
    ingredientTerms: ['ارز', 'صلصه', 'طماطم', 'زيت', 'سمن', 'فلفل اسود', 'كمون', 'ملح'],
  },
  {
    keywords: ['بشاميل', 'مكرونه بشاميل', 'نجرسكو'],
    reply:
      'صينية المكرونة بالبشاميل الخطيرة 🍝:\n' +
      'المقادير والخطوات بالتفصيل:\n' +
      '1. مكرونة قلم مسلوقة نص سلقة.\n' +
      '2. لحم مفروم متعصج مع بصل وصلصة وبهارات (أو فراخ للنجرسكو).\n' +
      '3. للبشاميل: 4 معالق دقيق + 4 معالق سمن/زبدة + لتر حليب كامل الدسم.\n' +
      '4. على الوش: جبنة موتزاريلا أو رومي مبشورة للتحمير.\n' +
      'تفضل كل مكوناتها الجاهزة للطلب السريع:',
    ingredientTerms: ['مكرونه', 'قلم', 'حليب', 'لبن', 'دقيق', 'سمن', 'زبده', 'موتزاريلا', 'لحم'],
  },
  {
    keywords: ['كشري'],
    reply:
      'أحلى طبق كشري مصري زي بتاع المحلات 🔥🍲:\n' +
      'المقادير والخطوات:\n' +
      '1. أرز مصري + عدس بجبة مسلوق + مكرونة (اسباجتي وصغيرة).\n' +
      '2. حمص الشام وبصل مقرمش محمر في زيت غزير.\n' +
      '3. الصلصة: طماطم وصلصة وخل وثوم وكمون وشطة.\n' +
      'جمعنا لك مكونات الكشري الموجودة في المتجر:',
    ingredientTerms: ['ارز', 'عدس', 'مكرونه', 'صلصه', 'زيت', 'خل', 'كمون'],
  },
  {
    keywords: ['كبسه', 'برياني', 'مندي'],
    reply:
      'الكبسة السعودي على أصولها 🍗🍚:\n' +
      'المقادير والخطوات:\n' +
      '1. أرز بسمتي هندي طويل الحبة (مغسول ومنقوع 20 دقيقة).\n' +
      '2. فراخ أو لحم + بصل + صلصة طماطم.\n' +
      '3. بهارات كبسة صحيحة ومطحونة (قرفة، حبهان، لومي، كركم).\n' +
      '4. سمن أو زيت للتحمير.\n' +
      'كل الطلبات اللي هتحتاجها أهي:',
    ingredientTerms: ['بسمتي', 'ارز', 'فراخ', 'دجاج', 'صلصه', 'سمن', 'بهارات'],
  },
  {
    keywords: ['فطار', 'افطار', 'جبنه', 'فول', 'بيض', 'عيش', 'توست'],
    reply:
      'أحلى فطار سريع يشحن يومك ⚡🧀:\n' +
      'مقاضي الفطار الأساسية:\n' +
      '• جبن متنوعة (بيضاء، شيدر، رومي، كريمي).\n' +
      '• لبن وزبادي ومربى أو عسل نحل.\n' +
      '• بيض وتوست أو عيش طازة + شاي أو نسكافيه.\n' +
      'اختر من المنتجات الطازجة اللي قدامك:',
    ingredientTerms: ['جبنه', 'لبن', 'حليب', 'بيض', 'توست', 'مربي', 'عسل', 'شاي'],
  },
  {
    keywords: ['عشاء', 'سريع', 'جوع', 'ساندوتش', 'سناكس', 'تسالي', 'شيبسي'],
    reply:
      'سهرة رايقة أو عشاء خفيف وسريع 🌙🥪:\n' +
      'جمعنالك حاجات سريعة ولذيذة (سناكس، أجبان، عصائر، ومقرمشات) توصل لك في دقائق:',
    ingredientTerms: ['شيبسي', 'بيبسي', 'عصير', 'جبنه', 'توست', 'بسكويت', 'شوكولاته'],
  },
  {
    keywords: ['بيتزا', 'فطير'],
    reply:
      'بيتزا بيتي أحلى من المطاعم 🍕:\n' +
      'المقادير:\n' +
      '1. دقيق فاخر + خميرة فورية + زيت زيتون أو ذرة.\n' +
      '2. صلصة بيتزا/طماطم + زعتر.\n' +
      '3. جبنة موتزاريلا وشيدر + زيتون شرائح + فلفل.\n' +
      'المكونات المتاحة عندنا:',
    ingredientTerms: ['دقيق', 'زيت', 'صلصه', 'موتزاريلا', 'شيدر', 'زيتون'],
  },
  {
    keywords: ['ملوخيه', 'فراخ', 'بانيه'],
    reply:
      'أكلة مصرية أصيلة تفتح النفس 🍲🌿:\n' +
      '• ملوخية + ثوم + كزبرة ناشفة + سمنة للطشة.\n' +
      '• فراخ أو بانيه + أرز مصري بالشعرية.\n' +
      'تفضل المكونات المتوفرة:',
    ingredientTerms: ['ملوخيه', 'فراخ', 'بانيه', 'ارز', 'شعريه', 'سمن'],
  },
  {
    keywords: ['قهوه', 'نسكافيه', 'شاي', 'كاكاو', 'مشروبات', 'عصير'],
    reply:
      'وقتك المفضل مع أحلى مشروبات ساخنة وباردة ☕🥤:\n' +
      'جبنالك أفضل أنواع القهوة والشاي والعصائر والمشروبات:',
    ingredientTerms: ['قهوه', 'نسكافيه', 'شاي', 'عصير', 'مياه', 'لبن'],
  },
  {
    keywords: ['منظفات', 'غسيل', 'صابون', 'كلور', 'تنظيف', 'برسيل', 'اريال'],
    reply:
      'تجهيزات النظافة والغسيل كلها هنا 🫧✨:\n' +
      'تفضل أفضل منتجات المنظفات والعناية بالبيت:',
    ingredientTerms: ['برسيل', 'اريال', 'تايد', 'فيري', 'كلور', 'ديتول', 'مناديل', 'صابون'],
  },
  {
    keywords: ['كيك', 'حلويات', 'تورته', 'شوكولاته', 'كريب', 'بان كيك'],
    reply:
      'وقت الحلو! مكونات الحلويات والكيك اللذيذة 🍰🍫:\n' +
      '1. دقيق + سكر + بيكنج باودر + فانيليا.\n' +
      '2. حليب + زبدة أو زيت + بيض + كاكاو أو شوكولاتة.\n' +
      'تفضل الطلبات المتوفرة:',
    ingredientTerms: ['دقيق', 'سكر', 'حليب', 'زبده', 'كاكاو', 'شوكولاته', 'فانيليا'],
  },
];

export function findMatchingProducts(query: string, products: Product[], limit = 6): Product[] {
  const normQuery = normalizeArabic(query);
  const tokens = tokenizeQuery(query);
  if (!normQuery && tokens.length === 0) return [];

  const scored: Array<{ product: Product; score: number }> = [];

  for (const p of products) {
    if (!p.inStock) continue;
    const text = normalizeArabic(`${p.name} ${p.nameEn} ${p.brand || ''} ${p.brandEn || ''} ${p.description || ''}`);
    let score = 0;

    if (normQuery.length >= 2 && text.includes(normQuery)) {
      score += 12;
    }

    for (const tok of tokens) {
      if (text.includes(tok)) {
        score += tok.length >= 4 ? 5 : 3;
      }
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
  maxItems = 75
): Array<{ id: string; name: string; price: number; unit: string }> {
  const selected = new Map<string, Product>();

  // 1. Check if query matches any recipe template -> include its ingredient matches
  const norm = normalizeArabic(query);
  for (const tpl of RECIPE_TEMPLATES) {
    if (tpl.keywords.some((kw) => norm.includes(normalizeArabic(kw)))) {
      for (const term of tpl.ingredientTerms) {
        for (const match of findMatchingProducts(term, products, 3)) {
          selected.set(match.id, match);
        }
      }
    }
  }

  // 2. Direct keyword matches from query
  for (const match of findMatchingProducts(query, products, 35)) {
    selected.set(match.id, match);
  }

  // 3. Fill remaining slots with diverse featured & staple items across categories
  const seenCats = new Map<string, number>();
  for (const p of products) {
    if (selected.size >= maxItems) break;
    if (!p.inStock || selected.has(p.id)) continue;
    const catCount = seenCats.get(p.categoryId) || 0;
    if (p.featured || catCount < 4) {
      selected.set(p.id, p);
      seenCats.set(p.categoryId, catCount + 1);
    }
  }

  return Array.from(selected.values())
    .slice(0, maxItems)
    .map((p) => ({
      id: p.id,
      name: p.name,
      price: p.price,
      unit: p.unit,
    }));
}

export function buildLocalZizoResponse(query: string, products: Product[]): ZizoReplyPayload {
  const norm = normalizeArabic(query);

  // Greeting check
  if (
    /^(اهلا|ازيك|سلام|السلام عليكم|هاي|هلو|صباح الخير|مساء الخير|مرحبا|عامل ايه)/.test(norm) &&
    norm.length < 28
  ) {
    const featured = products.filter((p) => p.inStock && p.featured).slice(0, 4);
    return {
      reply:
        'يا أهلاً بيك في Zest Market! أنا زيزو مساعدك الذكي 🛒✨\n' +
        'قول لي عايز تطبخ إيه النهاردة (زي المحشي أو البشاميل أو الكبسة) أو اكتب اسم أي منتج محتاجه وهجيبهولك فوراً!',
      suggestedProductIds: featured.map((p) => p.id),
      autoAdd: false,
    };
  }

  // Recipe / scenario template match
  for (const tpl of RECIPE_TEMPLATES) {
    if (tpl.keywords.some((kw) => norm.includes(normalizeArabic(kw)))) {
      const picked: Product[] = [];
      const seenIds = new Set<string>();
      for (const term of tpl.ingredientTerms) {
        const matches = findMatchingProducts(term, products, 2);
        for (const m of matches) {
          if (!seenIds.has(m.id)) {
            seenIds.add(m.id);
            picked.push(m);
            break; // 1 best item per ingredient first for diverse basket
          }
        }
        if (picked.length >= 6) break;
      }
      if (picked.length < 4) {
        for (const extra of findMatchingProducts(query, products, 6)) {
          if (!seenIds.has(extra.id)) {
            seenIds.add(extra.id);
            picked.push(extra);
          }
          if (picked.length >= 6) break;
        }
      }
      return {
        reply: tpl.reply,
        suggestedProductIds: picked.map((p) => p.id),
        autoAdd: false,
      };
    }
  }

  // Direct product search across all 4,300+ items
  const directMatches = findMatchingProducts(query, products, 6);
  if (directMatches.length > 0) {
    return {
      reply: `أمرك يا غالي! لقيتلك أفضل ${directMatches.length} منتجات مطابقة لـ "${query.trim()}" في السوبر ماركت 👇:`,
      suggestedProductIds: directMatches.map((p) => p.id),
      autoAdd: false,
    };
  }

  // Helpful fallback if query is unusual
  const topOffers = products
    .filter((p) => p.inStock && p.oldPrice && p.oldPrice > p.price)
    .slice(0, 4);
  const fallbackItems = topOffers.length > 0 ? topOffers : products.filter((p) => p.inStock).slice(0, 4);

  return {
    reply:
      'أنا زيزو معاك في أي وقت! 🤖🛒\n' +
      'اكتب لي اسم الأكلة اللي ناوي تعملها (زي: محشي، بشاميل، كبسة، كشري، بيتزا) أو اسم أي منتج (زي: أرز، زيت، جبنة، لبن) وهجمعلك طلباتك فوراً.\n' +
      'ودي شوية عروض حلوة متوفرة دلوقتي:',
    suggestedProductIds: fallbackItems.map((p) => p.id),
    autoAdd: false,
  };
}
