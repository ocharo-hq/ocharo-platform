import type { UiMessageTable } from './UiMessages';
/** Maps the loading, empty and unavailable phrases to Uzbek and Russian. */
export const catalogueResultUiMessages: UiMessageTable = {
  'Pieces by size': { uz: 'O‘lchamlar bo‘yicha donalar', ru: 'Количество по размерам' },
  'Only availability is public; exact quantities stay private.': {
    uz: 'Faqat mavjudligi ochiq; aniq sonlar ichki ma’lumot bo‘lib qoladi.',
    ru: 'Публично показывается только наличие; точное количество остаётся закрытым.',
  },
  'No pages yet. Add a page to start designing.': {
    uz: 'Hali varaq yo‘q. Dizayn uchun varaq qo‘shing.',
    ru: 'Страниц пока нет. Добавьте страницу для начала работы.',
  },
  Refresh: { uz: 'Yangilash', ru: 'Обновить' },
  'No products found.': { uz: 'Mahsulotlar topilmadi.', ru: 'Товары не найдены.' },
  'Loading collections': { uz: 'To‘plamlar yuklanmoqda', ru: 'Загрузка коллекций' },
  'Loading stock': { uz: 'Qoldiq yuklanmoqda', ru: 'Загрузка остатков' },
  'Loading prices': { uz: 'Narxlar yuklanmoqda', ru: 'Загрузка цен' },
};
