import type { AppLang, Order, PaymentMethod } from '../types/store';

export const BUILTIN_PRODUCT_IMAGES = [
  {
    label: 'شيبسي كباب 10 جنيه',
    url: 'https://www.shamel-store.net/storage/app/public/product/thumbnail/2026-03-26-69c5323e71ae8.webp',
  },
  {
    label: 'شيبسي شطة وليمون 10 جنيه',
    url: 'https://www.shamel-store.net/storage/app/public/product/thumbnail/2026-03-26-69c52e8b47759.webp',
  },
  {
    label: 'تايجر شطة وليمون 10 جنيه',
    url: 'https://www.shamel-store.net/storage/app/public/product/thumbnail/2026-03-26-69c5351faba07.webp',
  },
  {
    label: 'دوريتوس بالجبنة 10 جنيه',
    url: 'https://www.shamel-store.net/storage/app/public/product/thumbnail/2025-10-26-68fe0580f3c8f.webp',
  },
  {
    label: 'شيبسي طماطم 10 جنيه',
    url: 'https://www.shamel-store.net/storage/app/public/product/thumbnail/2026-03-26-69c53033eb920.webp',
  },
  {
    label: 'لبن المراعي كامل الدسم 1 لتر',
    url: 'https://alkhan-mart.com/images/thumbs/0003703_-1-_450.jpeg',
  },
  {
    label: 'طماطم بلدي 1 كجم',
    url: 'https://alkhan-mart.com/images/thumbs/0000581_-1-_450.jpeg',
  },
  {
    label: 'زيت كريستال عباد الشمس',
    url: 'https://raftayep.com/wp-content/uploads/2026/08/crystal-sunflower-oil-700ml.png',
  },
  {
    label: 'شاي العروسة',
    url: 'https://alkhan-mart.com/images/thumbs/0006024_-_450.jpeg',
  },
];

const PAYMENT_LABELS_AR: Record<PaymentMethod, string> = {
  cash: 'كاش عند الاستلام',
  instapay: 'تحويل إنستاباي (InstaPay)',
  wallet: 'محفظة إلكترونية',
};

const PAYMENT_LABELS_EN: Record<PaymentMethod, string> = {
  cash: 'Cash on Delivery',
  instapay: 'InstaPay Transfer',
  wallet: 'Mobile Wallet',
};

export function getPaymentLabel(method: PaymentMethod, lang: AppLang = 'ar'): string {
  return lang === 'en'
    ? PAYMENT_LABELS_EN[method] || 'Cash on Delivery'
    : PAYMENT_LABELS_AR[method] || 'كاش عند الاستلام';
}

export function buildOrderWhatsAppText(
  order: Order,
  storeName: string,
  currency: string,
  lang: AppLang = 'ar'
): string {
  const isPickup = order.fulfillmentType === 'pickup';
  if (lang === 'en') {
    const lines = [
      `New Order from *${storeName}*`,
      `Order #: ${order.orderNumber}`,
      `----------------`,
      `Customer: ${order.customerName}`,
      `Phone: ${order.customerPhone}`,
      `Method: ${isPickup ? 'Store Pickup (Free)' : 'Home Delivery'}`,
      isPickup ? `Pickup Branch: ${order.pickupLocationName || order.zoneName}` : `Zone: ${order.zoneName}`,
      `${isPickup ? 'Branch Address' : 'Address'}: ${order.address}`,
      `Payment: ${getPaymentLabel(order.paymentMethod, 'en')}`,
      order.notes ? `Notes: ${order.notes}` : '',
      `----------------`,
      `Items:`,
      ...order.items.map(
        (item, idx) =>
          `${idx + 1}. ${item.name} (${item.unit}) x ${item.quantity} = ${item.price * item.quantity} ${currency}`
      ),
      `----------------`,
      `Subtotal: ${order.subtotal} ${currency}`,
      isPickup
        ? `Pickup Fee: Free`
        : `Delivery: ${order.deliveryFee === 0 ? 'Free' : `${order.deliveryFee} ${currency}`}`,
      order.discount > 0 ? `Discount (${order.promoCode || ''}): -${order.discount} ${currency}` : '',
      `*Total: ${order.total} ${currency}*`,
    ].filter(Boolean);
    return lines.join('\n');
  }

  const lines = [
    `طلب جديد من *${storeName}*`,
    `رقم الطلب: #${order.orderNumber}`,
    `----------------`,
    `الاسم: ${order.customerName}`,
    `الموبايل: ${order.customerPhone}`,
    `طريقة الاستلام: ${isPickup ? 'استلام من المكان / الفرع (مجاني)' : 'توصيل للعنوان'}`,
    isPickup ? `مكان الاستلام: ${order.pickupLocationName || order.zoneName}` : `المنطقة: ${order.zoneName}`,
    `${isPickup ? 'عنوان المكان' : 'العنوان'}: ${order.address}`,
    `طريقة الدفع: ${getPaymentLabel(order.paymentMethod, 'ar')}`,
    order.notes ? `ملاحظات: ${order.notes}` : '',
    `----------------`,
    `المنتجات:`,
    ...order.items.map(
      (item, idx) =>
        `${idx + 1}. ${item.name} (${item.unit}) × ${item.quantity} = ${item.price * item.quantity} ${currency}`
    ),
    `----------------`,
    `المجموع الفرعي: ${order.subtotal} ${currency}`,
    isPickup
      ? `رسوم الاستلام: مجاني`
      : `التوصيل: ${order.deliveryFee === 0 ? 'مجاني' : `${order.deliveryFee} ${currency}`}`,
    order.discount > 0 ? `الخصم (${order.promoCode || ''}): -${order.discount} ${currency}` : '',
    `*الإجمالي النهائي: ${order.total} ${currency}*`,
  ].filter(Boolean);

  return lines.join('\n');
}

export function buildWhatsAppUrl(phoneNumber: string, text: string): string {
  const digits = (phoneNumber || '').replace(/[^\d]/g, '');
  if (!digits) return '#';
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
}
