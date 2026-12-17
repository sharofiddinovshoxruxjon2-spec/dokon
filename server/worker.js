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

const tg = (env, method, body) => fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/${method}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then(r => r.json());

export default {
  async fetch(req, env) {
    env = { ...env, BOT_TOKEN: env.BOT_TOKEN || env.Tel };
    const url = new URL(req.url);
    if (req.method === 'OPTIONS') return new Response(null, { headers: cors });

    // 1) Mini-ilovadan buyurtma
    if (url.pathname === '/order' && req.method === 'POST') {
      if (!env.BOT_TOKEN || !env.ADMIN_CHAT_ID) return json({ ok: false, error: 'sozlanmagan' }, 503);
      let b; try { b = await req.json(); } catch { return json({ ok: false }, 400); }
      const user = await checkInit(b.initData, env.BOT_TOKEN);
      if (!user) return json({ ok: false, error: 'tekshiruv' }, 401);
      const o = b.order || {};
      const name = String(b.name || '').slice(0, 80), phone = String(b.phone || '').slice(0, 30);
      if (name.length < 2 || phone.replace(/\D/g, '').length < 12) return json({ ok: false, error: 'malumot' }, 400);
      const lines = [
        '🛍 <b>Yangi buyurtma</b>', '',
        `📱 <b>${esc(o.product)}</b>${o.badge ? ' (' + esc(o.badge) + ')' : ''}`,
        ...(o.mode === 'n' ? ["• To'lov: Naqd"] : [
          `• Muddat: <b>${+o.months || 0} oy</b>`,
          `• Boshlang'ich to'lov: ${fmt(o.pre)} so'm`,
          `• Oylik to'lov: <b>${fmt(o.monthly)} so'm</b>`,
          `• Jami: ${fmt(o.total)} so'm`]),
        '', `👤 ${esc(name)}`, `📞 ${esc(phone)}`,
        user.username ? `✈️ @${esc(user.username)}` : `✈️ <a href="tg://user?id=${+user.id}">Telegram profili</a>`,
        `📍 ${esc(o.filial || '1-filial')}`];
      const r = await tg(env, 'sendMessage', { chat_id: env.ADMIN_CHAT_ID, text: lines.join('\n'), parse_mode: 'HTML', disable_web_page_preview: true });
      if (!r.ok) return json({ ok: false, error: 'telegram' }, 502);
      // Mijozga tasdiq xabari (bot bilan chat ochiq bo'lsa)
      await tg(env, 'sendMessage', { chat_id: user.id, text: `✅ Buyurtmangiz qabul qilindi!\n\n📱 ${o.product}\nTez orada siz bilan bog'lanamiz.\n\nASR Mebel` }).catch(() => {});
      return json({ ok: true });
    }

    // 2) Telegram bot xabarlari (webhook)
    if (url.pathname === '/tg' && req.method === 'POST') {
      if (req.headers.get('X-Telegram-Bot-Api-Secret-Token') !== (env.HOOK_SECRET || 'asr')) return new Response('no', { status: 403 });
      const u = await req.json().catch(() => ({})), m = u.message;
      if (m && m.text) {
        if (m.text.startsWith('/id')) await tg(env, 'sendMessage', { chat_id: m.chat.id, text: `Bu chat raqami: ${m.chat.id}` });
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
    return new Response('ASR Mebel server ishlayapti ✅', { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
  }
};
