// Менеджер нажал кнопку в карточке заявки
const ev = $('Маршрут').first().json;
const row = $json || {};
const now = DateTime.now().setZone('Asia/Tashkent');
const stamp = now.toFormat('yyyy-MM-dd HH:mm');
const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const out = { chatId: ev.chatId, messageId: ev.messageId, queryId: ev.queryId };

if (!row.ID) return [{ json: { ...out, kind: 2, answer: 'Заявка не найдена в таблице' } }];

const icon = { 'горячая': '🔥', 'тёплая': '🌤', 'холодная': '❄️', 'спам': '🚫' }[row['Оценка']] || '⚪️';
const card = [
  `${icon} <b>Заявка · ${esc(row['Оценка'])}</b>`,
  `👤 ${esc(row['Имя'] || 'без имени')}${row['Телефон'] ? ' · 📞 ' + esc(row['Телефон']) : ''}`,
  `📚 ${esc(row['Курс'])} · 📍 ${esc(row['Филиал'])} · 🕒 ${esc(row['Удобное время'])}`,
  '',
  `💬 «${esc(String(row['Текст заявки'] || '').slice(0, 350))}»`,
  '',
  `🌐 ${esc(String(row['Язык'] || '').toUpperCase())} · ${esc(row['Источник'])} · ID ${esc(row.ID)}`,
];

const taken = row['Менеджер'];
if (ev.action === 'take') {
  if (taken) return [{ json: { ...out, kind: 2, answer: `Уже взял(а): ${taken}` } }];
  const created = DateTime.fromFormat(String(row['Дата']), 'yyyy-MM-dd HH:mm', { zone: 'Asia/Tashkent' });
  const minutes = created.isValid ? Math.max(0, Math.round(now.diff(created, 'minutes').minutes)) : '';
  card.push('', `✋ Взял(а): <b>${esc(ev.manager)}</b> · ${stamp}${minutes !== '' ? ` · реакция ${minutes} мин` : ''}`);
  return [{ json: { ...out, kind: 0, keyboard: true, answer: 'Заявка ваша 👍',
    update: { 'ID': row.ID, 'Статус': 'В работе', 'Менеджер': ev.manager, 'Взял в работу': stamp, 'Минут до реакции': minutes },
    text: card.join('\n') } }];
}

const finals = {
  done: ['Записан на пробный', '✅ Записан(а) на пробный урок'],
  lost: ['Отказ', '❌ Отказ'],
  spam: ['Спам', '🚫 Спам / не актуально'],
};
const f = finals[ev.action];
if (!f) return [{ json: { ...out, kind: 2, answer: 'Неизвестная кнопка' } }];

if (taken) card.push('', `✋ Взял(а): <b>${esc(taken)}</b> · ${esc(row['Взял в работу'])}`);
card.push(`${f[1]} · ${esc(ev.manager)} · ${stamp}`);
const update = { 'ID': row.ID, 'Статус': f[0] };
if (!taken) update['Менеджер'] = ev.manager;
return [{ json: { ...out, kind: 0, keyboard: false, answer: 'Статус сохранён', update, text: card.join('\n') } }];
