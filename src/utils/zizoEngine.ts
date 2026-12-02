import type { AppLang, Category, DeliveryZone, PickupLocation, Product } from '../types/store';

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

export interface ZizoCartSummaryItem {
  productId: string;
  name: string;
  price: number;
  quantity: number;
}

export interface ZizoContextOptions {
  lang?: AppLang;
  cart?: ZizoCartSummaryItem[];
  deliveryZones?: DeliveryZone[];
  pickupLocations?: PickupLocation[];
  freeDeliveryThreshold?: number;
  currency?: string;
  storeName?: string;
  isStoreOpen?: boolean;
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

const TOKEN_SYNONYMS: Record<string, string[]> = {
  توم: ['ثوم'],
  ثوم: ['توم'],
  لبن: ['حليب'],
  حليب: ['لبن'],
  رز: ['ارز'],
  ارز: ['رز'],
  فراخ: ['دجاج'],
  دجاج: ['فراخ'],
  سمنه: ['سمن'],
  زبده: ['زبد', 'سمن'],
  مقصوصه: ['مرمريه', 'هلاليه', 'خواتم'],
  ماجي: ['مرقه'],
  مرق: ['مرقه'],
  بقدونس: ['خضره', 'محشي'],
  شبت: ['خضره', 'محشي'],
};

function tokenizeQuery(query: string): string[] {
  const norm = normalizeArabic(query);
  const stopWords = new Set([
    // Arabic stopwords
    'عايز', 'عاوز', 'ابغي', 'محتاج', 'ممكن', 'لو', 'سمحت', 'اعمل', 'عمل',
    'وصفه', 'طريقه', 'مقادير', 'طلبات', 'من', 'في', 'علي', 'إلي', 'الى',
    'عن', 'مع', 'او', 'و', 'يا', 'زيزو', 'هات', 'جيب', 'اشتري', 'شراء',
    'سعر', 'اسعار', 'بكام', 'ايه', 'ازاي', 'فين', 'عشان', 'علشان', 'كل',
    'حله', 'صينيه', 'طبق', 'اكله', 'النهارده', 'دلوقتي', 'بسرعه', 'مصري', 'مصرى',
    // English stopwords
    'want', 'need', 'make', 'cook', 'recipe', 'ingredients', 'for', 'with',
    'and', 'the', 'please', 'how', 'price', 'buy', 'get', 'add', 'cart',
    'bag', 'show', 'me', 'some', 'find', 'have', 'you', 'what', 'can', 'zizo',
  ]);
  const tokens: string[] = [];
  for (const raw of norm.split(' ')) {
    if (raw.length < 2 || stopWords.has(raw)) continue;
    tokens.push(raw);
    if (raw.startsWith('ال') && raw.length > 3) {
      const stripped = raw.slice(2);
      tokens.push(stripped);
      if (TOKEN_SYNONYMS[stripped]) {
        tokens.push(...TOKEN_SYNONYMS[stripped]);
      }
    }
    if (TOKEN_SYNONYMS[raw]) {
      tokens.push(...TOKEN_SYNONYMS[raw]);
    }
  }
  return Array.from(new Set(tokens));
}

function matchesToken(words: string[], fullText: string, token: string): boolean {
  if (!token) return false;
  if (token.length <= 3) {
    return words.some((w) => w === token || w === `ال${token}`);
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
  replyEn: string;
  ingredientSpecs: IngredientSpec[];
}

export const RECIPE_TEMPLATES: RecipeTemplate[] = [
  {
    id: 'koshari',
    keywords: ['كشري', 'كشرى', 'koshari', 'koshary'],
    excludedCategoryIds: ['cat-chips', 'cat-biscuits', 'cat-care', 'cat-drinks', 'cat-bakery'],
    reply:
      'أحلى حلة كشري مصري متكاملة زي بتاع المحلات 🔥🍲:\n' +
      'كل المقادير المطلوبة بدون أي نقص:\n' +
      '1. الأرز والعدس: أرز أبيض مصري + عدس بجبة مسلوق + شعرية محمرة في الزيت.\n' +
      '2. المكرونة: مكرونة اسباجتي + مكرونة صغيرة (مرمرية أو خواتم) + حمص الشام مسلوق.\n' +
      '3. التقلية (البصل): بصل أحمر أو أبيض متقطع شرائح رفيعة ومتحمر في زيت غزير مقرمش.\n' +
      '4. الصلصة والدقة والشطة: طماطم طازة + صلصة طماطم + ثوم مفروم + خل أبيض + كمون ناعم + شطة حارة + ملح.\n' +
      '💡 للتوفير: الكشري أوفر أكلة متكاملة — اختار العبوات الاقتصادية السايبة وتقدر تشيل الحمص أو الشطة لو مش متاحين في الميزانية.\n' +
      'جمعنالك كل مكونات الكشري المتوفرة عندنا في السوبر ماركت — ضيفها فوراً:',
    replyEn:
      'Complete Authentic Egyptian Koshari 🔥🍲 — every core ingredient included:\n' +
      '1. Base: Egyptian white rice + brown lentils + fried vermicelli.\n' +
      '2. Pasta & Chickpeas: Spaghetti + small elbow/rings pasta + boiled chickpeas.\n' +
      '3. Crispy Onions: Thinly sliced onions fried golden in oil.\n' +
      '4. Sauce & Daqqa: Fresh tomatoes + tomato paste + garlic + white vinegar + cumin + chili + salt.\n' +
      'All available ingredients ready to add:',
    ingredientSpecs: [
      { term: 'ارز ابيض', allowedCategoryIds: ['cat-pantry'], excludeKeywords: ['كفته', 'خلطه', 'توابل', 'بسمتي', 'باللبن', 'توست', 'مكرون'], preferredKeywords: ['ابيض', 'عريض'] },
      { term: 'عدس بجبه', allowedCategoryIds: ['cat-pantry'], excludeKeywords: ['مكرونه', 'اسباجتي', 'دايت', 'اصفر'], preferredKeywords: ['بجبه'] },
      { term: 'شعريه', allowedCategoryIds: ['cat-pantry'], excludeKeywords: ['اندومي', 'نودلز', 'سريعه', 'كيلوجز', 'مقليه'], preferredKeywords: ['حواء', 'الملكه', 'باري'] },
      { term: 'مكرونه اسباجتي', allowedCategoryIds: ['cat-pantry'], excludeKeywords: ['عدس', 'دايت', 'شوفان'] },
      { term: 'مكرونه مرمريه', allowedCategoryIds: ['cat-pantry'], excludeKeywords: ['دايت', 'شوفان', 'حبه كامله'], preferredKeywords: ['مرمريه', 'خواتم', 'هلاليه'] },
      { term: 'حمص الشام', allowedCategoryIds: ['cat-pantry'], excludeKeywords: ['مكرونه', 'محمص'] },
      { term: 'بصل', allowedCategoryIds: ['cat-produce'], excludeKeywords: ['اخضر', 'شيبسي', 'سناكس'], preferredKeywords: ['احمر', 'ابيض'] },
      { term: 'ثوم', allowedCategoryIds: ['cat-produce'], excludeKeywords: ['جبن', 'جبنه'] },
      { term: 'طماطم', allowedCategoryIds: ['cat-produce'], excludeKeywords: ['شيرى', 'درجه ثانيه', 'صلصه'] },
      { term: 'صلصه طماطم', allowedCategoryIds: ['cat-pantry'], excludeKeywords: ['فول', 'فاصولياء', 'شيبسي'] },
      { term: 'خل ابيض', allowedCategoryIds: ['cat-pantry'], excludeKeywords: ['خليط', 'مخلل', 'تفاح', 'زيت', 'هديه'], preferredKeywords: ['خل ابيض'] },
      { term: 'كمون ناعم', allowedCategoryIds: ['cat-pantry'], excludeKeywords: ['جبن', 'جوده', 'بسكويت'] },
      { term: 'شطه حمراء مطحونه', allowedCategoryIds: ['cat-pantry'], excludeKeywords: ['نودلز', 'اندومي', 'فول', 'صلصه'] },
      { term: 'زيت ذره عباد الشمس', allowedCategoryIds: ['cat-pantry'], excludeKeywords: ['زيتون', 'شيبسي', 'بخاخ'], preferredKeywords: ['كريستال', 'سلايت', 'عافيه', 'هديه'] },
      { term: 'ملح طعام', allowedCategoryIds: ['cat-pantry'], excludeKeywords: ['جبن', 'ثلاجه', 'بحري'] },
    ],
  },
  {
    id: 'mahshi',
    keywords: ['محشي', 'كرنب', 'ورق عنب', 'باذنجان مقور', 'كوسه مقوره', 'ممبار', 'mahshi', 'grape leaves', 'stuffed'],
    excludedCategoryIds: ['cat-chips', 'cat-biscuits', 'cat-care', 'cat-drinks', 'cat-bakery'],
    reply:
      'يا خطير! أحلى حلة محشي مشكل على أصله 🫓🌶️:\n' +
      'المقادير والخطوات كاملة:\n' +
      '1. الخلطة: أرز مصري مغسول ومصفى + عصير طماطم فريش + صلصة طماطم + بصل مفروم + ثوم + خضرة محشي (شبت وبقدونس وكزبرة).\n' +
      '2. الدهون والبهارات: زيت + معلقة سمنة بلدي + كمون + كزبرة جافة + فلفل أسود + مكعب مرقة دجاج.\n' +
      '3. الخضار: باذنجان مقور + كوسة مقورة + فلفل رومي حشو + كرنب بلدي أو ورق عنب.\n' +
      'دي كل مكونات المحشي المتوفرة عندنا — ضيف اللي يناسبك بضغطة واحدة:',
    replyEn:
      'Complete Egyptian Mahshi Feast! 🫓🌶️\n' +
      '• Filling: Egyptian rice + fresh tomatoes + tomato paste + onions + garlic + fresh dill/parsley/coriander herbs + cumin & coriander.\n' +
      '• Veggies: Stuffed eggplant, zucchini, bell peppers, cabbage or grape leaves + oil/ghee & bouillon.\n' +
      'All matching items ready to add:',
    ingredientSpecs: [
      { term: 'ارز ابيض', allowedCategoryIds: ['cat-pantry'], excludeKeywords: ['كفته', 'خلطه', 'توابل', 'بسمتي', 'مكرون', 'باللبن'], preferredKeywords: ['ابيض', 'عريض'] },
      { term: 'خضره محشي', allowedCategoryIds: ['cat-produce'] },
      { term: 'باذنجان مقور', allowedCategoryIds: ['cat-produce'], preferredKeywords: ['مقور'] },
      { term: 'كوسه مقوره', allowedCategoryIds: ['cat-produce'], preferredKeywords: ['مقوره'] },
      { term: 'فلفل رومي حشو', allowedCategoryIds: ['cat-produce'], preferredKeywords: ['حشو'] },
      { term: 'كرنب بلدي حشو', allowedCategoryIds: ['cat-produce'], preferredKeywords: ['حشو'] },
      { term: 'ورق عنب', allowedCategoryIds: ['cat-frozen', 'cat-produce', 'cat-pantry'] },
      { term: 'طماطم', allowedCategoryIds: ['cat-produce'], excludeKeywords: ['شيرى', 'صلصه'] },
      { term: 'صلصه طماطم', allowedCategoryIds: ['cat-pantry'], excludeKeywords: ['فول', 'فاصولياء', 'شيبسي'] },
      { term: 'بصل', allowedCategoryIds: ['cat-produce'], excludeKeywords: ['اخضر', 'شيبسي', 'سناكس'], preferredKeywords: ['احمر', 'ابيض'] },
      { term: 'ثوم', allowedCategoryIds: ['cat-produce'], excludeKeywords: ['جبن', 'جبنه'] },
      { term: 'كمون ناعم', allowedCategoryIds: ['cat-pantry'], excludeKeywords: ['جبن', 'جوده', 'بسكويت'] },
      { term: 'مرقه دجاج', allowedCategoryIds: ['cat-pantry'] },
      { term: 'زيت عباد الشمس', allowedCategoryIds: ['cat-pantry'], excludeKeywords: ['زيتون', 'شيبسي'] },
      { term: 'سمن', allowedCategoryIds: ['cat-pantry'] },
    ],
  },
  {
    id: 'bechamel',
    keywords: ['بشاميل', 'مكرونه بشاميل', 'نجرسكو', 'لازانيا', 'bechamel', 'lasagna', 'pasta bake'],
    excludedCategoryIds: ['cat-chips', 'cat-biscuits', 'cat-care', 'cat-drinks', 'cat-bakery'],
    reply:
      'صينية المكرونة بالبشاميل الخطيرة 🍝 (كل المكونات + خيار التوفير):\n' +
      '🔥 **عشان تطلع فخمة وجوسي**:\n' +
      '• مكرونة فرن + لحمة مفرومة + بصل + صلصة طماطم + فلفل أسود وسبع بهارات + حليب كامل الدسم + دقيق أو خلطة بشاميل + سمنة بلدي/زبدة + جبنة موتزاريلا على الوش.\n' +
      '💰 **لو عايز توفر في الميزانية**:\n' +
      '• شيل الموتزاريلا وادهن الوش ببيضة مخفوقة مع رشة فلفل أسود، واستبدل نص الحليب بمرقة دجاج وزيت بدل الزبدة!\n' +
      'تفضل كل المكونات المتاحة في المتجر:',
    replyEn:
      'Complete Baked Pasta Bechamel 🍝:\n' +
      '🔥 Deluxe: Penne pasta + minced beef + onions + tomato paste + milk + flour/Bechamel mix + butter/ghee + mozzarella.\n' +
      '💰 Budget-Saver: Swap mozzarella for a beaten egg crust and mix half milk + half chicken bouillon broth!\n' +
      'Available ingredients right here:',
    ingredientSpecs: [
      { term: 'مكرونه فرن', allowedCategoryIds: ['cat-pantry'], excludeKeywords: ['دايت', 'شوفان'] },
      { term: 'لحم مفروم', allowedCategoryIds: ['cat-frozen'] },
      { term: 'حليب كامل الدسم', allowedCategoryIds: ['cat-dairy'], excludeKeywords: ['رايب', 'شوكولاته', 'فراوله', 'موز', 'تمر', 'مكثف', 'بسكويت'] },
      { term: 'خلطه البشاميل', allowedCategoryIds: ['cat-pantry'] },
      { term: 'دقيق', allowedCategoryIds: ['cat-pantry'], excludeKeywords: ['بخاخ'] },
      { term: 'سمن', allowedCategoryIds: ['cat-pantry', 'cat-dairy'] },
      { term: 'بصل', allowedCategoryIds: ['cat-produce'], excludeKeywords: ['اخضر'], preferredKeywords: ['احمر', 'ابيض'] },
      { term: 'صلصه طماطم', allowedCategoryIds: ['cat-pantry'], excludeKeywords: ['فول', 'فاصولياء'] },
      { term: 'موتزاريلا', allowedCategoryIds: ['cat-dairy'] },
      { term: 'مرقه دجاج', allowedCategoryIds: ['cat-pantry'] },
      { term: 'فلفل اسود مطحون', allowedCategoryIds: ['cat-produce', 'cat-pantry'], excludeKeywords: ['شيبسي', 'جبن', 'نودلز', 'فول'] },
      { term: 'بيض', allowedCategoryIds: ['cat-dairy'], excludeKeywords: ['جبن', 'جبنه', 'شوكولاته', 'بسكويت'] },
    ],
  },
  {
    id: 'moussaka',
    keywords: ['مسقعه', 'مسقعة', 'moussaka', 'musaka'],
    excludedCategoryIds: ['cat-chips', 'cat-biscuits', 'cat-care', 'cat-drinks', 'cat-bakery'],
    reply:
      'أحلى صينية مسقعة بلدي تفتح النفس 🍆🍅:\n' +
      'المقادير كاملة:\n' +
      '1. باذنجان رومي متقطع ومقلي + فلفل أخضر + بطاطس (اختياري).\n' +
      '2. الصلصة: طماطم + صلصة + بصل + ثوم + خل أبيض + كمون + ملح.\n' +
      '3. 🔥 للفخامة: ضيف لحمة مفرومة متعصجة مع طبقات الباذنجان.\n' +
      '💰 للتوفير: اعملها بالخل والثوم والكمون بس بدون لحمة وهتطلع تحفة!\n' +
      'كل المكونات المتوفرة أهي:',
    replyEn:
      'Classic Egyptian Moussaka 🍆🍅:\n' +
      '• Eggplant + green peppers + tomatoes + tomato paste + onions + garlic + white vinegar + cumin + oil (+ minced beef optional).\n' +
      'Available ingredients:',
    ingredientSpecs: [
      { term: 'باذنجان رومي', allowedCategoryIds: ['cat-produce'], excludeKeywords: ['مقور'] },
      { term: 'فلفل اخضر', allowedCategoryIds: ['cat-produce'] },
      { term: 'طماطم', allowedCategoryIds: ['cat-produce'], excludeKeywords: ['شيرى'] },
      { term: 'صلصه طماطم', allowedCategoryIds: ['cat-pantry'], excludeKeywords: ['فول', 'فاصولياء'] },
      { term: 'ثوم', allowedCategoryIds: ['cat-produce'], excludeKeywords: ['جبن', 'جبنه'] },
      { term: 'بصل', allowedCategoryIds: ['cat-produce'], excludeKeywords: ['اخضر'], preferredKeywords: ['احمر', 'ابيض'] },
      { term: 'خل ابيض', allowedCategoryIds: ['cat-pantry'], excludeKeywords: ['خليط', 'مخلل', 'تفاح', 'زيت'] },
      { term: 'كمون ناعم', allowedCategoryIds: ['cat-pantry'], excludeKeywords: ['جبن', 'جوده'] },
      { term: 'زيت عباد الشمس', allowedCategoryIds: ['cat-pantry'], excludeKeywords: ['زيتون'] },
      { term: 'لحم مفروم', allowedCategoryIds: ['cat-frozen'] },
    ],
  },
  {
    id: 'fatta',
    keywords: ['فته', 'فتة', 'fatta', 'fatteh'],
    excludedCategoryIds: ['cat-chips', 'cat-biscuits', 'cat-care', 'cat-drinks'],
    reply:
      'الفتة المصرية بالخل والثوم على أصولها 🥩🍚🧄:\n' +
      'المقادير كاملة:\n' +
      '1. أرز أبيض مصري بالسمن ومرقة اللحم.\n' +
      '2. عيش محمص متقطع ومتحمر في سمنة.\n' +
      '3. الصلصة والدقة: ثوم مفروم + خل أبيض + عصير طماطم وصلصة + فلفل أسود وملح + لحم.\n' +
      'تفضل كل المكونات المتوفرة عندنا:',
    replyEn:
      'Authentic Egyptian Garlic & Vinegar Fatteh 🥩🍚🧄:\n' +
      '• White rice + toasted bread + tomatoes + tomato paste + garlic + white vinegar + ghee + bouillon & black pepper.\n' +
      'In stock right now:',
    ingredientSpecs: [
      { term: 'ارز ابيض', allowedCategoryIds: ['cat-pantry'], excludeKeywords: ['بسمتي', 'كفته', 'خلطه', 'توابل'] },
      { term: 'لحم مفروم', allowedCategoryIds: ['cat-frozen'] },
      { term: 'عيش محمص', allowedCategoryIds: ['cat-bakery'] },
      { term: 'ثوم', allowedCategoryIds: ['cat-produce'], excludeKeywords: ['جبن'] },
      { term: 'خل ابيض', allowedCategoryIds: ['cat-pantry'], excludeKeywords: ['خليط', 'مخلل', 'تفاح', 'زيت'] },
      { term: 'طماطم', allowedCategoryIds: ['cat-produce'], excludeKeywords: ['شيرى'] },
      { term: 'صلصه طماطم', allowedCategoryIds: ['cat-pantry'], excludeKeywords: ['فول', 'فاصولياء'] },
      { term: 'سمن', allowedCategoryIds: ['cat-pantry'] },
      { term: 'مرقه دجاج', allowedCategoryIds: ['cat-pantry'] },
      { term: 'فلفل اسود مطحون', allowedCategoryIds: ['cat-produce', 'cat-pantry'], excludeKeywords: ['شيبسي', 'جبن'] },
    ],
  },
  {
    id: 'kabsa',
    keywords: ['كبسه', 'برياني', 'مندي', 'kabsa', 'biryani', 'mandi'],
    excludedCategoryIds: ['cat-chips', 'cat-biscuits', 'cat-care', 'cat-drinks', 'cat-bakery'],
    reply:
      'الكبسة السعودي على أصولها 🍗🍚:\n' +
      'المقادير والخطوات:\n' +
      '1. أرز بسمتي هندي طويل الحبة (مغسول ومنقوع 20 دقيقة).\n' +
      '2. فراخ أو لحم + بصل + ثوم + طماطم وصلصة طماطم.\n' +
      '3. بهارات كبسة/مندي + سمن أو زيت + مرقة دجاج + ملح.\n' +
      'كل الطلبات اللي هتحتاجها أهي:',
    replyEn:
      'Spiced Kabsa / Biryani 🍗🍚:\n' +
      '• Long-grain Basmati rice + chicken or beef + onions + garlic + tomatoes + tomato paste + Kabsa spices & ghee/oil.\n' +
      'Here are the essentials in stock:',
    ingredientSpecs: [
      { term: 'ارز بسمتي', allowedCategoryIds: ['cat-pantry'] },
      { term: 'فراخ', allowedCategoryIds: ['cat-frozen'], excludeKeywords: ['لانشون', 'شيبسي'] },
      { term: 'بهارات المندي', allowedCategoryIds: ['cat-pantry'] },
      { term: 'صلصه طماطم', allowedCategoryIds: ['cat-pantry'], excludeKeywords: ['فول', 'فاصولياء'] },
      { term: 'طماطم', allowedCategoryIds: ['cat-produce'], excludeKeywords: ['شيرى'] },
      { term: 'بصل', allowedCategoryIds: ['cat-produce'], excludeKeywords: ['اخضر'], preferredKeywords: ['احمر', 'ابيض'] },
      { term: 'ثوم', allowedCategoryIds: ['cat-produce'], excludeKeywords: ['جبن'] },
      { term: 'سمن', allowedCategoryIds: ['cat-pantry'] },
      { term: 'مرقه دجاج', allowedCategoryIds: ['cat-pantry'] },
    ],
  },
  {
    id: 'molokhia',
    keywords: ['ملوخيه', 'فراخ', 'بانيه', 'molokhia', 'chicken', 'pane'],
    excludedCategoryIds: ['cat-chips', 'cat-biscuits', 'cat-care', 'cat-drinks', 'cat-bakery'],
    reply:
      'أكلة مصرية أصيلة تفتح النفس 🍲🌿:\n' +
      '• الملوخية والطشة: ملوخية + ثوم مفروم + كزبرة جافة مطحونة + سمنة بلدي + مكعب مرقة دجاج.\n' +
      '• الأرز والفراخ: فراخ أو بانيه + أرز مصري + شعرية + زيت وسمنة.\n' +
      'تفضل كل المكونات المتوفرة:',
    replyEn:
      'Classic Egyptian Molokhia & Chicken 🍲🌿:\n' +
      '• Molokhia + garlic + ground coriander + ghee + bouillon cubes + crispy chicken/pane + Egyptian rice & vermicelli.\n' +
      'Available items:',
    ingredientSpecs: [
      { term: 'ملوخيه', allowedCategoryIds: ['cat-frozen', 'cat-produce'] },
      { term: 'ثوم', allowedCategoryIds: ['cat-produce'], excludeKeywords: ['جبن'] },
      { term: 'كزبره جافه', allowedCategoryIds: ['cat-pantry'] },
      { term: 'سمن', allowedCategoryIds: ['cat-pantry'] },
      { term: 'مرقه دجاج', allowedCategoryIds: ['cat-pantry'] },
      { term: 'بانيه', allowedCategoryIds: ['cat-frozen'] },
      { term: 'فراخ', allowedCategoryIds: ['cat-frozen'] },
      { term: 'ارز ابيض', allowedCategoryIds: ['cat-pantry'], excludeKeywords: ['كفته', 'خلطه', 'توابل', 'بسمتي', 'باللبن'] },
      { term: 'شعريه', allowedCategoryIds: ['cat-pantry'], excludeKeywords: ['اندومي', 'نودلز', 'سريعه'] },
    ],
  },
  {
    id: 'breakfast',
    keywords: ['فطار', 'افطار', 'فول', 'بيض', 'جبنه', 'سحور', 'breakfast', 'cheese', 'eggs', 'foul'],
    excludedCategoryIds: ['cat-chips', 'cat-care'],
    reply:
      'أحلى فطار أو سحور مصري أصيل يشحن يومك ⚡🧀:\n' +
      'مقاضي الفطار الكاملة:\n' +
      '• فول مدمس + طحينة + كمون + زيت.\n' +
      '• جبن متنوعة + بيض + حليب طازج + توست أو عيش + شاي.\n' +
      'اختر من المنتجات الطازجة اللي قدامك:',
    replyEn:
      'Fresh Egyptian Breakfast essentials ⚡🧀:\n' +
      '• Foul beans + tahini + cumin + oil + white cheese + fresh milk + eggs + toast/bread + tea!\n' +
      'Tap to add to your bag:',
    ingredientSpecs: [
      { term: 'فول مدمس', allowedCategoryIds: ['cat-pantry'] },
      { term: 'طحينه', allowedCategoryIds: ['cat-pantry'], excludeKeywords: ['فول'] },
      { term: 'كمون ناعم', allowedCategoryIds: ['cat-pantry'], excludeKeywords: ['جبن'] },
      { term: 'جبن ابيض', allowedCategoryIds: ['cat-dairy'], excludeKeywords: ['شيبسي', 'بيضاء'] },
      { term: 'حليب كامل الدسم', allowedCategoryIds: ['cat-dairy'], excludeKeywords: ['رايب', 'شوكولاته', 'فراوله', 'موز', 'مكثف'] },
      { term: 'بيض', allowedCategoryIds: ['cat-dairy'], excludeKeywords: ['جبن', 'جبنه', 'شوكولاته', 'بسكويت'] },
      { term: 'توست', allowedCategoryIds: ['cat-bakery'], excludeKeywords: ['ارز'] },
      { term: 'شاي', allowedCategoryIds: ['cat-drinks'] },
    ],
  },
  {
    id: 'snacks',
    keywords: ['عشاء', 'سناكس', 'تسالي', 'شيبسي', 'سهره', 'snacks', 'chips', 'party', 'movie night'],
    excludedCategoryIds: ['cat-care'],
    reply:
      'سهرة رايقة أو تسالي سريعة 🌙🍿:\n' +
      'جمعنالك حاجات سريعة ولذيذة (سناكس، أجبان، عصائر، ومقرمشات) توصل لك في دقائق:',
    replyEn:
      'Chill movie night & quick snacks 🌙🍿:\n' +
      'Chips, sodas, biscuits, cheese, and sweet treats delivered fast:',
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
    keywords: ['بيتزا', 'فطير', 'pizza'],
    excludedCategoryIds: ['cat-chips', 'cat-biscuits', 'cat-care', 'cat-drinks'],
    reply:
      'بيتزا بيتي أحلى من المطاعم 🍕:\n' +
      '🔥 فخمة: دقيق + موتزاريلا زيادة + زيتون + فلفل ألوان + طماطم وصلصة + زيت.\n' +
      '💰 على قد الإيد: اخلط نص موتزاريلا مع جبنة رومي ومعلقتين زيت في العجينة!\n' +
      'المكونات المتاحة عندنا:',
    replyEn:
      'Homemade Pizza night 🍕:\n' +
      '• Flour + mozzarella + tomato sauce + fresh tomatoes + olives + bell peppers & oil.\n' +
      'Available ingredients:',
    ingredientSpecs: [
      { term: 'دقيق', allowedCategoryIds: ['cat-pantry'], excludeKeywords: ['بخاخ'] },
      { term: 'موتزاريلا', allowedCategoryIds: ['cat-dairy'] },
      { term: 'صلصه طماطم', allowedCategoryIds: ['cat-pantry'], excludeKeywords: ['فول', 'فاصولياء'] },
      { term: 'طماطم', allowedCategoryIds: ['cat-produce'], excludeKeywords: ['شيرى'] },
      { term: 'زيتون', allowedCategoryIds: ['cat-pantry', 'cat-produce'] },
      { term: 'فلفل الوان', allowedCategoryIds: ['cat-produce'] },
      { term: 'بصل', allowedCategoryIds: ['cat-produce'], excludeKeywords: ['اخضر'] },
      { term: 'زيت عباد الشمس', allowedCategoryIds: ['cat-pantry'], excludeKeywords: ['زيتون'] },
    ],
  },
  {
    id: 'grill',
    keywords: ['كفته', 'شاورما', 'برجر', 'مشويات', 'لحمه', 'kofta', 'burger', 'shawarma', 'beef'],
    excludedCategoryIds: ['cat-chips', 'cat-biscuits', 'cat-care'],
    reply:
      'أحلى سفرة مشويات وساندوتشات بيتي 🍔🥩:\n' +
      '• لحم مفروم / كفتة / برجر / شاورما فراخ + توابل وسبع بهارات.\n' +
      '• عيش + طحينة + خل أبيض + طماطم وبصل وفلفل للسلطة والتتبيلة.\n' +
      'تفضل كل المكونات المتوفرة عندنا:',
    replyEn:
      'Homemade Grills, Shawarma & Burgers 🍔🥩:\n' +
      '• Beef / kofta / burger / chicken + buns + tahini + white vinegar + spices + tomatoes & onions.\n' +
      'Ready to add:',
    ingredientSpecs: [
      { term: 'لحم مفروم', allowedCategoryIds: ['cat-frozen'] },
      { term: 'برجر', allowedCategoryIds: ['cat-frozen'] },
      { term: 'كفته', allowedCategoryIds: ['cat-frozen'] },
      { term: 'استريبس دجاج', allowedCategoryIds: ['cat-frozen'] },
      { term: 'عيش', allowedCategoryIds: ['cat-bakery'] },
      { term: 'طحينه', allowedCategoryIds: ['cat-pantry'], excludeKeywords: ['فول'] },
      { term: 'سبع بهارات', allowedCategoryIds: ['cat-pantry'] },
      { term: 'خل ابيض', allowedCategoryIds: ['cat-pantry'], excludeKeywords: ['خليط', 'مخلل', 'تفاح', 'زيت'] },
      { term: 'طماطم', allowedCategoryIds: ['cat-produce'], excludeKeywords: ['شيرى'] },
      { term: 'بصل', allowedCategoryIds: ['cat-produce'], excludeKeywords: ['اخضر'], preferredKeywords: ['احمر', 'ابيض'] },
    ],
  },
  {
    id: 'healthy',
    keywords: ['دايت', 'صحي', 'سلطه', 'فواكه', 'خضار', 'diet', 'salad', 'healthy', 'fruit'],
    excludedCategoryIds: ['cat-chips', 'cat-biscuits', 'cat-care'],
    reply:
      'أكل صحي وخفيف يشبعك بدون سعرات زيادة 🥗🍎:\n' +
      '• خضار فريش للسلطة + فواكه طازجة + زبادي أو جبنة قريش/لايت + شوفان.\n' +
      'اختار الفريش دلوقتي:',
    replyEn:
      'Fresh & Healthy Picks 🥗🍎:\n' +
      '• Crisp salad veggies + fresh seasonal fruits + yogurt & light dairy + oats.\n' +
      'In stock right now:',
    ingredientSpecs: [
      { term: 'خيار', allowedCategoryIds: ['cat-produce'] },
      { term: 'طماطم', allowedCategoryIds: ['cat-produce'], excludeKeywords: ['شيرى'] },
      { term: 'بصل', allowedCategoryIds: ['cat-produce'] },
      { term: 'تفاح', allowedCategoryIds: ['cat-produce'] },
      { term: 'موز', allowedCategoryIds: ['cat-produce'] },
      { term: 'زبادي', allowedCategoryIds: ['cat-dairy'] },
      { term: 'شوفان', allowedCategoryIds: ['cat-pantry'] },
    ],
  },
  {
    id: 'drinks',
    keywords: ['قهوه', 'نسكافيه', 'شاي', 'كاكاو', 'مشروبات', 'عصير', 'coffee', 'tea', 'juice', 'drinks'],
    excludedCategoryIds: ['cat-care', 'cat-chips'],
    reply:
      'وقتك المفضل مع أحلى مشروبات ساخنة وباردة ☕🥤:\n' +
      'جبنالك أفضل أنواع القهوة والشاي والعصائر والحليب:',
    replyEn:
      'Hot & Cold Refreshments ☕🥤:\n' +
      'Coffee, tea, fresh juices, and milk ready to order:',
    ingredientSpecs: [
      { term: 'قهوه', allowedCategoryIds: ['cat-drinks'] },
      { term: 'نسكافيه', allowedCategoryIds: ['cat-drinks'] },
      { term: 'شاي', allowedCategoryIds: ['cat-drinks'] },
      { term: 'عصير', allowedCategoryIds: ['cat-drinks'] },
      { term: 'حليب كامل الدسم', allowedCategoryIds: ['cat-dairy'], excludeKeywords: ['رايب', 'مكثف'] },
    ],
  },
  {
    id: 'cleaning',
    keywords: ['منظفات', 'غسيل', 'صابون', 'كلور', 'تنظيف', 'برسيل', 'اريال', 'cleaning', 'detergent', 'soap'],
    excludedCategoryIds: ['cat-chips', 'cat-biscuits', 'cat-produce', 'cat-bakery'],
    reply:
      'تجهيزات النظافة والغسيل كلها هنا 🫧✨:\n' +
      'تفضل أفضل منتجات المنظفات والعناية بالبيت:',
    replyEn:
      'Home Care & Laundry Essentials 🫧✨:\n' +
      'Detergents, dishwashing liquids, disinfectants, and tissues:',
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
    keywords: ['كيك', 'حلويات', 'تورته', 'شوكولاته', 'كريب', 'بان كيك', 'cake', 'dessert', 'chocolate', 'pancake'],
    excludedCategoryIds: ['cat-chips', 'cat-care'],
    reply:
      'وقت الحلو! مكونات الحلويات والكيك اللذيذة 🍰🍫:\n' +
      '1. دقيق + سكر + بيكنج باودر + فانيليا.\n' +
      '2. حليب + زبدة أو زيت + بيض + كاكاو أو شوكولاتة.\n' +
      'تفضل الطلبات المتوفرة:',
    replyEn:
      'Sweet Dessert & Baking Time 🍰🍫:\n' +
      '• Flour + sugar + milk + butter + chocolate & eggs.\n' +
      'Add what you need:',
    ingredientSpecs: [
      { term: 'دقيق', allowedCategoryIds: ['cat-pantry'], excludeKeywords: ['بخاخ'] },
      { term: 'سكر', allowedCategoryIds: ['cat-pantry'] },
      { term: 'حليب كامل الدسم', allowedCategoryIds: ['cat-dairy'], excludeKeywords: ['رايب', 'مكثف'] },
      { term: 'زبده', allowedCategoryIds: ['cat-dairy', 'cat-pantry'] },
      { term: 'شوكولاته', allowedCategoryIds: ['cat-biscuits', 'cat-pantry'] },
      { term: 'بيض', allowedCategoryIds: ['cat-dairy'], excludeKeywords: ['جبن', 'شوكولاته', 'بسكويت'] },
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
  return /(محشي|كرنب|ورق عنب|باذنجان|كوسه|بشاميل|كشري|كشرى|كبسه|برياني|مندي|ملوخيه|طاجن|صينيه|طبخ|غدا|غداء|مكرونه|ارز|شوربه|مسقعه|باميه|فته|كفته|شاورما|فراخ|لحمه|سمك|mahshi|bechamel|koshari|kabsa|molokhia|moussaka|fatta|pasta|dinner|lunch|cook)/.test(
    norm
  );
}

export function isStoreLogisticsQuery(query: string): 'delivery' | 'cart' | 'payment' | null {
  const norm = normalizeArabic(query);
  if (/(عندي ايه في السله|السله فيها ايه|في السله|في العربه|عربيتي|my cart|my bag|in my bag|what is in my cart|cart total)/.test(norm)) {
    return 'cart';
  }
  if (/(توصيل|شحن|دليفري|مناطق|بتوصلوا|استلام|فرع|فروع|استلم|الريفيه|علم الروم|اسكندريه|الكيلو|بكام التوصيل|الشحن المجاني|delivery|shipping|zones|free delivery|pickup|branch|collect)/.test(norm)) {
    return 'delivery';
  }
  if (/(طرق الدفع|بتدفعوا|انستاباي|محفظه|كاش|فاتحين|مواعيد|متاحين|payment|instapay|cash|open now)/.test(norm)) {
    return 'payment';
  }
  return null;
}

export function isCasualChatQuery(query: string, products: Product[]): boolean {
  const norm = normalizeArabic(query);
  if (!norm) return true;
  if (matchRecipeTemplate(query) || isSavoryCookingQuery(query) || isStoreLogisticsQuery(query)) {
    return false;
  }
  if (/(توفر|توفير|وفر|رخيص|ارخص|قد الايد|ميزانيه|سعر|بكام|عروض|خصم|سله|عربه|طلب|مقاضي|اشتري|هات|جيب|عايز اعمل|اكل|فطار|عشا|غدا|شيبسي|جبنه|لبن|زيت|ارز|سكر|شاي|قهوه|منظفات|deal|discount|offer|cheap|budget|save|grocery|milk|bread|rice|oil|sugar)/.test(norm)) {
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
      score += 22;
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
      score += 10;
    }

    if (score > 0) {
      if (p.featured) score += 1;
      scored.push({ product: p, score });
    }
  }

  scored.sort((a, b) => b.score - a.score || a.product.price - b.product.price);
  return scored.slice(0, limit).map((item) => item.product);
}

function pickBestSpecProduct(spec: IngredientSpec, products: Product[], excludedCats: string[]): Product[] {
  const matches = findMatchingProducts(spec.term, products, 10, {
    allowedCategoryIds: spec.allowedCategoryIds,
    excludedCategoryIds: excludedCats,
    excludeKeywords: spec.excludeKeywords,
  });
  if (matches.length === 0) return [];

  const preferred = spec.preferredKeywords?.length
    ? matches.find((m) =>
        spec.preferredKeywords!.some((kw) => normalizeArabic(m.name).includes(normalizeArabic(kw)))
      )
    : undefined;

  const top = preferred || matches[0];
  const cheapest = [...matches].sort((a, b) => a.price - b.price)[0];
  return cheapest && cheapest.id !== top.id ? [top, cheapest] : [top];
}

export function selectCatalogContextForAI(
  query: string,
  products: Product[],
  maxItems = 85,
  categories: Category[] = []
): Array<{ id: string; name: string; category: string; categoryId: string; price: number; unit: string }> {
  const selected = new Map<string, Product>();
  const catNameMap = new Map<string, string>();
  for (const c of categories) {
    catNameMap.set(c.id, c.name);
  }

  const matchedTpl = matchRecipeTemplate(query);
  const savoryCooking = isSavoryCookingQuery(query);
  const normQuery = normalizeArabic(query);
  const wantsBudget = /(توفر|توفير|وفر|رخيص|ارخص|قد الايد|ميزانيه|عروض|خصم|budget|cheap|save|deal|discount)/.test(
    normQuery
  );
  const excludedForFiller = new Set<string>(
    matchedTpl?.excludedCategoryIds ||
      (savoryCooking ? ['cat-chips', 'cat-biscuits', 'cat-care', 'cat-drinks', 'cat-bakery'] : [])
  );

  // 1. Include targeted ingredient matches across ALL specs (top relevant + cheapest budget option)
  if (matchedTpl) {
    for (const spec of matchedTpl.ingredientSpecs) {
      const picks = pickBestSpecProduct(spec, products, matchedTpl.excludedCategoryIds);
      for (const item of picks) {
        selected.set(item.id, item);
      }
    }
  }

  // 2. Direct keyword matches from query (and individual query words for multi-item prompts like "عايز عدس وبصل وخل")
  const directMatches = findMatchingProducts(query, products, 18, {
    excludedCategoryIds: excludedForFiller.size > 0 ? Array.from(excludedForFiller) : undefined,
  });
  for (const match of directMatches) {
    selected.set(match.id, match);
  }
  const queryTokens = tokenizeQuery(query);
  if (queryTokens.length > 1) {
    for (const tok of queryTokens) {
      const tokenMatches = findMatchingProducts(tok, products, 3, {
        excludedCategoryIds: excludedForFiller.size > 0 ? Array.from(excludedForFiller) : undefined,
      });
      for (const m of tokenMatches) {
        selected.set(m.id, m);
      }
    }
  }

  // 3. Budget & Discounted Deals if user asks about deals/saving
  if (wantsBudget) {
    const dealItems = products
      .filter((p) => p.inStock && !excludedForFiller.has(p.categoryId) && ((p.oldPrice && p.oldPrice > p.price) || p.price <= 45))
      .sort((a, b) => a.price - b.price)
      .slice(0, 14);
    for (const p of dealItems) {
      selected.set(p.id, p);
    }
  }

  // 4. Fill remaining slots up to maxItems with pantry & produce essentials
  const preferredCookingCats = ['cat-produce', 'cat-pantry', 'cat-dairy', 'cat-frozen'];
  const seenCats = new Map<string, number>();

  for (const p of products) {
    if (selected.size >= maxItems) break;
    if (!p.inStock || selected.has(p.id)) continue;
    if (excludedForFiller.has(p.categoryId)) continue;
    if (savoryCooking && normalizeArabic(p.name).includes('مولتو')) continue;

    const isCookingCat = preferredCookingCats.includes(p.categoryId);
    const catLimit = savoryCooking ? (isCookingCat ? 10 : 1) : 6;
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

export function buildLocalZizoResponse(
  query: string,
  products: Product[],
  ctx: ZizoContextOptions = {}
): ZizoReplyPayload {
  const norm = normalizeArabic(query);
  const lang: AppLang = ctx.lang || (/[a-zA-Z]{3,}/.test(query) && !/[\u0600-\u06FF]/.test(query) ? 'en' : 'ar');
  const currency = ctx.currency || (lang === 'en' ? 'EGP' : 'ج.م');
  const autoAddIntent = /(اضف|أضف|حطهم|ضيفهم|اشتريهم|اطلبهم|add all|add them).*(سله|عربه|كارت|bag|cart)/.test(norm);

  // 1. Store logistics queries (cart, delivery zones, payment/hours)
  const logistics = isStoreLogisticsQuery(query);
  if (logistics === 'cart') {
    const cart = ctx.cart || [];
    if (cart.length === 0) {
      return {
        reply:
          lang === 'en'
            ? 'Your bag is empty right now! Tell me what dish or groceries you need and I will fill it for you with the best prices. 🛒'
            : 'السلة فاضية حالياً يا غالي! قولي ناوي تطبخ إيه أو محتاج مقاضي إيه وهظبطهالك بأحلى الأسعار فوراً. 🛒',
        suggestedProductIds: [],
        autoAdd: false,
      };
    }
    const subtotal = cart.reduce((s, item) => s + item.price * item.quantity, 0);
    const threshold = ctx.freeDeliveryThreshold || 0;
    const remaining = threshold > 0 ? Math.max(0, threshold - subtotal) : 0;
    const summaryLines = cart.slice(0, 6).map((i) => `• ${i.name} ×${i.quantity} (${i.price * i.quantity} ${currency})`).join('\n');
    const freeNote =
      threshold > 0
        ? remaining > 0
          ? lang === 'en'
            ? `\n🚚 Add ${remaining} ${currency} more to unlock FREE delivery!`
            : `\n🚚 باقي ${remaining} ${currency} بس وتاخد شحن مجاني بالكامل!`
          : lang === 'en'
            ? '\n🎉 Congrats! You unlocked FREE delivery!'
            : '\n🎉 مبروك! طلبك وصل للشحن المجاني!'
        : '';
    return {
      reply:
        lang === 'en'
          ? `Here is what is in your bag right now (${cart.reduce((s, i) => s + i.quantity, 0)} items — Subtotal: ${subtotal} ${currency}):\n${summaryLines}${freeNote}`
          : `دي الحاجات اللي في السلة دلوقتي (الإجمالي الفرعي: ${subtotal} ${currency}):\n${summaryLines}${freeNote}`,
      suggestedProductIds: [],
      autoAdd: false,
    };
  }

  if (logistics === 'delivery') {
    const zones = ctx.deliveryZones || [];
    const pickups = ctx.pickupLocations || [];
    const threshold = ctx.freeDeliveryThreshold || 0;
    const zonesText = zones
      .map((z) => `• ${lang === 'en' ? z.nameEn || z.name : z.name}: ${z.fee} ${currency} (${lang === 'en' ? z.etaEn || z.eta : z.eta})`)
      .join('\n');
    const pickupText = pickups
      .map((p) => `• ${lang === 'en' ? p.nameEn || p.name : p.name} — ${lang === 'en' ? p.addressEn || p.address : p.address} (${lang === 'en' ? p.hoursEn || p.hours : p.hours})`)
      .join('\n');
    const freeTxt =
      threshold > 0
        ? lang === 'en'
          ? `\n✨ FREE delivery on orders of ${threshold} ${currency} or more!`
          : `\n✨ والشحن مجاني تماماً لأي طلب بـ ${threshold} ${currency} أو أكتر!`
        : '';
    const pickupBlock =
      pickupText
        ? lang === 'en'
          ? `\n\n🏬 Free Store Pickup Locations (0 ${currency}):\n${pickupText}`
          : `\n\n🏬 أماكن الاستلام من الفرع (مجاناً بدون رسوم):\n${pickupText}`
        : '';
    return {
      reply:
        lang === 'en'
          ? `Our delivery zones & fees 🚚:\n${zonesText || 'No delivery zones currently listed.'}${freeTxt}${pickupBlock}`
          : `مناطق التوصيل والرسوم عندنا 🚚:\n${zonesText || 'لا توجد مناطق توصيل مضافة حالياً.'}${freeTxt}${pickupBlock}`,
      suggestedProductIds: [],
      autoAdd: false,
    };
  }

  if (logistics === 'payment') {
    const openMsg =
      ctx.isStoreOpen === false
        ? lang === 'en'
          ? 'Store is currently paused for new orders.'
          : 'المتجر مغلق مؤقتاً حالياً لاستقبال الطلبات.'
        : lang === 'en'
          ? 'Store is OPEN now and delivering fast!'
          : 'المتجر مفتوح الآن وجاهز لتجهيز طلبك فوراً!';
    return {
      reply:
        lang === 'en'
          ? `${openMsg}\n💳 Payment methods: Cash on delivery, InstaPay, or Mobile Wallet — and confirmation is super fast via WhatsApp!`
          : `${openMsg}\n💳 طرق الدفع المتاحة: كاش عند الاستلام، إنستاباي، أو محفظة إلكترونية — والتأكيد فوري على واتساب!`,
      suggestedProductIds: [],
      autoAdd: false,
    };
  }

  // 2. Friendly Egyptian/English conversational banter
  if (/(امك|والدتك|ماما|اهلك|اسرتك|اخبارك|عامل ايه|ازيك|عامله ايه|how are you|whats up|sup)/.test(norm) && !isSavoryCookingQuery(query)) {
    return {
      reply:
        lang === 'en'
          ? "Doing awesome, thanks for asking! 😄 I'm Zizo — ready to chat, help you save money, or prep your whole recipe list. What are we cooking today?"
          : 'الحمد لله بخير يا غالي وتسلم على سؤالك! 😄\nأنا زيزو، دايماً جاهز أدردش معاك أو أظبطلك مقاضي البيت بأحسن سعر — تحب نعمل أكلة جامدة النهاردة ولا نوفر ونمشيها على قد الإيد؟',
      suggestedProductIds: [],
      autoAdd: false,
    };
  }

  if (
    /^(اهلا|سلام|السلام عليكم|هاي|هلو|صباح الخير|مساء الخير|مرحبا|hi|hello|hey|good morning|good evening)/.test(norm) &&
    norm.length < 32
  ) {
    return {
      reply:
        lang === 'en'
          ? "Hey there! Welcome to the store 😊\nTell me what you're cooking today or ask for budget-friendly grocery swaps and I'll pick the best items for you!"
          : 'يا أهلاً بيك يا باشا! منور الدنيا كلها 😊\nاحكيلي ناوي تطبخ إيه النهاردة، أو لو عايز توفر في الميزانية قولي معاك كام أو عايز أكلة على قد الإيد وهظبطلك كل حاجة!',
      suggestedProductIds: [],
      autoAdd: false,
    };
  }

  if (/(شكرا|تسلم|حبيبي|ممتاز|جامد|عاش|thanks|thank you|awesome|great)/.test(norm) && norm.length < 30) {
    return {
      reply:
        lang === 'en'
          ? 'Anytime! 🙌 Let me know whenever you need recipe ideas or budget-saving tips.'
          : 'حبيبي تحت أمرك في أي وقت! 🙌 لو احتجت أي وصفة أو بدائل موفرة قول لي فوراً.',
      suggestedProductIds: [],
      autoAdd: false,
    };
  }

  // 3. Recipe / scenario template match — collect ALL complete matched ingredients (up to 15)
  const tpl = matchRecipeTemplate(query);
  if (tpl) {
    const picked: Product[] = [];
    const seenIds = new Set<string>();

    for (const spec of tpl.ingredientSpecs) {
      const picks = pickBestSpecProduct(spec, products, tpl.excludedCategoryIds);
      const chosen = picks[0];
      if (chosen && !seenIds.has(chosen.id)) {
        seenIds.add(chosen.id);
        picked.push(chosen);
      }
      if (picked.length >= 15) break;
    }

    return {
      reply: lang === 'en' ? tpl.replyEn : tpl.reply,
      suggestedProductIds: picked.map((p) => p.id),
      autoAdd: autoAddIntent,
    };
  }

  // 4. Budget / deals general request
  if (/(توفر|توفير|وفر|قد الايد|رخيص|ارخص|ميزانيه|عروض|خصم|deal|deals|discount|budget|cheap|save|offer)/.test(norm)) {
    const budgetOffers = products
      .filter((p) => p.inStock && ((p.oldPrice && p.oldPrice > p.price) || p.price <= 45))
      .sort((a, b) => {
        const aDisc = a.oldPrice && a.oldPrice > a.price ? 1 : 0;
        const bDisc = b.oldPrice && b.oldPrice > b.price ? 1 : 0;
        if (aDisc !== bDisc) return bDisc - aDisc;
        return a.price - b.price;
      })
      .slice(0, 8);
    return {
      reply:
        lang === 'en'
          ? 'Smart saving is my specialty! 💰✨\nSwap imported cheeses for eggs or budget packs, and check out our best active deals & value essentials below:'
          : 'أكيد! التوفير لعبتي 💰✨\nلو عايز توفر في مصاريف الأكل:\n• بدّل الجبن المستوردة والموتزاريلا في الصواني ببيضة أو رشة بقسماط للوش.\n• اختار الأحجام الاقتصادية والسلع اللي عليها خصم دلوقتي.\nودي أقوى العروض والأساسيات الموفرة المتاحة حالياً:',
      suggestedProductIds: budgetOffers.map((p) => p.id),
      autoAdd: false,
    };
  }

  // 5. Direct product search across all items (including multi-item shopping lists)
  const excludedForDirect = isSavoryCookingQuery(query)
    ? ['cat-chips', 'cat-biscuits', 'cat-care', 'cat-bakery']
    : undefined;
  const directMatches = findMatchingProducts(query, products, 8, {
    excludedCategoryIds: excludedForDirect,
  });

  // Also check individual tokens when user lists multiple products ("عايز عدس وبصل وخل")
  const tokens = tokenizeQuery(query);
  const combined: Product[] = [...directMatches];
  const seen = new Set(combined.map((p) => p.id));
  if (tokens.length > 1) {
    for (const tok of tokens) {
      const hit = findMatchingProducts(tok, products, 2, { excludedCategoryIds: excludedForDirect });
      for (const h of hit) {
        if (!seen.has(h.id)) {
          seen.add(h.id);
          combined.push(h);
        }
      }
      if (combined.length >= 12) break;
    }
  }

  if (combined.length > 0) {
    return {
      reply:
        lang === 'en'
          ? `Found ${combined.length} matches for "${query.trim()}" in our store 👇:`
          : `أمرك يا غالي! لقيتلك أفضل ${combined.length} منتجات مطابقة لـ "${query.trim()}" في السوبر ماركت 👇:`,
      suggestedProductIds: combined.slice(0, 12).map((p) => p.id),
      autoAdd: autoAddIntent,
    };
  }

  return {
    reply:
      lang === 'en'
        ? `Got it regarding "${query.trim()}"! 😊\nI can build your complete recipe list (Koshari, Mahshi, Bechamel, Moussaka, Fatta), check your bag/free-delivery progress, or find any grocery item. What would you like?`
        : `فهمتك يا غالي بخصوص "${query.trim()}"! 😊\nأقدر أجهزلك مقادير أي أكلة كاملة بكل مكوناتها (كشري، محشي، مكرونة بشاميل، مسقعة، فتة، ملوخية)، أحسبلك التوصيل والسلة، أو أرشحلك أقوى العروض. تحب نبدأ بإيه؟`,
    suggestedProductIds: [],
    autoAdd: false,
  };
}
