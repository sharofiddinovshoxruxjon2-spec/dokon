// ASR Mebel — buyurtma qabul qiluvchi server (Cloudflare Worker)
// Sozlamalar (Cloudflare → Worker → Settings → Variables):
//   BOT_TOKEN      — @asrmebelbagdod_bot tokeni (Secret sifatida, egasi o'zi kiritadi)
//   ADMIN_CHAT_ID  — buyurtmalar boradigan chat raqami (masalan 123456789)
const ORIGIN = 'https://sharofiddinovshoxruxjon2-spec.github.io';
const SHOP = 'https://t.me/asrmebelbagdod_bot/dokon';
const cors = { 'Access-Control-Allow-Origin': ORIGIN, 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type' };
const json = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { 'Content-Type': 'application/json', ...cors } });
const esc = s => String(s ?? '').replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
const fmt = n => Math.round(+n || 0).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ');

async function hmac(key, data) {
  const k = await crypto.subtle.importKey('raw', typeof key === 'string' ? new TextEncoder().encode(key) : key, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(data)));
}
const hex = b => [...b].map(x => x.toString(16).padStart(2, '0')).join('');

// Telegram mini-ilova ma'lumoti haqiqiyligini tekshirish
async function checkInit(initData, token) {
  if (!initData) return null;
  const p = new URLSearchParams(initData), hash = p.get('hash');
  if (!hash) return null;
  p.delete('hash');
  const dcs = [...p.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => `${k}=${v}`).join('\n');
  const secret = await hmac('WebAppData', token);
  if (hex(await hmac(secret, dcs)) !== hash) return null;
  if (Date.now() / 1000 - +p.get('auth_date') > 86400) return null;
  try { return JSON.parse(p.get('user') || '{}'); } catch { return {}; }
}

// Token: BOT_TOKEN, lit, litlar yoki Tel — qaysi biri ishlasa o'sha olinadi
let TOKEN_CACHE = '';
async function pickToken(env) {
  if (TOKEN_CACHE) return TOKEN_CACHE;
  const list = [env.BOT_TOKEN, env.lit, env.litlar, env.Tel].map(t => String(t || '').replace(/\s/g, '')).filter(Boolean);
  for (const t of list) {
    const ok = await fetch(`https://api.telegram.org/bot${t}/getMe`).then(r => r.json()).then(j => j.ok).catch(() => false);
    if (ok) return (TOKEN_CACHE = t);
  }
  return list[0] || '';
}
const tg = (env, method, body) => fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/${method}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then(r => r.json());

// ===== Kanalga avtomatik post (navbat.json orqali) =====
// GitHub'dagi navbat.json ga yangi mahsulot id qo'shilsa, server har daqiqada tekshiradi
// va hali joylanmagan bo'lsa @ASRMEBELBAGDAD kanaliga bot nomidan joylaydi.
const SITE = 'https://sharofiddinovshoxruxjon2-spec.github.io/dokon/';
const CHANNEL = '@ASRMEBELBAGDAD';
const FIL = {
  1: { who: 'Elmurodjon', tel: '+998 33 236 08 08', tg: 'Elmurod0808', place: 'ASR Mebel', map: 'https://yandex.uz/navi/?ll=71.208707%2C40.459518&mode=whatshere&whatshere%5Bpoint%5D=71.204547%2C40.459154&whatshere%5Bzoom%5D=17&z=16' },
  2: { who: 'Dastonjon', tel: '+998 90 634 08 08', tg: 'ASR0317', place: 'ASR Market', map: 'https://yandex.uz/maps/?ll=71.209398%2C40.462767&mode=whatshere&whatshere%5Bpoint%5D=71.209406%2C40.462726&whatshere%5Bzoom%5D=18&z=16' }
};
const ICON = { Telefon: '📱', Mebel: '🛋', Texnika: '🛵' };
function caption(p) {
  const f = FIL[p.filial] || FIL[1];
  return [
    `${ICON[p.turkum] || '🛍'} ${esc(p.nomi)}${p.belgi && p.turkum === 'Telefon' ? ' — ' + esc(p.belgi) : ''}`,
    `📍 ${p.filial || 1}-filialda mavjud`, '',
    `📞 ${f.tel} — ${f.who}`, `💬 @${f.tg}`, '',
    '✅ Nasiya savdo — 12 oygacha', '',
    `📍 Manzil: <a href="${esc(f.map)}">${f.place}</a>`,
    `✈️ <a href="https://t.me/+QbpanK4f9L8xYTk6">Telegram</a> | 📸 <a href="https://www.instagram.com/asrmebelbagdod">Instagram</a>`, '',
    '🛋 @ASRMEBELBAGDAD'].join('\n');
}
async function runQueue(env) {
  if (!env.BOT_TOKEN || !env.POSTS) return 'sozlanmagan';
  const q = await fetch(SITE + 'navbat.json?t=' + Date.now(), { cf: { cacheTtl: 0 } }).then(r => r.ok ? r.json() : []).catch(() => []);
  const done = [];
  for (const item of q) {
    const key = 'posted:' + item.id + ':' + (item.v || 1);
    if (await env.POSTS.get(key)) continue;
    const p = await fetch(SITE + 'mahsulotlar/' + item.id + '.json?t=' + Date.now()).then(r => r.ok ? r.json() : null).catch(() => null);
    if (!p) continue;
    await env.POSTS.put(key, 'jarayonda', { expirationTtl: 600 });
    const r = await tg(env, 'sendPhoto', {
      chat_id: CHANNEL, photo: SITE + (item.rasm || ('img/post-' + item.id + '.jpg')) + '?v=' + (item.v || 1),
      caption: caption(p), parse_mode: 'HTML',
      reply_markup: { inline_keyboard: [[{ text: "🛍 Do'konni ochish", url: SHOP + '?startapp=' + item.id }]] }
    });
    if (r.ok) { await env.POSTS.put(key, String(r.result.message_id)); done.push(item.id); }
    else { await env.POSTS.delete(key); done.push(item.id + ' XATO: ' + r.description); }
  }
  return done.length ? done.join(', ') : 'yangi post yo\'q';
}

export default {
  async fetch(req, env) {
    env = { ...env, BOT_TOKEN: await pickToken(env) };
    const url = new URL(req.url);
    if (req.method === 'OPTIONS') return new Response(null, { headers: cors });

    // 1) Mini-ilovadan buyurtma
    if (url.pathname === '/order' && req.method === 'POST') {
      const chat = env.ADMIN_CHAT_ID || (env.POSTS && await env.POSTS.get('lit_chat'));
      if (!env.BOT_TOKEN || !chat) return json({ ok: false, error: 'sozlanmagan' }, 503);
      let b; try { b = await req.json(); } catch { return json({ ok: false }, 400); }
      const user = await checkInit(b.initData, env.BOT_TOKEN);
      if (!user) return json({ ok: false, error: 'tekshiruv' }, 401);
      const o = b.order || {};
      const name = String(b.name || '').slice(0, 80), phone = String(b.phone || '').slice(0, 30);
      if (name.length < 2 || phone.replace(/\D/g, '').length < 12) return json({ ok: false, error: 'malumot' }, 400);
      // Buyurtma raqami: ASR-0001, ASR-0002 ...
      let n = 1;
      if (env.POSTS) { n = (+(await env.POSTS.get('order_n')) || 0) + 1; await env.POSTS.put('order_n', String(n)); }
      const no = 'ASR-' + String(n).padStart(4, '0');
      const now = new Date(Date.now() + 5 * 3600e3).toISOString().slice(0, 16).replace('T', ' ');
      const lines = [
        `🧾 <b>Buyurtma № ${no}</b>`, `🕒 ${now}`, '',
        `📱 <b>${esc(o.product)}</b>${o.badge ? ' (' + esc(o.badge) + ')' : ''}`,
        ...(o.mode === 'n' ? ["• To'lov: Naqd"] : [
          `• Muddat: <b>${+o.months || 0} oy</b>`,
          `• Boshlang'ich to'lov: ${fmt(o.pre)} so'm`,
          `• Oylik to'lov: <b>${fmt(o.monthly)} so'm</b>`,
          `• Jami: ${fmt(o.total)} so'm`]),
        '', `👤 ${esc(name)}`, `📞 ${esc(phone)}`,
        user.username ? `✈️ @${esc(user.username)}` : `✈️ <a href="tg://user?id=${+user.id}">Telegram profili</a>`,
        `📍 ${esc(o.filial || '1-filial')}`];
      const r = await tg(env, 'sendMessage', { chat_id: chat, text: lines.join('\n'), parse_mode: 'HTML', disable_web_page_preview: true });
      if (!r.ok) return json({ ok: false, error: 'telegram' }, 502);
      // Filial egasiga ham yuborish (u botga havola orqali bir marta ulangan bo'lsa)
      const fn = (String(o.filial || '').match(/\d/) || ['1'])[0];
      const owner = env.POSTS && await env.POSTS.get('fil' + fn);
      if (owner) await tg(env, 'sendMessage', { chat_id: owner, text: lines.join('\n'), parse_mode: 'HTML', disable_web_page_preview: true }).catch(() => {});
      // Mijozga tasdiq xabari (bot bilan chat ochiq bo'lsa)
      await tg(env, 'sendMessage', { chat_id: user.id, text: `✅ Buyurtmangiz qabul qilindi!\n\n🧾 Buyurtma raqami: ${no}\n📱 ${o.product}\nTez orada siz bilan bog'lanamiz.\n\nASR Mebel` }).catch(() => {});
      return json({ ok: true, no });
    }

    // 2) Telegram bot xabarlari (webhook)
    if (url.pathname === '/tg' && req.method === 'POST') {
      if (req.headers.get('X-Telegram-Bot-Api-Secret-Token') !== (env.HOOK_SECRET || 'asr')) return new Response('no', { status: 403 });
      const u = await req.json().catch(() => ({})), m = u.message;
      if (m && m.text) {
        if (m.text.startsWith('/lit') && m.chat.type !== 'private' && env.POSTS) {
          await env.POSTS.put('lit_chat', String(m.chat.id));
          await tg(env, 'sendMessage', { chat_id: m.chat.id, text: `✅ Ulandi! Endi barcha buyurtmalar raqamlanib shu guruhga tushadi.\nGuruh: ${m.chat.title || m.chat.id}` });
        }
        else if (/^\/start fil[12]$/.test(m.text) && m.chat.type === 'private' && env.POSTS) {
          const k = 'fil' + m.text.slice(-1), old = await env.POSTS.get(k);
          if (old && old !== String(m.chat.id)) await tg(env, 'sendMessage', { chat_id: m.chat.id, text: "Bu filialga boshqa odam ulangan. Egasi guruhda /reset" + m.text.slice(-1) + " yozib bo'shatishi kerak." });
          else {
            await env.POSTS.put(k, String(m.chat.id));
            await tg(env, 'sendMessage', { chat_id: m.chat.id, text: `✅ Siz ${m.text.slice(-1)}-filial buyurtmalariga ulandingiz. Endi shu filialning har bir buyurtmasi sizga ham keladi.` });
            const lit = await env.POSTS.get('lit_chat');
            if (lit) await tg(env, 'sendMessage', { chat_id: lit, text: `ℹ️ ${m.text.slice(-1)}-filial buyurtmalariga ulandi: ${m.from.first_name || ''} ${m.from.username ? '@' + m.from.username : ''}` });
          }
        }
        else if (/^\/reset[12]/.test(m.text) && env.POSTS && String(m.chat.id) === await env.POSTS.get('lit_chat')) {
          await env.POSTS.delete('fil' + m.text[6]);
          await tg(env, 'sendMessage', { chat_id: m.chat.id, text: `${m.text[6]}-filial egasi bo'shatildi. Yangi egasi havolani bossin.` });
        }
        else if (m.text.startsWith('/id')) await tg(env, 'sendMessage', { chat_id: m.chat.id, text: `Bu chat raqami: ${m.chat.id}` });
        else if (m.text.startsWith('/start')) await tg(env, 'sendMessage', { chat_id: m.chat.id, text: "Assalomu alaykum! ASR Mebel do'koniga xush kelibsiz.\nMahsulotlar kanalda: @ASRMEBELBAGDAD", reply_markup: { inline_keyboard: [[{ text: "📢 Kanalni ochish", url: 'https://t.me/ASRMEBELBAGDAD' }]] } });
      }
      return new Response('ok');
    }

    // 3) Bir martalik sozlash: botni shu serverga ulash
    if (url.pathname === '/setup') {
      if (!env.BOT_TOKEN) return new Response('BOT_TOKEN hali kiritilmagan', { status: 503 });
      const r = await tg(env, 'setWebhook', { url: `${url.origin}/tg`, secret_token: env.HOOK_SECRET || 'asr', allowed_updates: ['message'] });
      return new Response(r.ok ? "✅ Bot ulandi. Endi botga /id deb yozing." : '❌ ' + r.description, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
    }
    if (url.pathname === '/diag') { const t = env.BOT_TOKEN; return new Response('bot id: ' + t.split(':')[0] + ' | uzunlik: ' + t.length + ' | ikki nuqta: ' + (t.includes(':') ? 'bor' : "yo'q") + ' | KV: ' + (env.POSTS ? 'bor' : "yo'q"), { headers: { 'Content-Type': 'text/plain; charset=utf-8' } }); }
    if (url.pathname === '/navbat') return new Response(await runQueue(env), { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
    return new Response('ASR Mebel server ishlayapti ✅', { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
  },
  async scheduled(ev, env, ctx) {
    env = { ...env, BOT_TOKEN: await pickToken(env) };
    ctx.waitUntil(runQueue(env));
  }
};
