// Проверка на повтор (тот же телефон или Telegram) + запрос к Gemini
const lead = $('Заявка').first().json;
const rows = $input.all().map(i => i.json).filter(r => r && r.ID);

const digits = s => String(s || '').replace(/\D/g, '');
const prev = rows.filter(r =>
  (lead.phone && digits(r['Телефон']) === digits(lead.phone)) ||
  (lead.tgId && String(r['Telegram ID']) === String(lead.tgId))
);
const repeat = prev.length ? prev[prev.length - 1] : null;

// Клиент из Telegram просто нажал «Отправить номер» к уже существующей заявке —
// не создаём новую, а дописываем телефон в старую.
if (lead.source === 'Telegram' && lead.text === 'Оставил номер телефона' && repeat) {
  const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return [{ json: {
    kind: 1,
    update: { 'ID': repeat.ID, 'Телефон': lead.phone },
    groupText: `📞 ${esc(repeat['Имя'] || lead.name || 'Клиент')} оставил номер к заявке ${esc(repeat.ID)}: <b>${esc(lead.phone)}</b>`,
    chatId: lead.chatId,
  } }];
}

const BUSINESS = __BUSINESS__;

const system = `Ты — AI-ассистент отдела продаж учебного центра. Разбираешь входящую заявку.
Данные центра:
${BUSINESS}

Сейчас в Ташкенте: ${lead.nowText}. Центр работает Пн–Сб 9:00–21:00.

Верни строго JSON по схеме. Правила:
- name, phone: из заявки; если нет — пустая строка. Телефон не выдумывай.
- course: один из «General English», «IELTS», «Kids English», «Корейский (TOPIK)», «SAT Math», «Индивидуально», «не определён».
- branch: «Чиланзар», «Юнусабад» или «не указан» (если клиент назвал район/метро рядом — выбери ближайший).
- time: удобное время своими словами («вечер», «будни после 18», …) или «не указано».
- language: язык клиента — ru, uz или en.
- score: «горячая», «тёплая», «холодная» или «спам» — строго по правилам оценки из данных центра.
  Если есть телефон (или заявка пришла с сайта с именем и выбранным курсом) — это НЕ спам, даже если комментарий пустой или бессмысленный:
  оценивай по выбранным полям, а в reason отметь, что комментарий неинформативный.
- reason: 1 короткое предложение по-русски — почему такая оценка.
- summary: суть заявки для менеджера, до 12 слов, по-русски.
- next_step: что менеджеру сделать, 1 предложение по-русски.
- reply: сообщение клиенту НА ЕГО ЯЗЫКЕ (узбекский — латиницей). Тёплое, 2–4 предложения, до 450 символов, без markdown.
  Обратись по имени, если оно есть. Подтверди, что понял запрос, коротко ответь на прямой вопрос, если ответ есть в данных центра (цена, филиал, возраст).
  Предложи бесплатный тест на уровень и пробный урок. Скажи, что менеджер свяжется в течение 15 минут;
  если сейчас нерабочее время — что свяжется завтра с 9:00 (в воскресенье — в понедельник).
  Если телефона нет и заявка пришла с сайта — ничего не проси. Если из Telegram и телефона нет — попроси оставить номер кнопкой ниже.
  Для спама reply — пустая строка.`;

const user = `Источник: ${lead.source}
Имя из профиля/формы: ${lead.name || '—'}
Телефон: ${lead.phone || '—'}
Текст заявки:
${lead.text}`;

const S = { type: 'STRING' };
const body = {
  systemInstruction: { parts: [{ text: system }] },
  contents: [{ role: 'user', parts: [{ text: user }] }],
  generationConfig: {
    temperature: 0.3,
    responseMimeType: 'application/json',
    responseSchema: {
      type: 'OBJECT',
      properties: { name: S, phone: S, course: S, branch: S, time: S, language: S, score: S, reason: S, summary: S, next_step: S, reply: S },
      required: ['course', 'branch', 'time', 'language', 'score', 'reason', 'summary', 'next_step', 'reply'],
    },
  },
};

return [{ json: { kind: 0, body, repeat: repeat ? { id: repeat.ID, date: repeat['Дата'], status: repeat['Статус'] } : null } }];
