// Ежедневный отчёт владельцу (20:00 по Ташкенту)
const now = DateTime.now().setZone('Asia/Tashkent');
const today = now.toFormat('yyyy-MM-dd');
const rows = $input.all().map(i => i.json).filter(r => r.ID && String(r['Дата']).startsWith(today));

const count = (k, v) => rows.filter(r => r[k] === v).length;
const real = rows.filter(r => r['Статус'] !== 'Спам');
const timed = real.filter(r => r['Минут до реакции'] !== '' && r['Минут до реакции'] != null).map(r => Number(r['Минут до реакции'])).filter(n => !Number.isNaN(n));
const avg = timed.length ? Math.round(timed.reduce((a, b) => a + b, 0) / timed.length) : null;
const within15 = timed.filter(n => n <= 15).length;

const bySource = {};
for (const r of real) bySource[r['Источник']] = (bySource[r['Источник']] || 0) + 1;
const byCourse = {};
for (const r of real) byCourse[r['Курс']] = (byCourse[r['Курс']] || 0) + 1;
const top = Object.entries(byCourse).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, v]) => `${k} — ${v}`).join(', ');

const text = rows.length === 0
  ? `📊 <b>Отчёт за ${now.setLocale('ru').toFormat('d MMMM')}</b>\nСегодня заявок не было.`
  : [
    `📊 <b>Отчёт за ${now.setLocale('ru').toFormat('d MMMM')}</b>`,
    '',
    `Заявок: <b>${real.length}</b>${rows.length - real.length ? ` (+${rows.length - real.length} спам отсеян)` : ''}`,
    `🔥 горячих ${count('Оценка', 'горячая')} · 🌤 тёплых ${count('Оценка', 'тёплая')} · ❄️ холодных ${count('Оценка', 'холодная')}`,
    '',
    `✅ Записаны на пробный: <b>${count('Статус', 'Записан на пробный')}</b>`,
    `✋ В работе: ${count('Статус', 'В работе')} · ❌ Отказ: ${count('Статус', 'Отказ')}`,
    `⚠️ Никто не взял: <b>${count('Статус', 'Новая')}</b>`,
    '',
    avg !== null ? `⏱ Средняя реакция менеджера: <b>${avg} мин</b> (за 15 мин — ${within15} из ${timed.length})` : '⏱ Реакции менеджеров пока нет',
    `📥 Источники: ${Object.entries(bySource).map(([k, v]) => `${k} — ${v}`).join(', ')}`,
    top ? `📚 Популярные курсы: ${top}` : '',
  ].filter(s => s !== '').join('\n');

return [{ json: { chatId: '__OWNER_CHAT_ID__', text } }];
