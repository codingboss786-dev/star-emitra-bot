/* =========================================================================
   STAR E-MITRA & SK-Emitra — Enterprise WhatsApp Bot v10.0
   New in v10.0:
   • AI Voice Note Understanding (Hindi / Hinglish / Marwari Audio -> Instant Reply)
   • AI Vision Document & Job Cutting Reader (Image -> Smart Analysis + Lead Alert)
   • WhatsApp Community Integration (1-Tap Official CTA Button)
   • PIN-Protected Live Admin Web Dashboard at /dashboard
   • 1-Click Editable MS Word (.doc) Rate List at /download-price-list.doc
   • 35+ Official Services • 14 Studio Banners • Dual-Admin Control • Google Sheets
   ========================================================================= */

'use strict';

const express = require('express');
const fs = require('fs');
const path = require('path');

let sharp = null;
try {
  sharp = require('sharp');
} catch (err) {
  console.warn('[WARN] sharp unavailable — using text headers:', err.message);
}

/* -------------------------------------------------------------------------
   ENVIRONMENT & CONSTANTS
   ------------------------------------------------------------------------- */
const PORT = process.env.PORT || 3000;
const WHATSAPP_TOKEN = (process.env.WHATSAPP_TOKEN || '').trim();
const PHONE_NUMBER_ID = (process.env.PHONE_NUMBER_ID || '').trim();
const VERIFY_TOKEN = (process.env.VERIFY_TOKEN || 'staremitra2026').trim();
const GEMINI_API_KEY = (process.env.GEMINI_API_KEY || '').trim();
const GOOGLE_SHEET_WEBHOOK_URL = (process.env.GOOGLE_SHEET_WEBHOOK_URL || '').trim();
const ADMIN_DASHBOARD_PIN = (process.env.ADMIN_DASHBOARD_PIN || '7849').trim();

const GRAPH_VERSION = 'v22.0';
const GRAPH_BASE = `https://graph.facebook.com/${GRAPH_VERSION}`;
const HOSTED_URL = (
  process.env.RENDER_EXTERNAL_URL || 'https://star-emitra-bot.onrender.com'
).replace(/\/+$/, '');

const BOT_WA = '918000651016';
const OWNER_WA = '917849940660';
const OWNER_NUM = '+91 78499 40660';
const OP2_WA = '918890184215';
const OP2_NUM = '+91 88901 84215';
const ADMIN_NUMBERS = new Set([OWNER_WA, OP2_WA]);

const COMMUNITY_URL = 'https://chat.whatsapp.com/JG7ggCBYOjD9tqKcTJdUvP';
const SHOP_LAT = 26.577486;
const SHOP_LNG = 74.838831;
const SHOP_PLUS = 'HRGQ+XGW';
const SHOP_ADDR_HI =
  'अजमेर रोड, कृष्णपुरी, बड़े गणेश जी मन्दिर वाली गली, आशीष मेडिकल के पास, पटेल नगर, मदनगंज–किशनगढ़ (अजमेर), राजस्थान – 305801';
const SHOP_ADDR_EN =
  'Near Ashish Medical, Bade Ganesh Ji Mandir Wali Gali, Krishnapuri, Ajmer Road, Patel Nagar, Madanganj-Kishangarh, Ajmer, Rajasthan - 305801';
const SHOP_MAPS = `https://www.google.com/maps?q=${SHOP_LAT},${SHOP_LNG}`;
const WEBSITE = 'https://shekh-firoz.netlify.app/';
const BRAND_FOOTER = '⭐ STAR E-MITRA • SK-Emitra • किशनगढ़';
const BANNER_VERSION = 'v100';
const BANNERS_DIR = path.join(__dirname, 'banners');

/* -------------------------------------------------------------------------
   GLOBAL STATE (SESSIONS, NOTICE, DAILY STATS & LEADS)
   ------------------------------------------------------------------------- */
const seenMessages = new Set();
const SEEN_MAX = 500;
const sessions = new Map();
const SESSION_TTL_MS = 6 * 60 * 60 * 1000;
const bannerCache = new Map();
const leadCooldowns = new Map();

let activeNotice = '';
let noticeUpdatedBy = '';
let noticeUpdatedAt = '';

const recentLeads = [];
const MAX_RECENT_LEADS = 40;

let dailyStats = createFreshStats();

function createFreshStats() {
  return {
    date: todayISOIST(),
    totalMessages: 0,
    uniqueUsers: new Set(),
    leadsCount: 0,
    voiceCount: 0,
    imageCount: 0,
    serviceHits: {},
  };
}

function ensureTodayStats() {
  const today = todayISOIST();
  if (dailyStats.date !== today) {
    dailyStats = createFreshStats();
  }
}

function trackMessageStat(waId) {
  ensureTodayStats();
  dailyStats.totalMessages += 1;
  if (waId) dailyStats.uniqueUsers.add(waId);
}

function trackServiceStat(label) {
  ensureTodayStats();
  const key = String(label || 'General').slice(0, 42);
  dailyStats.serviceHits[key] = (dailyStats.serviceHits[key] || 0) + 1;
}

/* -------------------------------------------------------------------------
   EXPRESS APP
   ------------------------------------------------------------------------- */
const app = express();
app.use(express.json({ limit: '2mb' }));

/* -------------------------------------------------------------------------
   UTILITIES
   ------------------------------------------------------------------------- */
function log(...args) {
  console.log(`[${new Date().toISOString()}]`, ...args);
}

function nowIST() {
  const ist = new Date(Date.now() + 5.5 * 60 * 60 * 1000);
  const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const months = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December',
  ];
  return `${days[ist.getUTCDay()]}, ${ist.getUTCDate()} ${months[ist.getUTCMonth()]} ${ist.getUTCFullYear()} (IST)`;
}

function nowTimeIST() {
  const ist = new Date(Date.now() + 5.5 * 60 * 60 * 1000);
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  let h = ist.getUTCHours();
  const m = String(ist.getUTCMinutes()).padStart(2, '0');
  const ampm = h >= 12 ? 'PM' : 'AM';
  h = h % 12 || 12;
  return `${ist.getUTCDate()} ${months[ist.getUTCMonth()]} ${ist.getUTCFullYear()}, ${h}:${m} ${ampm}`;
}

function todayISOIST() {
  const ist = new Date(Date.now() + 5.5 * 60 * 60 * 1000);
  return `${ist.getUTCFullYear()}-${String(ist.getUTCMonth() + 1).padStart(2, '0')}-${String(ist.getUTCDate()).padStart(2, '0')}`;
}

function isAdmin(waId) {
  const digits = String(waId || '').replace(/\D/g, '');
  return ADMIN_NUMBERS.has(digits);
}

function getAdminLabel(waId) {
  const digits = String(waId || '').replace(/\D/g, '');
  if (digits === OWNER_WA) return 'Shekh Firoz';
  if (digits === OP2_WA) return 'Kaleem';
  return 'Admin';
}

function formatPhoneDisplay(waId) {
  const d = String(waId || '').replace(/\D/g, '');
  if (d.length === 12 && d.startsWith('91')) {
    return `+91 ${d.slice(2, 7)} ${d.slice(7)}`;
  }
  return d ? `+${d}` : 'Unknown';
}

function sanitizeName(raw) {
  if (!raw) return '';
  return String(raw)
    .replace(/[*_~`]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 40);
}

function escapeHtml(s) {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function safeTruncate(str, max) {
  if (!str) return '';
  const s = String(str).trim();
  if (s.length <= max) return s;
  let cut = s.slice(0, Math.max(0, max - 2)).trimEnd();
  let open = false;
  for (const ch of cut) if (ch === '*') open = !open;
  if (open) cut += '*';
  return cut + '…';
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function rememberMessage(id) {
  if (!id) return true;
  if (seenMessages.has(id)) return false;
  seenMessages.add(id);
  if (seenMessages.size > SEEN_MAX) {
    seenMessages.delete(seenMessages.values().next().value);
  }
  return true;
}

function getSession(waId) {
  const s = sessions.get(waId);
  if (!s || Date.now() - s.updatedAt > SESSION_TTL_MS) {
    const fresh = {
      turns: [],
      lastCategory: 'welcome',
      lastServiceKey: null,
      lastTopicTitle: 'STAR E-MITRA डिजिटल सेवा',
      lastTopicEn: 'E-Mitra Service',
      lastUserText: '',
      updatedAt: Date.now(),
    };
    sessions.set(waId, fresh);
    return fresh;
  }
  return s;
}

function pushTurn(waId, userText, modelText) {
  const s = getSession(waId);
  if (userText) {
    s.lastUserText = String(userText).slice(0, 200);
    s.turns.push({ role: 'user', text: String(userText).slice(0, 400) });
  }
  if (modelText) s.turns.push({ role: 'model', text: String(modelText).slice(0, 400) });
  if (s.turns.length > 12) s.turns = s.turns.slice(-12);
  s.updatedAt = Date.now();
}

setInterval(() => {
  const now = Date.now();
  for (const [k, v] of sessions) {
    if (now - v.updatedAt > SESSION_TTL_MS) sessions.delete(k);
  }
  for (const [k, ts] of leadCooldowns) {
    if (now - ts > 10 * 60 * 1000) leadCooldowns.delete(k);
  }
}, 15 * 60 * 1000).unref?.();

/* -------------------------------------------------------------------------
   WHATSAPP CLOUD API + MEDIA DOWNLOAD HELPERS
   ------------------------------------------------------------------------- */
async function waPost(payload) {
  if (!WHATSAPP_TOKEN || !PHONE_NUMBER_ID) {
    log('WA skip: missing WHATSAPP_TOKEN or PHONE_NUMBER_ID');
    return { ok: false, error: 'missing_config' };
  }
  const url = `${GRAPH_BASE}/${PHONE_NUMBER_ID}/messages`;
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 12000);
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${WHATSAPP_TOKEN}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
      signal: ctrl.signal,
    });
    clearTimeout(t);
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      const code = json?.error?.code;
      log('WA error:', res.status, JSON.stringify(json).slice(0, 360));
      return { ok: false, status: res.status, code, json };
    }
    return { ok: true, json };
  } catch (e) {
    clearTimeout(t);
    log('WA exception:', e.message);
    return { ok: false, error: e.message };
  }
}

async function downloadWhatsAppMedia(mediaId, fallbackMime = 'application/octet-stream') {
  if (!mediaId || !WHATSAPP_TOKEN) return null;
  const ctrl1 = new AbortController();
  const t1 = setTimeout(() => ctrl1.abort(), 10000);
  try {
    const metaRes = await fetch(`${GRAPH_BASE}/${mediaId}`, {
      headers: { Authorization: `Bearer ${WHATSAPP_TOKEN}` },
      signal: ctrl1.signal,
    });
    clearTimeout(t1);
    if (!metaRes.ok) {
      log('WA media metadata error:', metaRes.status);
      return null;
    }
    const meta = await metaRes.json();
    if (!meta?.url) return null;
    if (meta.file_size && meta.file_size > 10 * 1024 * 1024) {
      log('WA media too large (>10MB):', meta.file_size);
      return { tooLarge: true };
    }

    const ctrl2 = new AbortController();
    const t2 = setTimeout(() => ctrl2.abort(), 15000);
    const binRes = await fetch(meta.url, {
      headers: { Authorization: `Bearer ${WHATSAPP_TOKEN}` },
      signal: ctrl2.signal,
    });
    clearTimeout(t2);
    if (!binRes.ok) {
      log('WA media download error:', binRes.status);
      return null;
    }
    const ab = await binRes.arrayBuffer();
    const buf = Buffer.from(ab);
    const cleanMime = String(meta.mime_type || fallbackMime).split(';')[0].trim();
    return {
      base64: buf.toString('base64'),
      mimeType: cleanMime,
      size: buf.length,
    };
  } catch (e) {
    clearTimeout(t1);
    log('WA media exception:', e.message);
    return null;
  }
}

async function sendTypingAndRead(msgId) {
  if (!msgId) return;
  await waPost({
    messaging_product: 'whatsapp',
    status: 'read',
    message_id: msgId,
    typing_indicator: { type: 'text' },
  }).catch(() => {});
}

async function sendText(to, body, previewUrl = false) {
  return waPost({
    messaging_product: 'whatsapp',
    recipient_type: 'individual',
    to,
    type: 'text',
    text: { preview_url: previewUrl, body: safeTruncate(body, 3800) },
  });
}

async function sendLocation(to) {
  return waPost({
    messaging_product: 'whatsapp',
    to,
    type: 'location',
    location: {
      latitude: SHOP_LAT,
      longitude: SHOP_LNG,
      name: 'STAR E-MITRA & SK-Emitra',
      address: SHOP_ADDR_EN,
    },
  });
}

async function sendTeamContactCards(to) {
  const sharedAddress = [
    {
      street: 'Near Ashish Medical, Bade Ganesh Ji Mandir Wali Gali, Krishnapuri',
      city: 'Kishangarh',
      state: 'Rajasthan',
      zip: '305801',
      country: 'India',
      country_code: 'IN',
      type: 'WORK',
    },
  ];
  const sharedUrls = [
    { url: WEBSITE, type: 'WORK' },
    { url: SHOP_MAPS, type: 'WORK' },
  ];
  return waPost({
    messaging_product: 'whatsapp',
    to,
    type: 'contacts',
    contacts: [
      {
        name: { formatted_name: 'Shekh Firoz (STAR E-MITRA)', first_name: 'Shekh', last_name: 'Firoz' },
        org: { company: 'STAR E-MITRA & SK-Emitra', title: 'Owner • CSC • BoB BC • IIBF' },
        phones: [{ phone: OWNER_NUM, type: 'WORK', wa_id: OWNER_WA }],
        addresses: sharedAddress,
        urls: sharedUrls,
      },
      {
        name: { formatted_name: 'Kaleem (SK-Emitra)', first_name: 'Kaleem', last_name: 'SK-Emitra' },
        org: { company: 'STAR E-MITRA & SK-Emitra', title: 'Authorized Operator' },
        phones: [{ phone: OP2_NUM, type: 'WORK', wa_id: OP2_WA }],
        addresses: sharedAddress,
        urls: sharedUrls,
      },
    ],
  });
}

async function sendCtaUrl(to, { imageLink, headerText, bodyText, ctaText, url }) {
  const interactive = {
    type: 'cta_url',
    body: { text: safeTruncate(bodyText, 1020) },
    footer: { text: safeTruncate(BRAND_FOOTER, 60) },
    action: { name: 'cta_url', parameters: { display_text: safeTruncate(ctaText, 20), url } },
  };
  if (imageLink && sharp) {
    interactive.header = { type: 'image', image: { link: imageLink } };
  } else if (headerText) {
    interactive.header = { type: 'text', text: safeTruncate(headerText, 60) };
  }
  const res = await waPost({
    messaging_product: 'whatsapp',
    recipient_type: 'individual',
    to,
    type: 'interactive',
    interactive,
  });
  if (!res.ok && interactive.header?.type === 'image') {
    const fallback = {
      ...interactive,
      header: { type: 'text', text: safeTruncate(headerText || 'STAR E-MITRA', 60) },
    };
    return waPost({
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to,
      type: 'interactive',
      interactive: fallback,
    });
  }
  return res;
}

function sanitizeButtons(buttons) {
  const out = [];
  for (const b of (buttons || []).slice(0, 3)) {
    if (!b || !b.id || !b.title) continue;
    out.push({
      type: 'reply',
      reply: { id: String(b.id).slice(0, 250), title: safeTruncate(String(b.title), 20) },
    });
  }
  return out;
}

async function sendButtons(to, { imageLink, headerText, bodyText, footerText, buttons }) {
  const cleanButtons = sanitizeButtons(buttons);
  if (!cleanButtons.length) return sendText(to, bodyText || headerText || '');
  const interactive = {
    type: 'button',
    body: { text: safeTruncate(bodyText || 'STAR E-MITRA', 1020) },
    footer: { text: safeTruncate(footerText || BRAND_FOOTER, 60) },
    action: { buttons: cleanButtons },
  };
  if (imageLink && sharp) {
    interactive.header = { type: 'image', image: { link: imageLink } };
  } else if (headerText) {
    interactive.header = { type: 'text', text: safeTruncate(headerText, 60) };
  }
  const res = await waPost({
    messaging_product: 'whatsapp',
    recipient_type: 'individual',
    to,
    type: 'interactive',
    interactive,
  });
  if (!res.ok && interactive.header?.type === 'image') {
    log('Image header failed -> text fallback');
    const alt = {
      ...interactive,
      header: { type: 'text', text: safeTruncate(headerText || 'STAR E-MITRA', 60) },
    };
    return waPost({
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to,
      type: 'interactive',
      interactive: alt,
    });
  }
  return res;
}

async function sendListMenu(to, { headerText, bodyText, footerText, buttonLabel, sections }) {
  const cleanSections = [];
  let totalRows = 0;
  for (const sec of sections || []) {
    if (totalRows >= 10) break;
    const rows = [];
    for (const r of sec.rows || []) {
      if (totalRows >= 10) break;
      rows.push({
        id: String(r.id).slice(0, 200),
        title: safeTruncate(String(r.title || ''), 24),
        description: safeTruncate(String(r.description || ''), 72),
      });
      totalRows++;
    }
    if (rows.length) {
      cleanSections.push({ title: safeTruncate(String(sec.title || ''), 24), rows });
    }
  }
  if (!cleanSections.length) return sendText(to, bodyText || '');

  const interactive = {
    type: 'list',
    header: { type: 'text', text: safeTruncate(headerText || '⭐ STAR E-MITRA सेवाएँ', 60) },
    body: { text: safeTruncate(bodyText || '', 1020) },
    footer: { text: safeTruncate(footerText || BRAND_FOOTER, 60) },
    action: {
      button: safeTruncate(buttonLabel || '📋 सेवाएँ चुनें', 20),
      sections: cleanSections,
    },
  };
  return waPost({
    messaging_product: 'whatsapp',
    recipient_type: 'individual',
    to,
    type: 'interactive',
    interactive,
  });
}

/* =========================================================================
   GOOGLE SHEETS SYNC + DUAL-ADMIN WHATSAPP LEAD NOTIFICATIONS
   ========================================================================= */
async function postToGoogleSheet(payload) {
  if (!GOOGLE_SHEET_WEBHOOK_URL) return { ok: false, reason: 'not_configured' };
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 8000);
  try {
    const res = await fetch(GOOGLE_SHEET_WEBHOOK_URL, {
      method: 'POST',
      redirect: 'follow',
      signal: ctrl.signal,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    clearTimeout(t);
    const text = await res.text().catch(() => '');
    let data = null;
    try { data = JSON.parse(text); } catch {}
    if (!res.ok) {
      log('Google Sheet sync HTTP error:', res.status, text.slice(0, 200));
      return { ok: false, status: res.status };
    }
    return { ok: true, data };
  } catch (e) {
    clearTimeout(t);
    log('Google Sheet sync exception:', e.message);
    return { ok: false, error: e.message };
  }
}

async function loadSavedNoticeFromSheet() {
  if (!GOOGLE_SHEET_WEBHOOK_URL) return;
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 7000);
  try {
    const sep = GOOGLE_SHEET_WEBHOOK_URL.includes('?') ? '&' : '?';
    const res = await fetch(`${GOOGLE_SHEET_WEBHOOK_URL}${sep}action=get_notice`, {
      method: 'GET',
      redirect: 'follow',
      signal: ctrl.signal,
    });
    clearTimeout(t);
    if (!res.ok) return;
    const data = await res.json().catch(() => null);
    if (data && typeof data.notice === 'string' && data.notice.trim()) {
      activeNotice = data.notice.trim().slice(0, 180);
      noticeUpdatedBy = data.updatedBy || 'Admin';
      noticeUpdatedAt = data.updatedAt || '';
      log('Loaded persisted notice from Google Sheets ✅');
    }
  } catch (e) {
    clearTimeout(t);
    log('Notice restore skipped:', e.message);
  }
}

async function notifyAdminsAndSaveLead({
  customerWa,
  customerName,
  serviceTitle,
  source,
  note,
  forceBypassCooldown = false,
}) {
  const digits = String(customerWa || '').replace(/\D/g, '');
  const serviceClean = String(serviceTitle || 'STAR E-MITRA सेवा').slice(0, 80);
  const cooldownKey = `${digits}|${serviceClean}`;
  const now = Date.now();

  if (!forceBypassCooldown) {
    const prev = leadCooldowns.get(cooldownKey);
    if (prev && now - prev < 45 * 1000) return { ok: true, skippedCooldown: true };
    leadCooldowns.set(cooldownKey, now);
  }

  ensureTodayStats();
  dailyStats.leadsCount += 1;

  const lead = {
    action: 'add_lead',
    timestamp: nowTimeIST(),
    date: todayISOIST(),
    customerName: customerName || 'WhatsApp Customer',
    customerPhone: formatPhoneDisplay(digits),
    customerWa: digits,
    service: serviceClean,
    source: source || 'WhatsApp Bot',
    note: String(note || '').slice(0, 180),
  };

  recentLeads.unshift(lead);
  if (recentLeads.length > MAX_RECENT_LEADS) recentLeads.pop();

  const sheetPromise = postToGoogleSheet(lead);

  const waChatLink = `https://wa.me/${digits}?text=${encodeURIComponent(
    `Namaste ${lead.customerName} ji, STAR E-MITRA (Kishangarh) se baat kar rahe hain. Aapki "${lead.service}" enquiry ke liye sampark kiya hai.`
  )}`;

  const alertMsg =
    `🔔 *नई ग्राहक लीड — STAR E-MITRA*\n` +
    `━━━━━━━━━━━━━━━━━━\n` +
    `👤 *नाम:* ${lead.customerName}\n` +
    `📱 *मोबाइल:* ${lead.customerPhone}\n` +
    `📋 *सेवा:* ${lead.service}\n` +
    `📌 *स्रोत:* ${lead.source}\n` +
    (lead.note ? `💬 *विवरण:* ${lead.note}\n` : '') +
    `⏰ *समय:* ${lead.timestamp}\n\n` +
    `👉 *ग्राहक से सीधी बात करें:*\n${waChatLink}`;

  const adminDeliveries = await Promise.allSettled(
    Array.from(ADMIN_NUMBERS).map(async (adminWa) => {
      const r = await sendText(adminWa, alertMsg, false);
      if (!r.ok && r.code === 131047) {
        log(`Admin ${adminWa} 24h window closed — lead saved in Google Sheets.`);
      }
      return { adminWa, ok: r.ok, code: r.code || null };
    })
  );

  const sheetResult = await sheetPromise;
  return {
    ok: true,
    sheetSaved: sheetResult.ok,
    adminResults: adminDeliveries.map((d) => (d.status === 'fulfilled' ? d.value : { ok: false })),
  };
}

/* =========================================================================
   DUAL-ADMIN WHATSAPP COMMAND CENTER (7849940660 & 8890184215)
   ========================================================================= */
async function handleAdminCommand(from, rawText) {
  if (!isAdmin(from)) return false;
  const trimmed = String(rawText || '').trim();
  if (!trimmed.startsWith('/')) return false;

  const [cmdRaw, ...rest] = trimmed.split(/\s+/);
  const cmd = cmdRaw.toLowerCase();
  const argText = rest.join(' ').trim();
  const adminName = getAdminLabel(from);

  if (cmd === '/admin' || cmd === '/helpadmin') {
    await sendText(
      from,
      `🛡️ *STAR E-MITRA Admin Panel (v10.0)*\n` +
        `_अधिकृत ऑपरेटर: ${adminName} (Shekh Firoz & Kaleem)_\n` +
        `━━━━━━━━━━━━━━━━━━\n` +
        `📊 */stats* — आज के ग्राहक, वॉइस/फ़ोटो AI व टॉप सेवाएँ\n` +
        `📢 */notice <संदेश>* — वेलकम कार्ड पर ताज़ा सूचना लगाएं\n` +
        `🗑️ */clearnotice* — लगी हुई सूचना हटाएं\n` +
        `📋 */leads* — आज की आखिरी 5 ग्राहक लीड्स देखें\n` +
        `🧪 */testlead* — Google Sheet व दोनों नंबर्स पर अलर्ट टेस्ट\n\n` +
        `💻 *कंप्यूटर Live Dashboard (PIN: ${ADMIN_DASHBOARD_PIN}):*\n${HOSTED_URL}/dashboard\n\n` +
        `📄 *रेट लिस्ट Word फ़ाइल डाउनलोड:*\n${HOSTED_URL}/download-price-list.doc\n\n` +
        `🖨️ *काउंटर QR पोस्टर:*\n${HOSTED_URL}/qr-poster`
    );
    return true;
  }

  if (cmd === '/stats') {
    ensureTodayStats();
    const topServices = Object.entries(dailyStats.serviceHits)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([name, count], i) => `${i + 1}. ${name} (${count})`)
      .join('\n');

    const upMins = Math.floor(process.uptime() / 60);
    const upHrs = Math.floor(upMins / 60);
    const uptimeLabel = upHrs > 0 ? `${upHrs}h ${upMins % 60}m` : `${upMins}m`;

    await sendText(
      from,
      `📊 *STAR E-MITRA — आज की लाइव रिपोर्ट*\n` +
        `📅 *दिनांक:* ${nowIST()}\n` +
        `━━━━━━━━━━━━━━━━━━\n` +
        `👥 *आज के ग्राहक:* ${dailyStats.uniqueUsers.size}\n` +
        `💬 *कुल मैसेज:* ${dailyStats.totalMessages}\n` +
        `🎤 *वॉइस सवाल (AI):* ${dailyStats.voiceCount}\n` +
        `👁️ *फ़ोटो रीड (AI):* ${dailyStats.imageCount}\n` +
        `🔥 *नई लीड्स (आज):* ${dailyStats.leadsCount}\n` +
        `📑 *Google Sheets:* ${GOOGLE_SHEET_WEBHOOK_URL ? '✅ Connected' : '⚠️ सेट नहीं'}\n` +
        `⏱️ *सर्वर अपटाइम:* ${uptimeLabel}\n\n` +
        `🏆 *आज की टॉप पूछताछ:*\n${topServices || '• अभी कोई डेटा नहीं'}\n\n` +
        `📢 *सक्रिय नोटिस:* ${activeNotice ? activeNotice : 'कोई नहीं'}`
    );
    return true;
  }

  if (cmd === '/notice') {
    if (!argText) {
      await sendText(
        from,
        `📢 *ताज़ा सूचना कैसे लगाएं:*\n\nलिखकर भेजें:\n*/notice आज REET 2026 के ऑनलाइन फॉर्म शुरू हो गए हैं, तुरंत संपर्क करें!*\n\nहटाने के लिए भेजें: */clearnotice*`
      );
      return true;
    }
    activeNotice = argText.replace(/[*_~`]/g, '').slice(0, 180);
    noticeUpdatedBy = adminName;
    noticeUpdatedAt = nowTimeIST();

    const saved = await postToGoogleSheet({
      action: 'set_notice',
      notice: activeNotice,
      updatedBy: adminName,
      updatedAt: noticeUpdatedAt,
    });

    await sendText(
      from,
      `✅ *ताज़ा सूचना लाइव हो गई है!*\n\n` +
        `📢 *दिखने वाला संदेश:*\n${activeNotice}\n\n` +
        `👤 अपडेट किया: ${adminName}\n` +
        `📑 Google Sheets बैकअप: ${saved.ok ? '✅ सेव हो गया' : 'ℹ️ केवल मेमोरी में'}`
    );
    return true;
  }

  if (cmd === '/clearnotice') {
    activeNotice = '';
    noticeUpdatedBy = adminName;
    noticeUpdatedAt = nowTimeIST();
    await postToGoogleSheet({
      action: 'set_notice',
      notice: '',
      updatedBy: adminName,
      updatedAt: noticeUpdatedAt,
    });
    await sendText(from, '🗑️ *ताज़ा सूचना हटा दी गई है!* अब सामान्य वेलकम कार्ड दिखेगा।');
    return true;
  }

  if (cmd === '/leads') {
    if (!recentLeads.length) {
      await sendText(from, '📋 *हालिया लीड्स:* अभी तक कोई नई लीड दर्ज नहीं हुई है। टेस्ट के लिए */testlead* भेजें।');
      return true;
    }
    const listText = recentLeads
      .slice(0, 5)
      .map(
        (l, i) =>
          `*${i + 1}. ${l.customerName}* (${l.customerPhone})\n   📋 ${l.service} • ${l.source}\n   ⏰ ${l.timestamp}`
      )
      .join('\n\n');

    await sendText(
      from,
      `📋 *आखिरी ${Math.min(5, recentLeads.length)} ग्राहक लीड्स*\n━━━━━━━━━━━━━━━━━━\n${listText}`
    );
    return true;
  }

  if (cmd === '/testlead') {
    const res = await notifyAdminsAndSaveLead({
      customerWa: from,
      customerName: `${adminName} (Test Lead)`,
      serviceTitle: 'विवाह प्रमाण पत्र (Test)',
      source: 'Admin /testlead Command',
      note: 'v10.0 Google Sheets व Dual-Admin Alert टेस्ट सफल!',
      forceBypassCooldown: true,
    });

    const deliveryLines = (res.adminResults || [])
      .map((a) => `• ${formatPhoneDisplay(a.adminWa)}: ${a.ok ? '✅ भेजा गया' : `⚠️ Code ${a.code || 'Error'} (इस नंबर से बॉट को 1 बार Hi भेजें)`}`)
      .join('\n');

    await sendText(
      from,
      `🧪 *लीड सिस्टम टेस्ट रिपोर्ट:*\n` +
        `━━━━━━━━━━━━━━━━━━\n` +
        `📑 *Google Sheets:* ${res.sheetSaved ? '✅ लीड सेव हो गई!' : '⚠️ शीट कनेक्शन चेक करें'}\n\n` +
        `📲 *दोनों एडमिन WhatsApp अलर्ट:*\n${deliveryLines}`
    );
    return true;
  }

  return false;
}

/* =========================================================================
   STUDIO 14-BANNER SVG ENGINE
   ========================================================================= */
const BANNER_KEYS = [
  'welcome', 'aadhaar', 'cards_print', 'certificates', 'marriage',
  'birth', 'caste', 'business_tax', 'jobs_exams', 'travel_rto',
  'banking', 'pension_schemes', 'telecom', 'contact',
];

const BANNER_THEME = {
  welcome: {
    gradient: ['#041028', '#0d2a5c', '#030b1c'],
    accent: '#fbbf24', accent2: '#f59e0b',
    title: 'STAR E-MITRA', title2: '& SK-EMITRA CENTER',
    subtitle: '35+ Govt • Banking • Voice & Photo AI Desk',
    pill: '24x7 SMART AI ASSISTANT', icon: 'star',
  },
  aadhaar: {
    gradient: ['#041f3d', '#0c4a6e', '#010b1a'],
    accent: '#38bdf8', accent2: '#0ea5e9',
    title: 'AADHAAR SERVICES', title2: 'MOBILE & BAL AADHAAR',
    subtitle: 'Mobile Link | Child Aadhaar | Address & Download',
    pill: 'UIDAI SERVICE DESK', icon: 'fingerprint',
  },
  cards_print: {
    gradient: ['#1a1a2e', '#2d2d4a', '#0a0a1a'],
    accent: '#facc15', accent2: '#f59e0b',
    title: 'SMART CARDS & PVC', title2: 'PAN • JAN AADHAAR • VOTER',
    subtitle: 'ABHA | e-Shram | 5-Min HD PVC & Photo Print',
    pill: 'INSTANT SMART CARD', icon: 'chip',
  },
  certificates: {
    gradient: ['#0c3a35', '#0f766e', '#031a18'],
    accent: '#5eead4', accent2: '#14b8a6',
    title: 'GOVT CERTIFICATES', title2: 'JAMABANDI • STAMP • PV',
    subtitle: 'Income | Domicile | Police Verif. | e-Stamp',
    pill: 'OFFICIAL REVENUE DESK', icon: 'seal',
  },
  marriage: {
    gradient: ['#4a0d2a', '#9f1239', '#2d0417'],
    accent: '#fde68a', accent2: '#fbbf24',
    title: 'MARRIAGE CERTIFICATE', title2: 'VIVAH PRAMAN PATRA',
    subtitle: 'Pehchan Portal Registration | 7-15 Working Days',
    pill: 'RAJASTHAN GOVT SEVA', icon: 'rings',
  },
  birth: {
    gradient: ['#052e2b', '#065f46', '#021613'],
    accent: '#6ee7b7', accent2: '#10b981',
    title: 'BIRTH & DEATH', title2: 'CERTIFICATE SERVICES',
    subtitle: 'Pehchan Portal | New Entry | Late Registration',
    pill: 'PEHCHAN PORTAL DESK', icon: 'baby',
  },
  caste: {
    gradient: ['#3b1d06', '#92400e', '#1f0d03'],
    accent: '#fcd34d', accent2: '#f59e0b',
    title: 'CASTE & EWS', title2: 'CERTIFICATE DESK',
    subtitle: 'OBC | SC | ST | MBC | EWS - State & Central',
    pill: 'REVENUE DEPARTMENT', icon: 'shield',
  },
  business_tax: {
    gradient: ['#1e1b4b', '#3730a3', '#0f0d2e'],
    accent: '#4ade80', accent2: '#22c55e',
    title: 'BUSINESS • TAX • PF', title2: 'ITR • MSME • EPFO',
    subtitle: 'ITR Filing | Udyam | BRN | PF Withdrawal & KYC',
    pill: 'CSC BUSINESS DESK', icon: 'chart',
  },
  jobs_exams: {
    gradient: ['#2d1b4e', '#6d28d9', '#160a2b'],
    accent: '#fb923c', accent2: '#f97316',
    title: 'GOVT JOBS & EXAMS', title2: 'FORMS • IIBF • RS-CIT',
    subtitle: 'RPSC | RSSB | CET | REET | SSC | IIBF Exam Center',
    pill: 'LIVE EXAM UPDATES', icon: 'briefcase',
  },
  travel_rto: {
    gradient: ['#0c1f4a', '#1e40af', '#04102e'],
    accent: '#93c5fd', accent2: '#3b82f6',
    title: 'PASSPORT • DL • RAIL', title2: 'TRAVEL & RTO DESK',
    subtitle: 'Passport Seva | RTO RJ-42 DL | IRCTC Tickets',
    pill: 'TRAVEL & RTO SERVICES', icon: 'globe',
  },
  banking: {
    gradient: ['#1e1b3a', '#4338ca', '#0d0a24'],
    accent: '#4ade80', accent2: '#22c55e',
    title: 'BANKING & AEPS', title2: 'BANK OF BARODA BC',
    subtitle: 'New Account | Aadhaar Cash | Money Transfer',
    pill: 'BANK OF BARODA BC', icon: 'bank',
  },
  pension_schemes: {
    gradient: ['#0a3d1f', '#15803d', '#031c0d'],
    accent: '#fde68a', accent2: '#f59e0b',
    title: 'PENSION & SCHEMES', title2: 'JEEVAN PRAMAAN • KYC',
    subtitle: 'Social Pension | Life Cert | Ayushman | Scholarship',
    pill: 'WELFARE SCHEMES DESK', icon: 'heart',
  },
  telecom: {
    gradient: ['#3b0a0a', '#b91c1c', '#1a0303'],
    accent: '#fbbf24', accent2: '#f59e0b',
    title: 'SIM & TELECOM', title2: 'AIRTEL • JIO • PORT',
    subtitle: 'New SIM | MNP Number Port | Mobile & DTH Recharge',
    pill: 'TELECOM POINT', icon: 'signal',
  },
  contact: {
    gradient: ['#4a1010', '#991b1b', '#1a0505'],
    accent: '#fde68a', accent2: '#fbbf24',
    title: 'VISIT OUR CENTER', title2: 'KISHANGARH • AJMER',
    subtitle: 'Near Ashish Medical, Krishnapuri, Ajmer Road',
    pill: 'OPEN 9AM - 8PM DAILY', icon: 'pin',
  },
};

function iconSvg(name, a, a2) {
  switch (name) {
    case 'star':
      return `<path d="M50 6 L62 38 L96 38 L68 60 L80 94 L50 74 L20 94 L32 60 L4 38 L38 38 Z" fill="${a}" stroke="#fff" stroke-width="2" stroke-linejoin="round"/><circle cx="50" cy="52" r="9" fill="${a2}"/>`;
    case 'fingerprint':
      return `<circle cx="50" cy="50" r="34" fill="none" stroke="${a}" stroke-width="3.5"/><circle cx="50" cy="50" r="25" fill="none" stroke="${a}" stroke-width="3.5"/><circle cx="50" cy="50" r="16" fill="none" stroke="${a}" stroke-width="3.5"/><circle cx="50" cy="50" r="7" fill="${a2}"/>`;
    case 'chip':
      return `<rect x="14" y="28" width="72" height="44" rx="6" fill="${a}"/><rect x="24" y="42" width="20" height="16" rx="3" fill="#0b1e3a"/><rect x="52" y="42" width="26" height="4" fill="#0b1e3a"/><rect x="52" y="50" width="26" height="4" fill="#0b1e3a"/><rect x="52" y="58" width="18" height="4" fill="#0b1e3a"/><rect x="30" y="16" width="40" height="10" rx="3" fill="${a2}"/>`;
    case 'seal':
      return `<circle cx="50" cy="40" r="26" fill="none" stroke="${a}" stroke-width="4.5"/><circle cx="50" cy="40" r="18" fill="${a}" fill-opacity="0.35"/><path d="M40 40 L47 47 L62 32" stroke="#fff" stroke-width="5" fill="none" stroke-linecap="round" stroke-linejoin="round"/><path d="M34 66 L26 92 L42 82 L50 92 L58 82 L74 92 L66 66 Z" fill="${a2}"/>`;
    case 'rings':
      return `<circle cx="36" cy="56" r="22" fill="none" stroke="${a}" stroke-width="7"/><circle cx="64" cy="56" r="22" fill="none" stroke="#ffffff" stroke-width="7"/><polygon points="64,18 74,30 64,40 54,30" fill="${a}"/>`;
    case 'baby':
      return `<rect x="20" y="12" width="60" height="76" rx="8" fill="${a}" stroke="#fff" stroke-width="2"/><path d="M32 32 H68 M32 46 H68 M32 60 H54" stroke="#0b1e3a" stroke-width="4.5" stroke-linecap="round"/><circle cx="72" cy="70" r="14" fill="${a2}" stroke="#0b1e3a" stroke-width="3"/>`;
    case 'shield':
      return `<path d="M50 10 L84 24 L84 54 Q84 80 50 92 Q16 80 16 54 L16 24 Z" fill="${a}" stroke="#fff" stroke-width="2"/><path d="M35 52 L46 63 L66 40" stroke="#0b1e3a" stroke-width="7" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`;
    case 'chart':
      return `<rect x="14" y="14" width="72" height="72" rx="6" fill="none" stroke="${a}" stroke-width="4"/><rect x="24" y="54" width="12" height="22" fill="${a2}"/><rect x="44" y="40" width="12" height="36" fill="${a}"/><rect x="64" y="28" width="12" height="48" fill="${a2}"/>`;
    case 'briefcase':
      return `<rect x="12" y="34" width="76" height="48" rx="6" fill="${a}" stroke="#fff" stroke-width="2"/><rect x="34" y="22" width="32" height="14" rx="3" fill="none" stroke="${a2}" stroke-width="4"/><path d="M38 58 L47 67 L66 46" stroke="#0b1e3a" stroke-width="6" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`;
    case 'globe':
      return `<circle cx="50" cy="50" r="35" fill="none" stroke="${a}" stroke-width="4"/><ellipse cx="50" cy="50" rx="16" ry="35" fill="none" stroke="${a}" stroke-width="3"/><path d="M15 50 H85 M22 32 H78 M22 68 H78" stroke="${a2}" stroke-width="3"/>`;
    case 'bank':
      return `<path d="M50 10 L88 32 H12 Z" fill="${a}"/><rect x="20" y="38" width="8" height="40" fill="${a2}"/><rect x="36" y="38" width="8" height="40" fill="${a}"/><rect x="56" y="38" width="8" height="40" fill="${a}"/><rect x="72" y="38" width="8" height="40" fill="${a2}"/><rect x="12" y="80" width="76" height="8" fill="${a}"/>`;
    case 'heart':
      return `<path d="M50 86 L18 56 Q10 46 10 33 Q10 18 25 18 Q35 18 44 29 L50 37 L56 29 Q65 18 75 18 Q90 18 90 33 Q90 46 82 56 Z" fill="${a}"/><path d="M40 48 H60 M50 38 V58" stroke="#0b1e3a" stroke-width="7" stroke-linecap="round"/>`;
    case 'signal':
      return `<rect x="18" y="16" width="44" height="68" rx="6" fill="${a}" stroke="#fff" stroke-width="2"/><rect x="26" y="36" width="28" height="24" rx="3" fill="#0b1e3a"/><path d="M72 34 Q86 50 72 66 M80 24 Q98 50 80 76" fill="none" stroke="${a2}" stroke-width="4" stroke-linecap="round"/>`;
    case 'pin':
      return `<path d="M50 8 C34 8 22 20 22 36 C22 58 50 92 50 92 C50 92 78 58 78 36 C78 20 66 8 50 8 Z" fill="${a}" stroke="#fff" stroke-width="2"/><circle cx="50" cy="36" r="12" fill="#0b1e3a"/>`;
    default:
      return `<circle cx="50" cy="50" r="30" fill="${a}"/>`;
  }
}

function buildBannerSvg(key) {
  const t = BANNER_THEME[key] || BANNER_THEME.welcome;
  const [c1, c2, c3] = t.gradient;
  const a = t.accent;
  const a2 = t.accent2 || t.accent;
  const W = 1200;
  const H = 628;
  const esc = (s) =>
    String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

  const textX = 78;
  const title1Size = t.title.length > 18 ? 48 : 54;
  const title2Size = t.title2.length > 22 ? 32 : 36;
  const pillWidth = Math.max(270, t.pill.length * 14 + 68);
  const icon = iconSvg(t.icon, a, a2);

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="${c1}"/>
      <stop offset="0.52" stop-color="${c2}"/>
      <stop offset="1" stop-color="${c3}"/>
    </linearGradient>
    <radialGradient id="glowA" cx="0.86" cy="0.42" r="0.55">
      <stop offset="0" stop-color="${a}" stop-opacity="0.32"/>
      <stop offset="1" stop-color="${a}" stop-opacity="0"/>
    </radialGradient>
    <pattern id="grid" width="44" height="44" patternUnits="userSpaceOnUse">
      <path d="M44 0 L0 0 0 44" fill="none" stroke="#fff" stroke-opacity="0.055" stroke-width="1"/>
    </pattern>
  </defs>

  <rect width="${W}" height="${H}" fill="url(#bg)"/>
  <rect width="${W}" height="${H}" fill="url(#grid)"/>
  <rect width="${W}" height="${H}" fill="url(#glowA)"/>

  <rect x="0" y="0" width="${W}" height="9" fill="${a}"/>
  <rect x="46" y="72" width="8" height="440" rx="4" fill="${a}"/>

  <rect x="${textX}" y="78" rx="22" ry="22" width="${pillWidth}" height="44" fill="${a}" fill-opacity="0.16" stroke="${a}" stroke-width="2"/>
  <circle cx="${textX + 24}" cy="100" r="6" fill="${a}"/>
  <text x="${textX + 42}" y="107" font-family="DejaVu Sans, Liberation Sans, Arial, sans-serif" font-size="18" font-weight="700" fill="${a}" letter-spacing="1.4">${esc(t.pill)}</text>

  <text x="${textX}" y="206" font-family="DejaVu Sans, Liberation Sans, Arial, sans-serif" font-size="${title1Size}" font-weight="800" fill="#ffffff">${esc(t.title)}</text>
  <text x="${textX}" y="256" font-family="DejaVu Sans, Liberation Sans, Arial, sans-serif" font-size="${title2Size}" font-weight="700" fill="${a}">${esc(t.title2)}</text>

  <rect x="${textX}" y="280" width="180" height="4" rx="2" fill="${a}"/>
  <rect x="${textX + 190}" y="280" width="54" height="4" rx="2" fill="${a2}" fill-opacity="0.6"/>

  <text x="${textX}" y="328" font-family="DejaVu Sans, Liberation Sans, Arial, sans-serif" font-size="22" font-weight="500" fill="#e2e8f0">${esc(t.subtitle)}</text>

  <text x="${textX}" y="416" font-family="DejaVu Sans, Liberation Sans, Arial, sans-serif" font-size="25" font-weight="800" fill="${a}">STAR E-MITRA &amp; SK-EMITRA</text>
  <text x="${textX}" y="452" font-family="DejaVu Sans, Liberation Sans, Arial, sans-serif" font-size="17" font-weight="600" fill="#cbd5e1">CSC CENTER  |  BANK OF BARODA BC  |  IIBF EXAM CENTER</text>
  <text x="${textX}" y="484" font-family="DejaVu Sans, Liberation Sans, Arial, sans-serif" font-size="16" font-weight="500" fill="#94a3b8">Near Ashish Medical, Krishnapuri, Kishangarh (Raj.)  |  9AM-8PM</text>

  <circle cx="1015" cy="274" r="134" fill="none" stroke="${a}" stroke-opacity="0.16" stroke-width="2"/>
  <circle cx="1015" cy="274" r="114" fill="#000000" fill-opacity="0.36" stroke="${a}" stroke-width="5"/>
  <circle cx="1015" cy="274" r="96" fill="none" stroke="#ffffff" stroke-opacity="0.25" stroke-width="2"/>
  <g transform="translate(942.5, 201.5) scale(1.45)">${icon}</g>
  <text x="1015" y="438" text-anchor="middle" font-family="DejaVu Sans, Liberation Sans, Arial, sans-serif" font-size="15" font-weight="700" fill="${a}" letter-spacing="2">OFFICIAL DESK</text>

  <rect x="0" y="${H - 52}" width="${W}" height="52" fill="#000000" fill-opacity="0.45"/>
  <rect x="0" y="${H - 52}" width="${W}" height="2" fill="${a}"/>
  <polygon points="56,${H - 36} 59,${H - 28} 68,${H - 28} 61,${H - 23} 64,${H - 15} 56,${H - 20} 48,${H - 15} 51,${H - 23} 44,${H - 28} 53,${H - 28}" fill="${a}"/>
  <text x="78" y="${H - 19}" font-family="DejaVu Sans, Liberation Sans, Arial, sans-serif" font-size="17" font-weight="700" fill="${a}">STAR E-MITRA &amp; SK-EMITRA</text>
  <text x="${W - 46}" y="${H - 19}" text-anchor="end" font-family="DejaVu Sans, Liberation Sans, Arial, sans-serif" font-size="16" font-weight="600" fill="#e2e8f0">NEAR ASHISH MEDICAL, KRISHNAPURI, KISHANGARH</text>
</svg>`;
}

async function getBannerBuffer(key) {
  const safeKey = BANNER_THEME[key] ? key : 'welcome';
  const custom = path.join(BANNERS_DIR, `${safeKey}.png`);
  if (fs.existsSync(custom)) return fs.readFileSync(custom);
  if (bannerCache.has(safeKey)) return bannerCache.get(safeKey);
  if (!sharp) return null;
  const svg = buildBannerSvg(safeKey);
  const buf = await sharp(Buffer.from(svg, 'utf8'), { density: 144 })
    .resize(1200, 628, { fit: 'cover' })
    .png({ compressionLevel: 8 })
    .toBuffer();
  bannerCache.set(safeKey, buf);
  return buf;
}

function bannerUrl(key) {
  const safeKey = BANNER_THEME[key] ? key : 'welcome';
  return `${HOSTED_URL}/banner/${safeKey}.png?v=${BANNER_VERSION}`;
}

/* =========================================================================
   COMPLETE 35+ SERVICES CATALOG (10 MASTER CATEGORIES)
   ========================================================================= */
const CATEGORIES = {
  aadhaar: {
    bannerKey: 'aadhaar',
    titleHi: '🆔 आधार व बाल आधार',
    titleEn: 'Aadhaar Services',
    desc: 'मोबाइल नंबर लिंक | 5 वर्ष से कम बाल आधार | डाउनलोड व सुधार',
    services: ['aadhaar_mobile', 'bal_aadhaar', 'aadhaar_download'],
  },
  cards_print: {
    bannerKey: 'cards_print',
    titleHi: '🪪 स्मार्ट कार्ड व प्रिंट',
    titleEn: 'Cards & Photo Print',
    desc: 'PAN | जन आधार | वोटर | आभा | ई-श्रम | PVC व फोटो प्रिंट',
    services: ['pan_card', 'jan_aadhaar', 'abha_card', 'voter_id', 'eshram_card', 'pvc_print'],
  },
  certificates: {
    bannerKey: 'certificates',
    titleHi: '📜 प्रमाण पत्र व सत्यापन',
    titleEn: 'Govt Certificates',
    desc: 'विवाह | जन्म/मृत्यु | जाति | मूल निवास | पुलिस | जमाबंदी | स्टाम्प',
    services: ['marriage', 'birth', 'death', 'caste', 'income', 'domicile', 'police_verification', 'jamabandi', 'estamp'],
  },
  business_tax: {
    bannerKey: 'business_tax',
    titleHi: '💼 ITR, MSME, BRN व PF',
    titleEn: 'Business, Tax & PF',
    desc: 'ITR फाइलिंग | उद्यम आधार | BNR/BRN | EPFO PF निकासी',
    services: ['itr', 'udyam', 'brn', 'pf_withdrawal'],
  },
  jobs_exams: {
    bannerKey: 'jobs_exams',
    titleHi: '🔥 नौकरी, फॉर्म व कोर्स',
    titleEn: 'Jobs, IIBF & RS-CIT',
    desc: 'सरकारी भर्ती | ऑनलाइन फॉर्म | IIBF एग्जाम सेन्टर | RS-CIT',
    services: ['govt_jobs', 'iibf', 'rscit'],
  },
  travel_rto: {
    bannerKey: 'travel_rto',
    titleHi: '✈️ पासपोर्ट, DL व ट्रेन',
    titleEn: 'Travel & RTO Desk',
    desc: 'पासपोर्ट आवेदन | RTO ड्राइविंग लाइसेंस | IRCTC ट्रेन टिकट',
    services: ['passport', 'driving_license', 'train_ticket'],
  },
  banking: {
    bannerKey: 'banking',
    titleHi: '🏦 बैंकिंग व मनी ट्रांसफर',
    titleEn: 'Banking & AEPS',
    desc: 'Bank of Baroda खाता खोलना | AEPS कैश | डोमेस्टिक मनी ट्रांसफर',
    services: ['bob_account', 'aeps', 'dmt'],
  },
  pension_schemes: {
    bannerKey: 'pension_schemes',
    titleHi: '👵 पेंशन व जीवन प्रमाण',
    titleEn: 'Pension & Schemes',
    desc: 'पेंशन आवेदन व सत्यापन | जीवन प्रमाण | आयुष्मान | छात्रवृत्ति',
    services: ['pension', 'jeevan_pramaan', 'ayushman', 'scholarship'],
  },
  telecom: {
    bannerKey: 'telecom',
    titleHi: '📱 सिम, पोर्ट व रिचार्ज',
    titleEn: 'SIM & Recharge',
    desc: 'नया सिम (Airtel/Jio) | सिम पोर्ट (MNP) | मोबाइल व DTH रिचार्ज',
    services: ['new_sim', 'sim_port', 'recharge'],
  },
  contact: {
    bannerKey: 'contact',
    titleHi: '📍 दुकान पता व लोकेशन',
    titleEn: 'Shop Location',
    desc: 'आशीष मेडिकल के पास, कृष्णपुरी, किशनगढ़ | समय व लाइव मैप',
    services: ['contact'],
  },
};

const SERVICES = {
  aadhaar_mobile: {
    category: 'aadhaar',
    titleHi: 'आधार मोबाइल नंबर अपडेट',
    titleEn: 'Aadhaar Mobile Link',
    docsShort: 'मूल आधार कार्ड, नया चालू मोबाइल नंबर',
    timeShort: '24–72 घंटे (अधिकतम 7 दिन)',
    body:
      '*🆔 आधार में मोबाइल नंबर जोड़ना / अपडेट*\n\n' +
      '*✅ आवश्यक दस्तावेज़:*\n• मूल आधार कार्ड\n• नया चालू मोबाइल नंबर (OTP हेतु)\n\n' +
      '*🔍 वेरिफिकेशन प्रक्रिया:*\n• सेंटर पर बायोमेट्रिक (अंगूठा) वेरिफिकेशन अनिवार्य\n• UIDAI पोर्टल से लाइव OTP कन्फ़र्मेशन\n\n' +
      '*⏱️ अनुमानित समय:* 24–72 घंटे (अधिकतम 7 दिन)\n\n' +
      '💡 *सुझाव:* मोबाइल लिंक होने पर PAN-Aadhaar, जन आधार व बैंकिंग e-KYC सभी आसान हो जाती हैं।',
  },
  bal_aadhaar: {
    category: 'aadhaar',
    titleHi: '5 वर्ष से कम बच्चों का आधार',
    titleEn: 'Bal Aadhaar (Under 5 Yrs)',
    docsShort: 'बच्चे का जन्म प्रमाण पत्र, माता/पिता का मूल आधार',
    timeShort: '7 से 15 कार्यदिवस',
    body:
      '*👶 5 वर्ष से कम बच्चों का नया आधार (बाल आधार)*\n\n' +
      '*✅ आवश्यक दस्तावेज़:*\n• बच्चे का मूल जन्म प्रमाण पत्र (Birth Certificate)\n• माता या पिता का मूल आधार कार्ड (जिनकी बायोमेट्रिक लगेगी)\n\n' +
      '*🔍 वेरिफिकेशन प्रक्रिया:*\n• बच्चे की लाइव फोटो + माता/पिता का बायोमेट्रिक सत्यापन\n\n' +
      '*⏱️ अनुमानित समय:* 7 से 15 कार्यदिवस\n\n' +
      '💡 *सुझाव:* यदि जन्म प्रमाण पत्र अभी नहीं बना है या जन आधार में नाम जोड़ना है, तो वह भी हमारे यहाँ एक साथ हो जाएगा।',
  },
  aadhaar_download: {
    category: 'aadhaar',
    titleHi: 'आधार डाउनलोड व पता सुधार',
    titleEn: 'Aadhaar Download & Update',
    docsShort: 'आधार नंबर + OTP, पते का वैध प्रमाण (पता सुधार हेतु)',
    timeShort: 'डाउनलोड 5 मिनट | सुधार 7–15 दिन',
    body:
      '*🆔 आधार डाउनलोड व पता सुधार*\n\n' +
      '*✅ आवश्यक दस्तावेज़:*\n• आधार नंबर व लिंक मोबाइल पर OTP\n• पता सुधार हेतु वैध प्रमाण (बिजली बिल / राशन कार्ड / जन आधार / वोटर ID)\n\n' +
      '*🔍 वेरिफिकेशन प्रक्रिया:*\n• Aadhaar OTP व UIDAI ऑनलाइन डॉक्यूमेंट सत्यापन\n\n' +
      '*⏱️ अनुमानित समय:* डाउनलोड तुरंत (5 मिनट) | पता सुधार 7–15 दिन\n\n' +
      '💡 *सुझाव:* डाउनलोड के साथ ही 5 मिनट में वाटरप्रूफ HD PVC कार्ड भी प्रिंट करवाएँ।',
  },
  pan_card: {
    category: 'cards_print',
    titleHi: 'पैन कार्ड (NSDL / UTI)',
    titleEn: 'PAN Card Service',
    docsShort: 'आधार कार्ड, 2 रंगीन फोटो, हस्ताक्षर',
    timeShort: 'E-PAN 2–3 दिन | कार्ड 10–15 दिन',
    body:
      '*🪪 पैन कार्ड — नया / सुधार / खोया हुआ री-प्रिंट*\n\n' +
      '*✅ आवश्यक दस्तावेज़:*\n• आधार कार्ड + 2 पासपोर्ट साइज़ रंगीन फोटो\n• सफ़ेद कागज़ पर हस्ताक्षर (सुधार हेतु पुराना पैन नंबर)\n\n' +
      '*🔍 वेरिफिकेशन प्रक्रिया:*\n• आधार OTP या बायोमेट्रिक e-KYC (NSDL / UTI पोर्टल)\n\n' +
      '*⏱️ अनुमानित समय:* E-PAN 2–3 दिन | फिजिकल कार्ड 10–15 दिन\n\n' +
      '💡 *सुझाव:* पैन कार्ड के साथ *ITR फाइलिंग* व *उद्यम (MSME)* रजिस्ट्रेशन की सुविधा भी उपलब्ध है।',
  },
  jan_aadhaar: {
    category: 'cards_print',
    titleHi: 'जन आधार कार्ड सेवा',
    titleEn: 'Jan Aadhaar Card',
    docsShort: 'परिवार के आधार कार्ड, बैंक पासबुक, जन्म/विवाह प्रमाण',
    timeShort: 'प्रिंट तुरंत | अपडेट 7–15 दिन',
    body:
      '*🪪 जन आधार — नया / नाम जोड़ना / सुधार / प्रिंट*\n\n' +
      '*✅ आवश्यक दस्तावेज़:*\n• परिवार के सभी सदस्यों के आधार कार्ड व बैंक पासबुक\n• नए सदस्य के लिए जन्म/विवाह प्रमाण पत्र व मुखिया की फोटो\n\n' +
      '*🔍 वेरिफिकेशन प्रक्रिया:*\n• जन आधार पोर्टल पर OTP/बायोमेट्रिक व विभागीय अनुमोदन\n\n' +
      '*⏱️ अनुमानित समय:* प्रिंट तुरंत | नाम जोड़ना/सुधार 7–15 कार्यदिवस\n\n' +
      '💡 *सुझाव:* जन आधार अपडेट रखने से पेंशन, आयुष्मान व छात्रवृत्ति बिना रुकावट मिलती है।',
  },
  abha_card: {
    category: 'cards_print',
    titleHi: 'आभा (ABHA) हेल्थ कार्ड',
    titleEn: 'ABHA Health Card',
    docsShort: 'आधार कार्ड व लिंक मोबाइल नंबर',
    timeShort: 'तुरंत 5 मिनट',
    body:
      '*🏥 आभा कार्ड (ABHA Digital Health ID)*\n\n' +
      '*✅ आवश्यक दस्तावेज़:*\n• आधार कार्ड व आधार से लिंक मोबाइल नंबर\n\n' +
      '*🔍 वेरिफिकेशन प्रक्रिया:*\n• Aadhaar OTP द्वारा तुरंत ऑनलाइन सत्यापन\n\n' +
      '*⏱️ अनुमानित समय:* तुरंत 5 मिनट (डिजिटल + HD PVC प्रिंट उपलब्ध)\n\n' +
      '💡 *सुझाव:* आभा कार्ड के साथ *आयुष्मान कार्ड* भी बनवाकर सुरक्षित PVC प्रिंट ले जाएं।',
  },
  voter_id: {
    category: 'cards_print',
    titleHi: 'वोटर आईडी कार्ड',
    titleEn: 'Voter ID Card',
    docsShort: 'आधार, फोटो, आयु प्रमाण, परिवार वोटर ID',
    timeShort: 'डाउनलोड 5 मिनट | नया 15–30 दिन',
    body:
      '*🗳️ वोटर आईडी — नया / सुधार / डाउनलोड*\n\n' +
      '*✅ आवश्यक दस्तावेज़:*\n• आधार कार्ड, पासपोर्ट फोटो व आयु प्रमाण (10वीं मार्कशीट/जन्म प्रमाण)\n• परिवार के किसी एक सदस्य का वोटर ID नंबर\n\n' +
      '*🔍 वेरिफिकेशन प्रक्रिया:*\n• निर्वाचन आयोग पोर्टल आवेदन + स्थानीय BLO सत्यापन\n\n' +
      '*⏱️ अनुमानित समय:* डाउनलोड तुरंत (5 मिनट) | नया कार्ड 15–30 दिन\n\n' +
      '💡 *सुझाव:* डाउनलोड होते ही मज़बूत वाटरप्रूफ HD PVC कार्ड प्रिंट करवा सकते हैं।',
  },
  eshram_card: {
    category: 'cards_print',
    titleHi: 'ई-श्रम कार्ड (e-Shram)',
    titleEn: 'e-Shram Card',
    docsShort: 'आधार कार्ड, बैंक पासबुक, नॉमिनी विवरण',
    timeShort: 'तुरंत 5 मिनट',
    body:
      '*👷 ई-श्रम कार्ड (असंगठित कामगार)*\n\n' +
      '*✅ आवश्यक दस्तावेज़:*\n• आधार कार्ड (मोबाइल लिंक या बायोमेट्रिक)\n• बैंक खाता पासबुक व नॉमिनी का विवरण\n\n' +
      '*🔍 वेरिफिकेशन प्रक्रिया:*\n• श्रम मंत्रालय पोर्टल पर Aadhaar OTP / बायोमेट्रिक KYC\n\n' +
      '*⏱️ अनुमानित समय:* तुरंत 5 मिनट (प्रिंट व लेमिनेशन सहित)\n\n' +
      '💡 *सुझाव:* ई-श्रम कार्ड से सरकारी श्रमिक योजनाओं व दुर्घटना बीमा का लाभ मिलता है।',
  },
  pvc_print: {
    category: 'cards_print',
    titleHi: 'HD PVC, फोटो व प्रिंट सेवा',
    titleEn: 'HD PVC & Photo Printing',
    docsShort: 'डिजिटल कार्ड / फोटो (पासपोर्ट, पोस्टकार्ड, A4, लेमिनेशन)',
    timeShort: 'तुरंत 5 मिनट',
    body:
      '*🖨️ HD PVC कार्ड, फोटो व कलर प्रिंटिंग*\n\n' +
      '*✅ उपलब्ध सेवाएँ:*\n• वाटरप्रूफ HD PVC कार्ड (आधार, PAN, जन आधार, DL, RC, वोटर, आयुष्मान)\n• पासपोर्ट साइज़, पोस्टकार्ड साइज़ एवं A4 साइज़ फोटो\n• कलर प्रिंट, प्रिंट आउट एवं लेमिनेशन\n\n' +
      '*🔍 वेरिफिकेशन:* डिजिटल डाउनलोड हेतु आवश्यक होने पर OTP सत्यापन\n' +
      '*⏱️ अनुमानित समय:* तुरंत 5 मिनट में तैयार\n\n' +
      '💡 *सुझाव:* सरकारी भर्ती फॉर्म व पासपोर्ट के लिए उच्च क्वालिटी पासपोर्ट/पोस्टकार्ड फोटो तुरंत पाएं।',
  },
  marriage: {
    category: 'certificates',
    bannerKey: 'marriage',
    titleHi: 'विवाह प्रमाण पत्र',
    titleEn: 'Marriage Certificate',
    docsShort: 'वर-वधू आधार, जन आधार, आयु प्रमाण, शादी कार्ड/निकाहनामा, 2 संयुक्त फोटो, 2 गवाह',
    timeShort: '7 से 15 कार्यदिवस',
    body:
      '*💍 विवाह प्रमाण पत्र (राजस्थान सरकार)*\n\n' +
      '*✅ आवश्यक दस्तावेज़:*\n• वर व वधू दोनों का आधार, जन आधार व आयु प्रमाण (10वीं मार्कशीट/जन्म प्रमाण)\n• शादी का कार्ड / निकाहनामा + शादी की 2 संयुक्त फोटो\n• 2 गवाहों (Witness) के आधार कार्ड व पासपोर्ट फोटो\n\n' +
      '*🔍 वेरिफिकेशन प्रक्रिया:*\n• पहचान पोर्टल ऑनलाइन आवेदन + नगर परिषद/पंचायत वेरिफिकेशन\n\n' +
      '*⏱️ अनुमानित समय:* 7 से 15 कार्यदिवस\n\n' +
      '💡 *सुझाव:* विवाह प्रमाण पत्र बनते ही पत्नी का नाम *जन आधार* में जुड़वाने व *आधार पता* अपडेट की सुविधा भी उपलब्ध है।',
  },
  birth: {
    category: 'certificates',
    bannerKey: 'birth',
    titleHi: 'जन्म प्रमाण पत्र',
    titleEn: 'Birth Certificate',
    docsShort: 'अस्पताल डिस्चार्ज कार्ड, माता-पिता आधार व जन आधार (1 वर्ष से पुराने पर शपथ पत्र)',
    timeShort: '7 से 15 कार्यदिवस',
    body:
      '*📜 जन्म प्रमाण पत्र (पहचान पोर्टल)*\n\n' +
      '*✅ आवश्यक दस्तावेज़:*\n• अस्पताल का डिस्चार्ज कार्ड / जन्म पर्ची\n• माता-पिता का आधार कार्ड, जन आधार व विवाह प्रमाण/राशन कार्ड\n• _1 वर्ष से पुराने जन्म पर शपथ पत्र (नोटरी) व स्कूल रिकॉर्ड अनिवार्य_\n\n' +
      '*🔍 वेरिफिकेशन प्रक्रिया:*\n• अस्पताल रिकॉर्ड मिलान + नगर परिषद/ग्राम पंचायत अनुमोदन\n\n' +
      '*⏱️ अनुमानित समय:* 7 से 15 कार्यदिवस (पुराने केस में 15–30 दिन)\n\n' +
      '💡 *सुझाव:* जन्म प्रमाण के साथ ही *5 वर्ष से कम बच्चे का बाल आधार* भी हमारे सेंटर पर बनवाएँ।',
  },
  death: {
    category: 'certificates',
    bannerKey: 'birth',
    titleHi: 'मृत्यु प्रमाण पत्र',
    titleEn: 'Death Certificate',
    docsShort: 'अस्पताल/श्मशान पर्ची, मृतक व आवेदक का आधार',
    timeShort: '7 से 15 कार्यदिवस',
    body:
      '*📜 मृत्यु प्रमाण पत्र (पहचान पोर्टल)*\n\n' +
      '*✅ आवश्यक दस्तावेज़:*\n• अस्पताल का मृत्यु प्रमाण / मेडिकल स्लिप (या श्मशान/कब्रिस्तान रसीद)\n• मृतक का आधार कार्ड व आवेदक का आधार कार्ड\n\n' +
      '*🔍 वेरिफिकेशन प्रक्रिया:*\n• पहचान पोर्टल आवेदन + नगर परिषद/ग्राम पंचायत सत्यापन\n\n' +
      '*⏱️ अनुमानित समय:* 7 से 15 कार्यदिवस\n\n' +
      '💡 *सुझाव:* मृत्यु प्रमाण के बाद विधवा पेंशन आवेदन व जन आधार अपडेट में भी हम पूरी सहायता करते हैं।',
  },
  caste: {
    category: 'certificates',
    bannerKey: 'caste',
    titleHi: 'जाति व EWS प्रमाण पत्र',
    titleEn: 'Caste & EWS Certificate',
    docsShort: 'आधार, जन आधार, 2 फोटो, पिता जाति/जमाबंदी, 10वीं मार्कशीट, 2 अधिकारी हस्ताक्षर',
    timeShort: '5 से 10 कार्यदिवस',
    body:
      '*🏛️ जाति व EWS प्रमाण पत्र (State & Central)*\n\n' +
      '*✅ आवश्यक दस्तावेज़:*\n• आवेदक का आधार, जन आधार, 2 फोटो, राशन कार्ड व 10वीं मार्कशीट\n• पिता का जाति प्रमाण / पुराना ज़मीन रिकॉर्ड (जमाबंदी)\n• EWS हेतु आय प्रमाण पत्र + 2 राजपत्रित अधिकारियों के हस्ताक्षर वाला फॉर्म\n\n' +
      '*🔍 वेरिफिकेशन प्रक्रिया:*\n• ई-मित्र ऑनलाइन आवेदन + पटवारी/तहसीलदार डिजिटल सत्यापन\n\n' +
      '*⏱️ अनुमानित समय:* 5 से 10 कार्यदिवस\n\n' +
      '💡 *सुझाव:* सरकारी भर्तियों के लिए जाति, मूल निवास व आय प्रमाण एक साथ तैयार रखें।',
  },
  income: {
    category: 'certificates',
    titleHi: 'आय प्रमाण पत्र (1 व 4 पेज)',
    titleEn: 'Income Certificate',
    docsShort: 'मुखिया का आधार, जन आधार, फोटो, राशन कार्ड, स्वघोषणा नोटरी',
    timeShort: '1 से 2 कार्यदिवस',
    body:
      '*📄 आय प्रमाण पत्र (1 पेज व 4 पेज)*\n\n' +
      '*✅ आवश्यक दस्तावेज़:*\n• परिवार के मुखिया का आधार, जन आधार, फोटो व राशन कार्ड\n• आय स्वघोषणा फॉर्म (दुकान पर उपलब्ध)\n\n' +
      '*🔍 वेरिफिकेशन प्रक्रिया:*\n• 2 उत्तरदायी व्यक्तियों के हस्ताक्षर व नोटरी सत्यापन + ऑनलाइन अपलोड\n\n' +
      '*⏱️ अनुमानित समय:* 1 से 2 कार्यदिवस\n\n' +
      '💡 *सुझाव:* छात्रवृत्ति, EWS व सरकारी योजनाओं के लिए आय प्रमाण सबसे पहले ज़रूरी होता है।',
  },
  domicile: {
    category: 'certificates',
    titleHi: 'मूल निवास प्रमाण पत्र',
    titleEn: 'Domicile Certificate',
    docsShort: 'आधार, जन आधार, 2 फोटो, 10 वर्ष निवास प्रमाण, 2 अधिकारी हस्ताक्षर',
    timeShort: '5 से 10 कार्यदिवस',
    body:
      '*📄 मूल निवास / बोनाफाइड प्रमाण पत्र*\n\n' +
      '*✅ आवश्यक दस्तावेज़:*\n• आधार कार्ड, जन आधार, 2 फोटो व 10 वर्ष पुराना निवास प्रमाण (राशन कार्ड/बिजली बिल/मार्कशीट)\n• 2 राजपत्रित अधिकारियों के हस्ताक्षर वाला ऑफलाइन फॉर्म\n\n' +
      '*🔍 वेरिफिकेशन प्रक्रिया:*\n• ई-मित्र आवेदन + पटवारी व तहसीलदार ऑनलाइन सत्यापन\n\n' +
      '*⏱️ अनुमानित समय:* 5 से 10 कार्यदिवस\n\n' +
      '💡 *सुझाव:* मूल निवास के साथ जाति व आय प्रमाण एक साथ बनवाकर समय बचाएँ।',
  },
  police_verification: {
    category: 'certificates',
    bannerKey: 'certificates',
    titleHi: 'पुलिस वेरिफिकेशन / चरित्र प्रमाण',
    titleEn: 'Police Verification',
    docsShort: 'आधार, जन आधार, फोटो, SSO ID, निवास प्रमाण',
    timeShort: '7 से 15 कार्यदिवस',
    body:
      '*🛡️ पुलिस वेरिफिकेशन (Character Certificate)*\n\n' +
      '*✅ आवश्यक दस्तावेज़:*\n• आधार कार्ड, जन आधार, पासपोर्ट फोटो व SSO ID\n• निवास प्रमाण (राशन कार्ड / बिजली बिल)\n\n' +
      '*🔍 वेरिफिकेशन प्रक्रिया:*\n• राजस्थान पुलिस पोर्टल आवेदन + स्थानीय पुलिस थाने द्वारा भौतिक सत्यापन\n\n' +
      '*⏱️ अनुमानित समय:* 7 से 15 कार्यदिवस\n\n' +
      '💡 *सुझाव:* सरकारी/प्राइवेट जॉब, किरायेदार सत्यापन व पासपोर्ट के लिए पुलिस वेरिफिकेशन अनिवार्य है।',
  },
  jamabandi: {
    category: 'certificates',
    titleHi: 'जमाबंदी नकल (अपना खाता)',
    titleEn: 'Jamabandi Land Record',
    docsShort: 'गाँव/पटवार हल्का का नाम, खसरा/खाता संख्या, आधार',
    timeShort: 'तुरंत 5 मिनट',
    body:
      '*🏞️ डिजिटल हस्ताक्षरित जमाबंदी नकल*\n\n' +
      '*✅ आवश्यक जानकारी:*\n• गाँव/पटवार हल्का का नाम व खसरा या खाता संख्या\n• आवेदक का आधार कार्ड\n\n' +
      '*🔍 वेरिफिकेशन प्रक्रिया:*\n• राजस्थान राजस्व विभाग (अपना खाता) पोर्टल से डिजिटल साइन नकल\n\n' +
      '*⏱️ अनुमानित समय:* तुरंत 5 मिनट (प्रिंट सहित)\n\n' +
      '💡 *सुझाव:* बैंक लोन, जाति प्रमाण व प्रॉपर्टी कार्य हेतु *ई-स्टाम्प पेपर* भी यहीं तुरंत उपलब्ध है।',
  },
  estamp: {
    category: 'certificates',
    titleHi: 'ई-स्टाम्प पेपर (e-Stamp)',
    titleEn: 'e-Stamp Paper',
    docsShort: 'दोनों पक्षों का नाम/आधार, स्टाम्प राशि व उद्देश्य',
    timeShort: 'तुरंत 5 मिनट',
    body:
      '*📜 आधिकारिक ई-स्टाम्प पेपर*\n\n' +
      '*✅ आवश्यक जानकारी:*\n• प्रथम व द्वितीय पक्षकार का नाम व आधार कार्ड\n• स्टाम्प मूल्य (₹50 / ₹100 / ₹500 आदि) व उद्देश्य (शपथ पत्र/एग्रीमेंट)\n\n' +
      '*🔍 वेरिफिकेशन प्रक्रिया:*\n• SHCIL / राजस्थान ई-ग्रास पोर्टल से बारकोड सत्यापित प्रिंट\n\n' +
      '*⏱️ अनुमानित समय:* तुरंत 5 मिनट\n\n' +
      '💡 *सुझाव:* किरायानामा, शपथ पत्र व *जमाबंदी नकल* एक ही काउंटर पर तुरंत पाएं।',
  },
  itr: {
    category: 'business_tax',
    titleHi: 'ITR (इनकम टैक्स रिटर्न) फाइलिंग',
    titleEn: 'ITR Filing',
    docsShort: 'PAN, आधार (OTP), Form-16 या 1 वर्ष बैंक स्टेटमेंट',
    timeShort: 'उसी दिन (Same-Day Filing)',
    body:
      '*💼 ITR फाइलिंग (Income Tax Return)*\n\n' +
      '*✅ आवश्यक दस्तावेज़:*\n• पैन कार्ड व आधार कार्ड (मोबाइल लिंक)\n• Form-16 (नौकरीपेशा हेतु) या पिछले 1 वर्ष का बैंक स्टेटमेंट\n\n' +
      '*🔍 वेरिफिकेशन प्रक्रिया:*\n• इनकम टैक्स पोर्टल पर Aadhaar OTP द्वारा तुरंत e-Verify\n\n' +
      '*⏱️ अनुमानित समय:* उसी दिन (Same-Day Filing + पक्की रसीद)\n\n' +
      '💡 *सुझाव:* बैंक लोन, वीज़ा व TDS रिफ़ंड के लिए समय पर ITR फाइल करना बहुत लाभदायक है।',
  },
  udyam: {
    category: 'business_tax',
    titleHi: 'उद्यम आधार (MSME)',
    titleEn: 'Udyam MSME Registration',
    docsShort: 'आधार (OTP), PAN, बैंक विवरण, दुकान का पता',
    timeShort: 'तुरंत 10 मिनट',
    body:
      '*🏭 उद्यम आधार (MSME) रजिस्ट्रेशन*\n\n' +
      '*✅ आवश्यक दस्तावेज़:*\n• मालिक का आधार (मोबाइल लिंक), पैन कार्ड व बैंक खाता विवरण\n• दुकान/बिज़नेस का नाम व पूरा पता\n\n' +
      '*🔍 वेरिफिकेशन प्रक्रिया:*\n• Udyam MSME सरकारी पोर्टल पर Aadhaar OTP सत्यापन\n\n' +
      '*⏱️ अनुमानित समय:* तुरंत 10 मिनट में सर्टिफिकेट तैयार\n\n' +
      '💡 *सुझाव:* बिज़नेस लोन व सरकारी सब्सिडी के लिए उद्यम के साथ *BRN रजिस्ट्रेशन* भी करवाएँ।',
  },
  brn: {
    category: 'business_tax',
    titleHi: 'BRN / BNR रजिस्ट्रेशन',
    titleEn: 'BRN Registration',
    docsShort: 'आधार, PAN, जन आधार, दुकान बिजली बिल',
    timeShort: '3 से 7 कार्यदिवस',
    body:
      '*📋 BRN / BNR (राजस्थान बिज़नेस रजिस्ट्रेशन)*\n\n' +
      '*✅ आवश्यक दस्तावेज़:*\n• आधार कार्ड, पैन कार्ड व जन आधार\n• दुकान/व्यवसाय का पता व बिजली बिल\n\n' +
      '*🔍 वेरिफिकेशन प्रक्रिया:*\n• राजस्थान सांख्यिकी विभाग (SSO पोर्टल) द्वारा ऑनलाइन सत्यापन\n\n' +
      '*⏱️ अनुमानित समय:* 3 से 7 कार्यदिवस\n\n' +
      '💡 *सुझाव:* दुकान के करंट अकाउंट व लोन के लिए BRN + *उद्यम (MSME)* दोनों एक साथ बनवाएँ।',
  },
  pf_withdrawal: {
    category: 'business_tax',
    titleHi: 'EPFO से PF निकासी व KYC',
    titleEn: 'EPFO PF Withdrawal',
    docsShort: 'UAN नंबर, आधार (OTP), PAN, बैंक पासबुक/चेक',
    timeShort: 'क्लेम तुरंत | राशि 5–15 दिन',
    body:
      '*💰 EPFO से PF निकासी (Advance / Full & KYC)*\n\n' +
      '*✅ आवश्यक दस्तावेज़:*\n• UAN नंबर व पासवर्ड (नहीं पता तो रीसेट हो जाएगा)\n• आधार (मोबाइल लिंक), पैन कार्ड व बैंक पासबुक/कैंसिल चेक\n\n' +
      '*🔍 वेरिफिकेशन प्रक्रिया:*\n• EPFO पोर्टल पर Aadhaar OTP + बैंक/एम्प्लॉयर KYC सत्यापन\n\n' +
      '*⏱️ अनुमानित समय:* क्लेम आवेदन तुरंत | खाते में राशि 5–15 कार्यदिवस\n\n' +
      '💡 *सुझाव:* नाम या जन्मतिथि मिसमैच सुधार व UAN KYC अपडेट भी हमारे सेंटर पर किए जाते हैं।',
  },
  govt_jobs: {
    category: 'jobs_exams',
    titleHi: 'सरकारी नौकरी व ऑनलाइन फॉर्म',
    titleEn: 'Government Jobs & Forms',
    docsShort: 'SSO ID/OTR, 10वीं/12वीं मार्कशीट, जाति/EWS/मूल, फोटो व साइन',
    timeShort: 'तुरंत 10–15 मिनट',
    body:
      '*🔥 सरकारी नौकरी, ऑनलाइन फॉर्म व परीक्षा अपडेट*\n\n' +
      '*✅ उपलब्ध सेवाएँ:*\n• RPSC, RSSB, REET, CET, SSC, रेलवे, पुलिस, पटवारी, NEET/JEE ऑनलाइन फॉर्म\n• SSO OTR रजिस्ट्रेशन, एडमिट कार्ड व रिज़ल्ट डाउनलोड\n\n' +
      '*✅ ज़रूरी दस्तावेज़:* SSO ID, 10वीं/12वीं मार्कशीट, जाति/EWS/मूल निवास, फोटो व हस्ताक्षर\n' +
      '*⏱️ समय:* तुरंत 10–15 मिनट (प्रिंटेड रसीद सहित)\n\n' +
      '📢 *रोज़ाना नई भर्ती व एडमिट कार्ड अलर्ट के लिए हमारी WhatsApp Community से जुड़ें!*\n' +
      '💬 किसी खास परीक्षा की तारीख या रिज़ल्ट पूछने के लिए बोलकर या लिखकर भेजें!',
  },
  iibf: {
    category: 'jobs_exams',
    titleHi: 'IIBF EXAM सेन्टर (Authorized)',
    titleEn: 'IIBF Exam Center',
    docsShort: 'आधार, PAN, 10वीं/12वीं मार्कशीट, पासपोर्ट फोटो',
    timeShort: 'रजिस्ट्रेशन व स्लॉट बुकिंग तुरंत',
    body:
      '*🎓 अधिकृत IIBF BC/BF परीक्षा केंद्र*\n\n' +
      'हमारा सेंटर *IIBF (बैंकिंग BC/BF परीक्षा)* का अधिकृत एग्जाम सेन्टर है — रजिस्ट्रेशन से लेकर परीक्षा तक सब यहीं होता है!\n\n' +
      '*✅ आवश्यक दस्तावेज़:*\n• आधार कार्ड, पैन कार्ड, 10वीं/12वीं मार्कशीट व पासपोर्ट फोटो\n\n' +
      '*🔍 वेरिफिकेशन प्रक्रिया:*\n• IIBF पोर्टल रजिस्ट्रेशन + परीक्षा के दिन लाइव बायोमेट्रिक व फोटो ID सत्यापन\n\n' +
      '*⏱️ अनुमानित समय:* रजिस्ट्रेशन व स्लॉट बुकिंग तुरंत\n\n' +
      '💡 *सुझाव:* बैंक BC/ई-मित्र बैंकिंग शुरू करने के लिए IIBF सर्टिफिकेट अनिवार्य है।',
  },
  rscit: {
    category: 'jobs_exams',
    titleHi: 'RS-CIT कंप्यूटर कोर्स',
    titleEn: 'RS-CIT Course',
    docsShort: '10वीं मार्कशीट, आधार कार्ड, 2 पासपोर्ट फोटो',
    timeShort: '3 माह कोर्स (हर महीने नया बैच)',
    body:
      '*💻 RS-CIT कंप्यूटर कोर्स (CSC Academy)*\n\n' +
      '*✅ आवश्यक दस्तावेज़:*\n• 10वीं की मार्कशीट, आधार कार्ड व 2 पासपोर्ट साइज़ फोटो\n\n' +
      '*🔍 वेरिफिकेशन प्रक्रिया:*\n• VMOU (कोटा) / RKCL पोर्टल पर ऑनलाइन एडमिशन व बायोमेट्रिक उपस्थिति\n\n' +
      '*⏱️ अवधि व बैच:* 3 माह का प्रमाणित कोर्स (हर महीने नया बैच शुरू)\n\n' +
      '💡 *सुझाव:* राजस्थान की लगभग सभी सरकारी भर्तियों (पटवारी, LDC, पुलिस, सूचना सहायक) में RS-CIT अनिवार्य है।',
  },
  passport: {
    category: 'travel_rto',
    titleHi: 'पासपोर्ट आवेदन (Fresh / Renewal)',
    titleEn: 'Passport Application',
    docsShort: 'आधार, PAN, 10वीं मार्कशीट/जन्म प्रमाण (पुराना पासपोर्ट यदि रिन्यूअल)',
    timeShort: 'सामान्य 15–30 दिन | तत्काल 3–7 दिन',
    body:
      '*🛂 पासपोर्ट आवेदन (नया / रिन्यूअल / तत्काल)*\n\n' +
      '*✅ आवश्यक दस्तावेज़:*\n• आधार कार्ड, पैन कार्ड व 10वीं मार्कशीट (ECNR हेतु) / जन्म प्रमाण पत्र\n• रिन्यूअल हेतु पुराना पासपोर्ट\n\n' +
      '*🔍 वेरिफिकेशन प्रक्रिया:*\n• ऑनलाइन आवेदन + अजमेर/जयपुर PSK अपॉइंटमेंट + पुलिस वेरिफिकेशन\n\n' +
      '*⏱️ अनुमानित समय:* सामान्य 15–30 दिन | तत्काल 3–7 दिन\n\n' +
      '💡 *सुझाव:* पासपोर्ट आवेदन के साथ *पुलिस वेरिफिकेशन* व डॉक्यूमेंट चेकलिस्ट की पूरी गाइडेंस यहीं मिलती है।',
  },
  driving_license: {
    category: 'travel_rto',
    titleHi: 'ड्राइविंग लाइसेंस (RTO RJ-42)',
    titleEn: 'Driving License (RTO)',
    docsShort: 'आधार (18+), लिंक मोबाइल, 10वीं मार्कशीट (40+ पर फॉर्म-1A)',
    timeShort: 'लर्निंग 1–3 दिन | पक्का 30–45 दिन',
    body:
      '*🚗 ड्राइविंग लाइसेंस — लर्निंग व पक्का (RTO RJ-42)*\n\n' +
      '*✅ आवश्यक दस्तावेज़:*\n• आधार कार्ड (आयु 18+), लिंक मोबाइल नंबर व 10वीं मार्कशीट/जन्म प्रमाण\n• 40+ आयु पर मेडिकल फॉर्म-1A\n\n' +
      '*🔍 वेरिफिकेशन प्रक्रिया:*\n• Aadhaar e-KYC + ऑनलाइन लर्निंग टेस्ट (30 दिन बाद पक्का DL ट्रायल)\n\n' +
      '*⏱️ अनुमानित समय:* लर्निंग लाइसेंस 1–3 दिन | पक्का DL 30–45 दिन\n\n' +
      '💡 *सुझाव:* DL बनते ही हमारे यहाँ से 5 मिनट में *HD PVC कार्ड* प्रिंट करवा सकते हैं।',
  },
  train_ticket: {
    category: 'travel_rto',
    titleHi: 'ट्रेन टिकट बुकिंग (IRCTC)',
    titleEn: 'IRCTC Train Ticket',
    docsShort: 'यात्री नाम, आयु, यात्रा तिथि, स्टेशन व ID विवरण',
    timeShort: 'तुरंत 2–5 मिनट',
    body:
      '*🚂 IRCTC ट्रेन टिकट बुकिंग (सामान्य व तत्काल)*\n\n' +
      '*✅ आवश्यक जानकारी:*\n• यात्री का नाम, आयु, लिंग, यात्रा तिथि व बोर्डिंग/गंतव्य स्टेशन\n• तत्काल टिकट हेतु आधार/वैध ID विवरण\n\n' +
      '*🔍 वेरिफिकेशन प्रक्रिया:*\n• अधिकृत IRCTC एजेंट पोर्टल से तुरंत कन्फ़र्म/वेटलिस्ट बुकिंग\n\n' +
      '*⏱️ अनुमानित समय:* तुरंत 2–5 मिनट में प्रिंटेड ई-टिकट\n\n' +
      '💡 *सुझाव:* तत्काल बुकिंग के लिए सुबह 10:00 (AC) व 11:00 (SL) से 15 मिनट पहले संपर्क करें।',
  },
  bob_account: {
    category: 'banking',
    titleHi: 'बैंक ऑफ़ बड़ौदा खाता खोलना',
    titleEn: 'Bank of Baroda Account',
    docsShort: 'मूल आधार कार्ड, पैन कार्ड, 2 पासपोर्ट फोटो',
    timeShort: 'तुरंत 15 मिनट (e-KYC)',
    body:
      '*🏦 बैंक ऑफ़ बड़ौदा (BC पॉइंट) नया खाता खोलना*\n\n' +
      '*✅ आवश्यक दस्तावेज़:*\n• मूल आधार कार्ड, पैन कार्ड व 2 पासपोर्ट साइज़ फोटो\n\n' +
      '*🔍 वेरिफिकेशन प्रक्रिया:*\n• Bank of Baroda BC पर तुरंत बायोमेट्रिक e-KYC सत्यापन\n\n' +
      '*⏱️ अनुमानित समय:* तुरंत 15 मिनट में खाता संख्या प्राप्त\n\n' +
      '💡 *सुझाव:* खाता खुलते ही सरकारी सब्सिडी (DBT), पेंशन व AEPS नगद निकासी की सुविधा तुरंत चालू हो जाती है।',
  },
  aeps: {
    category: 'banking',
    titleHi: 'AEPS आधार से नगद निकासी',
    titleEn: 'AEPS Cash Withdrawal',
    docsShort: 'बैंक से लिंक आधार नंबर + बायोमेट्रिक अंगूठा',
    timeShort: 'तुरंत 2 मिनट',
    body:
      '*💳 AEPS — आधार से नगद निकासी व बैलेंस चेक*\n\n' +
      '*✅ आवश्यक:*\n• बैंक खाते से लिंक आधार नंबर व ग्राहक की उपस्थिति\n\n' +
      '*🔍 वेरिफिकेशन प्रक्रिया:*\n• NPCI सुरक्षित बायोमेट्रिक (अंगूठा) वेरिफिकेशन\n\n' +
      '*⏱️ अनुमानित समय:* तुरंत 2 मिनट (पक्की प्रिंटेड रसीद के साथ)\n\n' +
      '💡 *सुझाव:* बिजली/पानी बिल भुगतान व *डोमेस्टिक मनी ट्रांसफर* भी इसी काउंटर पर तुरंत उपलब्ध है।',
  },
  dmt: {
    category: 'banking',
    titleHi: 'डोमेस्टिक मनी ट्रांसफर (DMT)',
    titleEn: 'Domestic Money Transfer',
    docsShort: 'खाता नंबर, IFSC कोड, प्रेषक मोबाइल OTP',
    timeShort: 'तुरंत 2 मिनट',
    body:
      '*💸 डोमेस्टिक मनी ट्रांसफर (IMPS / NEFT)*\n\n' +
      '*✅ आवश्यक जानकारी:*\n• प्राप्तकर्ता का बैंक खाता नंबर, IFSC कोड व नाम\n• भेजने वाले का मोबाइल नंबर (OTP हेतु)\n\n' +
      '*🔍 वेरिफिकेशन प्रक्रिया:*\n• बैंक खाता नाम सत्यापन (Account Verify) + OTP सुरक्षित ट्रांसफर\n\n' +
      '*⏱️ अनुमानित समय:* तुरंत 2 मिनट में भारत के किसी भी बैंक खाते में\n\n' +
      '💡 *सुझाव:* हर लेनदेन की पक्की रसीद तुरंत प्राप्त करें।',
  },
  pension: {
    category: 'pension_schemes',
    titleHi: 'पेंशन आवेदन व वार्षिक सत्यापन',
    titleEn: 'Pension & Yearly e-KYC',
    docsShort: 'आधार, जन आधार, बैंक पासबुक, PPO नंबर (सत्यापन हेतु)',
    timeShort: 'सत्यापन 5 मिनट | नया 15–30 दिन',
    body:
      '*👵 सामाजिक सुरक्षा पेंशन आवेदन व वार्षिक सत्यापन*\n\n' +
      '*✅ आवश्यक दस्तावेज़:*\n• आधार कार्ड, जन आधार, बैंक पासबुक व PPO नंबर (सत्यापन हेतु)\n• नए आवेदन हेतु आयु / विधवा / दिव्यांगता प्रमाण पत्र\n\n' +
      '*🔍 वेरिफिकेशन प्रक्रिया:*\n• राजएसएसपी (RajSSP) पोर्टल पर बायोमेट्रिक अंगूठा/आँख सत्यापन\n\n' +
      '*⏱️ अनुमानित समय:* वार्षिक सत्यापन तुरंत (5 मिनट) | नई स्वीकृति 15–30 दिन\n\n' +
      '💡 *सुझाव:* हर वर्ष समय पर सत्यापन करवाएँ ताकि पेंशन बिना रुकावट सीधे खाते में आती रहे।',
  },
  jeevan_pramaan: {
    category: 'pension_schemes',
    titleHi: 'जीवन प्रमाण (Life Certificate)',
    titleEn: 'Jeevan Pramaan Certificate',
    docsShort: 'PPO नंबर, आधार कार्ड, बैंक खाता संख्या, मोबाइल नंबर',
    timeShort: 'तुरंत 5 मिनट',
    body:
      '*📜 जीवन प्रमाण (डिजिटल लाइफ सर्टिफिकेट)*\n\n' +
      '*केंद्र/राज्य सरकार, रेलवे, आर्मी व बैंक पेंशनर्स हेतु*\n\n' +
      '*✅ आवश्यक जानकारी:*\n• PPO नंबर, आधार कार्ड, बैंक खाता संख्या व चालू मोबाइल नंबर\n\n' +
      '*🔍 वेरिफिकेशन प्रक्रिया:*\n• भारत सरकार जीवन प्रमाण पोर्टल पर बायोमेट्रिक अंगूठा सत्यापन\n\n' +
      '*⏱️ अनुमानित समय:* तुरंत 5 मिनट (डिजिटल Pramaan ID + प्रिंटेड रसीद)\n\n' +
      '💡 *सुझाव:* बैंक की लंबी लाइन से बचें—हमारी दुकान पर 5 मिनट में जीवन प्रमाण जमा करवाएँ।',
  },
  ayushman: {
    category: 'pension_schemes',
    titleHi: 'आयुष्मान कार्ड (PMJAY)',
    titleEn: 'Ayushman Health Card',
    docsShort: 'जन आधार, आधार कार्ड (OTP/बायोमेट्रिक), राशन कार्ड',
    timeShort: 'तुरंत 10 मिनट',
    body:
      '*🏥 आयुष्मान भारत / मुख्यमंत्री आयुष्मान कार्ड*\n\n' +
      '*✅ आवश्यक दस्तावेज़:*\n• जन आधार कार्ड, आधार कार्ड व राशन कार्ड\n\n' +
      '*🔍 वेरिफिकेशन प्रक्रिया:*\n• आधार OTP या बायोमेट्रिक e-KYC सत्यापन\n\n' +
      '*⏱️ अनुमानित समय:* तुरंत 10 मिनट (अप्रूवल व HD PVC प्रिंट सहित)\n\n' +
      '💡 *सुझाव:* आयुष्मान कार्ड के साथ *आभा हेल्थ कार्ड* भी बनवाएँ।',
  },
  scholarship: {
    category: 'pension_schemes',
    titleHi: 'छात्रवृत्ति आवेदन (SJE)',
    titleEn: 'SJE Scholarship',
    docsShort: 'जन आधार, आधार, आय/जाति/मूल, मार्कशीट, फीस रसीद',
    timeShort: 'फॉर्म 15 मिनट | स्वीकृति सत्र अनुसार',
    body:
      '*🎓 उत्तर मैट्रिक छात्रवृत्ति आवेदन (SJE Portal)*\n\n' +
      '*✅ आवश्यक दस्तावेज़:*\n• जन आधार, आधार, आय प्रमाण पत्र, जाति/मूल निवास व पिछली मार्कशीट\n• कॉलेज/स्कूल की पक्की फीस रसीद व बैंक पासबुक\n\n' +
      '*🔍 वेरिफिकेशन प्रक्रिया:*\n• SSO बायोमेट्रिक आवेदन + शिक्षण संस्थान व विभाग द्वारा सत्यापन\n\n' +
      '*⏱️ अनुमानित समय:* फॉर्म तुरंत 15 मिनट | विभाग स्वीकृति सत्र अनुसार\n\n' +
      '💡 *सुझाव:* आय प्रमाण पत्र व जन आधार बैंक अपडेट पहले से तैयार रखें ताकि फॉर्म रिजेक्ट न हो।',
  },
  new_sim: {
    category: 'telecom',
    titleHi: 'नया सिम (Airtel / Jio)',
    titleEn: 'New SIM (Airtel / Jio)',
    docsShort: 'मूल आधार कार्ड + ग्राहक उपस्थिति (लाइव फोटो व e-KYC)',
    timeShort: '15 से 30 मिनट में चालू',
    body:
      '*📱 नया सिम कार्ड (एयरटेल एवं जियो)*\n\n' +
      '*✅ आवश्यक दस्तावेज़:*\n• मूल आधार कार्ड व ग्राहक की उपस्थिति (लाइव फोटो हेतु)\n\n' +
      '*🔍 वेरिफिकेशन प्रक्रिया:*\n• डिजिटल टेलीकॉम e-KYC (आधार बायोमेट्रिक + लाइव फोटो + टेली-वेरिफिकेशन)\n\n' +
      '*⏱️ अनुमानित समय:* 15 से 30 मिनट में सिम चालू\n\n' +
      '💡 *सुझाव:* नए सिम के साथ बेस्ट FRC प्लान व *आधार मोबाइल लिंक* की सुविधा भी उपलब्ध है।',
  },
  sim_port: {
    category: 'telecom',
    titleHi: 'सिम पोर्ट (MNP — Airtel / Jio)',
    titleEn: 'SIM Port (MNP)',
    docsShort: 'मूल आधार, पुराना सिम, 1900 से UPC पोर्ट कोड',
    timeShort: '3 से 5 कार्यदिवस',
    body:
      '*🔄 सिम पोर्ट — नंबर बदले बिना कंपनी बदलें (MNP)*\n\n' +
      '*✅ आवश्यक दस्तावेज़:*\n• मूल आधार कार्ड व पुराना चालू सिम\n• UPC पोर्ट कोड (मैसेज करें: PORT <10 अंकों का नंबर> → 1900 पर)\n\n' +
      '*🔍 वेरिफिकेशन प्रक्रिया:*\n• UPC कोड वेरिफिकेशन + आधार बायोमेट्रिक व लाइव फोटो e-KYC\n\n' +
      '*⏱️ अनुमानित समय:* 3 से 5 कार्यदिवस (नंबर वही रहेगा)\n\n' +
      '💡 *सुझाव:* बेहतर नेटवर्क व सस्ते प्लान के लिए आज ही पोर्ट करवाएँ।',
  },
  recharge: {
    category: 'telecom',
    titleHi: 'एयरटेल, जियो व DTH रिचार्ज',
    titleEn: 'Mobile & DTH Recharge',
    docsShort: 'मोबाइल नंबर या DTH कस्टमर ID',
    timeShort: 'तुरंत 1 मिनट',
    body:
      '*💰 एयरटेल, जियो मोबाइल व DTH रिचार्ज*\n\n' +
      '*✅ आवश्यक:* मोबाइल नंबर या DTH कस्टमर ID\n' +
      '*🔍 वेरिफिकेशन:* ऑपरेटर पोर्टल से तुरंत कन्फ़र्मेशन\n' +
      '*⏱️ अनुमानित समय:* तुरंत 1 मिनट में रिचार्ज सफल\n\n' +
      '💡 *सुझाव:* मोबाइल रिचार्ज के साथ बिजली, पानी व फास्टैग बिल भी एक ही जगह जमा करवाएँ।',
  },
  contact: {
    category: 'contact',
    titleHi: 'दुकान पता व लाइव लोकेशन',
    titleEn: 'Shop Address & Location',
    docsShort: 'दुकान विज़िट / लाइव मैप',
    timeShort: 'प्रतिदिन सुबह 9:00 से रात 8:00',
    body:
      '*📍 STAR E-MITRA & SK-Emitra*\n' +
      '_CSC Center • Bank of Baroda BC • IIBF Exam Center_\n\n' +
      `• *पता:* ${SHOP_ADDR_HI}\n` +
      `• *Plus Code:* ${SHOP_PLUS}\n` +
      `• *समय:* प्रतिदिन सुबह 9:00 से रात 8:00 बजे तक\n` +
      `• *वेबसाइट:* ${WEBSITE}\n\n` +
      '👇 _नीचे लाइव गूगल मैप पिन भेजा गया है, 1 टैप में सीधे दुकान तक पहुँचें!_',
  },
};

/* =========================================================================
   MENUS, COMMUNITY INVITE & UX FLOWS
   ========================================================================= */
function satisfactionButtons(bannerCategory, serviceKey) {
  const cat = BANNER_THEME[bannerCategory] ? bannerCategory : 'welcome';
  const applyTarget = serviceKey || 'topic';
  return [
    { id: `apply_${applyTarget}`, title: '📝 फॉर्म भरवाना है' },
    { id: `done_${cat}`, title: '✅ जानकारी मिल गई' },
    { id: `agent_${cat}`, title: '❓ और मदद / एजेंट' },
  ];
}

async function sendCommunityInvite(to) {
  await sendCtaUrl(to, {
    imageLink: bannerUrl('jobs_exams'),
    headerText: '📢 STAR E-MITRA जॉब कम्युनिटी',
    bodyText:
      '*📢 STAR E-MITRA — आधिकारिक WhatsApp Community*\n\n' +
      'रोज़ाना सबसे पहले पाएं:\n' +
      '• 🔥 नई राजस्थान व केंद्र सरकारी भर्तियाँ (RPSC, RSSB, SSC, रेलवे)\n' +
      '• 📄 एडमिट कार्ड, रिज़ल्ट व आंसर-की के सीधे अपडेट\n' +
      '• 👵 पेंशन e-KYC, छात्रवृत्ति व सरकारी योजनाओं की आखिरी तारीख\n\n' +
      '👇 नीचे *"📢 कम्युनिटी जुड़ें"* पर टैप करके बिल्कुल मुफ़्त जुड़ें!',
    ctaText: '📢 कम्युनिटी जुड़ें',
    url: COMMUNITY_URL,
  });
}

async function mainListMenu(to, customerName) {
  const greet = customerName ? `*${customerName} जी*, ` : '';
  const rows = Object.entries(CATEGORIES).map(([key, c]) => ({
    id: `cat_${key}`,
    title: safeTruncate(c.titleHi, 24),
    description: safeTruncate(c.desc, 72),
  }));
  return sendListMenu(to, {
    headerText: '⭐ STAR E-MITRA • डिजिटल मेनू',
    bodyText:
      `🙏 नमस्ते ${greet}हमारी *35+ सरकारी, बैंकिंग व डिजिटल सेवाएँ* नीचे 10 श्रेणियों में उपलब्ध हैं।\n\n` +
      `🎤 *नया स्मार्ट फीचर:* आप लिखने के बजाय *बोलकर (Voice Note)* पूछ सकते हैं या किसी भर्ती कटिंग/फ़ॉर्म की *फ़ोटो* भेज सकते हैं!`,
    footerText: BRAND_FOOTER,
    buttonLabel: '📋 श्रेणी चुनें',
    sections: [
      { title: 'दस्तावेज़, कार्ड व टैक्स', rows: rows.slice(0, 5) },
      { title: 'बैंकिंग, यात्रा व सेवा', rows: rows.slice(5, 10) },
    ],
  });
}

async function categoryMenu(to, catKey) {
  if (catKey === 'contact') return sendServiceCard(to, 'contact');
  const cat = CATEGORIES[catKey];
  if (!cat) return mainListMenu(to);
  const rows = cat.services.slice(0, 10).map((sk) => {
    const svc = SERVICES[sk];
    return {
      id: `svc_${sk}`,
      title: safeTruncate(svc?.titleHi || sk, 24),
      description: safeTruncate(svc?.titleEn || '', 72),
    };
  });
  return sendListMenu(to, {
    headerText: safeTruncate(cat.titleHi, 60),
    bodyText:
      `*${cat.titleHi}*\n\n` +
      `नीचे दी गई सूची से अपनी सटीक सेवा चुनें — आपको *दस्तावेज़ चेकलिस्ट, वेरिफिकेशन प्रक्रिया और अनुमानित समय* तुरंत मिलेगा:`,
    footerText: BRAND_FOOTER,
    buttonLabel: '📋 सेवा चुनें',
    sections: [{ title: safeTruncate(cat.titleEn, 24), rows }],
  });
}

async function sendServiceCard(to, svcKey) {
  const svc = SERVICES[svcKey];
  if (!svc) return mainListMenu(to);
  trackServiceStat(svc.titleHi);
  const cat = svc.category;
  const bannerKey = svc.bannerKey || CATEGORIES[cat]?.bannerKey || cat;

  let btns = satisfactionButtons(bannerKey, svcKey);
  if (svcKey === 'contact') {
    btns = [
      { id: 'svc_menu', title: '📋 सभी सेवाएँ' },
      { id: 'join_community', title: '📢 जॉब कम्युनिटी' },
      { id: 'agent_contact', title: '❓ और मदद / एजेंट' },
    ];
  } else if (svcKey === 'govt_jobs') {
    btns = [
      { id: `apply_${svcKey}`, title: '📝 फॉर्म भरवाना है' },
      { id: 'join_community', title: '📢 जॉब कम्युनिटी' },
      { id: `agent_${bannerKey}`, title: '❓ और मदद / एजेंट' },
    ];
  }

  await sendButtons(to, {
    imageLink: bannerUrl(bannerKey),
    headerText: svc.titleHi,
    bodyText: svc.body,
    footerText: BRAND_FOOTER,
    buttons: btns,
  });
  if (svcKey === 'contact') {
    await sendLocation(to).catch(() => {});
  }
}

/* =========================================================================
   HUMAN ESCALATION + AUTOMATIC LEAD CAPTURE
   ========================================================================= */
async function sendEscalation(to, session, customerName, source = 'Operator Help Request') {
  const cat = BANNER_THEME[session.lastCategory] ? session.lastCategory : 'welcome';
  const topicHi = session.lastTopicTitle || 'STAR E-MITRA सहायता';
  const topicEn = session.lastTopicEn || 'STAR E-MITRA Support';
  const prefill = encodeURIComponent(
    `Namaste STAR E-MITRA, mujhe "${topicEn}" ke baare mein operator se sidhi baat karni hai.`
  );

  notifyAdminsAndSaveLead({
    customerWa: to,
    customerName,
    serviceTitle: topicHi,
    source,
    note: session.lastUserText || 'ग्राहक ऑपरेटर से सीधी बात करना चाहता है',
  }).catch((e) => log('Escalation lead error:', e.message));

  const body =
    `*👨‍💻 ऑपरेटर सहायता डेस्क — ${topicHi}*\n\n` +
    `यदि आपको और विस्तार से जानकारी चाहिए या काम तुरंत करवाना है, तो नीचे *"💬 सीधी बात करें"* दबाकर सीधे व्हाट्सएप पर जुड़ें:\n\n` +
    `• *शेख फ़िरोज़ (Owner):* ${OWNER_NUM}\n` +
    `• *कलीम (Co-Operator):* ${OP2_NUM}\n\n` +
    `⏰ *उपलब्धता:* प्रतिदिन सुबह 9:00 से रात 8:00 बजे तक`;

  await sendCtaUrl(to, {
    imageLink: bannerUrl(cat),
    headerText: 'ऑपरेटर सहायता डेस्क',
    bodyText: body,
    ctaText: '💬 सीधी बात करें',
    url: `https://wa.me/${OWNER_WA}?text=${prefill}`,
  }).catch(() => {});

  await sendTeamContactCards(to).catch(() => {});
}

/* =========================================================================
   LIVE DUAL-LANGUAGE GOOGLE NEWS INDIA RESEARCH
   ========================================================================= */
function parseRssTitles(xml, max) {
  const items = [];
  const itemRe = /<item>([\s\S]*?)<\/item>/g;
  let m;
  while ((m = itemRe.exec(xml)) && items.length < max) {
    const block = m[1];
    const t = block.match(/<title>([\s\S]*?)<\/title>/);
    const d = block.match(/<pubDate>([\s\S]*?)<\/pubDate>/);
    if (t) {
      const title = t[1]
        .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
        .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
        .replace(/\s+/g, ' ').trim();
      if (title) items.push({ title, date: d ? d[1].trim().slice(0, 16) : '' });
    }
  }
  return items;
}

async function fetchNewsFor(query, lang, hl) {
  const url =
    `https://news.google.com/rss/search?q=${encodeURIComponent(query)}` +
    `&hl=${encodeURIComponent(hl)}&gl=IN&ceid=IN:${lang.split('-')[0]}`;
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 3500);
  try {
    const res = await fetch(url, { signal: ctrl.signal, headers: { 'User-Agent': 'Mozilla/5.0' } });
    clearTimeout(t);
    if (!res.ok) return [];
    const xml = await res.text();
    return parseRssTitles(xml, 6);
  } catch {
    clearTimeout(t);
    return [];
  }
}

async function researchLive(query) {
  const year = new Date().getFullYear();
  const qLower = String(query || '').toLowerCase();
  const isGeneralJobs =
    /(kaun|kon|कौन|start|running|abhi|upcoming|aane\s*wale|latest|new)/i.test(qLower) &&
    /(job|vacancy|bharti|form|naukri|government|govt|सरकारी|भर्ती|फॉर्म)/i.test(qLower) &&
    !/(neet|jee|reet|cet|patwari|police|ssc|railway|ldc|ras|bstc|ptet|iibf)/i.test(qLower);

  const enQ = isGeneralJobs
    ? `latest sarkari naukri online form India ${year}`
    : `${query} India ${year}`;
  const hiQ = isGeneralJobs
    ? `राजस्थान सरकारी भर्ती ऑनलाइन आवेदन ${year}`
    : `${query} ${year}`;

  const [en, hi] = await Promise.all([
    fetchNewsFor(enQ, 'en-IN', 'en-IN'),
    fetchNewsFor(hiQ, 'hi', 'hi'),
  ]);

  const seen = new Set();
  const all = [];
  for (const it of [...en, ...hi]) {
    const k = it.title.toLowerCase().slice(0, 50);
    if (seen.has(k)) continue;
    seen.add(k);
    all.push(it);
    if (all.length >= 8) break;
  }
  return all;
}

/* =========================================================================
   ACTIVE 2026 GEMINI MULTIMODAL AI ENGINE (TEXT + VOICE AUDIO + VISION IMAGE)
   ========================================================================= */
const GEMINI_TEXT_MODELS = [
  'gemini-3.8-flash',
  'gemini-3.6-flash',
  'gemini-3.5-flash-lite',
  'gemini-3.1-flash-lite',
  'gemma-4-31b-it',
];

const GEMINI_MULTIMODAL_MODELS = [
  'gemini-3.8-flash',
  'gemini-3.6-flash',
  'gemini-3.5-flash-lite',
  'gemini-3.1-flash-lite',
];

function buildSystemPrompt() {
  return (
    'You are the Senior Digital Research Advisor of STAR E-MITRA & SK-Emitra (Authorized CSC Center, Bank of Baroda BC & IIBF Exam Center), Kishangarh (Ajmer, Rajasthan).\n' +
    'Give confident, polite, well-researched answers in NATURAL HINDI (using common English terms like Admit Card, Result, Last Date, ITR, PF, SSO OTR, e-KYC).\n' +
    'STRICT RULES:\n' +
    '1. Answer the customer question COMPLETELY and ACCURATELY first using the provided live headlines and verified knowledge.\n' +
    '2. NEVER write any personal phone number (7849940660 / 8890184215) in your reply — dedicated UX buttons handle escalation if needed.\n' +
    '3. NEVER say "मैं एक AI हूँ" or "मैं अंदाजे से नहीं बताऊंगा". If an official board date has not been released yet, state it confidently: "विभाग/बोर्ड द्वारा अभी आधिकारिक तिथि घोषित नहीं की गई है; पिछले सत्र के अनुसार संभावित समय ... है और नोटिफिकेशन जारी होते ही पोर्टल पर अपडेट उपलब्ध होगा।"\n' +
    '4. WhatsApp formatting ONLY: *Bold* and "• " bullets. NO Markdown ### headings, NO [text](url) links.\n' +
    '5. Keep "reply" concise and complete (under 800 characters).\n' +
    '6. End with ONE helpful line starting with "💡 *सुझाव:* ..." suggesting a relevant STAR E-MITRA service.\n' +
    '7. Return ONLY valid raw JSON (no code fences) in this exact shape:\n' +
    '{"category":"welcome|aadhaar|cards_print|certificates|marriage|birth|caste|business_tax|jobs_exams|travel_rto|banking|pension_schemes|telecom|contact","topicTitle":"Short Hindi topic title","topicEn":"Short English topic","reply":"Complete Hindi WhatsApp reply"}'
  );
}

async function callGeminiParts(model, sysPrompt, parts, timeoutMs = 15000) {
  if (!GEMINI_API_KEY) return { ok: false, error: 'no_key' };
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  const isGemma = model.startsWith('gemma-');

  const payload = isGemma
    ? {
        contents: [{ role: 'user', parts: [{ text: sysPrompt }, ...parts] }],
        generationConfig: { temperature: 0.35, maxOutputTokens: 950 },
      }
    : {
        systemInstruction: { parts: [{ text: sysPrompt }] },
        contents: [{ role: 'user', parts }],
        generationConfig: {
          temperature: 0.35,
          maxOutputTokens: 950,
          responseMimeType: 'application/json',
        },
      };

  try {
    const res = await fetch(url, {
      method: 'POST',
      signal: ctrl.signal,
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': GEMINI_API_KEY,
      },
      body: JSON.stringify(payload),
    });
    clearTimeout(t);
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      log(`Gemini ${model} HTTP ${res.status}:`, JSON.stringify(json).slice(0, 220));
      return { ok: false, status: res.status };
    }
    const text = json?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') || '';
    if (!text.trim()) return { ok: false, error: 'empty' };
    return { ok: true, text, model };
  } catch (e) {
    clearTimeout(t);
    log(`Gemini ${model} exception:`, e.message);
    return { ok: false, error: e.message };
  }
}

function extractJson(text) {
  if (!text) return null;
  const cleaned = String(text).replace(/\x60{3}(?:json)?/gi, '').trim();
  const s = cleaned.indexOf('{');
  const e = cleaned.lastIndexOf('}');
  if (s === -1 || e <= s) return null;
  const candidate = cleaned.slice(s, e + 1);
  try {
    return JSON.parse(candidate);
  } catch {
    try {
      return JSON.parse(candidate.replace(/,\s*}/g, '}').replace(/,\s*]/g, ']'));
    } catch {
      return null;
    }
  }
}

function validCategory(c, fallbackText = '') {
  const k = String(c || '').toLowerCase().trim();
  if (BANNER_KEYS.includes(k)) return k;
  const m = matchService(fallbackText);
  return m?.svc?.bannerKey || m?.category || 'welcome';
}

async function aiResearch(userText, session, liveNews) {
  const historyStr = (session.turns || [])
    .slice(-6)
    .map((t) => `${t.role === 'user' ? 'ग्राहक' : 'सहायक'}: ${t.text}`)
    .join('\n');
  const newsStr = liveNews?.length
    ? liveNews.map((n, i) => `${i + 1}. ${n.title}${n.date ? ` (${n.date})` : ''}`).join('\n')
    : '(कोई विशेष हेडलाइन नहीं मिली)';

  const userPrompt =
    `आज: ${nowIST()} [ISO ${todayISOIST()}]\n` +
    `पिछला विषय: ${session.lastTopicTitle || 'सामान्य'}\n\n` +
    `पिछली बातचीत:\n${historyStr || '(नई)'}\n\n` +
    `ताज़ा Google News हेडलाइन्स:\n${newsStr}\n\n` +
    `ग्राहक का सवाल: "${userText}"\n\n` +
    `ऊपर दिए नियमों के अनुसार केवल STRICT JSON उत्तर दें।`;

  const sys = buildSystemPrompt();
  for (const model of GEMINI_TEXT_MODELS) {
    const r = await callGeminiParts(model, sys, [{ text: userPrompt }], 12000);
    if (r.ok) {
      const parsed = extractJson(r.text);
      if (parsed && parsed.reply) {
        return {
          ok: true,
          model: r.model,
          category: validCategory(parsed.category, userText),
          topicTitle: String(parsed.topicTitle || 'स्मार्ट जानकारी डेस्क').slice(0, 60),
          topicEn: String(parsed.topicEn || 'Information Query').slice(0, 60),
          reply: safeTruncate(String(parsed.reply), 880),
        };
      }
    }
    await sleep(100);
  }
  return { ok: false };
}

/* --- 🎤 VOICE NOTE AI ENGINE --- */
async function analyzeVoiceAudio(audioData, session) {
  const sys =
    'You are the Senior Voice Assistant of STAR E-MITRA & SK-Emitra (CSC Center, Bank of Baroda BC, IIBF Exam Center), Kishangarh, Rajasthan.\n' +
    'Listen carefully to the customer audio (it may be in Hindi, Hinglish, or Rajasthani/Marwari accent).\n' +
    '1. Accurately transcribe the core question in crisp Hindi ("transcript", max 100 chars).\n' +
    '2. If the customer asks about a live exam date, result, admit card, or currently open government jobs, set "needsLiveNews": true and provide a short English/Hindi "searchQuery".\n' +
    '3. Provide a warm, confident, complete Hindi WhatsApp reply ("reply", under 750 chars, *Bold* & "• " bullets only, NO personal phone numbers, NO "मैं एक AI हूँ", end with one "💡 *सुझाव:* ..." line).\n' +
    '4. Return ONLY valid JSON:\n' +
    '{"transcript":"...","needsLiveNews":false,"searchQuery":"","category":"welcome|aadhaar|cards_print|certificates|marriage|birth|caste|business_tax|jobs_exams|travel_rto|banking|pension_schemes|telecom|contact","topicTitle":"Short Hindi Title","topicEn":"Short English Topic","reply":"Complete Hindi reply"}';

  const parts = [
    {
      inlineData: {
        mimeType: audioData.mimeType || 'audio/ogg',
        data: audioData.base64,
      },
    },
    {
      text: `आज की तारीख: ${nowIST()}। पिछला विषय: ${session.lastTopicTitle || 'सामान्य'}। इस ऑडियो को सुनकर नियमों के अनुसार STRICT JSON दें।`,
    },
  ];

  for (const model of GEMINI_MULTIMODAL_MODELS) {
    const r = await callGeminiParts(model, sys, parts, 18000);
    if (r.ok) {
      const parsed = extractJson(r.text);
      if (parsed && parsed.reply) {
        return {
          ok: true,
          model: r.model,
          transcript: String(parsed.transcript || '').slice(0, 110),
          needsLiveNews: Boolean(parsed.needsLiveNews),
          searchQuery: String(parsed.searchQuery || '').slice(0, 100),
          category: validCategory(parsed.category, parsed.transcript),
          topicTitle: String(parsed.topicTitle || 'वॉइस सहायक उत्तर').slice(0, 60),
          topicEn: String(parsed.topicEn || 'Voice Inquiry').slice(0, 60),
          reply: safeTruncate(String(parsed.reply), 820),
        };
      }
    }
    await sleep(100);
  }
  return { ok: false };
}

/* --- 👁️ IMAGE / DOCUMENT / JOB CUTTING AI VISION ENGINE --- */
async function analyzeImageVision(imageData, caption, session) {
  const sys =
    'You are the Smart Document & Notification Vision Reader of STAR E-MITRA & SK-Emitra, Kishangarh, Rajasthan.\n' +
    'Examine the customer image carefully:\n' +
    '• CASE A (Job newspaper cutting / Official Exam Notice / Admit Card / Result / Form Error Screenshot / Govt Scheme Poster): Read the image thoroughly and give a clear, structured Hindi explanation — what it is, important dates/last date, eligibility/documents required, or exact reason & solution for any error.\n' +
    '• CASE B (Personal ID/Document like Aadhaar, PAN, Jan Aadhaar, Marksheet, Passport photo, Wedding card, Ration card, Bank passbook): Warmly confirm receipt of that specific document type (e.g., "आपका आधार कार्ड / 10वीं की मार्कशीट सुरक्षित प्राप्त हो गया है"), NEVER repeat sensitive full ID numbers (Aadhaar/PAN/Account digits) for privacy, tell them our team has been notified, and ask what exact service they want if not clear.\n' +
    'STRICT RULES:\n' +
    '1. NEVER write any personal phone number (7849940660 / 8890184215) in "reply".\n' +
    '2. WhatsApp formatting ONLY (*Bold* and "• " bullets), under 780 chars, end with "💡 *सुझाव:* ...".\n' +
    '3. Return ONLY valid raw JSON:\n' +
    '{"isPersonalDoc":false,"category":"welcome|aadhaar|cards_print|certificates|marriage|birth|caste|business_tax|jobs_exams|travel_rto|banking|pension_schemes|telecom|contact","topicTitle":"Short Hindi Title","topicEn":"Short English Topic","summaryForAdmin":"1-line Hindi summary for operator alert (no full ID digits)","reply":"Complete Hindi reply for customer"}';

  const parts = [
    {
      inlineData: {
        mimeType: imageData.mimeType || 'image/jpeg',
        data: imageData.base64,
      },
    },
    {
      text:
        `आज की तारीख: ${nowIST()}। पिछला विषय: ${session.lastTopicTitle || 'सामान्य'}।\n` +
        `ग्राहक का कैप्शन: "${caption || '(कोई कैप्शन नहीं)'}"।\n` +
        `इस फ़ोटो को ध्यान से पढ़कर नियमों के अनुसार STRICT JSON दें।`,
    },
  ];

  for (const model of GEMINI_MULTIMODAL_MODELS) {
    const r = await callGeminiParts(model, sys, parts, 18000);
    if (r.ok) {
      const parsed = extractJson(r.text);
      if (parsed && parsed.reply) {
        return {
          ok: true,
          model: r.model,
          isPersonalDoc: Boolean(parsed.isPersonalDoc),
          category: validCategory(parsed.category, caption || parsed.topicTitle),
          topicTitle: String(parsed.topicTitle || 'फ़ोटो / दस्तावेज़ विश्लेषण').slice(0, 60),
          topicEn: String(parsed.topicEn || 'Image Analysis').slice(0, 60),
          summaryForAdmin: String(parsed.summaryForAdmin || 'ग्राहक ने फ़ोटो भेजी है').slice(0, 150),
          reply: safeTruncate(String(parsed.reply), 860),
        };
      }
    }
    await sleep(100);
  }
  return { ok: false };
}

function fallbackFromNews(query, liveNews, session) {
  const match = matchService(query);
  const cat = match?.svc?.bannerKey || match?.category || session.lastCategory || 'jobs_exams';
  const bullets = (liveNews || []).slice(0, 5).map((n) => `• ${n.title}`).join('\n');
  const reply = bullets
    ? `*📰 ताज़ा लाइव अपडेट — ${query.slice(0, 45)}*\n\n${bullets}\n\n💡 *सुझाव:* ऑनलाइन फॉर्म, दस्तावेज़ या अधिक जानकारी के लिए नीचे विकल्प चुनें।`
    : `*⭐ STAR E-MITRA स्मार्ट डेस्क*\n\nआपके सवाल *"${query.slice(0, 60)}"* की सटीक जानकारी के लिए नीचे *"❓ और मदद / एजेंट"* चुनें या किसी विशेष सेवा का नाम लिखें।`;
  return {
    category: BANNER_THEME[cat] ? cat : 'jobs_exams',
    topicTitle: CATEGORIES[cat]?.titleHi || 'ताज़ा लाइव अपडेट',
    topicEn: query.slice(0, 50),
    reply: safeTruncate(reply, 880),
  };
}

/* =========================================================================
   SMART INTENT CLASSIFIER
   ========================================================================= */
const GREETING_RE =
  /^(hi+|hlo|hello+|hey+|namaste|namaskar|नमस्ते|नमस्कार|salaam|salam|हाय|हैलो|हेलो|jai\s*shri|ram\s*ram|राम\s*राम|good\s*(morning|evening|afternoon)|start)$/i;
const THANKS_RE =
  /^(ok|okay|thanks|thank\s*you|thx|dhanyav?aad|dhanyavad|dhanyawad|धन्यवाद|शुक्रिया|shukriya|samajh\s*(aa|a)\s*(gaya|gya)|समझ\s*आ\s*गया|ok\s*thanks|theek\s*hai|thik\s*hai|बढ़िया)$/i;
const ESCALATE_RE =
  /(operator|agent|baat\s*karni|number\s*do|number\s*de|call\s*kar|phone\s*number|mobile\s*number|helpline|बात\s*करनी|नंबर\s*दो|एजेंट|ऑपरेटर|संतुष्ट\s*नहीं|human|insaan|firoz|फिरोज़|फिरोज|kaleem|कलीम)/i;
const LOCATION_RE =
  /(address|pata|location|timing|samay|दुकान|पता|लोकेशन|समय|कहाँ|कहां|kahan|kaha|map|मैप|open\s*time)/i;
const MENU_RE = /^(menu|services|list|options|help|मेनू|सेवा|सेवाएं|मदद)$/i;
const COMMUNITY_RE =
  /(community|group\s*link|whatsapp\s*group|job\s*group|कम्युनिटी|ग्रुप\s*लिंक|जॉब\s*ग्रुप|चैनल\s*लिंक)/i;

const SERVICE_KEYWORDS = [
  { key: 'aadhaar_mobile', re: /(aadhaar\s*mobile|mobile\s*link|mobail\s*update|आधार\s*मोबाइल|मोबाइल.*आधार|aadhaar.*mobile.*(link|update|jodna))/i },
  { key: 'bal_aadhaar', re: /(bal\s*aadhaar|baal\s*aadhaar|child\s*aadhaar|बाल\s*आधार|बच्चे.*आधार|5\s*(saal|varsh).*aadhaar|bacche.*aadhaar)/i },
  { key: 'aadhaar_download', re: /(aadhaar\s*download|aadhaar.*(update|address)|आधार\s*डाउनलोड|आधार\s*पता)/i },
  { key: 'pan_card', re: /(\bpan\b|pen\s*card|पैन\s*कार्ड|pan\s*(card|banao|banwana|nikalna))/i },
  { key: 'jan_aadhaar', re: /(jan\s*aadhaar|janaadhaar|jan\s*adhar|जन\s*आधार)/i },
  { key: 'abha_card', re: /(\babha\b|abha\s*card|आभा\s*कार्ड|health\s*card|health\s*id)/i },
  { key: 'voter_id', re: /(voter|votar|वोटर|voter\s*id|matdata)/i },
  { key: 'eshram_card', re: /(e-?shram|eshram|ई-?श्रम|श्रम\s*कार्ड)/i },
  { key: 'pvc_print', re: /(pvc|plastic\s*card|postcard\s*photo|पोस्टकार्ड|a4\s*photo|lamination|लेमिनेशन|कलर\s*प्रिंट|color\s*print|passport\s*size\s*photo)/i },
  { key: 'marriage', re: /(marriage|marriege|merij|marij|merriage|merrage|marige|meri\s*cert|shadi|shaadi|विवाह|शादी|nikah|निकाह|मैरिज)/i },
  { key: 'birth', re: /(birth|berth|barth|janm|janam|जन्म|बर्थ)/i },
  { key: 'death', re: /(death|mrityu|मृत्यु)/i },
  { key: 'caste', re: /(jati|jaati|जाति|caste|\bcast\b|\bobc\b|sc\s*cert|st\s*cert|\bews\b|\bmbc\b)/i },
  { key: 'income', re: /(income\s*cert|aay\s*praman|आय\s*प्रमाण|\baay\b)/i },
  { key: 'domicile', re: /(domicile|mool\s*ni[vw]as|मूल\s*निवास|bonafide|बोनाफाइड)/i },
  { key: 'police_verification', re: /(police\s*verif|pulis\s*verif|charitra|चरित्र|पुलिस\s*वेरिफिकेशन)/i },
  { key: 'jamabandi', re: /(jamabandi|jamabndi|jamaband|jama\s*bandi|अपना\s*खाता|जमाबंदी|khata\s*nakal|khasra)/i },
  { key: 'estamp', re: /(e-?\s*stamp|estamp|ई-?स्टाम्प|स्टाम्प\s*पेपर|stamp\s*paper)/i },
  { key: 'itr', re: /(\bitr\b|income\s*tax\s*return|इनकम\s*टैक्स|टैक्स\s*रिटर्न)/i },
  { key: 'udyam', re: /(udyam|udyog|msme|उद्यम|एमएसएमई)/i },
  { key: 'brn', re: /(\bbrn\b|\bbnr\b|business\s*registration|बीआरएन|बीएनआर)/i },
  { key: 'pf_withdrawal', re: /(\bpf\b|\bepf\b|\bepfo\b|provident|पीएफ|भविष्य\s*निधि|\buan\b)/i },
  { key: 'iibf', re: /(\biibf\b|आईआईबीएफ|bc\s*exam|bf\s*exam)/i },
  { key: 'rscit', re: /(rs-?cit|rscit|rs\s*cit|आरएस\s*सीआईटी|computer\s*course|कंप्यूटर\s*कोर्स|csc\s*academy|tally)/i },
  { key: 'govt_jobs', re: /(govt\s*job|government\s*job|सरकारी\s*नौकरी|naukri|नौकरी|vacancy|भर्ती|bharti|cet|reet|rpsc|rssb|ssc|railway|patwari|vdo|police|neet|jee|exam|result|rijalt|admit|sso|otr|syllabus)/i },
  { key: 'passport', re: /(passport|pasport|पासपोर्ट)/i },
  { key: 'driving_license', re: /(driving|\bdl\b|licen[cs]e|laisens|लाइसेंस|\brto\b|learning\s*licen[cs]e)/i },
  { key: 'train_ticket', re: /(train\s*ticket|irctc|ट्रेन\s*टिकट|रेल\s*टिकट|railway\s*ticket)/i },
  { key: 'bob_account', re: /(bank\s*(of\s*)?baroda|bob\s*(account|khata)|बैंक\s*ऑफ\s*बड़ौदा|बड़ौदा|खाता\s*खोलना|new\s*account|account\s*kholna)/i },
  { key: 'aeps', re: /(\baeps\b|एईपीएस|aadhaar\s*cash|cash\s*out|नगद|नकद|paisa\s*nikalna|पैसे\s*निकाल)/i },
  { key: 'dmt', re: /(\bdmt\b|money\s*transfer|मनी\s*ट्रांसफर|डोमेस्टिक|paisa\s*bhejna|पैसे\s*भेज)/i },
  { key: 'jeevan_pramaan', re: /(jeevan\s*pramaan|jivan\s*praman|जीवन\s*प्रमाण|life\s*certificate)/i },
  { key: 'pension', re: /(pension|pensan|पेंशन|widow|विधवा|old\s*age|वृद्धावस्था)/i },
  { key: 'ayushman', re: /(ayushman|आयुष्मान|pmjay)/i },
  { key: 'scholarship', re: /(scholarship|scholar|छात्रवृत्ति|\bsje\b)/i },
  { key: 'sim_port', re: /(\bsim\s*port\b|\bmnp\b|\bnumber\s*port\b|सिम\s*पोर्ट|नंबर\s*पोर्ट)/i },
  { key: 'new_sim', re: /(new\s*sim|naya\s*sim|नया\s*सिम|sim\s*card|airtel\s*sim|jio\s*sim)/i },
  { key: 'recharge', re: /(recharge|रिचार्ज|\bdth\b)/i },
];

function matchService(text) {
  const t = text || '';
  for (const { key, re } of SERVICE_KEYWORDS) {
    if (re.test(t)) {
      const svc = SERVICES[key];
      if (svc) return { key, category: svc.category, svc };
    }
  }
  return null;
}

function classifyIntent(text) {
  const t = (text || '').trim();
  if (!t) return { type: 'greeting' };
  const lower = t.toLowerCase();

  if (t.length <= 28 && GREETING_RE.test(lower)) return { type: 'greeting' };
  if (t.length <= 35 && THANKS_RE.test(lower)) return { type: 'thanks' };
  if (t.length <= 20 && MENU_RE.test(lower)) return { type: 'menu' };
  if (COMMUNITY_RE.test(lower) && t.length <= 70) return { type: 'community' };
  if (ESCALATE_RE.test(lower) && t.length <= 80) return { type: 'escalate' };
  if (LOCATION_RE.test(lower) && t.length <= 70) return { type: 'location' };

  const match = matchService(t);
  const isDynamic =
    /(kab|date|last\s*date|result|rijalt|admit|एडमिट|रिजल्ट|syllabus|सिलेबस|kaun|kon|कौन|start\s*hai|aane\s*wale|upcoming|latest|new\s*vacancy|neet|jee|reet|cet|ssc|rpsc|rssb|railway|patwari|bstc|ptet|vdo|ldc|ras|kaise|late|purana|reject|status|problem|error|mis\s*match|तिथि|कब|कैसे)/i.test(
      lower
    );

  if (match && !isDynamic && t.length <= 75) {
    return { type: 'service', match };
  }

  return { type: 'ai' };
}

/* =========================================================================
   BUSINESS GROWTH CARDS
   ========================================================================= */
async function sendTatkaalUpsell(to, session, categoryKey, customerName) {
  const cat = BANNER_THEME[categoryKey] ? categoryKey : 'welcome';
  const topic = session.lastTopicTitle || 'आपकी सेवा';

  notifyAdminsAndSaveLead({
    customerWa: to,
    customerName,
    serviceTitle: topic,
    source: 'Priority / Urgent Button',
    note: 'ग्राहक ने प्रायोरिटी / तेज़ सेवा विकल्प चुना है',
  }).catch((e) => log('Priority lead error:', e.message));

  await sendButtons(to, {
    imageLink: bannerUrl(cat),
    headerText: '⚡ प्रायोरिटी सेवा सहायता',
    bodyText:
      `*⚡ तेज़ व प्रायोरिटी प्रोसेसिंग — ${topic}*\n\n` +
      `यदि आपको यह काम जल्दी चाहिए तो हमारे सेंटर पर *Priority Desk* उपलब्ध है:\n\n` +
      `• 🚀 Same-Day ऑनलाइन सबमिशन (जहाँ संभव हो)\n` +
      `• 📄 डॉक्यूमेंट प्री-चेक ताकि फॉर्म रिजेक्ट न हो\n` +
      `• 🖨️ आवेदन की पक्की रसीद व ट्रैकिंग सहायता\n\n` +
      `सीधी स्लॉट बुकिंग के लिए नीचे *"⚡ ऑपरेटर से बुक"* दबाएं:`,
    footerText: BRAND_FOOTER,
    buttons: [
      { id: `agent_${cat}`, title: '⚡ ऑपरेटर से बुक' },
      { id: 'svc_menu', title: '📋 सभी सेवाएँ' },
      { id: `done_${cat}`, title: '✅ जानकारी मिल गई' },
    ],
  });
}

async function sendComboOffer(to) {
  await sendButtons(to, {
    imageLink: bannerUrl('welcome'),
    headerText: '🎁 कॉम्बो सेवा बंडल',
    bodyText:
      `*🎁 STAR E-MITRA स्पेशल सेवा बंडल*\n\n` +
      `एक साथ काम करवाने पर समय और खर्च दोनों की बचत:\n\n` +
      `• 🎯 *Job Ready Pack:* SSO OTR + जाति + मूल निवास + आय प्रमाण\n` +
      `• 💍 *Marriage Pack:* विवाह प्रमाण + जन आधार नाम जोड़ना + आधार पता\n` +
      `• 💼 *Business Pack:* उद्यम (MSME) + BRN + Bank of Baroda खाता\n` +
      `• 🎓 *Student Pack:* RS-CIT एडमिशन + आय/जाति प्रमाण + छात्रवृत्ति फॉर्म\n\n` +
      `💡 _एक साथ पैक लेने पर विशेष बंडल छूट उपलब्ध है!_`,
    footerText: BRAND_FOOTER,
    buttons: [
      { id: 'agent_welcome', title: '🎁 बंडल रेट जानें' },
      { id: 'svc_menu', title: '📋 सभी सेवाएँ' },
      { id: 'svc_contact', title: '📍 दुकान लोकेशन' },
    ],
  });
}

/* =========================================================================
   VOICE NOTE & IMAGE VISION HANDLERS
   ========================================================================= */
async function handleVoiceNote(from, msg, session, customerName) {
  ensureTodayStats();
  dailyStats.voiceCount += 1;
  trackServiceStat('🎤 वॉइस AI सवाल');

  const mediaId = msg.audio?.id;
  const media = await downloadWhatsAppMedia(mediaId, msg.audio?.mime_type || 'audio/ogg');

  if (!media || media.tooLarge) {
    await sendButtons(from, {
      imageLink: bannerUrl('welcome'),
      headerText: '🎤 वॉइस मैसेज प्राप्त हुआ',
      bodyText:
        `नमस्ते ${customerName ? `*${customerName} जी*` : ''}! आपका ऑडियो थोड़ा बड़ा है या स्पष्ट नहीं मिला। कृपया छोटा वॉइस मैसेज (15–30 सेकंड) भेजें या नीचे से अपनी सेवा चुनें:`,
      footerText: BRAND_FOOTER,
      buttons: [
        { id: 'svc_menu', title: '📋 सभी सेवाएँ' },
        { id: 'svc_govt_jobs', title: '🔥 सरकारी नौकरी' },
        { id: 'agent_welcome', title: '❓ और मदद / एजेंट' },
      ],
    });
    return;
  }

  const voiceAi = await analyzeVoiceAudio(media, session);
  if (!voiceAi.ok) {
    await sendButtons(from, {
      imageLink: bannerUrl('welcome'),
      headerText: '🎤 वॉइस सहायता डेस्क',
      bodyText:
        `नमस्ते ${customerName ? `*${customerName} जी*` : ''}! आपका ऑडियो प्राप्त हुआ, कृपया स्पष्ट आवाज़ में दोबारा बोलें या नीचे *"📋 सभी सेवाएँ"* से अपना विकल्प चुनें:`,
      footerText: BRAND_FOOTER,
      buttons: [
        { id: 'svc_menu', title: '📋 सभी सेवाएँ' },
        { id: 'svc_govt_jobs', title: '🔥 सरकारी नौकरी' },
        { id: 'agent_welcome', title: '❓ और मदद / एजेंट' },
      ],
    });
    return;
  }

  let finalResult = voiceAi;
  // If the customer spoke a time-sensitive exam/result/vacancy question, enrich with Live Google News!
  if (voiceAi.needsLiveNews && (voiceAi.searchQuery || voiceAi.transcript)) {
    const q = voiceAi.searchQuery || voiceAi.transcript;
    const news = await researchLive(q).catch(() => []);
    if (news.length) {
      const enriched = await aiResearch(voiceAi.transcript || q, session, news);
      if (enriched.ok) {
        finalResult = { ...voiceAi, ...enriched };
      }
    }
  }

  const cat = BANNER_THEME[finalResult.category] ? finalResult.category : 'welcome';
  session.lastCategory = cat;
  session.lastServiceKey = null;
  session.lastTopicTitle = finalResult.topicTitle;
  session.lastTopicEn = finalResult.topicEn;
  session.updatedAt = Date.now();
  pushTurn(from, `[🎤 वॉइस] ${voiceAi.transcript || finalResult.topicTitle}`, finalResult.reply);

  const transcriptLine = voiceAi.transcript ? `🎤 _आपने पूछा: "${voiceAi.transcript}"_\n\n` : '';
  await sendButtons(from, {
    imageLink: bannerUrl(cat),
    headerText: finalResult.topicTitle,
    bodyText: `${transcriptLine}⭐ *${finalResult.topicTitle}*\n━━━━━━━━━━━━━━━━━━\n${finalResult.reply}`,
    footerText: BRAND_FOOTER,
    buttons: satisfactionButtons(cat, 'topic'),
  });
}

async function handleImageMessage(from, msg, session, customerName) {
  ensureTodayStats();
  dailyStats.imageCount += 1;
  trackServiceStat('👁️ फ़ोटो AI रीडर');

  const mediaId = msg.image?.id;
  const caption = String(msg.image?.caption || '').trim();
  const media = await downloadWhatsAppMedia(mediaId, msg.image?.mime_type || 'image/jpeg');

  if (!media || media.tooLarge) {
    notifyAdminsAndSaveLead({
      customerWa: from,
      customerName,
      serviceTitle: session.lastTopicTitle || 'फ़ोटो अपलोड',
      source: 'Image Upload',
      note: caption || 'ग्राहक ने फ़ोटो भेजी है',
    }).catch(() => {});

    await sendButtons(from, {
      imageLink: bannerUrl(session.lastCategory || 'welcome'),
      headerText: 'दस्तावेज़ / फ़ोटो प्राप्त ✅',
      bodyText:
        `धन्यवाद ${customerName ? `*${customerName} जी*` : ''}! आपकी फ़ोटो प्राप्त हो गई है और हमारी टीम को सूचना भेज दी गई है। कृपया लिखकर बताएँ कि कौन-सी सेवा करवानी है:`,
      footerText: BRAND_FOOTER,
      buttons: satisfactionButtons(session.lastCategory || 'welcome', session.lastServiceKey || 'topic'),
    });
    return;
  }

  const vision = await analyzeImageVision(media, caption, session);
  if (!vision.ok) {
    notifyAdminsAndSaveLead({
      customerWa: from,
      customerName,
      serviceTitle: session.lastTopicTitle || 'फ़ोटो / दस्तावेज़',
      source: 'Image Upload',
      note: caption || 'ग्राहक ने फ़ोटो भेजी है',
    }).catch(() => {});

    await sendButtons(from, {
      imageLink: bannerUrl(session.lastCategory || 'welcome'),
      headerText: 'फ़ोटो प्राप्त हुई ✅',
      bodyText:
        `धन्यवाद ${customerName ? `*${customerName} जी*` : ''}! आपकी फ़ोटो सुरक्षित प्राप्त हो गई है और हमारी टीम को अलर्ट भेज दिया गया है। कृपया अपना नाम व आवश्यक सेवा लिखकर भेजें।`,
      footerText: BRAND_FOOTER,
      buttons: satisfactionButtons(session.lastCategory || 'welcome', session.lastServiceKey || 'topic'),
    });
    return;
  }

  const cat = BANNER_THEME[vision.category] ? vision.category : 'welcome';
  session.lastCategory = cat;
  session.lastServiceKey = null;
  session.lastTopicTitle = vision.topicTitle;
  session.lastTopicEn = vision.topicEn;
  session.updatedAt = Date.now();
  pushTurn(from, `[👁️ फ़ोटो] ${caption || vision.summaryForAdmin}`, vision.reply);

  // Always save a lead & alert admins when a customer sends a document or job notification image!
  notifyAdminsAndSaveLead({
    customerWa: from,
    customerName,
    serviceTitle: vision.topicTitle,
    source: vision.isPersonalDoc ? 'Document Photo Upload (📄)' : 'Notice/Job Cutting Photo (👁️)',
    note: vision.summaryForAdmin,
  }).catch((e) => log('Vision lead error:', e.message));

  await sendButtons(from, {
    imageLink: bannerUrl(cat),
    headerText: vision.topicTitle,
    bodyText: `👁️ *${vision.topicTitle}*\n━━━━━━━━━━━━━━━━━━\n${vision.reply}`,
    footerText: BRAND_FOOTER,
    buttons: satisfactionButtons(cat, 'topic'),
  });
}

/* =========================================================================
   MAIN MESSAGE HANDLER
   ========================================================================= */
async function handleIncomingMessage(value) {
  const msg = value.messages?.[0];
  if (!msg) return;
  const from = msg.from;
  const msgId = msg.id;
  const customerName = sanitizeName(value.contacts?.[0]?.profile?.name || '');

  if (!rememberMessage(msgId)) return;
  sendTypingAndRead(msgId).catch(() => {});

  const session = getSession(from);

  try {
    // 1. Secret Dual-Admin Commands FIRST
    if (msg.type === 'text') {
      const handledByAdmin = await handleAdminCommand(from, msg.text?.body || '');
      if (handledByAdmin) return;
    }

    trackMessageStat(from);

    // 2. Interactive Buttons / Lists
    if (msg.type === 'interactive') {
      const it = msg.interactive || {};
      const id = it.button_reply?.id || it.list_reply?.id || '';
      const label = it.button_reply?.title || it.list_reply?.title || '';
      if (id) {
        await handleInteractive(from, id, label, session, customerName);
        return;
      }
    }

    // 3. 🎤 Voice Message (Audio AI)
    if (msg.type === 'audio') {
      await handleVoiceNote(from, msg, session, customerName);
      return;
    }

    // 4. 👁️ Image / Notice / Document Photo (Vision AI)
    if (msg.type === 'image') {
      await handleImageMessage(from, msg, session, customerName);
      return;
    }

    // 5. Other Files (PDF Document / Video / Location)
    if (msg.type !== 'text') {
      const cat = session.lastCategory || 'welcome';
      const nameTxt = customerName ? `*${customerName} जी*` : 'मित्र';

      notifyAdminsAndSaveLead({
        customerWa: from,
        customerName,
        serviceTitle: session.lastTopicTitle || 'दस्तावेज़ अपलोड',
        source: `File Upload (${msg.type})`,
        note: msg.document?.filename || `ग्राहक ने ${msg.type} फ़ाइल भेजी है`,
      }).catch((e) => log('Media lead error:', e.message));

      await sendButtons(from, {
        imageLink: bannerUrl(cat),
        headerText: 'फ़ाइल / दस्तावेज़ प्राप्त ✅',
        bodyText:
          `धन्यवाद ${nameTxt}! आपकी फ़ाइल हमें सुरक्षित प्राप्त हो गई है और हमारी टीम को तुरंत सूचना भेज दी गई है।\n\n` +
          `कृपया नीचे अपना *पूरा नाम* और *कौन-सी सेवा करवानी है* लिखकर भेजें — हमारी टीम तुरंत प्रक्रिया आगे बढ़ाएगी।`,
        footerText: BRAND_FOOTER,
        buttons: satisfactionButtons(cat, session.lastServiceKey || 'topic'),
      });
      return;
    }

    // 6. Normal Customer Text
    await handleUserText(from, msg.text?.body || '', session, customerName);
  } catch (e) {
    log('handleIncoming error:', e.message);
    await sendText(
      from,
      'क्षमा करें, थोड़ी तकनीकी रुकावट आई है। कृपया अपना संदेश दोबारा भेजें।\n\n' + BRAND_FOOTER
    ).catch(() => {});
  }
}

async function handleInteractive(from, id, label, session, customerName) {
  const legacyMap = {
    menu: 'svc_menu',
    jobs: 'svc_govt_jobs',
    birth: 'svc_birth',
    marriage: 'svc_marriage',
    caste: 'svc_caste',
    income: 'svc_income',
    income_domicile: 'svc_income',
    cards: 'svc_pan_card',
    passport: 'svc_passport',
    passport_dl: 'svc_passport',
    schemes: 'svc_pension',
    banking: 'svc_bob_account',
    csc: 'svc_rscit',
    contact: 'svc_contact',
    ready_to_apply: `apply_${session.lastServiceKey || 'topic'}`,
    satisfied_ok: `done_${session.lastCategory || 'welcome'}`,
    need_human_help: `agent_${session.lastCategory || 'welcome'}`,
  };
  const nid = legacyMap[id] || id;

  if (nid === 'svc_menu') return mainListMenu(from, customerName);
  if (nid === 'loc_shop') return sendLocation(from);
  if (nid === 'combo_offer') return sendComboOffer(from);
  if (nid === 'join_community') return sendCommunityInvite(from);

  if (nid.startsWith('cat_')) {
    const catKey = nid.replace('cat_', '');
    return categoryMenu(from, catKey);
  }

  if (nid.startsWith('svc_')) {
    const svcKey = nid.replace('svc_', '');
    const svc = SERVICES[svcKey];
    if (!svc) return mainListMenu(from, customerName);
    session.lastCategory = svc.bannerKey || CATEGORIES[svc.category]?.bannerKey || svc.category;
    session.lastServiceKey = svcKey;
    session.lastTopicTitle = svc.titleHi;
    session.lastTopicEn = svc.titleEn;
    session.updatedAt = Date.now();
    pushTurn(from, `[चयन] ${svc.titleHi}`, `[कार्ड] ${svc.titleEn}`);
    return sendServiceCard(from, svcKey);
  }

  if (nid.startsWith('apply_')) {
    const svcKey = nid.replace('apply_', '');
    const svc = svcKey !== 'topic' ? SERVICES[svcKey] : null;
    const topic = svc?.titleHi || session.lastTopicTitle || 'आपकी चयनित सेवा';
    const cat =
      svc?.bannerKey ||
      (svc ? CATEGORIES[svc.category]?.bannerKey : null) ||
      session.lastCategory ||
      'welcome';

    session.lastCategory = BANNER_THEME[cat] ? cat : 'welcome';
    if (svc) {
      session.lastServiceKey = svcKey;
      session.lastTopicTitle = svc.titleHi;
      session.lastTopicEn = svc.titleEn;
    }
    session.updatedAt = Date.now();
    pushTurn(from, `[आवेदन] ${topic}`, '[आवेदन गाइड]');

    notifyAdminsAndSaveLead({
      customerWa: from,
      customerName,
      serviceTitle: topic,
      source: 'Form Apply Button (📝)',
      note: session.lastUserText || 'ग्राहक फॉर्म भरवाना चाहता है',
    }).catch((e) => log('Apply lead error:', e.message));

    const body =
      `*📝 आवेदन प्रक्रिया — ${topic}*\n\n` +
      `1️⃣ *दस्तावेज़ तैयार रखें:* ऊपर दी गई सूची के अनुसार अपने मूल दस्तावेज़ साथ रखें।\n` +
      `2️⃣ *सेंटर पर पधारें या यहीं भेजें:* आप सीधे दुकान पर आ सकते हैं या दस्तावेज़ की साफ़ फोटो यहीं भेज सकते हैं।\n` +
      `3️⃣ *पक्की रसीद:* फॉर्म भरने के बाद एप्लीकेशन नंबर व पक्की रसीद तुरंत मिलेगी।\n\n` +
      `📍 *पता:* ${SHOP_ADDR_HI}\n` +
      `⏰ *समय:* प्रतिदिन सुबह 9:00 से रात 8:00 बजे तक`;

    await sendButtons(from, {
      imageLink: bannerUrl(session.lastCategory),
      headerText: 'आवेदन प्रक्रिया गाइड',
      bodyText: body,
      footerText: BRAND_FOOTER,
      buttons: [
        { id: `urgent_${session.lastCategory}`, title: '⚡ प्रायोरिटी सेवा' },
        { id: `agent_${session.lastCategory}`, title: '❓ ऑपरेटर से बात' },
        { id: 'svc_contact', title: '📍 दुकान लोकेशन' },
      ],
    });
    return;
  }

  if (nid.startsWith('urgent_')) {
    const cat = nid.replace('urgent_', '') || session.lastCategory;
    session.lastCategory = BANNER_THEME[cat] ? cat : 'welcome';
    session.updatedAt = Date.now();
    return sendTatkaalUpsell(from, session, cat, customerName);
  }

  if (nid.startsWith('done_')) {
    const thanksLine = customerName ? `🙏 धन्यवाद *${customerName} जी!*` : '🙏 *धन्यवाद!*';
    session.updatedAt = Date.now();
    return sendButtons(from, {
      imageLink: bannerUrl('welcome'),
      headerText: 'धन्यवाद! 🙏',
      bodyText:
        `${thanksLine} आपकी संतुष्टि ही हमारी सबसे बड़ी प्राथमिकता है।\n\n` +
        `📢 रोज़ाना *नई सरकारी भर्ती, रिज़ल्ट व योजना अलर्ट* पाने के लिए हमारी *WhatsApp Community* से ज़रूर जुड़ें!`,
      footerText: BRAND_FOOTER,
      buttons: [
        { id: 'join_community', title: '📢 जॉब कम्युनिटी' },
        { id: 'combo_offer', title: '🎁 कॉम्बो बंडल' },
        { id: 'svc_menu', title: '📋 सभी सेवाएँ' },
      ],
    });
  }

  if (nid.startsWith('agent_')) {
    const cat = nid.replace('agent_', '') || session.lastCategory || 'welcome';
    session.lastCategory = BANNER_THEME[cat] ? cat : 'welcome';
    session.updatedAt = Date.now();
    return sendEscalation(from, session, customerName, 'Agent Help Button (❓)');
  }

  return mainListMenu(from, customerName);
}

async function handleUserText(from, text, session, customerName) {
  const cleanText = String(text || '').trim();
  if (!cleanText) return;

  session.lastUserText = cleanText.slice(0, 200);
  const intent = classifyIntent(cleanText);
  const greetLine = customerName ? `🙏 नमस्ते *${customerName} जी!*` : '🙏 *नमस्ते!*';

  if (intent.type === 'greeting') {
    session.lastCategory = 'welcome';
    session.lastServiceKey = null;
    session.lastTopicTitle = 'स्वागत';
    session.lastTopicEn = 'Welcome';
    session.updatedAt = Date.now();

    const noticeBlock = activeNotice ? `\n\n📢 *ताज़ा सूचना:* ${activeNotice}` : '';

    await sendButtons(from, {
      imageLink: bannerUrl('welcome'),
      headerText: 'STAR E-MITRA में स्वागत है',
      bodyText:
        `${greetLine}\n\n` +
        `*STAR E-MITRA & SK-Emitra (किशनगढ़)* में आपका हार्दिक स्वागत है।\n` +
        `_CSC Center • Bank of Baroda BC • IIBF Exam Center_\n\n` +
        `यहाँ आपको *35+ सरकारी व बैंकिंग सेवाएँ* एक ही छत के नीचे मिलती हैं। आप *लिखकर*, *🎤 बोलकर (Voice)* या *👁️ फ़ोटो भेजकर* कोई भी सवाल पूछ सकते हैं!` +
        `${noticeBlock}\n\n` +
        `👇 नीचे विकल्प चुनें:`,
      footerText: BRAND_FOOTER,
      buttons: [
        { id: 'svc_menu', title: '📋 सभी सेवाएँ' },
        { id: 'svc_govt_jobs', title: '🔥 सरकारी नौकरी' },
        { id: 'svc_contact', title: '📍 दुकान लोकेशन' },
      ],
    });
    return;
  }

  if (intent.type === 'menu') return mainListMenu(from, customerName);
  if (intent.type === 'community') return sendCommunityInvite(from);
  if (intent.type === 'thanks') {
    return handleInteractive(from, `done_${session.lastCategory}`, 'धन्यवाद', session, customerName);
  }
  if (intent.type === 'escalate') {
    return sendEscalation(from, session, customerName, 'Direct Operator Text Request');
  }

  if (intent.type === 'location') {
    session.lastCategory = 'contact';
    session.lastServiceKey = 'contact';
    session.lastTopicTitle = 'दुकान लोकेशन व समय';
    session.lastTopicEn = 'Shop Location';
    session.updatedAt = Date.now();
    return sendServiceCard(from, 'contact');
  }

  if (intent.type === 'service' && intent.match) {
    const svc = intent.match.svc;
    const key = intent.match.key;
    session.lastCategory = svc.bannerKey || CATEGORIES[svc.category]?.bannerKey || svc.category;
    session.lastServiceKey = key;
    session.lastTopicTitle = svc.titleHi;
    session.lastTopicEn = svc.titleEn;
    session.updatedAt = Date.now();
    pushTurn(from, cleanText, `[सेवा] ${svc.titleHi}`);
    return sendServiceCard(from, key);
  }

  // Dynamic Question -> Live News Research + Active 2026 Gemini AI
  let news = [];
  try {
    news = await researchLive(cleanText);
  } catch {}

  const ai = await aiResearch(cleanText, session, news);
  const result = ai.ok ? ai : fallbackFromNews(cleanText, news, session);

  trackServiceStat(result.topicTitle);
  session.lastCategory = BANNER_THEME[result.category] ? result.category : 'welcome';
  session.lastServiceKey = null;
  session.lastTopicTitle = result.topicTitle;
  session.lastTopicEn = result.topicEn;
  session.updatedAt = Date.now();
  pushTurn(from, cleanText, result.reply);

  await sendButtons(from, {
    imageLink: bannerUrl(session.lastCategory),
    headerText: result.topicTitle,
    bodyText: `⭐ *${result.topicTitle}*\n━━━━━━━━━━━━━━━━━━\n${result.reply}`,
    footerText: BRAND_FOOTER,
    buttons: satisfactionButtons(session.lastCategory, 'topic'),
  });
}

/* =========================================================================
   LIVE ADMIN WEB DASHBOARD (/dashboard) & EDITABLE MS WORD PRICE LIST (.doc)
   ========================================================================= */
function requireDashboardPin(req, res, next) {
  const pin = String(req.headers['x-admin-pin'] || req.query.pin || '').trim();
  if (pin !== ADMIN_DASHBOARD_PIN) {
    return res.status(401).json({ ok: false, error: 'Invalid Admin PIN' });
  }
  return next();
}

app.get('/api/dashboard-data', requireDashboardPin, (_req, res) => {
  ensureTodayStats();
  const topServices = Object.entries(dailyStats.serviceHits)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([name, count]) => ({ name, count }));

  res.json({
    ok: true,
    version: '10.0',
    today: nowIST(),
    uptimeSec: Math.round(process.uptime()),
    googleSheetConnected: Boolean(GOOGLE_SHEET_WEBHOOK_URL),
    activeNotice,
    noticeUpdatedBy,
    noticeUpdatedAt,
    stats: {
      uniqueUsers: dailyStats.uniqueUsers.size,
      totalMessages: dailyStats.totalMessages,
      leadsCount: dailyStats.leadsCount,
      voiceCount: dailyStats.voiceCount,
      imageCount: dailyStats.imageCount,
    },
    topServices,
    recentLeads: recentLeads.slice(0, 20),
  });
});

app.post('/api/dashboard-notice', requireDashboardPin, async (req, res) => {
  const rawNotice = String(req.body?.notice || '').replace(/[*_~`]/g, '').trim().slice(0, 180);
  activeNotice = rawNotice;
  noticeUpdatedBy = 'Web Dashboard';
  noticeUpdatedAt = nowTimeIST();
  const saved = await postToGoogleSheet({
    action: 'set_notice',
    notice: activeNotice,
    updatedBy: noticeUpdatedBy,
    updatedAt: noticeUpdatedAt,
  });
  res.json({ ok: true, activeNotice, sheetSaved: saved.ok, updatedAt: noticeUpdatedAt });
});

app.get('/dashboard', (_req, res) => {
  res.type('html').send(`<!doctype html>
<html lang="hi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>STAR E-MITRA — Live Admin Dashboard</title>
<style>
  *{box-sizing:border-box;margin:0;padding:0}
  body{font-family:system-ui,'Noto Sans Devanagari',Arial,sans-serif;background:#071124;color:#f1f5f9;min-height:100vh}
  .topbar{background:linear-gradient(90deg,#0b1e3a,#153160);border-bottom:2px solid #fbbf24;padding:16px 24px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:12px}
  .brand{font-size:20px;font-weight:800;color:#fbbf24}
  .sub{font-size:12px;color:#cbd5e1}
  .links{display:flex;gap:8px;flex-wrap:wrap}
  .btn{border:0;border-radius:8px;padding:9px 14px;font-weight:700;cursor:pointer;font-size:13px;text-decoration:none;display:inline-flex;align-items:center;gap:6px}
  .gold{background:#fbbf24;color:#081730}.green{background:#16a34a;color:#fff}.blue{background:#0284c7;color:#fff}.red{background:#dc2626;color:#fff}.dark{background:#1e293b;color:#e2e8f0;border:1px solid #334155}
  .wrap{max-width:1200px;margin:24px auto;padding:0 18px}
  .login-box{max-width:380px;margin:80px auto;background:#0f1d36;border:2px solid #fbbf24;border-radius:16px;padding:28px;text-align:center}
  .login-box h2{color:#fbbf24;margin-bottom:8px}
  .login-box p{color:#94a3b8;font-size:13px;margin-bottom:18px}
  input,textarea{width:100%;background:#071124;border:1.5px solid #334155;color:#fff;border-radius:10px;padding:11px 14px;font-size:14px;font-family:inherit}
  input:focus,textarea:focus{outline:none;border-color:#fbbf24}
  .cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:14px;margin-bottom:20px}
  .card{background:#0f1d36;border:1px solid #1e3a5f;border-radius:12px;padding:16px}
  .card .lbl{font-size:12px;color:#94a3b8;font-weight:600}
  .card .val{font-size:28px;font-weight:800;color:#fbbf24;margin-top:4px}
  .grid2{display:grid;grid-template-columns:1.2fr 1fr;gap:18px;margin-bottom:20px}
  @media(max-width:820px){.grid2{grid-template-columns:1fr}}
  .panel{background:#0f1d36;border:1px solid #1e3a5f;border-radius:14px;padding:18px;margin-bottom:18px}
  .panel h3{color:#fbbf24;font-size:16px;margin-bottom:12px;display:flex;justify-content:space-between;align-items:center}
  .bar-row{margin-bottom:10px}
  .bar-meta{display:flex;justify-content:space-between;font-size:13px;margin-bottom:4px}
  .bar-bg{height:8px;background:#1e293b;border-radius:99px;overflow:hidden}
  .bar-fill{height:100%;background:linear-gradient(90deg,#fbbf24,#f59e0b);border-radius:99px}
  table{width:100%;border-collapse:collapse;font-size:13px}
  th,td{padding:10px 8px;text-align:left;border-bottom:1px solid #1e293b}
  th{color:#fbbf24;font-size:12px;text-transform:uppercase}
  .pill{display:inline-block;padding:3px 8px;border-radius:99px;font-size:11px;font-weight:700;background:#1e3a5f;color:#93c5fd}
  .hide{display:none}
  .msg{font-size:13px;margin-top:8px;color:#4ade80}
</style></head><body>
  <div class="topbar">
    <div>
      <div class="brand">⭐ STAR E-MITRA &amp; SK-Emitra — Live Dashboard (v10.0)</div>
      <div class="sub">CSC Center • Bank of Baroda BC • IIBF Exam Center • Kishangarh</div>
    </div>
    <div class="links">
      <a class="btn gold" href="/download-price-list.doc">📄 Word रेट लिस्ट (.doc)</a>
      <a class="btn blue" href="/qr-poster" target="_blank">🖨️ QR पोस्टर</a>
      <a class="btn dark" href="/preview-banners" target="_blank">🖼️ 14 बैनर</a>
      <button class="btn dark" onclick="logout()">🔒 लॉक</button>
    </div>
  </div>

  <div id="loginView" class="login-box">
    <h2>🛡️ Admin Dashboard लॉगिन</h2>
    <p>केवल शेख फ़िरोज़ एवं कलीम जी के लिए। अपना 4-अंकों का Admin PIN डालें:</p>
    <input id="pinInput" type="password" placeholder="Admin PIN (जैसे 7849)" onkeydown="if(event.key==='Enter')login()"/>
    <button class="btn gold" style="width:100%;justify-content:center;margin-top:12px" onclick="login()">🔓 डैशबोर्ड खोलें</button>
    <div id="loginErr" style="color:#f87171;font-size:13px;margin-top:10px"></div>
  </div>

  <div id="dashView" class="wrap hide">
    <div class="cards">
      <div class="card"><div class="lbl">👥 आज के ग्राहक</div><div class="val" id="sUsers">0</div></div>
      <div class="card"><div class="lbl">💬 आज के कुल मैसेज</div><div class="val" id="sMsgs">0</div></div>
      <div class="card"><div class="lbl">🔥 आज की नई लीड्स</div><div class="val" id="sLeads">0</div></div>
      <div class="card"><div class="lbl">🎤 वॉइस AI सवाल</div><div class="val" id="sVoice">0</div></div>
      <div class="card"><div class="lbl">👁️ फ़ोटो AI रीड</div><div class="val" id="sImage">0</div></div>
    </div>

    <div class="grid2">
      <div class="panel">
        <h3>📢 वेलकम कार्ड ताज़ा सूचना (/notice)</h3>
        <textarea id="noticeBox" rows="3" placeholder="यहाँ नई भर्ती, ऑफर या दुकान के समय की सूचना लिखें..."></textarea>
        <div style="display:flex;gap:10px;margin-top:10px;flex-wrap:wrap">
          <button class="btn green" onclick="saveNotice(false)">📢 नोटिस लाइव करें</button>
          <button class="btn red" onclick="saveNotice(true)">🗑️ नोटिस हटाएं</button>
          <button class="btn dark" onclick="loadData()">🔄 रिफ्रेश</button>
        </div>
        <div id="noticeStatus" class="msg"></div>
      </div>

      <div class="panel">
        <h3>🏆 आज की टॉप सेवाएँ</h3>
        <div id="topServicesBox"><span style="color:#94a3b8;font-size:13px">अभी कोई डेटा नहीं</span></div>
      </div>
    </div>

    <div class="panel">
      <h3>🔔 हालिया ग्राहक लीड्स <span id="sheetBadge" class="pill">Checking...</span></h3>
      <div style="overflow-x:auto">
        <table>
          <thead><tr><th>समय</th><th>नाम</th><th>मोबाइल</th><th>सेवा / विषय</th><th>स्रोत</th><th>एक्शन</th></tr></thead>
          <tbody id="leadsBody"><tr><td colspan="6" style="color:#94a3b8">कोई लीड अभी दर्ज नहीं हुई है।</td></tr></tbody>
        </table>
      </div>
    </div>
  </div>

<script>
  let savedPin = localStorage.getItem('star_emitra_pin') || '';
  if (savedPin) { document.getElementById('pinInput').value = savedPin; login(true); }

  async function login(silent) {
    const pin = document.getElementById('pinInput').value.trim();
    if (!pin) return;
    const res = await fetch('/api/dashboard-data', { headers: { 'x-admin-pin': pin } });
    if (!res.ok) {
      localStorage.removeItem('star_emitra_pin');
      if (!silent) document.getElementById('loginErr').textContent = '❌ गलत PIN! दोबारा कोशिश करें।';
      return;
    }
    savedPin = pin;
    localStorage.setItem('star_emitra_pin', pin);
    document.getElementById('loginView').classList.add('hide');
    document.getElementById('dashView').classList.remove('hide');
    renderData(await res.json());
  }

  function logout() {
    localStorage.removeItem('star_emitra_pin');
    savedPin = '';
    location.reload();
  }

  async function loadData() {
    if (!savedPin) return;
    const res = await fetch('/api/dashboard-data', { headers: { 'x-admin-pin': savedPin } });
    if (res.ok) renderData(await res.json());
  }

  function renderData(d) {
    document.getElementById('sUsers').textContent = d.stats.uniqueUsers;
    document.getElementById('sMsgs').textContent = d.stats.totalMessages;
    document.getElementById('sLeads').textContent = d.stats.leadsCount;
    document.getElementById('sVoice').textContent = d.stats.voiceCount;
    document.getElementById('sImage').textContent = d.stats.imageCount;
    document.getElementById('noticeBox').value = d.activeNotice || '';
    document.getElementById('sheetBadge').textContent = d.googleSheetConnected ? '✅ Google Sheet Connected' : '⚠️ Sheet URL Missing';

    const tsBox = document.getElementById('topServicesBox');
    if (d.topServices && d.topServices.length) {
      const max = d.topServices[0].count || 1;
      tsBox.innerHTML = d.topServices.map(s =>
        '<div class="bar-row"><div class="bar-meta"><span>' + s.name + '</span><b>' + s.count + '</b></div>' +
        '<div class="bar-bg"><div class="bar-fill" style="width:' + Math.round((s.count / max) * 100) + '%"></div></div></div>'
      ).join('');
    } else {
      tsBox.innerHTML = '<span style="color:#94a3b8;font-size:13px">अभी कोई पूछताछ दर्ज नहीं हुई।</span>';
    }

    const tbody = document.getElementById('leadsBody');
    if (d.recentLeads && d.recentLeads.length) {
      tbody.innerHTML = d.recentLeads.map(l => {
        const wa = 'https://wa.me/' + l.customerWa + '?text=' + encodeURIComponent('Namaste ' + l.customerName + ' ji, STAR E-MITRA Kishangarh se sampark kar rahe hain.');
        return '<tr><td>' + l.timestamp + '</td><td><b>' + l.customerName + '</b></td><td>' + l.customerPhone + '</td><td>' + l.service + '</td><td><span class="pill">' + l.source + '</span></td>' +
          '<td><a class="btn green" style="padding:5px 10px;font-size:12px" target="_blank" href="' + wa + '">💬 चैट</a></td></tr>';
      }).join('');
    } else {
      tbody.innerHTML = '<tr><td colspan="6" style="color:#94a3b8">अभी तक कोई नई लीड दर्ज नहीं हुई है।</td></tr>';
    }
  }

  async function saveNotice(clear) {
    const notice = clear ? '' : document.getElementById('noticeBox').value.trim();
    const res = await fetch('/api/dashboard-notice', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-admin-pin': savedPin },
      body: JSON.stringify({ notice }),
    });
    const d = await res.json();
    document.getElementById('noticeStatus').textContent = d.ok
      ? (clear ? '🗑️ नोटिस हटा दिया गया!' : '✅ नोटिस लाइव हो गया और Google Sheet में सेव हो गया!')
      : '❌ अपडेट विफल';
    if (clear) document.getElementById('noticeBox').value = '';
  }

  setInterval(loadData, 20000);
</script>
</body></html>`);
});

/* --- 📄 1-CLICK EDITABLE MS WORD (.doc) SERVICE & RATE LIST --- */
app.get('/download-price-list.doc', (_req, res) => {
  const rowsHtml = Object.entries(SERVICES)
    .filter(([k]) => k !== 'contact')
    .map(([k, s], idx) => {
      const catName = CATEGORIES[s.category]?.titleEn || s.category;
      return `<tr>
        <td style="text-align:center">${idx + 1}</td>
        <td><b>${escapeHtml(s.titleHi)}</b><br><span style="color:#475569;font-size:11px">${escapeHtml(s.titleEn)} (${escapeHtml(catName)})</span></td>
        <td>${escapeHtml(s.docsShort || '')}</td>
        <td>${escapeHtml(s.timeShort || '')}</td>
        <td style="background:#fef9c3;font-weight:bold;text-align:center">₹ ______</td>
        <td></td>
      </tr>`;
    })
    .join('');

  const wordHtml = `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40">
<head><meta charset="utf-8"><title>STAR E-MITRA Rate List</title>
<style>
  body{font-family:'Mangal','Noto Sans Devanagari',Calibri,Arial,sans-serif;font-size:12pt;color:#0f172a}
  h1{color:#0b1e3a;margin:0;font-size:18pt;text-align:center}
  .sub{text-align:center;color:#475569;font-size:10pt;margin:4px 0 14px}
  table{width:100%;border-collapse:collapse;font-size:10.5pt}
  th{background:#0b1e3a;color:#fbbf24;padding:8px 6px;border:1px solid #334155;text-align:left}
  td{padding:7px 6px;border:1px solid #cbd5e1;vertical-align:top}
</style></head><body>
  <h1>⭐ STAR E-MITRA &amp; SK-Emitra — आधिकारिक सेवा एवं रेट लिस्ट</h1>
  <div class="sub">CSC Center • Bank of Baroda BC • IIBF Exam Center | अजमेर रोड, कृष्णपुरी, आशीष मेडिकल के पास, किशनगढ़<br>
  <b>निर्देश:</b> पीले कॉलम (मेरा रेट ₹) में अपनी दुकान के सटीक रेट लिखें और फ़ाइल सेव करके AI को भेजें — वही रेट बॉट ग्राहकों को बताएगा!</div>
  <table>
    <thead>
      <tr>
        <th style="width:5%">क्र.</th>
        <th style="width:24%">सेवा का नाम</th>
        <th style="width:30%">आवश्यक दस्तावेज़</th>
        <th style="width:15%">अनुमानित समय</th>
        <th style="width:13%">मेरा रेट (₹)</th>
        <th style="width:13%">विशेष नोट</th>
      </tr>
    </thead>
    <tbody>${rowsHtml}</tbody>
  </table>
</body></html>`;

  res.setHeader('Content-Type', 'application/msword; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="STAR_EMITRA_Service_Price_List.doc"');
  res.send('\ufeff' + wordHtml);
});

/* =========================================================================
   CORE ROUTES, QR STANDEE & META WEBHOOK
   ========================================================================= */
app.get('/', (_req, res) => {
  res
    .status(200)
    .type('text/plain')
    .send(`STAR E-MITRA & SK-Emitra Bot v10.0 LIVE! (${nowIST()}) | Voice AI + Vision + Dashboard Ready`);
});

app.get('/health', (_req, res) => {
  ensureTodayStats();
  res.json({
    ok: true,
    version: '10.0',
    sharpLoaded: Boolean(sharp),
    hasWhatsAppToken: Boolean(WHATSAPP_TOKEN),
    hasPhoneNumberId: Boolean(PHONE_NUMBER_ID),
    hasGeminiKey: Boolean(GEMINI_API_KEY),
    googleSheetConnected: Boolean(GOOGLE_SHEET_WEBHOOK_URL),
    activeNotice: activeNotice || null,
    todayUsers: dailyStats.uniqueUsers.size,
    todayLeads: dailyStats.leadsCount,
    todayVoiceAi: dailyStats.voiceCount,
    todayImageAi: dailyStats.imageCount,
    uptimeSec: Math.round(process.uptime()),
    time: nowIST(),
  });
});

app.get('/qr-poster', (_req, res) => {
  const qrImgUrl =
    'https://api.qrserver.com/v1/create-qr-code/?size=480x480&ecc=H&margin=2&data=' +
    encodeURIComponent(`https://wa.me/${BOT_WA}?text=Hi`);
  res.type('html').send(`<!doctype html>
<html lang="hi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>STAR E-MITRA — Counter QR Standee</title>
<style>
  *{box-sizing:border-box;margin:0;padding:0}
  body{font-family:system-ui,'Noto Sans Devanagari',Arial,sans-serif;background:#0f172a;color:#fff;padding:18px;display:flex;flex-direction:column;align-items:center}
  .bar{display:flex;gap:10px;margin-bottom:14px;flex-wrap:wrap;justify-content:center}
  .btn{border:0;border-radius:10px;padding:10px 18px;font-weight:700;cursor:pointer;font-size:14px}
  .gold{background:#fbbf24;color:#081730}.green{background:#22c55e;color:#fff}
  .poster{width:210mm;max-width:100%;background:linear-gradient(160deg,#06132b,#0d2552 50%,#040d1e);border:4px solid #fbbf24;border-radius:18px;overflow:hidden;text-align:center}
  .top{height:10px;background:#fbbf24}
  .hd{padding:20px 18px 10px}
  .pill{display:inline-block;background:rgba(251,191,36,.16);border:1.5px solid #fbbf24;color:#fde68a;padding:6px 14px;border-radius:99px;font-size:13px;font-weight:700;margin-bottom:10px}
  h1{font-size:36px;color:#fde68a;letter-spacing:1px}
  .sub{color:#93c5fd;font-size:14px;font-weight:700;margin-top:6px}
  .cta{display:inline-block;background:#16a34a;color:#fff;padding:10px 20px;border-radius:12px;font-size:19px;font-weight:800;margin:14px 18px}
  .qrf{display:inline-block;background:#fbbf24;padding:6px;border-radius:20px;margin:6px auto 12px}
  .qrb{background:#fff;padding:16px;border-radius:16px}
  .qrb img{width:240px;height:240px;display:block}
  .num{margin-top:10px;background:#075e54;color:#fff;padding:6px 16px;border-radius:99px;font-weight:700;font-size:15px}
  .grid{margin:10px 22px 16px;padding:14px;border:1.5px solid rgba(251,191,36,.35);border-radius:12px;background:rgba(255,255,255,.05);display:grid;grid-template-columns:1fr 1fr;gap:8px 14px;text-align:left;font-size:13.5px}
  .ft{background:rgba(0,0,0,.45);border-top:2px solid #fbbf24;padding:14px 18px;font-size:14px;color:#fde68a;font-weight:700}
  .ft p{margin-top:6px;color:#fff}
  @media print{body{background:#fff;padding:0;-webkit-print-color-adjust:exact;print-color-adjust:exact}.bar{display:none}.poster{border-radius:0}}
</style></head><body>
  <div class="bar">
    <button class="btn gold" onclick="window.print()">🖨️ Print / Save PDF</button>
    <a class="btn green" href="${qrImgUrl}" download="STAR-EMITRA-QR.png" target="_blank" style="text-decoration:none">📥 QR PNG डाउनलोड</a>
  </div>
  <div class="poster">
    <div class="top"></div>
    <div class="hd">
      <div class="pill">⭐ 24×7 AI व्हाट्सएप हेल्पडेस्क (🎤 बोलकर या 👁️ फ़ोटो भेजकर पूछें!)</div>
      <h1>STAR E-MITRA &amp; SK-Emitra</h1>
      <div class="sub">CSC CENTER • BANK OF BARODA BC • IIBF EXAM CENTER</div>
    </div>
    <div class="cta">📱 स्कैन करें — 24×7 सरकारी नौकरी, दस्तावेज़ व सेवा जानकारी पाएं!</div><br>
    <div class="qrf"><div class="qrb"><img src="${qrImgUrl}" alt="WhatsApp QR"><div class="num">WhatsApp Bot: +91 80006 51016</div></div></div>
    <div class="grid">
      <div>✔ आधार मोबाइल लिंक व बाल आधार</div><div>✔ पैन, जन आधार, वोटर, आभा व PVC</div>
      <div>✔ विवाह, जन्म, मृत्यु, जाति, आय, मूल</div><div>✔ पुलिस वेरिफिकेशन, जमाबंदी, ई-स्टाम्प</div>
      <div>✔ ITR, उद्यम (MSME), BRN व PF निकासी</div><div>✔ सरकारी भर्ती फॉर्म, RS-CIT व IIBF सेन्टर</div>
      <div>✔ पासपोर्ट, DL व IRCTC ट्रेन टिकट</div><div>✔ बैंक ऑफ़ बड़ौदा BC, AEPS, जीवन प्रमाण</div>
    </div>
    <div class="ft">
      📍 ${SHOP_ADDR_HI}
      <p>👤 शेख फ़िरोज़: ${OWNER_NUM} &nbsp;|&nbsp; 👤 कलीम: ${OP2_NUM} &nbsp;|&nbsp; ⏰ रोज़ 9AM–8PM</p>
    </div>
  </div>
</body></html>`);
});

app.get('/banner/:key.png', async (req, res) => {
  const key = (req.params.key || '').replace(/[^a-z_]/gi, '');
  try {
    const buf = await getBannerBuffer(key || 'welcome');
    if (!buf) return res.status(503).send('banner_unavailable');
    res.set('Content-Type', 'image/png');
    res.set('Cache-Control', 'public, max-age=86400');
    return res.send(buf);
  } catch (e) {
    log('banner error:', e.message);
    return res.status(500).send('banner_error');
  }
});

app.get('/preview-banners', (_req, res) => {
  const cards = BANNER_KEYS.map(
    (k) =>
      `<div class="card"><img src="/banner/${k}.png?v=${BANNER_VERSION}" alt="${k}"/>` +
      `<div class="meta"><b>${k}</b><span>${BANNER_THEME[k].title}</span></div></div>`
  ).join('');
  res.type('html').send(
    `<!doctype html><html><head><meta charset="utf-8"><title>STAR E-MITRA v10.0 Banners</title>` +
      `<style>body{font-family:system-ui,Arial;background:#041028;color:#fff;margin:0;padding:24px}` +
      `h1{color:#fbbf24;margin:0 0 8px}p{color:#94a3b8;margin:0 0 24px}` +
      `.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(400px,1fr));gap:20px}` +
      `.card{background:#0b1e3a;border-radius:12px;overflow:hidden;border:1px solid #1e293b}` +
      `.card img{width:100%;display:block}.meta{padding:12px 16px;display:flex;justify-content:space-between;font-size:13px}` +
      `.meta b{color:#fbbf24;text-transform:uppercase}.meta span{color:#94a3b8}</style></head>` +
      `<body><h1>STAR E-MITRA v10.0 — Studio Banner Gallery</h1>` +
      `<p>${BANNER_KEYS.length} banners • version ${BANNER_VERSION}</p>` +
      `<div class="grid">${cards}</div></body></html>`
  );
});

app.get('/test-ai', async (req, res) => {
  const q = String(req.query.q || 'Neet exam result date');
  const session = { turns: [], lastCategory: 'welcome', lastTopicTitle: 'सामान्य' };
  const news = await researchLive(q).catch(() => []);
  const ai = await aiResearch(q, session, news);
  res.json({
    ok: ai.ok,
    query: q,
    today: nowIST(),
    hasGeminiKey: Boolean(GEMINI_API_KEY),
    liveHeadlinesCount: news.length,
    modelUsed: ai.model || null,
    result: ai.ok ? ai : fallbackFromNews(q, news, session),
  });
});

app.get('/webhook', (req, res) => {
  const mode = req.query['hub.mode'];
  const token = req.query['hub.verify_token'];
  const challenge = req.query['hub.challenge'];
  if (mode === 'subscribe' && token === VERIFY_TOKEN) {
    log('Webhook verified ✅');
    return res.status(200).send(String(challenge || ''));
  }
  return res.sendStatus(403);
});

app.post('/webhook', (req, res) => {
  res.sendStatus(200);
  try {
    const body = req.body;
    if (!body || body.object !== 'whatsapp_business_account') return;
    for (const entry of body.entry || []) {
      for (const ch of entry.changes || []) {
        const v = ch.value || {};
        if (Array.isArray(v.messages) && v.messages.length) {
          handleIncomingMessage(v).catch((e) => log('handler error:', e.message));
        }
      }
    }
  } catch (e) {
    log('webhook error:', e.message);
  }
});

/* =========================================================================
   STARTUP
   ========================================================================= */
app.listen(PORT, () => {
  log(`🚀 STAR E-MITRA & SK-Emitra v10.0 LIVE on port ${PORT} | sharp=${Boolean(sharp)}`);
  loadSavedNoticeFromSheet().catch(() => {});
  (async () => {
    if (!sharp) return;
    try {
      for (const k of ['welcome', 'jobs_exams', 'contact', 'certificates', 'banking']) {
        await getBannerBuffer(k);
      }
      log('Priority banners pre-warmed ✅');
    } catch (e) {
      log('pre-warm warn:', e.message);
    }
  })();
});