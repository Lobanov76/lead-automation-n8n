// Разбирает входящее событие Telegram и решает, куда его отправить.
// route: 0 — приветствие, 1 — новая заявка из Telegram, 2 — нажали кнопку статуса,
//        3 — команда /id, 4 — клиент пришёл с сайта по ссылке t.me/бот?start=ID
const u = $json;

if (u.callback_query) {
  const q = u.callback_query;
  const [action, id] = String(q.data || '').split(':');
  return [{ json: {
    route: 2, action, id,
    queryId: q.id,
    chatId: q.message?.chat?.id,
    messageId: q.message?.message_id,
    manager: [q.from?.first_name, q.from?.last_name].filter(Boolean).join(' ') || q.from?.username || 'Менеджер',
  } }];
}

const m = u.message;
if (!m) return [];
const chat = m.chat || {};
const text = (m.text || '').trim();

if (/^\/id(@\w+)?$/i.test(text)) {
  return [{ json: { route: 3, chatId: chat.id, chatTitle: chat.title || 'личный чат' } }];
}

// В группах (менеджеры) остальные сообщения игнорируем
if (chat.type !== 'private') return [];

const from = m.from || {};
const base = {
  chatId: chat.id,
  tgId: String(from.id || ''),
  tgUsername: from.username || '',
  tgName: [from.first_name, from.last_name].filter(Boolean).join(' '),
};

const start = text.match(/^\/start(?:\s+(\S+))?/i);
if (start) {
  if (start[1]) return [{ json: { ...base, route: 4, id: start[1] } }];
  return [{ json: { ...base, route: 0 } }];
}

// Заявка: текст и/или контакт (кнопка «Отправить номер»)
const phone = m.contact?.phone_number || '';
const body = text || (phone ? 'Оставил номер телефона' : '');
if (!body) return [{ json: { ...base, route: 0 } }];

return [{ json: {
  ...base,
  route: 1,
  source: 'Telegram',
  name: m.contact?.first_name || base.tgName,
  phone,
  text: body,
} }];
