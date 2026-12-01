// Каждые 5 минут: кто из менеджеров «забыл» про заявку?
// 10 мин без реакции — напоминание в группу, 20 мин — сообщение владельцу.
const GROUP = '__GROUP_CHAT_ID__';
const OWNER = '__OWNER_CHAT_ID__';
const now = DateTime.now().setZone('Asia/Tashkent');

// Напоминаем только в рабочее время (Пн–Сб 9:00–21:00)
if (now.weekday === 7 || now.hour < 9 || now.hour >= 21) return [];

const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const out = [];
for (const { json: r } of $input.all()) {
  if (!r.ID || r['Статус'] !== 'Новая') continue;
  const created = DateTime.fromFormat(String(r['Дата']), 'yyyy-MM-dd HH:mm', { zone: 'Asia/Tashkent' });
  if (!created.isValid) continue;
  const age = Math.round(now.diff(created, 'minutes').minutes);
  const who = `${esc(r['Имя'] || 'без имени')} · ${esc(r['Курс'])} · ID ${esc(r.ID)}`;

  if (age >= 20 && r['Напоминание'] !== 'владелец') {
    out.push({ json: { chatId: OWNER, mark: 'владелец', id: r.ID,
      text: `🚨 <b>Заявку не взяли ${age} мин</b>\n${who}\nОценка: ${esc(r['Оценка'])}. Проверьте группу менеджеров.` } });
  } else if (age >= 10 && !r['Напоминание']) {
    out.push({ json: { chatId: GROUP, mark: '10 мин', id: r.ID,
      text: `⏰ <b>Заявка ждёт уже ${age} мин!</b>\n${who}\nНажмите «Беру» в карточке выше.` } });
  }
}
return out;
