import type { UiMessageTable } from './UiMessages';

/** Maps the shared controls' phrases to Uzbek and Russian. */
export const catalogueInterfaceUiMessages: UiMessageTable = {
  Increase: { uz: 'Oshirish', ru: 'Увеличить' },
  Decrease: { uz: 'Kamaytirish', ru: 'Уменьшить' },
  'Copy field': { uz: 'Matn maydoni', ru: 'Поле текста' },
  'Clear search': { uz: 'Qidiruvni tozalash', ru: 'Очистить поиск' },
  'Color picker': { uz: 'Rang tanlash', ru: 'Выбор цвета' },
  'Hex color': { uz: 'Hex rang', ru: 'Цвет в HEX' },
  Hue: { uz: 'Rang tusi', ru: 'Оттенок' },
  Saturation: { uz: 'To‘yinganlik', ru: 'Насыщенность' },
  Brightness: { uz: 'Yorqinlik', ru: 'Яркость' },
  'Check the form fields and try again.': {
    uz: 'Forma maydonlarini tekshiring va qayta urinib ko‘ring.',
    ru: 'Проверьте поля формы и повторите попытку.',
  },
  'You do not have permission to perform this action.': {
    uz: 'Bu amalni bajarish uchun ruxsatingiz yo‘q.',
    ru: 'У вас нет разрешения на это действие.',
  },
  'The requested item is unavailable. Refresh and try again.': {
    uz: 'So‘ralgan yozuv mavjud emas. Yangilang va qayta urinib ko‘ring.',
    ru: 'Запрошенная запись недоступна. Обновите и повторите попытку.',
  },
  'This item changed elsewhere. Reload before saving.': {
    uz: 'Bu yozuv boshqa joyda o‘zgartirilgan. Saqlashdan oldin qayta yuklang.',
    ru: 'Эта запись изменена в другом месте. Перезагрузите перед сохранением.',
  },
  'Too many requests. Wait a moment and try again.': {
    uz: 'So‘rovlar juda ko‘p. Biroz kuting va qayta urinib ko‘ring.',
    ru: 'Слишком много запросов. Подождите немного и повторите попытку.',
  },
  'Content unavailable': { uz: 'Kontent mavjud emas', ru: 'Содержимое недоступно' },
  'Your last saved content is retained. Try refreshing again.': {
    uz: 'Oxirgi saqlangan kontent saqlandi. Qayta yangilab ko‘ring.',
    ru: 'Последнее сохранённое содержимое сохранено. Попробуйте обновить ещё раз.',
  },
  'Search…': { uz: 'Qidirish…', ru: 'Поиск…' },
  'No results': { uz: 'Natija yo‘q', ru: 'Нет результатов' },
  'The operation could not be completed.': {
    uz: 'Amalni bajarib bo‘lmadi.',
    ru: 'Не удалось выполнить операцию.',
  },
  'The operation timed out.': {
    uz: 'Amal uchun ajratilgan vaqt tugadi.',
    ru: 'Время выполнения операции истекло.',
  },
  'The operation was cancelled.': {
    uz: 'Amal bekor qilindi.',
    ru: 'Операция отменена.',
  },
};
