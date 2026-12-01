// Общая карточка заявки: ID, время по Ташкенту, нормализованный телефон
const now = DateTime.now().setZone('Asia/Tashkent');
const j = $json;

function normPhone(raw) {
  let d = String(raw || '').replace(/\D/g, '');
  if (d.length === 9) d = '998' + d;
  if (d.length === 12 && d.startsWith('998')) {
    return `+998 ${d.slice(3, 5)} ${d.slice(5, 8)} ${d.slice(8, 10)} ${d.slice(10, 12)}`;
  }
  return raw ? String(raw) : '';
}

// Телефон мог быть написан прямо в тексте заявки
let phone = normPhone(j.phone);
if (!phone) {
  const found = String(j.text || '').match(/(?:\+?998|8)?[\s\-()]*\d{2}[\s\-()]*\d{3}[\s\-]*\d{2}[\s\-]*\d{2}/);
  if (found) phone = normPhone(found[0]);
}

const id = j.id || ('A' + Date.now().toString(36).toUpperCase().slice(-6));

return [{ json: {
  ...j,
  id,
  phone,
  date: now.toFormat('yyyy-MM-dd HH:mm'),
  ts: now.toMillis(),
  nowText: now.setLocale('ru').toFormat("cccc, d MMMM yyyy, HH:mm"),
} }];
