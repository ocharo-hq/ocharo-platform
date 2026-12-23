import type { UiMessageTable } from './UiMessages';

/** Sourcing: suppliers, contact routes, people and shared media. */
export const sourcingUiMessages: UiMessageTable = {
  Sourcing: { uz: 'Ta’minot', ru: 'Снабжение' },
  'Supplier sourcing': { uz: 'Ta’minotchilarni izlash', ru: 'Поиск поставщиков' },
  'Record material suppliers, the routes that reach them, and the photos and files they shared. Desk records outreach; it never sends messages.':
    {
      uz: 'Material ta’minotchilarini, ular bilan bog‘lanish yo‘llarini hamda ular yuborgan rasm va fayllarni qayd eting. Desk muloqotni faqat qayd etadi; hech qachon xabar yubormaydi.',
      ru: 'Записывайте поставщиков материалов, способы связи с ними и присланные ими фото и файлы. Desk только фиксирует переписку и никогда не отправляет сообщения.',
    },
  'Refresh suppliers': { uz: 'Ta’minotchilarni yangilash', ru: 'Обновить поставщиков' },
  'Refresh media': { uz: 'Mediani yangilash', ru: 'Обновить медиа' },
  Suppliers: { uz: 'Ta’minotchilar', ru: 'Поставщики' },
  'All suppliers': { uz: 'Barcha ta’minotchilar', ru: 'Все поставщики' },
  Inbox: { uz: 'Kiruvchilar', ru: 'Входящие' },
  'Drop photos, PDFs and videos here first, then sort them to suppliers. Nothing here is linked to a supplier yet.': {
    uz: 'Avval rasm, PDF va videolarni shu yerga tashlang, so‘ng ularni ta’minotchilarga ajrating. Bu yerdagi fayllar hali hech bir ta’minotchiga bog‘lanmagan.',
    ru: 'Сначала загрузите сюда фото, PDF и видео, затем распределите их по поставщикам. Файлы здесь ещё не привязаны к поставщику.',
  },
  'Choose a supplier to see its contacts and media, or open the inbox to sort new files.': {
    uz: 'Kontaktlar va mediani ko‘rish uchun ta’minotchini tanlang yoki yangi fayllarni saralash uchun kiruvchilarni oching.',
    ru: 'Выберите поставщика, чтобы увидеть его контакты и медиа, или откройте входящие, чтобы разобрать новые файлы.',
  },

  // Supplier list
  'Add supplier': { uz: 'Ta’minotchi qo‘shish', ru: 'Добавить поставщика' },
  'New supplier': { uz: 'Yangi ta’minotchi', ru: 'Новый поставщик' },
  'Create supplier': { uz: 'Ta’minotchini yaratish', ru: 'Создать поставщика' },
  'Search suppliers': { uz: 'Ta’minotchilarni qidirish', ru: 'Поиск поставщиков' },
  'Type to search': { uz: 'Qidirish uchun yozing', ru: 'Введите для поиска' },
  Stage: { uz: 'Bosqich', ru: 'Этап' },
  'All stages': { uz: 'Barcha bosqichlar', ru: 'Все этапы' },
  'Unsorted media': { uz: 'Saralanmagan media', ru: 'Неразобранные медиа' },
  '{count} unsorted files': { uz: '{count} ta saralanmagan fayl', ru: 'Неразобранных файлов: {count}' },
  'Loading suppliers…': { uz: 'Ta’minotchilar yuklanmoqda…', ru: 'Загрузка поставщиков…' },
  'Suppliers unavailable. Try refreshing.': {
    uz: 'Ta’minotchilar mavjud emas. Yangilab ko‘ring.',
    ru: 'Поставщики недоступны. Попробуйте обновить.',
  },
  '{count} media': { uz: '{count} ta media', ru: 'Медиа: {count}' },
  'No suppliers match this search.': {
    uz: 'Qidiruvga mos ta’minotchi topilmadi.',
    ru: 'По этому запросу поставщики не найдены.',
  },
  'No suppliers yet.': { uz: 'Hozircha ta’minotchilar yo‘q.', ru: 'Поставщиков пока нет.' },
  'Showing the first 200 suppliers. Search to narrow the list.': {
    uz: 'Dastlabki 200 ta ta’minotchi ko‘rsatilmoqda. Ro‘yxatni toraytirish uchun qidiring.',
    ru: 'Показаны первые 200 поставщиков. Уточните поиск, чтобы сузить список.',
  },

  // Stages, channels, file origins
  Lead: { uz: 'Potensial', ru: 'Лид' },
  Contacted: { uz: 'Bog‘lanildi', ru: 'Связались' },
  Replied: { uz: 'Javob berdi', ru: 'Ответил' },
  Quoted: { uz: 'Narx berdi', ru: 'Прислал цену' },
  Qualified: { uz: 'Mos deb topildi', ru: 'Подходит' },
  Dropped: { uz: 'Voz kechildi', ru: 'Отклонён' },
  WhatsApp: { uz: 'WhatsApp', ru: 'WhatsApp' },
  'Contact form': { uz: 'Aloqa shakli', ru: 'Форма обратной связи' },
  Website: { uz: 'Veb-sayt', ru: 'Сайт' },
  Instagram: { uz: 'Instagram', ru: 'Instagram' },
  Facebook: { uz: 'Facebook', ru: 'Facebook' },
  Telegram: { uz: 'Telegram', ru: 'Telegram' },
  Marketplace: { uz: 'Marketpleys', ru: 'Маркетплейс' },
  Other: { uz: 'Boshqa', ru: 'Другое' },
  'Original file': { uz: 'Asl fayl', ru: 'Исходный файл' },
  Screenshot: { uz: 'Skrinshot', ru: 'Скриншот' },
  'Derived copy': { uz: 'Hosila nusxa', ru: 'Производная копия' },

  // Supplier details
  'Supplier name': { uz: 'Ta’minotchi nomi', ru: 'Название поставщика' },
  'Country code': { uz: 'Mamlakat kodi', ru: 'Код страны' },
  'e.g. IN': { uz: 'masalan, IN', ru: 'например, IN' },
  City: { uz: 'Shahar', ru: 'Город' },
  Notes: { uz: 'Izohlar', ru: 'Заметки' },
  'Loading supplier…': { uz: 'Ta’minotchi yuklanmoqda…', ru: 'Загрузка поставщика…' },
  'Supplier unavailable': { uz: 'Ta’minotchi mavjud emas', ru: 'Поставщик недоступен' },
  'Edit details': { uz: 'Ma’lumotlarni tahrirlash', ru: 'Изменить сведения' },
  'Save supplier': { uz: 'Ta’minotchini saqlash', ru: 'Сохранить поставщика' },
  Recorded: { uz: 'Qayd etilgan', ru: 'Записано' },
  'People: {people} · Contact routes: {routes}': {
    uz: 'Shaxslar: {people} · Aloqa yo‘llari: {routes}',
    ru: 'Контактные лица: {people} · Способы связи: {routes}',
  },
  'Shared media': { uz: 'Yuborilgan media', ru: 'Присланные медиа' },
  'This record changed. Reload the latest version before trying again.': {
    uz: 'Bu yozuv o‘zgargan. Qayta urinishdan oldin so‘nggi versiyani yuklang.',
    ru: 'Эта запись изменилась. Загрузите последнюю версию, прежде чем повторить попытку.',
  },
  'Reload latest': { uz: 'So‘nggi versiyani yuklash', ru: 'Загрузить последнюю версию' },
  'Discard my edits and reload': {
    uz: 'O‘zgarishlarimni bekor qilib, qayta yuklash',
    ru: 'Отменить мои правки и перезагрузить',
  },

  // Contact routes
  Contacts: { uz: 'Kontaktlar', ru: 'Контакты' },
  Channel: { uz: 'Kanal', ru: 'Канал' },
  Destination: { uz: 'Manzil yoki raqam', ru: 'Адрес или номер' },
  'Number, address or link': { uz: 'Raqam, manzil yoki havola', ru: 'Номер, адрес или ссылка' },
  Label: { uz: 'Belgi', ru: 'Метка' },
  'e.g. Sales desk': { uz: 'masalan, Sotuv bo‘limi', ru: 'например, отдел продаж' },
  Person: { uz: 'Shaxs', ru: 'Контактное лицо' },
  'No person': { uz: 'Shaxs ko‘rsatilmagan', ru: 'Без контактного лица' },
  'Where this contact was found': { uz: 'Kontakt qayerdan topilgan', ru: 'Где найден контакт' },
  Verified: { uz: 'Tasdiqlangan', ru: 'Проверен' },
  'Not verified': { uz: 'Tasdiqlanmagan', ru: 'Не проверен' },
  Primary: { uz: 'Asosiy', ru: 'Основной' },
  'Primary route': { uz: 'Asosiy aloqa yo‘li', ru: 'Основной способ связи' },
  'Add route': { uz: 'Aloqa yo‘lini qo‘shish', ru: 'Добавить способ связи' },
  'Save route': { uz: 'Aloqa yo‘lini saqlash', ru: 'Сохранить способ связи' },
  'No contact routes recorded yet.': {
    uz: 'Hali aloqa yo‘llari qayd etilmagan.',
    ru: 'Способы связи пока не записаны.',
  },
  'Links open your own apps. Desk never sends messages to suppliers.': {
    uz: 'Havolalar o‘z ilovalaringizni ochadi. Desk ta’minotchilarga hech qachon xabar yubormaydi.',
    ru: 'Ссылки открывают ваши собственные приложения. Desk никогда не отправляет сообщения поставщикам.',
  },
  'Delete this contact route? This cannot be undone.': {
    uz: 'Bu aloqa yo‘li o‘chirilsinmi? Buni qaytarib bo‘lmaydi.',
    ru: 'Удалить этот способ связи? Отменить это нельзя.',
  },

  // People
  People: { uz: 'Shaxslar', ru: 'Контактные лица' },
  'Person name': { uz: 'Ism', ru: 'Имя' },
  'e.g. Export manager': { uz: 'masalan, eksport menejeri', ru: 'например, менеджер по экспорту' },
  'Add person': { uz: 'Shaxs qo‘shish', ru: 'Добавить контактное лицо' },
  'Save person': { uz: 'Shaxsni saqlash', ru: 'Сохранить контактное лицо' },
  '{count} linked routes': { uz: '{count} ta bog‘langan aloqa yo‘li', ru: 'Связанных способов связи: {count}' },
  'No people recorded yet.': { uz: 'Hali hech kim qayd etilmagan.', ru: 'Контактные лица пока не записаны.' },
  'Delete this person? Their contact routes are kept and will no longer name anyone.': {
    uz: 'Bu shaxs o‘chirilsinmi? Uning aloqa yo‘llari saqlanib qoladi, lekin endi hech kimga bog‘lanmaydi.',
    ru: 'Удалить это контактное лицо? Его способы связи сохранятся, но больше не будут привязаны к человеку.',
  },

  // Gallery and selection
  '{count} files shown': { uz: '{count} ta fayl ko‘rsatilmoqda', ru: 'Показано файлов: {count}' },
  'Select files': { uz: 'Fayllarni tanlash', ru: 'Выбрать файлы' },
  'Selected files': { uz: 'Tanlangan fayllar', ru: 'Выбранные файлы' },
  '{count} selected': { uz: '{count} ta tanlandi', ru: 'Выбрано: {count}' },
  'Select all shown': { uz: 'Ko‘rsatilganlarning barchasini tanlash', ru: 'Выбрать все показанные' },
  'Destination supplier': { uz: 'Qabul qiluvchi ta’minotchi', ru: 'Поставщик назначения' },
  'Move to supplier…': { uz: 'Ta’minotchiga ko‘chirish…', ru: 'Переместить к поставщику…' },
  'Assign to supplier…': { uz: 'Ta’minotchiga biriktirish…', ru: 'Назначить поставщику…' },
  Move: { uz: 'Ko‘chirish', ru: 'Переместить' },
  Assign: { uz: 'Biriktirish', ru: 'Назначить' },
  'Return to inbox': { uz: 'Kiruvchilarga qaytarish', ru: 'Вернуть во входящие' },
  '{count} files moved to {name}.': {
    uz: '{count} ta fayl {name} ga ko‘chirildi.',
    ru: 'Файлы ({count}) перемещены к поставщику {name}.',
  },
  '{count} files returned to the inbox.': {
    uz: '{count} ta fayl kiruvchilarga qaytarildi.',
    ru: 'Файлы ({count}) возвращены во входящие.',
  },
  'Loading media…': { uz: 'Media yuklanmoqda…', ru: 'Загрузка медиа…' },
  'Media unavailable. Try refreshing.': {
    uz: 'Media mavjud emas. Yangilab ko‘ring.',
    ru: 'Медиа недоступны. Попробуйте обновить.',
  },
  'Select {name}': { uz: '{name} — tanlash', ru: 'Выбрать: {name}' },
  'Open {name}': { uz: '{name} — ochish', ru: 'Открыть: {name}' },
  'Contains location data': { uz: 'Joylashuv ma’lumotlari bor', ru: 'Содержит данные о местоположении' },
  'No media for this supplier yet.': {
    uz: 'Bu ta’minotchi uchun hali media yo‘q.',
    ru: 'У этого поставщика пока нет медиа.',
  },
  'The inbox is empty.': { uz: 'Kiruvchilar bo‘sh.', ru: 'Входящие пусты.' },
  'Load more': { uz: 'Yana yuklash', ru: 'Загрузить ещё' },
  'Delete this file from Desk? Its original bytes are removed and this cannot be undone.': {
    uz: 'Bu fayl Desk’dan o‘chirilsinmi? Asl fayl o‘chiriladi va buni qaytarib bo‘lmaydi.',
    ru: 'Удалить этот файл из Desk? Оригинал будет удалён, отменить это нельзя.',
  },

  // Lightbox
  '{current} of {total}': { uz: '{current} / {total}', ru: '{current} из {total}' },
  Previous: { uz: 'Oldingi', ru: 'Предыдущий' },
  Next: { uz: 'Keyingi', ru: 'Следующий' },
  'Open PDF': { uz: 'PDF ni ochish', ru: 'Открыть PDF' },
  'Open original': { uz: 'Asl faylni ochish', ru: 'Открыть оригинал' },
  'File details': { uz: 'Fayl ma’lumotlari', ru: 'Сведения о файле' },
  'This original contains location (GPS) data. Remove it before sharing the file outside Desk.': {
    uz: 'Bu asl faylda joylashuv (GPS) ma’lumotlari bor. Faylni Desk’dan tashqariga ulashishdan oldin ularni olib tashlang.',
    ru: 'Этот оригинал содержит данные о местоположении (GPS). Удалите их, прежде чем передавать файл за пределы Desk.',
  },
  'File origin': { uz: 'Fayl kelib chiqishi', ru: 'Происхождение файла' },
  'Save details': { uz: 'Ma’lumotlarni saqlash', ru: 'Сохранить сведения' },
  'File name': { uz: 'Fayl nomi', ru: 'Имя файла' },
  Received: { uz: 'Qabul qilingan', ru: 'Получено' },
  Taken: { uz: 'Suratga olingan', ru: 'Снято' },
  Source: { uz: 'Manba', ru: 'Источник' },
  File: { uz: 'Fayl', ru: 'Файл' },

  // Uploads
  'Add files for this supplier': {
    uz: 'Ushbu ta’minotchi uchun fayl qo‘shish',
    ru: 'Добавить файлы для этого поставщика',
  },
  'Add files to the inbox': { uz: 'Kiruvchilarga fayl qo‘shish', ru: 'Добавить файлы во входящие' },
  'Each file uploads separately. Files already in Desk are recognized and not stored twice.': {
    uz: 'Har bir fayl alohida yuklanadi. Desk’da allaqachon bor fayllar aniqlanadi va ikki marta saqlanmaydi.',
    ru: 'Каждый файл загружается отдельно. Файлы, которые уже есть в Desk, распознаются и не сохраняются повторно.',
  },
  'Drop photos, PDFs or videos here, or click to browse': {
    uz: 'Rasm, PDF yoki videolarni shu yerga tashlang yoki tanlash uchun bosing',
    ru: 'Перетащите сюда фото, PDF или видео либо нажмите, чтобы выбрать',
  },
  'JPEG, PNG or WebP up to 20 MiB · PDF up to 25 MiB · MP4 up to 64 MiB': {
    uz: 'JPEG, PNG yoki WebP 20 MiB gacha · PDF 25 MiB gacha · MP4 64 MiB gacha',
    ru: 'JPEG, PNG или WebP до 20 МиБ · PDF до 25 МиБ · MP4 до 64 МиБ',
  },
  '{done} of {total} files finished': {
    uz: '{total} ta fayldan {done} tasi tugadi',
    ru: 'Готово {done} из {total} файлов',
  },
  'Clear list': { uz: 'Ro‘yxatni tozalash', ru: 'Очистить список' },
  Uploads: { uz: 'Yuklashlar', ru: 'Загрузки' },
  'Uploading {name}': { uz: '{name} yuklanmoqda', ru: 'Загрузка: {name}' },
  Waiting: { uz: 'Navbatda', ru: 'В очереди' },
  'Uploading…': { uz: 'Yuklanmoqda…', ru: 'Загрузка…' },
  Added: { uz: 'Qo‘shildi', ru: 'Добавлен' },
  'Already in Desk': { uz: 'Desk’da bor', ru: 'Уже в Desk' },
  Failed: { uz: 'Xatolik', ru: 'Ошибка' },
  'Looks similar to {count} existing images. Review before keeping both.': {
    uz: 'Mavjud {count} ta rasmga o‘xshaydi. Ikkalasini qoldirishdan oldin tekshiring.',
    ru: 'Похоже на существующие изображения ({count}). Проверьте, прежде чем оставлять оба.',
  },
  'Already here. Nothing new was stored.': {
    uz: 'Bu yerda allaqachon bor. Yangi hech narsa saqlanmadi.',
    ru: 'Уже здесь. Ничего нового не сохранено.',
  },
  'Already in Desk under another supplier or the inbox. Nothing new was stored.': {
    uz: 'Desk’da boshqa ta’minotchida yoki kiruvchilarda allaqachon bor. Yangi hech narsa saqlanmadi.',
    ru: 'Уже есть в Desk у другого поставщика или во входящих. Ничего нового не сохранено.',
  },
  'Only JPEG, PNG, WebP, PDF and MP4 files are accepted.': {
    uz: 'Faqat JPEG, PNG, WebP, PDF va MP4 fayllar qabul qilinadi.',
    ru: 'Принимаются только файлы JPEG, PNG, WebP, PDF и MP4.',
  },
  'This file is empty.': { uz: 'Bu fayl bo‘sh.', ru: 'Этот файл пуст.' },
  'Images are limited to 20 MiB.': {
    uz: 'Rasmlar hajmi 20 MiB bilan cheklangan.',
    ru: 'Размер изображений ограничен 20 МиБ.',
  },
  'PDF files are limited to 25 MiB.': {
    uz: 'PDF fayllar hajmi 25 MiB bilan cheklangan.',
    ru: 'Размер PDF-файлов ограничен 25 МиБ.',
  },
  'Videos are limited to 64 MiB.': {
    uz: 'Videolar hajmi 64 MiB bilan cheklangan.',
    ru: 'Размер видео ограничен 64 МиБ.',
  },
  'This file is larger than the limit for its type.': {
    uz: 'Bu fayl o‘z turi uchun belgilangan hajmdan katta.',
    ru: 'Этот файл превышает лимит для своего типа.',
  },
  'This file type is not accepted.': { uz: 'Bu fayl turi qabul qilinmaydi.', ru: 'Этот тип файла не принимается.' },
  'The file was rejected. Check its type and contents.': {
    uz: 'Fayl rad etildi. Uning turi va mazmunini tekshiring.',
    ru: 'Файл отклонён. Проверьте его тип и содержимое.',
  },
  'Too many files in one batch. Add the rest separately.': {
    uz: 'Bir martada juda ko‘p fayl. Qolganlarini alohida qo‘shing.',
    ru: 'Слишком много файлов за раз. Добавьте остальные отдельно.',
  },

  // Field validation
  'Enter a name of up to 160 characters.': {
    uz: '160 belgigacha nom kiriting.',
    ru: 'Введите имя длиной до 160 символов.',
  },
  'Use a two-letter country code, for example IN or UZ.': {
    uz: 'Ikki harfli mamlakat kodidan foydalaning, masalan IN yoki UZ.',
    ru: 'Используйте двухбуквенный код страны, например IN или UZ.',
  },
  'City is limited to 120 characters.': {
    uz: 'Shahar nomi 120 belgi bilan cheklangan.',
    ru: 'Название города ограничено 120 символами.',
  },
  'Enter the website as a full http:// or https:// address.': {
    uz: 'Veb-saytni to‘liq http:// yoki https:// manzil sifatida kiriting.',
    ru: 'Укажите сайт полным адресом http:// или https://.',
  },
  'Notes are limited to 8000 characters.': {
    uz: 'Izohlar 8000 belgi bilan cheklangan.',
    ru: 'Заметки ограничены 8000 символами.',
  },
  'Notes are limited to 4000 characters.': {
    uz: 'Izohlar 4000 belgi bilan cheklangan.',
    ru: 'Заметки ограничены 4000 символами.',
  },
  'Enter a destination of up to 512 characters.': {
    uz: '512 belgigacha manzil yoki raqam kiriting.',
    ru: 'Введите адрес или номер длиной до 512 символов.',
  },
  'Label is limited to 120 characters.': {
    uz: 'Belgi 120 belgi bilan cheklangan.',
    ru: 'Метка ограничена 120 символами.',
  },
  'Enter the source as a full http:// or https:// address.': {
    uz: 'Manbani to‘liq http:// yoki https:// manzil sifatida kiriting.',
    ru: 'Укажите источник полным адресом http:// или https://.',
  },
  'Role is limited to 120 characters.': {
    uz: 'Lavozim 120 belgi bilan cheklangan.',
    ru: 'Роль ограничена 120 символами.',
  },
};
