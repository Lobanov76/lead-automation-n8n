// Клиент оставил заявку на сайте и перешёл в бота по ссылке — присылаем ему ответ AI
const ev = $('Маршрут').first().json;
const row = $json || {};

if (!row.ID) {
  return [{ json: { chatId: ev.chatId, found: false,
    text: 'Здравствуйте! Заявка ещё обрабатывается — менеджер свяжется с вами в ближайшее время. Если есть вопросы, напишите их сюда 🙂' } }];
}
return [{ json: { chatId: ev.chatId, found: true,
  text: row['Ответ клиенту'] || 'Здравствуйте! Заявку получили, менеджер скоро свяжется с вами 🙌',
  update: { 'ID': row.ID, 'Telegram ID': ev.tgId } } }];
