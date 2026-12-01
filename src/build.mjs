// Собирает сценарии n8n из кусочков в src/ → workflows/*.json
// Запуск: node src/build.mjs
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';

// Постоянные ID: при пересборке адреса вебхуков не меняются (иначе Telegram «теряет» бота)
const stableId = key => {
  const h = createHash('sha1').update(key).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
};
let seq = 0;
const randomUUID = () => stableId(`atlas-node-${seq++}`);
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
// node src/build.mjs           → build/   (настоящие ID из config.json, для своего n8n; в git не попадает)
// node src/build.mjs --public  → workflows/ (заглушки из config.example.json, для GitHub)
const PUBLIC = process.argv.includes('--public');
const cfg = JSON.parse(readFileSync(join(root, PUBLIC ? 'config.example.json' : 'config.json'), 'utf8'));
const OUT = join(root, PUBLIC ? 'workflows' : 'build');
const business = readFileSync(join(root, 'business.md'), 'utf8');

const fill = s => s
  .replaceAll('__GROUP_CHAT_ID__', cfg.groupChatId)
  .replaceAll('__OWNER_CHAT_ID__', cfg.ownerChatId)
  .replaceAll('__BOT_USERNAME__', cfg.botUsername)
  .replaceAll('__BUSINESS__', JSON.stringify(business));

function code(file) {
  let src = fill(readFileSync(join(root, 'src', 'code', file), 'utf8'));
  if (/\$json\b/.test(src)) src = 'const __in = $input.first()?.json || {};\n' + src.replace(/\$json\b/g, '__in');
  return src;
}

const CRED = {
  telegram: { telegramApi: cfg.credentials.telegram },
  gemini: { googlePalmApi: cfg.credentials.gemini },
  google: { googleApi: cfg.credentials.google },
};

// ---------- конструктор ----------
function wf(name, id) {
  const nodes = [];
  const connections = {};
  const api = {
    node(name, type, typeVersion, parameters, [x, y], extra = {}) {
      nodes.push({ id: randomUUID(), name, type, typeVersion, position: [x, y], parameters, ...extra });
      return name;
    },
    link(from, to, out = 0) {
      connections[from] ??= { main: [] };
      while (connections[from].main.length <= out) connections[from].main.push([]);
      connections[from].main[out].push({ node: to, type: 'main', index: 0 });
    },
    json() {
      return { id, name, nodes, connections, active: false,
        settings: { executionOrder: 'v1', timezone: 'Asia/Tashkent', saveManualExecutions: true },
        pinData: {} };
    },
  };
  return api;
}

const N = {
  code: (w, name, file, pos) => w.node(name, 'n8n-nodes-base.code', 2, { mode: 'runOnceForAllItems', jsCode: code(file) }, pos),
  inline: (w, name, js, pos) => w.node(name, 'n8n-nodes-base.code', 2, { mode: 'runOnceForAllItems', jsCode: js }, pos),
  router: (w, name, n, expr, pos) => w.node(name, 'n8n-nodes-base.switch', 3.2, { mode: 'expression', numberOutputs: n, output: expr }, pos),
  sheet(w, name, operation, extra, pos, nodeExtra = {}) {
    return w.node(name, 'n8n-nodes-base.googleSheets', 4.7, {
      authentication: 'serviceAccount',
      resource: 'sheet', operation,
      documentId: { __rl: true, mode: 'id', value: cfg.sheetId },
      sheetName: { __rl: true, mode: 'list', value: 'gid=0', cachedResultName: 'Лист1' },
      ...extra,
    }, pos, { credentials: CRED.google, ...nodeExtra });
  },
  read: (w, name, pos, idExpr) => N.sheet(w, name, 'read',
    idExpr ? { filtersUI: { values: [{ lookupColumn: 'ID', lookupValue: idExpr }] }, options: {} } : { options: {} },
    pos, { alwaysOutputData: true }),
  append: (w, name, pos) => N.sheet(w, name, 'append',
    // useAppend: атомарное values:append от Google — одновременные заявки не затирают друг друга
    { columns: { mappingMode: 'autoMapInputData', value: {}, matchingColumns: [], schema: [] }, options: { cellFormat: 'RAW', useAppend: true } }, pos),
  update: (w, name, pos) => N.sheet(w, name, 'update',
    { columns: { mappingMode: 'autoMapInputData', value: {}, matchingColumns: ['ID'], schema: [] }, options: { cellFormat: 'RAW' } }, pos),
  send(w, name, chatId, text, pos, markup = {}) {
    return w.node(name, 'n8n-nodes-base.telegram', 1.2, {
      resource: 'message', operation: 'sendMessage', chatId, text,
      replyMarkup: 'none', ...markup,
      additionalFields: { parse_mode: 'HTML', appendAttribution: false, disable_web_page_preview: true },
    }, pos, { credentials: CRED.telegram });
  },
  edit(w, name, pos, markup = {}) {
    return w.node(name, 'n8n-nodes-base.telegram', 1.2, {
      resource: 'message', operation: 'editMessageText', messageType: 'message',
      chatId: "={{ $('Статус').first().json.chatId }}",
      messageId: "={{ $('Статус').first().json.messageId }}",
      text: "={{ $('Статус').first().json.text }}",
      replyMarkup: 'none', ...markup,
      additionalFields: { parse_mode: 'HTML', disable_web_page_preview: true },
    }, pos, { credentials: CRED.telegram });
  },
};

const inlineKb = rows => ({
  replyMarkup: 'inlineKeyboard',
  inlineKeyboard: { rows: rows.map(btns => ({ row: { buttons: btns.map(([text, data]) => ({ text, additionalFields: { callback_data: data } })) } })) },
});
const contactKb = {
  replyMarkup: 'replyKeyboard',
  replyKeyboard: { rows: [{ row: { buttons: [{ text: '📱 Отправить номер', additionalFields: { request_contact: true } }] } }] },
  replyKeyboardOptions: { resize_keyboard: true, one_time_keyboard: true },
};
const removeKb = { replyMarkup: 'replyKeyboardRemove', replyKeyboardRemove: { remove_keyboard: true } };

// ================= Сценарий 1: приём и обработка заявок =================
const A = wf('Atlas — заявки (приём, AI, CRM, менеджеры)', 'atlasLeadsMain01');

// Вход 1: Telegram (клиенты + кнопки менеджеров)
A.node('Telegram', 'n8n-nodes-base.telegramTrigger', 1.2,
  { updates: ['message', 'callback_query'], additionalFields: {} }, [0, 300],
  { credentials: CRED.telegram, webhookId: stableId('atlas-telegram-trigger') });
N.code(A, 'Маршрут', 'route.js', [220, 300]);
N.router(A, 'Куда', 5, '={{ $json.route }}', [440, 300]);
A.link('Telegram', 'Маршрут'); A.link('Маршрут', 'Куда');

// 0 — приветствие
N.send(A, 'Приветствие', '={{ $json.chatId }}',
  '=Здравствуйте{{ $json.tgName ? ", " + $json.tgName : "" }}! 👋 Это учебный центр <b>Atlas Language School</b> (демо).\n\nНапишите одним сообщением, что вас интересует: курс (английский, IELTS, корейский, SAT, для ребёнка), удобный филиал — Чиланзар или Юнусабад, и время.\n\nИли просто задайте вопрос — ответим за минуту, а менеджер пригласит на бесплатный пробный урок. Можно писать на русском, узбекском или английском.',
  [700, 0], contactKb);
A.link('Куда', 'Приветствие', 0);

// 3 — /id
N.send(A, 'Chat ID', '={{ $json.chatId }}', '=chat_id этого чата ({{ $json.chatTitle }}): <code>{{ $json.chatId }}</code>', [700, 760]);
A.link('Куда', 'Chat ID', 3);

// 4 — клиент перешёл с сайта по ссылке
A.node('Подождать AI', 'n8n-nodes-base.wait', 1.1, { resume: 'timeInterval', amount: 4, unit: 'seconds' }, [700, 960], { webhookId: randomUUID() });
N.read(A, 'Найти по ссылке', [920, 960], '={{ $json.id }}');
N.code(A, 'Связка', 'link.js', [1140, 960]);
N.send(A, 'Ответ клиенту с сайта', '={{ $json.chatId }}', '={{ $json.text }}', [1380, 900]);
N.inline(A, 'Строка связки', "const j = $input.first().json;\nreturn j.update ? [{ json: j.update }] : [];", [1380, 1060]);
N.update(A, 'Сохранить Telegram ID', [1600, 1060]);
A.link('Куда', 'Подождать AI', 4); A.link('Подождать AI', 'Найти по ссылке'); A.link('Найти по ссылке', 'Связка');
A.link('Связка', 'Ответ клиенту с сайта'); A.link('Связка', 'Строка связки'); A.link('Строка связки', 'Сохранить Telegram ID');

// 2 — кнопки менеджеров
N.read(A, 'Найти заявку', [700, 560], '={{ $json.id }}');
N.code(A, 'Статус', 'status.js', [920, 560]);
N.router(A, 'Что делать', 3, '={{ $json.kind }}', [1140, 560]);
N.inline(A, 'Строка статуса', "return [{ json: $input.first().json.update }];", [1380, 500]);
N.update(A, 'Обновить статус', [1600, 500]);
N.router(A, 'Нужны кнопки?', 2, "={{ $('Статус').first().json.keyboard ? 0 : 1 }}", [1820, 500]);
N.edit(A, 'Карточка: в работе', [2060, 420],
  inlineKb([[['✅ Записан на пробный', "=done:{{ $('Статус').first().json.update.ID }}"], ['❌ Отказ', "=lost:{{ $('Статус').first().json.update.ID }}"]]]));
N.edit(A, 'Карточка: закрыта', [2060, 600]);
A.node('Ответ на кнопку', 'n8n-nodes-base.telegram', 1.2, {
  resource: 'callback', operation: 'answerQuery',
  queryId: "={{ $('Статус').first().json.queryId }}",
  additionalFields: { text: "={{ $('Статус').first().json.answer }}" },
}, [2300, 560], { credentials: CRED.telegram });
A.link('Куда', 'Найти заявку', 2); A.link('Найти заявку', 'Статус'); A.link('Статус', 'Что делать');
A.link('Что делать', 'Строка статуса', 0); A.link('Что делать', 'Ответ на кнопку', 2);
A.link('Строка статуса', 'Обновить статус'); A.link('Обновить статус', 'Нужны кнопки?');
A.link('Нужны кнопки?', 'Карточка: в работе', 0); A.link('Нужны кнопки?', 'Карточка: закрыта', 1);
A.link('Карточка: в работе', 'Ответ на кнопку'); A.link('Карточка: закрыта', 'Ответ на кнопку');

// Вход 2: форма на сайте
A.node('Форма с сайта', 'n8n-nodes-base.webhook', 2, {
  httpMethod: 'POST', path: 'atlas-lead', responseMode: 'onReceived',
  options: { allowedOrigins: '*', responseData: '{"ok":true}' },
}, [440, -420], { webhookId: randomUUID() });
N.code(A, 'Из формы', 'lead-from-form.js', [700, -420]);
A.link('Форма с сайта', 'Из формы');

// Вход 3: сама страница-лендинг (GET)
A.node('Лендинг', 'n8n-nodes-base.webhook', 2, {
  httpMethod: 'GET', path: 'atlas', responseMode: 'responseNode', options: {},
}, [440, -640], { webhookId: randomUUID() });
A.node('Страница', 'n8n-nodes-base.respondToWebhook', 1.1, {
  respondWith: 'text',
  responseBody: fill(readFileSync(join(root, 'src', 'landing.html'), 'utf8')),
  options: { responseHeaders: { entries: [{ name: 'Content-Type', value: 'text/html; charset=utf-8' }] } },
}, [700, -640]);
A.link('Лендинг', 'Страница');

// Общий конвейер заявки
N.code(A, 'Заявка', 'lead.js', [960, -200]);
A.link('Куда', 'Заявка', 1); A.link('Из формы', 'Заявка');
N.read(A, 'Все заявки', [1180, -200]);
N.code(A, 'Промпт', 'prompt.js', [1400, -200]);
N.router(A, 'Тип', 2, '={{ $json.kind }}', [1620, -200]);
A.link('Заявка', 'Все заявки'); A.link('Все заявки', 'Промпт'); A.link('Промпт', 'Тип');

A.node('Gemini', 'n8n-nodes-base.httpRequest', 4.2, {
  method: 'POST',
  url: `https://generativelanguage.googleapis.com/v1beta/models/${cfg.geminiModel}:generateContent`,
  authentication: 'predefinedCredentialType', nodeCredentialType: 'googlePalmApi',
  sendBody: true, specifyBody: 'json', jsonBody: '={{ JSON.stringify($json.body) }}',
  options: { timeout: 25000 },
}, [1860, -300], { credentials: CRED.gemini, retryOnFail: true, maxTries: 2, waitBetweenTries: 1500, onError: 'continueRegularOutput' });
N.code(A, 'Итог', 'result.js', [2080, -300]);
N.inline(A, 'Строка', "return [{ json: $input.first().json.row }];", [2300, -300]);
N.append(A, 'В таблицу', [2520, -300]);
N.router(A, 'Спам?', 2, "={{ $('Итог').first().json.score === 'спам' ? 1 : 0 }}", [2740, -300]);
N.send(A, 'Карточка менеджерам', cfg.groupChatId, "={{ $('Итог').first().json.card }}", [2980, -380],
  inlineKb([[['✋ Беру', "=take:{{ $('Итог').first().json.id }}"], ['🚫 Спам/неактуально', "=spam:{{ $('Итог').first().json.id }}"]]]));
N.router(A, 'Откуда', 3,
  "={{ $('Итог').first().json.source !== 'Telegram' ? 2 : ($('Итог').first().json.needPhone ? 0 : 1) }}", [3220, -380]);
N.send(A, 'Ответ клиенту + номер', "={{ $('Итог').first().json.chatId }}", "={{ $('Итог').first().json.reply }}", [3460, -480], contactKb);
N.send(A, 'Ответ клиенту', "={{ $('Итог').first().json.chatId }}", "={{ $('Итог').first().json.reply }}", [3460, -300], removeKb);
A.link('Тип', 'Gemini', 0); A.link('Gemini', 'Итог'); A.link('Итог', 'Строка'); A.link('Строка', 'В таблицу');
A.link('В таблицу', 'Спам?'); A.link('Спам?', 'Карточка менеджерам', 0); A.link('Карточка менеджерам', 'Откуда');
A.link('Откуда', 'Ответ клиенту + номер', 0); A.link('Откуда', 'Ответ клиенту', 1);

// Клиент дослал номер к уже существующей заявке
N.inline(A, 'Строка телефона', "return [{ json: $input.first().json.update }];", [1860, -60]);
N.update(A, 'Дописать телефон', [2080, -60]);
N.send(A, 'Телефон менеджерам', cfg.groupChatId, "={{ $('Промпт').first().json.groupText }}", [2300, -60]);
N.send(A, 'Спасибо за номер', "={{ $('Промпт').first().json.chatId }}",
  'Спасибо! Номер получили — менеджер скоро позвонит 📞', [2520, -60], removeKb);
A.link('Тип', 'Строка телефона', 1); A.link('Строка телефона', 'Дописать телефон');
A.link('Дописать телефон', 'Телефон менеджерам'); A.link('Телефон менеджерам', 'Спасибо за номер');

// ================= Сценарий 2: контроль менеджеров и отчёт =================
const B = wf('Atlas — контроль менеджеров и отчёт', 'atlasControl0001');
B.node('Каждые 5 минут', 'n8n-nodes-base.scheduleTrigger', 1.2,
  { rule: { interval: [{ field: 'minutes', minutesInterval: 5 }] } }, [0, 0]);
N.read(B, 'Заявки', [220, 0]);
N.code(B, 'Контроль', 'control.js', [440, 0]);
N.send(B, 'Напомнить', '={{ $json.chatId }}', '={{ $json.text }}', [660, 0]);
N.inline(B, 'Отметка', "return $('Контроль').all().map(i => ({ json: { 'ID': i.json.id, 'Напоминание': i.json.mark } }));", [880, 0]);
N.update(B, 'Записать отметку', [1100, 0]);
B.link('Каждые 5 минут', 'Заявки'); B.link('Заявки', 'Контроль'); B.link('Контроль', 'Напомнить');
B.link('Напомнить', 'Отметка'); B.link('Отметка', 'Записать отметку');

B.node('Каждый день в 20:00', 'n8n-nodes-base.scheduleTrigger', 1.2,
  { rule: { interval: [{ field: 'cronExpression', expression: '0 20 * * *' }] } }, [0, 300]);
N.read(B, 'Заявки за день', [220, 300]);
N.code(B, 'Отчёт', 'report.js', [440, 300]);
N.send(B, 'Отправить отчёт', '={{ $json.chatId }}', '={{ $json.text }}', [660, 300]);
B.link('Каждый день в 20:00', 'Заявки за день'); B.link('Заявки за день', 'Отчёт'); B.link('Отчёт', 'Отправить отчёт');

// ---------- запись ----------
mkdirSync(OUT, { recursive: true });
for (const [file, w] of [['atlas-leads.json', A], ['atlas-control.json', B]]) {
  writeFileSync(join(OUT, file), JSON.stringify(w.json(), null, 2));
  console.log('OK', file, w.json().nodes.length, 'блоков');
}
