// Заявка с сайта: приводим поля формы к общему виду
const b = $json.body || {};
const clean = (v, n = 500) => String(v ?? '').trim().slice(0, n);

const parts = [
  clean(b.course) && `Курс: ${clean(b.course)}`,
  clean(b.branch) && `Филиал: ${clean(b.branch)}`,
  clean(b.time) && `Время: ${clean(b.time)}`,
  clean(b.message, 1000),
].filter(Boolean);

return [{ json: {
  id: clean(b.id, 20).replace(/[^A-Za-z0-9]/g, ''),
  source: 'Сайт',
  name: clean(b.name, 80),
  phone: clean(b.phone, 30),
  tgId: '',
  tgUsername: '',
  chatId: '',
  text: parts.join('\n') || '(пустая заявка)',
  honeypot: clean(b.website, 100), // скрытое поле: заполняют только спам-боты
} }];
