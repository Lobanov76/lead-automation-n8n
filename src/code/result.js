// Разбираем ответ AI. Если AI недоступен — заявка всё равно не теряется.
const lead = $('Заявка').first().json;
const repeat = $('Промпт').first().json.repeat;
const r = $json;

let ai = null;
try {
  const txt = r.candidates?.[0]?.content?.parts?.map(p => p.text || '').join('') || '';
  ai = JSON.parse(txt);
} catch (e) { ai = null; }

const aiOk = !!(ai && ai.score);
if (!aiOk) {
  ai = {
    name: '', phone: '', course: 'не определён', branch: 'не указан', time: 'не указано',
    language: /[ўғқҳ]|salom|assalomu|kurs|narx/i.test(lead.text) ? 'uz' : 'ru',
    score: 'не оценена', reason: 'AI недоступен — заявка сохранена без оценки',
    summary: lead.text.slice(0, 80), next_step: 'Связаться и уточнить запрос', reply: '',
  };
}
if (lead.honeypot) { ai.score = 'спам'; ai.reason = 'Заполнено скрытое поле — бот'; ai.reply = ''; }

const scores = ['горячая', 'тёплая', 'холодная', 'спам'];
let score = String(ai.score || '').toLowerCase().replace('теплая', 'тёплая');
if (aiOk && !scores.includes(score)) score = 'тёплая';
if (!aiOk) score = 'не оценена';

const name = lead.name || ai.name || '';
const phone = lead.phone || ai.phone || '';
const lang = ['ru', 'uz', 'en'].includes(ai.language) ? ai.language : 'ru';

const fallbackReply = {
  ru: `Здравствуйте${name ? ', ' + name : ''}! Заявку получили 🙌 Менеджер свяжется с вами в течение 15 минут в рабочее время (Пн–Сб 9:00–21:00). Бесплатно проведём тест на уровень и пробный урок.`,
  uz: `Assalomu alaykum${name ? ', ' + name : ''}! Arizangiz qabul qilindi 🙌 Menejer ish vaqtida (Du–Sha 9:00–21:00) 15 daqiqa ichida bog'lanadi. Darajani aniqlash testi va sinov darsi — bepul.`,
  en: `Hello${name ? ', ' + name : ''}! We've got your request 🙌 A manager will contact you within 15 minutes during working hours (Mon–Sat 9:00–21:00). The level test and trial lesson are free.`,
};
const reply = score === 'спам' ? '' : (ai.reply || fallbackReply[lang]);

const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const icon = { 'горячая': '🔥', 'тёплая': '🌤', 'холодная': '❄️', 'спам': '🚫', 'не оценена': '⚪️' }[score];

const lines = [
  `${icon} <b>Новая заявка · ${score}</b>`,
  `👤 ${esc(name || 'без имени')}${phone ? ' · 📞 ' + esc(phone) : ''}`,
  `📚 ${esc(ai.course)} · 📍 ${esc(ai.branch)} · 🕒 ${esc(ai.time)}`,
  '',
  `💬 «${esc(lead.text.slice(0, 350))}»`,
  '',
  `🤖 ${esc(ai.reason)}`,
  `➡️ ${esc(ai.next_step)}`,
];
if (repeat) lines.push(`♻️ Уже обращался ${esc(repeat.date)} (заявка ${esc(repeat.id)}, ${esc(repeat.status || 'без статуса')})`);
const tgLink = lead.tgUsername ? `https://t.me/${lead.tgUsername}` : (lead.tgId ? `tg://user?id=${lead.tgId}` : '');
lines.push('');
lines.push(`🌐 ${lang.toUpperCase()} · ${esc(lead.source)} · ID ${lead.id}${tgLink ? ` · <a href="${tgLink}">написать в Telegram</a>` : ''}`);

const row = {
  'Дата': lead.date,
  'ID': lead.id,
  'Источник': lead.source,
  'Имя': name,
  'Телефон': phone,
  'Telegram ID': lead.tgId,
  'Курс': ai.course,
  'Филиал': ai.branch,
  'Удобное время': ai.time,
  'Язык': lang,
  'Оценка': score,
  'Причина оценки': ai.reason,
  'Текст заявки': lead.text,
  'Статус': score === 'спам' ? 'Спам' : 'Новая',
  'Менеджер': '',
  'Взял в работу': '',
  'Минут до реакции': '',
  'Ответ клиенту': reply,
  'Напоминание': '',
};

return [{ json: {
  row,
  score,
  card: lines.join('\n'),
  reply,
  source: lead.source,
  chatId: lead.chatId,
  needPhone: lead.source === 'Telegram' && !phone,
  id: lead.id,
} }];
