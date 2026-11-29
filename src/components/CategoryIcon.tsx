import {
  Apple,
  Cookie,
  Croissant,
  CupSoda,
  Flame,
  LayoutGrid,
  Milk,
  Package,
  ShoppingBasket,
  Snowflake,
  Sparkles,
  UtensilsCrossed,
  Wheat,
} from 'lucide-react';

interface CategoryIconProps {
  categoryId: string;
  name?: string;
  nameEn?: string;
  className?: string;
  style?: React.CSSProperties;
}

export function CategoryIcon({
  categoryId,
  name = '',
  nameEn = '',
  className = 'w-4 h-4',
  style,
}: CategoryIconProps) {
  const key = `${categoryId} ${name} ${nameEn}`.toLowerCase();

  if (categoryId === 'all') {
    return <LayoutGrid className={className} style={style} />;
  }
  if (key.includes('chip') || key.includes('crisp') || key.includes('شيبس') || key.includes('مقرمش')) {
    return <Flame className={className} style={style} />;
  }
  if (key.includes('biscuit') || key.includes('snack') || key.includes('بسكوت') || key.includes('شوكول') || key.includes('كيك') || key.includes('candy') || key.includes('choco')) {
    return <Cookie className={className} style={style} />;
  }
  if (key.includes('dairy') || key.includes('cheese') || key.includes('butter') || key.includes('ألبان') || key.includes('جبن') || key.includes('زبد') || key.includes('milk')) {
    return <Milk className={className} style={style} />;
  }
  if (key.includes('produce') || key.includes('خضار') || key.includes('فاكه') || key.includes('fruit') || key.includes('veg')) {
    return <Apple className={className} style={style} />;
  }
  if (key.includes('bakery') || key.includes('مخبوز') || key.includes('عيش') || key.includes('خبز') || key.includes('bread')) {
    return <Croissant className={className} style={style} />;
  }
  if (key.includes('frozen') || key.includes('deli') || key.includes('مجمد') || key.includes('لحوم')) {
    return <Snowflake className={className} style={style} />;
  }
  if (key.includes('pantry') || key.includes('أساسيات') || key.includes('بيت') || key.includes('مطبخ')) {
    return <ShoppingBasket className={className} style={style} />;
  }
  if (key.includes('pasta') || key.includes('sauce') || key.includes('oil') || key.includes('مكرون') || key.includes('صلص') || key.includes('زيت')) {
    return <UtensilsCrossed className={className} style={style} />;
  }
  if (key.includes('rice') || key.includes('grain') || key.includes('أرز') || key.includes('رز') || key.includes('بقول') || key.includes('حبوب')) {
    return <Wheat className={className} style={style} />;
  }
  if (key.includes('drink') || key.includes('coffee') || key.includes('tea') || key.includes('مشروب') || key.includes('قهو') || key.includes('شاي') || key.includes('عصير') || key.includes('مياه') || key.includes('soda')) {
    return <CupSoda className={className} style={style} />;
  }
  if (key.includes('care') || key.includes('clean') || key.includes('منظف') || key.includes('عناي')) {
    return <Sparkles className={className} style={style} />;
  }
  return <Package className={className} style={style} />;
}
