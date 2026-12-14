/* =========================================================================
   STAR E-MITRA & SK-Emitra — Enterprise Zero-Cost WhatsApp Bot v12.0
   • 41 Dedicated Studio PNG Banners (Unique Banner per Service + Live Fee Tag)
   • Smart LRU Banner Cache (Low RAM footprint on Render Free Tier)
   • Persistent Supabase PostgreSQL Storage (Zero extra npm packages!)
   • Live Application / Document Status Tracker (Tokens SE-101 + Printable Slip)
   • 1-Tap Shop Appointment Slot Booking + Smart Open/Closed IST Awareness
   • Multi-Agent Live Inbox Dashboard + Search + 1-Click Quick-Reply Chips
   • Live Verified Rate Manager + Google Maps 5-Star Review Booster
   • Native WhatsApp Flows + HMAC-SHA256 + Marwari Voice AI + Vision AI
   ========================================================================= */

'use strict';

const express = require('express');
const crypto = require('crypto');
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
const META_APP_SECRET = (process.env.META_APP_SECRET || '').trim();
const GEMINI_API_KEY = (process.env.GEMINI_API_KEY || '').trim();
const GOOGLE_SHEET_WEBHOOK_URL = (process.env.GOOGLE_SHEET_WEBHOOK_URL || '').trim();

// Zero-Cost Persistent DB (Supabase Free REST API — accepts all common env names)
const SUPABASE_URL = (process.env.SUPABASE_URL || '')
  .trim()
  .replace(/\/rest\/v1\/?$/i, '')
  .replace(/\/+$/, '');
const SUPABASE_SERVICE_KEY = (
  process.env.SUPABASE_SERVICE_KEY ||
  process.env.SUPABASE_SERVICE_ROLE_KEY ||
  process.env.SUPABASE_KEY ||
  ''
).trim();

// Multi-Agent Dashboard PINs
const FIROZ_PIN = (process.env.FIROZ_PIN || process.env.ADMIN_DASHBOARD_PIN || '7849').trim();
const KALEEM_PIN = (process.env.KALEEM_PIN || '8890').trim();

// Native WhatsApp Flow ID (Optional — Publish static flow in Meta Manager)
const WA_FLOW_ID = (process.env.WA_FLOW_ID || '').trim();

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
const BANNER_VERSION = 'v120';
const BANNERS_DIR = path.join(__dirname, 'banners');
const BANNER_CACHE_MAX = 20;

/* -------------------------------------------------------------------------
   IN-MEMORY STATE (INSTANT CACHE + GRACEFUL FALLBACK WITHOUT SUPABASE)
   ------------------------------------------------------------------------- */
const seenMessages = new Set();
const SEEN_MAX = 600;
const sessions = new Map();
const SESSION_TTL_MS = 6 * 60 * 60 * 1000;
const bannerCache = new Map();
const leadCooldowns = new Map();

// Live Inbox & Analytics in-memory mirrors (backed by Supabase when configured)
const conversationsMap = new Map();
const messagesByWa = new Map();
const msgStatusIndex = new Map();
const recentLeads = [];
const MAX_RECENT_LEADS = 100;
const funnelCounts = {
  greeting: 0,
  menu_open: 0,
  category_open: 0,
  service_view: 0,
  apply_click: 0,
  flow_submit: 0,
  agent_click: 0,
};
const deliveryStats = { sent: 0, delivered: 0, read: 0, failed: 0 };
const contentGaps = [];

// Live Verified Rate Overrides: { [serviceKey]: { price: '₹150', note: '...' } }
let customRates = {};

// Live Application Status Tracker + Shop Settings (Persisted in Supabase bot_kv)
let appTracker = [];
let shopSettings = { reviewUrl: '' };

let activeNotice = '';
let noticeUpdatedBy = '';
let noticeUpdatedAt = '';

let dailyStats = createFreshStats();

function createFreshStats() {
  return {
    date: todayISOIST(),
    totalMessages: 0,
    uniqueUsers: new Set(),
    leadsCount: 0,
    voiceCount: 0,
    imageCount: 0,
    flowCount: 0,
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
   EXPRESS APP + RAW BODY CAPTURE (FOR HMAC-SHA256 VERIFICATION)
   ------------------------------------------------------------------------- */
const app = express();
app.use(
  express.json({
    limit: '2mb',
    verify: (req, _res, buf) => {
      req.rawBody = buf;
    },
  })
);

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

function getISTHour() {
  const ist = new Date(Date.now() + 5.5 * 60 * 60 * 1000);
  return ist.getUTCHours();
}

function isShopOpenIST() {
  const h = getISTHour();
  return h >= 9 && h < 20;
}

function getShopStatusLine() {
  return isShopOpenIST()
    ? '🟢 *दुकान अभी खुली है* (सुबह 9:00 – रात 8:00)'
    : '🌙 *दुकान अभी बंद है* — आप अपने दस्तावेज़ अभी यहीं भेज दें, कल सुबह 9:00 बजे सबसे पहले आपका काम किया जाएगा!';
}

function nextTokenId() {
  let maxNum = 100;
  for (const item of appTracker) {
    const m = String(item.token || '').match(/^SE-(\d+)$/i);
    if (m) maxNum = Math.max(maxNum, parseInt(m[1], 10));
  }
  return `SE-${maxNum + 1}`;
}

function normalizePhone12(raw) {
  const d = String(raw || '').replace(/\D/g, '');
  if (d.length === 10) return `91${d}`;
  return d;
}

function isAdmin(waId) {
  return ADMIN_NUMBERS.has(String(waId || '').replace(/\D/g, ''));
}

function getAdminLabel(waId) {
  const d = String(waId || '').replace(/\D/g, '');
  if (d === OWNER_WA) return 'Shekh Firoz';
  if (d === OP2_WA) return 'Kaleem';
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
    s.lastUserText = String(userText).slice(0, 220);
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

/* =========================================================================
   SUPABASE ZERO-DEPENDENCY REST PERSISTENCE LAYER
   ========================================================================= */
const supabaseStatus = { verified: false, lastError: null };

function hasSupabase() {
  return Boolean(SUPABASE_URL && SUPABASE_SERVICE_KEY);
}

async function sbFetch(endpoint, { method = 'GET', body, prefer } = {}) {
  if (!hasSupabase()) return { ok: false, reason: 'not_configured' };
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 7000);
  const headers = {
    apikey: SUPABASE_SERVICE_KEY,
    'Content-Type': 'application/json',
  };
  if (!SUPABASE_SERVICE_KEY.startsWith('sb_secret_')) {
    headers.Authorization = `Bearer ${SUPABASE_SERVICE_KEY}`;
  }
  if (prefer) headers.Prefer = prefer;

  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/${endpoint}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: ctrl.signal,
    });
    clearTimeout(t);
    const txt = await res.text().catch(() => '');
    let data = null;
    try { data = txt ? JSON.parse(txt) : null; } catch {}
    if (!res.ok) {
      const errMsg = data?.message || txt.slice(0, 140) || `HTTP ${res.status}`;
      supabaseStatus.lastError = `HTTP ${res.status}: ${errMsg}`;
      log(`Supabase ${method} ${endpoint} HTTP ${res.status}:`, txt.slice(0, 200));
      return { ok: false, status: res.status, error: errMsg, data };
    }
    supabaseStatus.verified = true;
    supabaseStatus.lastError = null;
    return { ok: true, data };
  } catch (e) {
    clearTimeout(t);
    supabaseStatus.lastError = e.message;
    log(`Supabase ${method} exception:`, e.message);
    return { ok: false, error: e.message };
  }
}

async function dbSaveKV(key, value) {
  if (!hasSupabase()) return false;
  const r = await sbFetch('bot_kv?on_conflict=key', {
    method: 'POST',
    prefer: 'resolution=merge-duplicates',
    body: { key, value, updated_at: new Date().toISOString() },
  });
  return r.ok;
}

async function dbLoadKV(key) {
  if (!hasSupabase()) return null;
  const r = await sbFetch(`bot_kv?key=eq.${encodeURIComponent(key)}&select=value`);
  if (r.ok && Array.isArray(r.data) && r.data.length) return r.data[0].value;
  return null;
}

function getOrCreateLocalConvo(waId, name) {
  let c = conversationsMap.get(waId);
  if (!c) {
    c = {
      wa_id: waId,
      customer_name: name || formatPhoneDisplay(waId),
      last_message: '',
      last_category: 'welcome',
      last_topic: 'स्वागत',
      assigned_to: 'Unassigned',
      bot_paused: false,
      unread_count: 0,
      updated_at: new Date().toISOString(),
    };
    conversationsMap.set(waId, c);
  } else if (name && c.customer_name.startsWith('+')) {
    c.customer_name = name;
  }
  return c;
}

async function upsertConversation(waId, patch) {
  const existing = getOrCreateLocalConvo(waId, patch.customer_name);
  const updated = {
    ...existing,
    ...patch,
    wa_id: waId,
    updated_at: new Date().toISOString(),
  };
  conversationsMap.set(waId, updated);

  if (hasSupabase()) {
    sbFetch('bot_conversations?on_conflict=wa_id', {
      method: 'POST',
      prefer: 'resolution=merge-duplicates',
      body: updated,
    }).catch(() => {});
  }
  return updated;
}

async function recordMessage({
  waId,
  waMsgId = null,
  direction,
  sender,
  msgType = 'text',
  body = '',
  status = 'sent',
}) {
  const entry = {
    id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    wa_id: waId,
    wa_msg_id: waMsgId,
    direction,
    sender,
    msg_type: msgType,
    body: String(body || '').slice(0, 1500),
    status,
    created_at: new Date().toISOString(),
  };

  const list = messagesByWa.get(waId) || [];
  list.push(entry);
  if (list.length > 80) list.splice(0, list.length - 80);
  messagesByWa.set(waId, list);

  if (waMsgId) {
    msgStatusIndex.set(waMsgId, { wa_id: waId, status });
    if (msgStatusIndex.size > 2000) {
      msgStatusIndex.delete(msgStatusIndex.keys().next().value);
    }
  }

  if (hasSupabase()) {
    sbFetch('bot_messages', {
      method: 'POST',
      body: {
        wa_id: entry.wa_id,
        wa_msg_id: entry.wa_msg_id,
        direction: entry.direction,
        sender: entry.sender,
        msg_type: entry.msg_type,
        body: entry.body,
        status: entry.status,
      },
    }).catch(() => {});
  }
}

async function updateMessageStatus(waMsgId, status, errorDetail = '') {
  if (!waMsgId || !status) return;
  if (deliveryStats[status] !== undefined) deliveryStats[status] += 1;

  const indexed = msgStatusIndex.get(waMsgId);
  if (indexed) {
    indexed.status = status;
    const list = messagesByWa.get(indexed.wa_id) || [];
    const target = list.find((m) => m.wa_msg_id === waMsgId);
    if (target) {
      target.status = status;
      if (errorDetail) target.error_detail = errorDetail;
    }
  }

  if (hasSupabase()) {
    sbFetch(`bot_messages?wa_msg_id=eq.${encodeURIComponent(waMsgId)}`, {
      method: 'PATCH',
      body: { status, ...(errorDetail ? { error_detail: errorDetail.slice(0, 250) } : {}) },
    }).catch(() => {});
  }
}

function trackEvent(waId, eventType, label = '', meta = {}) {
  if (funnelCounts[eventType] !== undefined) funnelCounts[eventType] += 1;

  if (eventType === 'content_gap' && label) {
    const clean = String(label).trim().slice(0, 100);
    const existing = contentGaps.find((g) => g.query.toLowerCase() === clean.toLowerCase());
    if (existing) {
      existing.count += 1;
      existing.lastAt = nowTimeIST();
    } else {
      contentGaps.unshift({ query: clean, count: 1, lastAt: nowTimeIST() });
      if (contentGaps.length > 30) contentGaps.pop();
    }
  }

  if (hasSupabase()) {
    sbFetch('bot_events', {
      method: 'POST',
      body: {
        date_iso: todayISOIST(),
        wa_id: waId || '',
        event_type: eventType,
        label: String(label || '').slice(0, 120),
        meta,
      },
    }).catch(() => {});
  }
}

async function hydrateFromSupabase() {
  if (!hasSupabase()) return;
  try {
    const [noticeKv, ratesKv, trackerKv, settingsKv, convosRes, leadsRes] = await Promise.all([
      dbLoadKV('ACTIVE_NOTICE'),
      dbLoadKV('CUSTOM_RATES'),
      dbLoadKV('APP_TRACKER'),
      dbLoadKV('SHOP_SETTINGS'),
      sbFetch('bot_conversations?order=updated_at.desc&limit=50'),
      sbFetch('bot_leads?order=created_at.desc&limit=50'),
    ]);

    if (noticeKv && typeof noticeKv.notice === 'string') {
      activeNotice = noticeKv.notice;
      noticeUpdatedBy = noticeKv.updatedBy || 'Admin';
      noticeUpdatedAt = noticeKv.updatedAt || '';
    }
    if (ratesKv && typeof ratesKv === 'object') {
      customRates = ratesKv;
    }
    if (Array.isArray(trackerKv)) {
      appTracker = trackerKv.slice(0, 200);
    }
    if (settingsKv && typeof settingsKv === 'object') {
      shopSettings = { reviewUrl: String(settingsKv.reviewUrl || '').trim() };
    }
    if (convosRes.ok && Array.isArray(convosRes.data)) {
      for (const c of convosRes.data) {
        if (c.wa_id) conversationsMap.set(c.wa_id, c);
      }
    }
    if (leadsRes.ok && Array.isArray(leadsRes.data)) {
      recentLeads.length = 0;
      for (const l of leadsRes.data) {
        recentLeads.push({
          id: l.id,
          timestamp: l.timestamp_ist || '',
          date: l.date_iso || '',
          customerName: l.customer_name || 'Customer',
          customerPhone: l.customer_phone || '',
          customerWa: l.customer_wa || '',
          service: l.service || '',
          source: l.source || '',
          note: l.note || '',
          assignedTo: l.assigned_to || 'Unassigned',
          status: l.status || 'New',
          formJson: l.form_json || null,
        });
      }
    }
    log(`Supabase hydrated ✅ (convos=${conversationsMap.size}, leads=${recentLeads.length}, rates=${Object.keys(customRates).length}, tokens=${appTracker.length})`);
  } catch (e) {
    log('Supabase hydration warning:', e.message);
  }
}

async function saveAppTracker() {
  if (appTracker.length > 200) appTracker = appTracker.slice(0, 200);
  return dbSaveKV('APP_TRACKER', appTracker);
}

async function saveShopSettings() {
  return dbSaveKV('SHOP_SETTINGS', shopSettings);
}
    if (ratesKv && typeof ratesKv === 'object') {
      customRates = ratesKv;
    }
    if (convosRes.ok && Array.isArray(convosRes.data)) {
      for (const c of convosRes.data) {
        if (c.wa_id) conversationsMap.set(c.wa_id, c);
      }
    }
    if (leadsRes.ok && Array.isArray(leadsRes.data)) {
      recentLeads.length = 0;
      for (const l of leadsRes.data) {
        recentLeads.push({
          id: l.id,
          timestamp: l.timestamp_ist || '',
          date: l.date_iso || '',
          customerName: l.customer_name || 'Customer',
          customerPhone: l.customer_phone || '',
          customerWa: l.customer_wa || '',
          service: l.service || '',
          source: l.source || '',
          note: l.note || '',
          assignedTo: l.assigned_to || 'Unassigned',
          status: l.status || 'New',
          formJson: l.form_json || null,
        });
      }
    }
    log(`Supabase hydrated ✅ (convos=${conversationsMap.size}, leads=${recentLeads.length}, rates=${Object.keys(customRates).length})`);
  } catch (e) {
    log('Supabase hydration warning:', e.message);
  }
}

/* -------------------------------------------------------------------------
   WHATSAPP CLOUD API + MEDIA DOWNLOAD HELPERS
   ------------------------------------------------------------------------- */
async function waPost(payload, trackMeta = null) {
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
    const waMsgId = json?.messages?.[0]?.id || null;
    if (trackMeta && payload.to) {
      recordMessage({
        waId: payload.to,
        waMsgId,
        direction: 'out',
        sender: trackMeta.sender || 'bot',
        msgType: trackMeta.msgType || payload.type || 'text',
        body: trackMeta.body || '',
        status: 'sent',
      }).catch(() => {});
    }
    return { ok: true, waMsgId, json };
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
    if (!metaRes.ok) return null;
    const meta = await metaRes.json();
    if (!meta?.url) return null;
    if (meta.file_size && meta.file_size > 10 * 1024 * 1024) return { tooLarge: true };

    const ctrl2 = new AbortController();
    const t2 = setTimeout(() => ctrl2.abort(), 15000);
    const binRes = await fetch(meta.url, {
      headers: { Authorization: `Bearer ${WHATSAPP_TOKEN}` },
      signal: ctrl2.signal,
    });
    clearTimeout(t2);
    if (!binRes.ok) return null;
    const buf = Buffer.from(await binRes.arrayBuffer());
    const cleanMime = String(meta.mime_type || fallbackMime).split(';')[0].trim();
    return { base64: buf.toString('base64'), mimeType: cleanMime, size: buf.length };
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

async function sendText(to, body, previewUrl = false, sender = 'bot', skipTrack = false) {
  const safe = safeTruncate(body, 3800);
  return waPost(
    {
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to,
      type: 'text',
      text: { preview_url: previewUrl, body: safe },
    },
    skipTrack ? null : { sender, msgType: 'text', body: safe }
  );
}

async function sendLocation(to) {
  return waPost(
    {
      messaging_product: 'whatsapp',
      to,
      type: 'location',
      location: {
        latitude: SHOP_LAT,
        longitude: SHOP_LNG,
        name: 'STAR E-MITRA & SK-Emitra',
        address: SHOP_ADDR_EN,
      },
    },
    { sender: 'bot', msgType: 'location', body: '📍 Shop Live Map Location sent' }
  );
}

async function sendTeamContactCards(to) {
  const sharedAddress = [
    {
      street: 'Near Ashish Medical, Bade Ganesh Ji Mandir Wali Gali, Krishnapuri',
      city: 'Kishangarh', state: 'Rajasthan', zip: '305801',
      country: 'India', country_code: 'IN', type: 'WORK',
    },
  ];
  const sharedUrls = [{ url: WEBSITE, type: 'WORK' }, { url: SHOP_MAPS, type: 'WORK' }];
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
  const safeBody = safeTruncate(bodyText, 1020);
  const interactive = {
    type: 'cta_url',
    body: { text: safeBody },
    footer: { text: safeTruncate(BRAND_FOOTER, 60) },
    action: { name: 'cta_url', parameters: { display_text: safeTruncate(ctaText, 20), url } },
  };
  if (imageLink && sharp) {
    interactive.header = { type: 'image', image: { link: imageLink } };
  } else if (headerText) {
    interactive.header = { type: 'text', text: safeTruncate(headerText, 60) };
  }
  const res = await waPost(
    { messaging_product: 'whatsapp', recipient_type: 'individual', to, type: 'interactive', interactive },
    { sender: 'bot', msgType: 'cta_url', body: safeBody }
  );
  if (!res.ok && interactive.header?.type === 'image') {
    const fallback = { ...interactive, header: { type: 'text', text: safeTruncate(headerText || 'STAR E-MITRA', 60) } };
    return waPost(
      { messaging_product: 'whatsapp', recipient_type: 'individual', to, type: 'interactive', interactive: fallback },
      { sender: 'bot', msgType: 'cta_url', body: safeBody }
    );
  }
  return res;
}

/* --- NATIVE WHATSAPP FLOW SENDER (MULTI-STEP FORM INSIDE WHATSAPP) --- */
async function sendWhatsAppFlow(to, { headerText, bodyText, ctaText, flowToken }) {
  if (!WA_FLOW_ID) return { ok: false, reason: 'no_flow_id' };
  const safeBody = safeTruncate(bodyText, 1020);
  const interactive = {
    type: 'flow',
    header: { type: 'text', text: safeTruncate(headerText || '📝 ऑनलाइन आवेदन फॉर्म', 60) },
    body: { text: safeBody },
    footer: { text: safeTruncate(BRAND_FOOTER, 60) },
    action: {
      name: 'flow',
      parameters: {
        flow_message_version: '3',
        flow_token: String(flowToken || `se_${Date.now()}`).slice(0, 100),
        flow_id: WA_FLOW_ID,
        flow_cta: safeTruncate(ctaText || '📝 फॉर्म भरें', 20),
        flow_action: 'navigate',
        flow_action_payload: { screen: 'APPLICATION_FORM' },
      },
    },
  };
  return waPost(
    { messaging_product: 'whatsapp', recipient_type: 'individual', to, type: 'interactive', interactive },
    { sender: 'bot', msgType: 'flow', body: safeBody }
  );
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
  const safeBody = safeTruncate(bodyText || 'STAR E-MITRA', 1020);
  const interactive = {
    type: 'button',
    body: { text: safeBody },
    footer: { text: safeTruncate(footerText || BRAND_FOOTER, 60) },
    action: { buttons: cleanButtons },
  };
  if (imageLink && sharp) {
    interactive.header = { type: 'image', image: { link: imageLink } };
  } else if (headerText) {
    interactive.header = { type: 'text', text: safeTruncate(headerText, 60) };
  }
  const res = await waPost(
    { messaging_product: 'whatsapp', recipient_type: 'individual', to, type: 'interactive', interactive },
    { sender: 'bot', msgType: 'button', body: safeBody }
  );
  if (!res.ok && interactive.header?.type === 'image') {
    const alt = { ...interactive, header: { type: 'text', text: safeTruncate(headerText || 'STAR E-MITRA', 60) } };
    return waPost(
      { messaging_product: 'whatsapp', recipient_type: 'individual', to, type: 'interactive', interactive: alt },
      { sender: 'bot', msgType: 'button', body: safeBody }
    );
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

  const safeBody = safeTruncate(bodyText || '', 1020);
  const interactive = {
    type: 'list',
    header: { type: 'text', text: safeTruncate(headerText || '⭐ STAR E-MITRA सेवाएँ', 60) },
    body: { text: safeBody },
    footer: { text: safeTruncate(footerText || BRAND_FOOTER, 60) },
    action: {
      button: safeTruncate(buttonLabel || '📋 सेवाएँ चुनें', 20),
      sections: cleanSections,
    },
  };
  return waPost(
    { messaging_product: 'whatsapp', recipient_type: 'individual', to, type: 'interactive', interactive },
    { sender: 'bot', msgType: 'list', body: safeBody }
  );
}

/* =========================================================================
   GOOGLE SHEETS + DUAL-ADMIN WHATSAPP ALERTS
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
    if (!res.ok) return { ok: false, status: res.status };
    return { ok: true };
  } catch (e) {
    clearTimeout(t);
    return { ok: false, error: e.message };
  }
}

async function loadSavedNoticeFromSheet() {
  if (!GOOGLE_SHEET_WEBHOOK_URL || activeNotice) return;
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
    }
  } catch {
    clearTimeout(t);
  }
}

async function notifyAdminsAndSaveLead({
  customerWa,
  customerName,
  serviceTitle,
  source,
  note,
  formJson = null,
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

  const leadId = `ld_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const lead = {
    id: leadId,
    action: 'add_lead',
    timestamp: nowTimeIST(),
    date: todayISOIST(),
    customerName: customerName || 'WhatsApp Customer',
    customerPhone: formatPhoneDisplay(digits),
    customerWa: digits,
    service: serviceClean,
    source: source || 'WhatsApp Bot',
    note: String(note || '').slice(0, 250),
    assignedTo: 'Unassigned',
    status: 'New',
    formJson,
  };

  recentLeads.unshift(lead);
  if (recentLeads.length > MAX_RECENT_LEADS) recentLeads.pop();

  const dbPromise = hasSupabase()
    ? sbFetch('bot_leads', {
        method: 'POST',
        body: {
          timestamp_ist: lead.timestamp,
          date_iso: lead.date,
          customer_name: lead.customerName,
          customer_phone: lead.customerPhone,
          customer_wa: lead.customerWa,
          service: lead.service,
          source: lead.source,
          note: lead.note,
          assigned_to: 'Unassigned',
          status: 'New',
          form_json: formJson,
        },
      })
    : Promise.resolve({ ok: false });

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
    `👉 *ग्राहक से सीधी बात:* ${waChatLink}`;

  const [adminDeliveries, sheetResult, dbResult] = await Promise.all([
    Promise.allSettled(
      Array.from(ADMIN_NUMBERS).map(async (adminWa) => {
        const r = await sendText(adminWa, alertMsg, false, 'bot', true);
        return { adminWa, ok: r.ok, code: r.code || null };
      })
    ),
    sheetPromise,
    dbPromise,
  ]);

  return {
    ok: true,
    sheetSaved: sheetResult.ok,
    supabaseSaved: dbResult.ok,
    supabaseError: dbResult.ok ? null : dbResult.error || 'save_failed',
    adminResults: adminDeliveries.map((d) => (d.status === 'fulfilled' ? d.value : { ok: false })),
  };
}

/* =========================================================================
   DUAL-ADMIN WHATSAPP COMMAND CENTER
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
      `🛡️ *STAR E-MITRA Admin Panel (v12.0)*\n` +
        `_अधिकृत ऑपरेटर: ${adminName}_\n` +
        `━━━━━━━━━━━━━━━━━━\n` +
        `📊 */stats* — आज के ग्राहक, वॉइस/फ़ोटो/फ़्लो व रीड रेट\n` +
        `🎫 */status 98290xxxxx | पैन कार्ड | Ready | नोट* — ग्राहक टोकन जोड़ें/अपडेट करें\n` +
        `📢 */notice <संदेश>* — वेलकम कार्ड पर ताज़ा सूचना लगाएं\n` +
        `🗑️ */clearnotice* — लगी हुई सूचना हटाएं\n` +
        `📋 */leads* — आज की आखिरी 5 लीड्स देखें\n` +
        `▶️ */resume* — अपना (या /resume 91xxxx) रुका हुआ बॉट चालू करें\n` +
        `🧪 */testlead* — Supabase + Sheet + Alert टेस्ट करें\n\n` +
        `💻 *Multi-Agent Workspace (Live Inbox + Tracker + Rates):*\n${HOSTED_URL}/dashboard\n` +
        `🖼️ *सभी 41 बैनर गैलरी:* ${HOSTED_URL}/preview-banners\n` +
        `_(Shekh Firoz PIN: ${FIROZ_PIN} | Kaleem PIN: ${KALEEM_PIN})_`,
      false,
      'bot',
      true
    );
    return true;
  }

  if (cmd === '/status') {
    const parts = argText.split('|').map((s) => s.trim());
    if (parts.length < 2) {
      await sendText(
        from,
        '🎫 *टोकन/स्टेटस अपडेट उपयोग:*\n`/status 9829012345 | जाति प्रमाण पत्र | Ready | दुकान से ले जाएँ`\n_(स्टेटस: Received / Process / Ready / Delivered)_',
        false,
        'bot',
        true
      );
      return true;
    }
    const targetWa = normalizePhone12(parts[0]);
    const service = parts[1].slice(0, 60);
    const rawSt = (parts[2] || 'Under Process').toLowerCase();
    const status = rawSt.includes('ready')
      ? 'Ready'
      : rawSt.includes('deliv') || rawSt.includes('done')
      ? 'Delivered'
      : rawSt.includes('receiv')
      ? 'Received'
      : 'Under Process';
    const note = (parts[3] || '').slice(0, 140);

    let item = appTracker.find((a) => a.customerWa === targetWa && a.service.toLowerCase() === service.toLowerCase());
    if (item) {
      item.status = status;
      if (note) item.note = note;
      item.updatedAt = nowTimeIST();
      item.updatedBy = adminName;
    } else {
      item = {
        token: nextTokenId(),
        customerWa: targetWa,
        customerPhone: formatPhoneDisplay(targetWa),
        customerName: conversationsMap.get(targetWa)?.customer_name || formatPhoneDisplay(targetWa),
        service,
        status,
        feeDue: '',
        note,
        createdAt: nowTimeIST(),
        updatedAt: nowTimeIST(),
        updatedBy: adminName,
      };
      appTracker.unshift(item);
    }
    await saveAppTracker();
    await sendText(
      from,
      `✅ *टोकन अपडेट हो गया!*\n🎫 टोकन: *${item.token}*\n📱 मोबाइल: ${item.customerPhone}\n📋 सेवा: *${item.service}*\n📌 स्टेटस: *${item.status}*\n🧾 रसीद: ${HOSTED_URL}/receipt/${item.token}`,
      false,
      'bot',
      true
    );
    return true;
  }

  if (cmd === '/resume' || cmd === '/unpause') {
    const targetWa = argText ? argText.replace(/\D/g, '') : from;
    await upsertConversation(targetWa, { bot_paused: false });
    await sendText(
      from,
      `▶️ *बॉट फिर से चालू हो गया है!*\n📱 नंबर: ${formatPhoneDisplay(targetWa)}\nअब *Hi* या कोई भी सवाल भेजकर टेस्ट करें।`,
      false,
      'bot',
      true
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

    const readRate =
      deliveryStats.delivered > 0
        ? `${Math.round((deliveryStats.read / deliveryStats.delivered) * 100)}%`
        : '—';

    const myPaused = Boolean(conversationsMap.get(from)?.bot_paused);

    await sendText(
      from,
      `📊 *STAR E-MITRA v12.0 — आज की लाइव रिपोर्ट*\n` +
        `📅 ${nowIST()}\n` +
        `━━━━━━━━━━━━━━━━━━\n` +
        `👥 *ग्राहक:* ${dailyStats.uniqueUsers.size} | 💬 *मैसेज:* ${dailyStats.totalMessages}\n` +
        `🔥 *लीड्स:* ${dailyStats.leadsCount} | 🎫 *ट्रैक्ड टोकन:* ${appTracker.length}\n` +
        `🎤 *वॉइस AI:* ${dailyStats.voiceCount} | 👁️ *फ़ोटो AI:* ${dailyStats.imageCount}\n` +
        `✅ *रीड रेट (ब्लू टिक):* ${readRate}\n` +
        `🗄️ *Supabase DB:* ${hasSupabase() && supabaseStatus.verified ? '✅ Connected' : '⚠️ चेक करें'}\n` +
        `📑 *Google Sheets:* ${GOOGLE_SHEET_WEBHOOK_URL ? '✅ Connected' : '⚠️ सेट नहीं'}\n` +
        `🔒 *HMAC Security:* ${META_APP_SECRET ? '✅ Active' : 'ℹ️ सेट नहीं'}\n` +
        (myPaused ? `⏸️ *ध्यान दें:* आपके नंबर पर Bot Pause है — चालू करने के लिए */resume* भेजें!\n` : '') +
        `\n🏆 *टॉप पूछताछ:*\n${topServices || '• अभी कोई डेटा नहीं'}\n\n` +
        `📢 *नोटिस:* ${activeNotice || 'कोई नहीं'}`,
      false,
      'bot',
      true
    );
    return true;
  }

  if (cmd === '/notice') {
    if (!argText) {
      await sendText(from, '📢 उपयोग: */notice आज REET 2026 फॉर्म शुरू हो गए हैं!*', false, 'bot', true);
      return true;
    }
    activeNotice = argText.replace(/[*_~`]/g, '').slice(0, 180);
    noticeUpdatedBy = adminName;
    noticeUpdatedAt = nowTimeIST();

    await Promise.allSettled([
      dbSaveKV('ACTIVE_NOTICE', { notice: activeNotice, updatedBy: adminName, updatedAt: noticeUpdatedAt }),
      postToGoogleSheet({ action: 'set_notice', notice: activeNotice, updatedBy: adminName, updatedAt: noticeUpdatedAt }),
    ]);

    await sendText(from, `✅ *ताज़ा सूचना लाइव हो गई है!*\n\n📢 ${activeNotice}\n👤 अपडेट: ${adminName}`, false, 'bot', true);
    return true;
  }

  if (cmd === '/clearnotice') {
    activeNotice = '';
    noticeUpdatedBy = adminName;
    noticeUpdatedAt = nowTimeIST();
    await Promise.allSettled([
      dbSaveKV('ACTIVE_NOTICE', { notice: '', updatedBy: adminName, updatedAt: noticeUpdatedAt }),
      postToGoogleSheet({ action: 'set_notice', notice: '', updatedBy: adminName, updatedAt: noticeUpdatedAt }),
    ]);
    await sendText(from, '🗑️ *ताज़ा सूचना हटा दी गई है!*', false, 'bot', true);
    return true;
  }

  if (cmd === '/leads') {
    if (!recentLeads.length) {
      await sendText(from, '📋 अभी कोई नई लीड दर्ज नहीं हुई है।', false, 'bot', true);
      return true;
    }
    const listText = recentLeads
      .slice(0, 5)
      .map((l, i) => `*${i + 1}. ${l.customerName}* (${l.customerPhone})\n   📋 ${l.service} • [${l.status}] • ${l.timestamp}`)
      .join('\n\n');
    await sendText(from, `📋 *आखिरी 5 लीड्स*\n━━━━━━━━━━━━━━━━━━\n${listText}`, false, 'bot', true);
    return true;
  }

  if (cmd === '/testlead') {
    const res = await notifyAdminsAndSaveLead({
      customerWa: from,
      customerName: `${adminName} (Test Lead)`,
      serviceTitle: 'विवाह प्रमाण पत्र (v12.0 Test)',
      source: 'Admin /testlead',
      note: 'Supabase + Google Sheets + Dual Alert टेस्ट सफल!',
      forceBypassCooldown: true,
    });
    await sendText(
      from,
      `🧪 *v12.0 लीड सिस्टम टेस्ट रिपोर्ट:*\n` +
        `🗄️ Supabase DB: ${res.supabaseSaved ? '✅ सेव हुई' : `❌ त्रुटि (${res.supabaseError || 'चेक करें'})`}\n` +
        `📑 Google Sheets: ${res.sheetSaved ? '✅ सेव हुई' : '⚠️ चेक करें'}\n` +
        `🔒 HMAC Security: ${META_APP_SECRET ? '✅ Active' : 'ℹ️ सेट नहीं'}`,
      false,
      'bot',
      true
    );
    return true;
  }

  return false;
}

/* =========================================================================
   STUDIO 41-BANNER SVG ENGINE (DEDICATED BANNER FOR EVERY SINGLE SERVICE!)
   ========================================================================= */
const BANNER_THEME = {
  welcome: {
    gradient: ['#041028', '#0d2a5c', '#030b1c'], accent: '#fbbf24', accent2: '#f59e0b',
    title: 'STAR E-MITRA', title2: '& SK-EMITRA CENTER',
    subtitle: '38+ Govt • Banking • Voice & Photo AI Desk', pill: '24x7 SMART AI ASSISTANT', icon: 'star',
  },
  // Category Fallbacks
  aadhaar: {
    gradient: ['#041f3d', '#0c4a6e', '#010b1a'], accent: '#38bdf8', accent2: '#0ea5e9',
    title: 'AADHAAR SERVICES', title2: 'MOBILE & BAL AADHAAR',
    subtitle: 'Mobile Link | Child Aadhaar | Address & Download', pill: 'UIDAI SERVICE DESK', icon: 'fingerprint',
  },
  cards_print: {
    gradient: ['#1a1a2e', '#2d2d4a', '#0a0a1a'], accent: '#facc15', accent2: '#f59e0b',
    title: 'SMART CARDS & PVC', title2: 'PAN • JAN AADHAAR • VOTER',
    subtitle: 'ABHA | e-Shram | 5-Min HD PVC & Photo Print', pill: 'INSTANT SMART CARD', icon: 'chip',
  },
  certificates: {
    gradient: ['#0c3a35', '#0f766e', '#031a18'], accent: '#5eead4', accent2: '#14b8a6',
    title: 'GOVT CERTIFICATES', title2: 'JAMABANDI • STAMP • PV',
    subtitle: 'Income | Domicile | Police Verif. | e-Stamp', pill: 'OFFICIAL REVENUE DESK', icon: 'seal',
  },
  business_tax: {
    gradient: ['#1e1b4b', '#3730a3', '#0f0d2e'], accent: '#4ade80', accent2: '#22c55e',
    title: 'BUSINESS • TAX • PF', title2: 'ITR • MSME • EPFO',
    subtitle: 'ITR Filing | Udyam | BRN | PF Withdrawal & KYC', pill: 'CSC BUSINESS DESK', icon: 'chart',
  },
  jobs_exams: {
    gradient: ['#2d1b4e', '#6d28d9', '#160a2b'], accent: '#fb923c', accent2: '#f97316',
    title: 'GOVT JOBS & EXAMS', title2: 'FORMS • IIBF • RS-CIT',
    subtitle: 'RPSC | RSSB | CET | REET | SSC | IIBF Exam Center', pill: 'LIVE EXAM UPDATES', icon: 'briefcase',
  },
  travel_rto: {
    gradient: ['#0c1f4a', '#1e40af', '#04102e'], accent: '#93c5fd', accent2: '#3b82f6',
    title: 'PASSPORT • DL • RAIL', title2: 'TRAVEL & RTO DESK',
    subtitle: 'Passport Seva | RTO RJ-42 DL | IRCTC Tickets', pill: 'TRAVEL & RTO SERVICES', icon: 'globe',
  },
  banking: {
    gradient: ['#1e1b3a', '#4338ca', '#0d0a24'], accent: '#4ade80', accent2: '#22c55e',
    title: 'BANKING & AEPS', title2: 'BANK OF BARODA BC',
    subtitle: 'New Account | Aadhaar Cash | Money Transfer', pill: 'BANK OF BARODA BC', icon: 'bank',
  },
  pension_schemes: {
    gradient: ['#0a3d1f', '#15803d', '#031c0d'], accent: '#fde68a', accent2: '#f59e0b',
    title: 'PENSION & SCHEMES', title2: 'JEEVAN PRAMAAN • KYC',
    subtitle: 'Social Pension | Life Cert | Ayushman | Scholarship', pill: 'WELFARE SCHEMES DESK', icon: 'heart',
  },
  telecom: {
    gradient: ['#3b0a0a', '#b91c1c', '#1a0303'], accent: '#fbbf24', accent2: '#f59e0b',
    title: 'SIM & TELECOM', title2: 'AIRTEL • JIO • PORT',
    subtitle: 'New SIM | MNP Number Port | Mobile & DTH Recharge', pill: 'TELECOM POINT', icon: 'signal',
  },

  // Dedicated Banners for ALL 38 Individual Services!
  aadhaar_mobile: {
    gradient: ['#04213d', '#0369a1', '#020c1b'], accent: '#38bdf8', accent2: '#7dd3fc',
    title: 'AADHAAR MOBILE', title2: 'NUMBER LINK & UPDATE',
    subtitle: 'Biometric Verification | Fast 24-72 Hrs Update', pill: 'UIDAI MOBILE DESK', icon: 'fingerprint',
  },
  bal_aadhaar: {
    gradient: ['#062c3b', '#0e7490', '#031520'], accent: '#67e8f9', accent2: '#22d3ee',
    title: 'BAL AADHAAR CARD', title2: 'FOR CHILDREN UNDER 5 YRS',
    subtitle: 'Birth Certificate + Parent Aadhaar Biometric', pill: 'CHILD AADHAAR SEVA', icon: 'baby',
  },
  aadhaar_download: {
    gradient: ['#0a2540', '#1d4ed8', '#051126'], accent: '#93c5fd', accent2: '#38bdf8',
    title: 'AADHAAR DOWNLOAD', title2: '& ADDRESS CORRECTION',
    subtitle: 'Instant e-Aadhaar | Address Update | HD PVC Print', pill: 'UIDAI UPDATE DESK', icon: 'chip',
  },
  pan_card: {
    gradient: ['#082032', '#1e3a5f', '#04101c'], accent: '#38bdf8', accent2: '#fbbf24',
    title: 'PAN CARD SERVICE', title2: 'NSDL • UTI NEW & UPDATE',
    subtitle: 'e-PAN in 2-3 Days | Correction | Re-Print Card', pill: 'OFFICIAL PAN DESK', icon: 'chip',
  },
  jan_aadhaar: {
    gradient: ['#3b0d1e', '#9d174d', '#1c050e'], accent: '#fbcfe8', accent2: '#f472b6',
    title: 'JAN AADHAAR CARD', title2: 'RAJASTHAN FAMILY ID',
    subtitle: 'New Enrollment | Add Member | Bank & e-KYC Update', pill: 'RAJASTHAN GOVT ID', icon: 'shield',
  },
  abha_card: {
    gradient: ['#052e2b', '#0d9488', '#021716'], accent: '#5eead4', accent2: '#2dd4bf',
    title: 'ABHA HEALTH CARD', title2: 'DIGITAL HEALTH ID (NDHM)',
    subtitle: 'Aadhaar OTP Instant Generation | Waterproof PVC', pill: 'AYUSHMAN DIGITAL ID', icon: 'heart',
  },
  voter_id: {
    gradient: ['#1e1b4b', '#4338ca', '#0c0a24'], accent: '#a5b4fc', accent2: '#fbbf24',
    title: 'VOTER ID CARD', title2: 'NEW • CORRECTION • EPIC',
    subtitle: 'Download e-EPIC in 5 Mins | HD PVC Card Print', pill: 'ELECTION PORTAL DESK', icon: 'seal',
  },
  eshram_card: {
    gradient: ['#3b1d06', '#b45309', '#1c0c02'], accent: '#fde68a', accent2: '#f59e0b',
    title: 'E-SHRAM CARD', title2: 'WORKER REGISTRATION',
    subtitle: 'Instant 5-Min Card | Accident Insurance Benefits', pill: 'LABOUR WELFARE DESK', icon: 'shield',
  },
  pvc_print: {
    gradient: ['#1f1638', '#5b21b6', '#0e081c'], accent: '#facc15', accent2: '#e879f9',
    title: 'HD PVC & PHOTO', title2: 'PASSPORT • POSTCARD • A4',
    subtitle: 'Waterproof PVC Cards | Color Print | Lamination', pill: '5-MIN INSTANT PRINT', icon: 'printer',
  },
  marriage: {
    gradient: ['#4a0d2a', '#9f1239', '#2d0417'], accent: '#fde68a', accent2: '#fbbf24',
    title: 'MARRIAGE CERTIFICATE', title2: 'VIVAH PRAMAN PATRA',
    subtitle: 'Pehchan Portal Registration | 7-15 Working Days', pill: 'RAJASTHAN GOVT SEVA', icon: 'rings',
  },
  birth: {
    gradient: ['#052e2b', '#065f46', '#021613'], accent: '#6ee7b7', accent2: '#10b981',
    title: 'BIRTH CERTIFICATE', title2: 'JANM PRAMAN PATRA',
    subtitle: 'Pehchan Portal | New & Late Registration Desk', pill: 'PEHCHAN PORTAL SEVA', icon: 'baby',
  },
  death: {
    gradient: ['#1e293b', '#334155', '#0f172a'], accent: '#cbd5e1', accent2: '#94a3b8',
    title: 'DEATH CERTIFICATE', title2: 'MRITYU PRAMAN PATRA',
    subtitle: 'Pehchan Portal Registration | Pension & Family Help', pill: 'PEHCHAN PORTAL DESK', icon: 'seal',
  },
  caste: {
    gradient: ['#3b1d06', '#92400e', '#1f0d03'], accent: '#fcd34d', accent2: '#f59e0b',
    title: 'CASTE & EWS', title2: 'CERTIFICATE DESK',
    subtitle: 'OBC | SC | ST | MBC | EWS - State & Central', pill: 'REVENUE DEPARTMENT', icon: 'shield',
  },
  income: {
    gradient: ['#06322d', '#0f766e', '#021a17'], accent: '#99f6e4', accent2: '#fbbf24',
    title: 'INCOME CERTIFICATE', title2: 'AAY PRAMAN PATRA (1/4 PG)',
    subtitle: 'Fast 1-2 Working Days | For EWS & Scholarships', pill: 'E-MITRA REVENUE DESK', icon: 'seal',
  },
  domicile: {
    gradient: ['#0f2942', '#1e40af', '#071426'], accent: '#93c5fd', accent2: '#fbbf24',
    title: 'DOMICILE CERTIFICATE', title2: 'MOOL NIWAS / BONAFIDE',
    subtitle: 'Rajasthan Residence Proof | 5-10 Working Days', pill: 'OFFICIAL REVENUE DESK', icon: 'seal',
  },
  police_verification: {
    gradient: ['#172554', '#1e3a8a', '#090f29'], accent: '#fbbf24', accent2: '#60a5fa',
    title: 'POLICE VERIFICATION', title2: 'CHARACTER CERTIFICATE',
    subtitle: 'Rajasthan Police Portal | Job, Tenant & Passport', pill: 'POLICE CLEARANCE DESK', icon: 'shield',
  },
  jamabandi: {
    gradient: ['#14361d', '#166534', '#071c0d'], accent: '#86efac', accent2: '#fbbf24',
    title: 'JAMABANDI NAKAL', title2: 'APNA KHATA LAND RECORD',
    subtitle: 'Digitally Signed Khasra & Khata Copy in 5 Mins', pill: 'LAND REVENUE DESK', icon: 'land',
  },
  estamp: {
    gradient: ['#3b2406', '#a16207', '#1c1002'], accent: '#fef08a', accent2: '#facc15',
    title: 'E-STAMP PAPER', title2: 'OFFICIAL RAJASTHAN STAMP',
    subtitle: 'Affidavit | Rent Agreement | Barcode Verified Print', pill: 'SHCIL / E-GRAS DESK', icon: 'stamp',
  },
  itr: {
    gradient: ['#06283d', '#0f4c75', '#031521'], accent: '#4ade80', accent2: '#38bdf8',
    title: 'ITR TAX FILING', title2: 'INCOME TAX RETURN',
    subtitle: 'Same-Day e-Filing | Loan, Visa & TDS Refund Desk', pill: 'TAX & FINANCE DESK', icon: 'chart',
  },
  udyam: {
    gradient: ['#1e1b4b', '#4338ca', '#0d0a26'], accent: '#facc15', accent2: '#4ade80',
    title: 'UDYAM MSME REG.', title2: 'BUSINESS CERTIFICATE',
    subtitle: 'Instant 10-Min Registration | Loan & Subsidy Ready', pill: 'MSME GOVT PORTAL', icon: 'briefcase',
  },
  brn: {
    gradient: ['#261447', '#581c87', '#130926'], accent: '#c084fc', accent2: '#fbbf24',
    title: 'BRN / BNR REG.', title2: 'RAJASTHAN BUSINESS ID',
    subtitle: 'SSO Portal Business Registration | Current A/C Ready', pill: 'STATISTICS DEPT RAJ.', icon: 'chart',
  },
  pf_withdrawal: {
    gradient: ['#052e16', '#15803d', '#02170a'], accent: '#86efac', accent2: '#fbbf24',
    title: 'EPFO PF WITHDRAWAL', title2: 'UAN • KYC • ADVANCE CLAIM',
    subtitle: 'Online PF Claim | Bank KYC | Name & DOB Correction', pill: 'EPFO SERVICE DESK', icon: 'chart',
  },
  govt_jobs: {
    gradient: ['#2d1b4e', '#6d28d9', '#160a2b'], accent: '#fb923c', accent2: '#fbbf24',
    title: 'GOVT JOBS & FORMS', title2: 'RPSC • RSSB • SSC • NEET',
    subtitle: 'Online Form | SSO OTR | Admit Card & Live Updates', pill: 'LIVE EXAM UPDATES', icon: 'briefcase',
  },
  iibf: {
    gradient: ['#0b2545', '#134074', '#041226'], accent: '#fbbf24', accent2: '#38bdf8',
    title: 'IIBF EXAM CENTER', title2: 'AUTHORIZED BC / BF DESK',
    subtitle: 'Registration, Slot Booking & Biometric Exam Here', pill: 'OFFICIAL EXAM CENTER', icon: 'graduation',
  },
  rscit: {
    gradient: ['#3b0764', '#7e22ce', '#1b0330'], accent: '#facc15', accent2: '#e879f9',
    title: 'RS-CIT COMPUTER', title2: 'CSC ACADEMY COURSE',
    subtitle: 'VMOU / RKCL Certified | New Batch Every Month', pill: 'COMPUTER EDUCATION', icon: 'graduation',
  },
  passport: {
    gradient: ['#091d42', '#1d4ed8', '#040d21'], accent: '#fde68a', accent2: '#60a5fa',
    title: 'PASSPORT SEVA', title2: 'FRESH • RENEWAL • TATKAAL',
    subtitle: 'Online Form | PSK Appointment | Pre-Check Guide', pill: 'PASSPORT DESK', icon: 'globe',
  },
  driving_license: {
    gradient: ['#1e1b2e', '#3730a3', '#0b0a17'], accent: '#38bdf8', accent2: '#fbbf24',
    title: 'DRIVING LICENSE', title2: 'RTO RJ-42 LEARNING & DL',
    subtitle: 'Aadhaar e-KYC | Online LLR Test | Permanent DL Slot', pill: 'PARIVAHAN RTO DESK', icon: 'car',
  },
  train_ticket: {
    gradient: ['#082f49', '#0369a1', '#031524'], accent: '#fb923c', accent2: '#fbbf24',
    title: 'IRCTC TRAIN TICKET', title2: 'NORMAL & TATKAL BOOKING',
    subtitle: 'Confirmed e-Ticket Print in 2-5 Mins | All India', pill: 'RAILWAY TICKET DESK', icon: 'train',
  },
  bob_account: {
    gradient: ['#431407', '#c2410c', '#240903'], accent: '#fde68a', accent2: '#fb923c',
    title: 'BANK OF BARODA BC', title2: 'INSTANT NEW ACCOUNT',
    subtitle: '15-Min Biometric e-KYC | DBT, Pension & Passbook', pill: 'AUTHORIZED BOB BC', icon: 'bank',
  },
  aeps: {
    gradient: ['#062c22', '#047857', '#021711'], accent: '#6ee7b7', accent2: '#fbbf24',
    title: 'AEPS CASH POINT', title2: 'AADHAAR CASH WITHDRAWAL',
    subtitle: 'Thumb Cash Out | Balance Check | Printed Receipt', pill: 'INSTANT BANKING', icon: 'bank',
  },
  dmt: {
    gradient: ['#172554', '#2563eb', '#090f29'], accent: '#4ade80', accent2: '#93c5fd',
    title: 'MONEY TRANSFER', title2: 'IMPS • NEFT ALL BANKS',
    subtitle: 'Instant 2-Min Transfer | Verified Printed Receipt', pill: 'DOMESTIC TRANSFER', icon: 'bank',
  },
  pension: {
    gradient: ['#0a3d1f', '#15803d', '#031c0d'], accent: '#fde68a', accent2: '#4ade80',
    title: 'SOCIAL PENSION', title2: 'NEW FORM & YEARLY E-KYC',
    subtitle: 'Old Age | Widow | Disability | 5-Min Biometric KYC', pill: 'RAJSSP PENSION DESK', icon: 'heart',
  },
  jeevan_pramaan: {
    gradient: ['#143628', '#0f766e', '#061a13'], accent: '#fcd34d', accent2: '#5eead4',
    title: 'JEEVAN PRAMAAN', title2: 'DIGITAL LIFE CERTIFICATE',
    subtitle: 'Central, State, Army & Bank Pensioners | 5 Mins', pill: 'BIOMETRIC LIFE CERT', icon: 'seal',
  },
  ayushman: {
    gradient: ['#0c3547', '#0284c7', '#041824'], accent: '#4ade80', accent2: '#fde68a',
    title: 'AYUSHMAN CARD', title2: 'PMJAY HEALTH SCHEME',
    subtitle: '10-Min e-KYC Card | Free Hospital Treatment Cover', pill: 'HEALTH SCHEME DESK', icon: 'heart',
  },
  scholarship: {
    gradient: ['#2e1065', '#6d28d9', '#14062e'], accent: '#fde68a', accent2: '#c084fc',
    title: 'SJE SCHOLARSHIP', title2: 'POST-MATRIC ONLINE FORM',
    subtitle: 'SSO Biometric Form | Income & Jan Aadhaar Support', pill: 'STUDENT WELFARE DESK', icon: 'graduation',
  },
  new_sim: {
    gradient: ['#450a0a', '#dc2626', '#1f0404'], accent: '#fde68a', accent2: '#fbbf24',
    title: 'NEW SIM CARD', title2: 'AIRTEL & JIO INSTANT KYC',
    subtitle: '15-30 Min Activation | Best FRC Plans Available', pill: 'TELECOM ACTIVATION', icon: 'signal',
  },
  sim_port: {
    gradient: ['#3b0764', '#be123c', '#1a041a'], accent: '#fbbf24', accent2: '#fda4af',
    title: 'SIM PORT (MNP)', title2: 'KEEP SAME NUMBER',
    subtitle: 'Port to Airtel or Jio | Better Network & Savings', pill: 'MNP PORTING POINT', icon: 'signal',
  },
  recharge: {
    gradient: ['#1e1b4b', '#0284c7', '#090e26'], accent: '#4ade80', accent2: '#facc15',
    title: 'MOBILE & DTH', title2: 'INSTANT RECHARGE & BILLS',
    subtitle: 'Airtel | Jio | DTH | Electricity, Water & FASTag', pill: '1-MIN RECHARGE DESK', icon: 'signal',
  },
  contact: {
    gradient: ['#4a1010', '#991b1b', '#1a0505'], accent: '#fde68a', accent2: '#fbbf24',
    title: 'VISIT OUR CENTER', title2: 'KISHANGARH • AJMER',
    subtitle: 'Near Ashish Medical, Krishnapuri, Ajmer Road', pill: 'OPEN 9AM - 8PM DAILY', icon: 'pin',
  },
  tracker: {
    gradient: ['#042f2e', '#0d9488', '#021717'], accent: '#fde68a', accent2: '#5eead4',
    title: 'APPLICATION STATUS', title2: 'LIVE TOKEN TRACKER',
    subtitle: 'Check Document Progress & Pickup Readiness 24x7', pill: 'LIVE STATUS DESK', icon: 'seal',
  },
  appointment: {
    gradient: ['#1e1b4b', '#312e81', '#0c0a24'], accent: '#fbbf24', accent2: '#38bdf8',
    title: 'BOOK SHOP SLOT', title2: 'ZERO-WAIT COUNTER VISIT',
    subtitle: 'Reserve Your Time Slot | Priority Service Desk', pill: 'PRIORITY APPOINTMENT', icon: 'calendar',
  },
};

const BANNER_KEYS = Object.keys(BANNER_THEME);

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
    case 'printer':
      return `<rect x="24" y="14" width="52" height="22" rx="3" fill="${a2}"/><rect x="12" y="34" width="76" height="32" rx="6" fill="${a}" stroke="#fff" stroke-width="2"/><rect x="24" y="54" width="52" height="30" rx="3" fill="#fff"/><path d="M32 64 H68 M32 74 H56" stroke="#0b1e3a" stroke-width="4" stroke-linecap="round"/>`;
    case 'graduation':
      return `<polygon points="50,16 92,36 50,56 8,36" fill="${a}" stroke="#fff" stroke-width="2"/><path d="M24 46 V68 Q50 82 76 68 V46" fill="none" stroke="${a2}" stroke-width="6" stroke-linecap="round"/><line x1="86" y1="38" x2="86" y2="70" stroke="#fff" stroke-width="4"/>`;
    case 'car':
      return `<path d="M16 58 L26 32 H74 L84 58 Z" fill="${a}" stroke="#fff" stroke-width="2"/><rect x="12" y="54" width="76" height="20" rx="6" fill="${a2}"/><circle cx="28" cy="76" r="9" fill="#0b1e3a" stroke="#fff" stroke-width="3"/><circle cx="72" cy="76" r="9" fill="#0b1e3a" stroke="#fff" stroke-width="3"/>`;
    case 'train':
      return `<rect x="22" y="14" width="56" height="60" rx="10" fill="${a}" stroke="#fff" stroke-width="2"/><rect x="30" y="24" width="40" height="22" rx="4" fill="#0b1e3a"/><circle cx="34" cy="60" r="5" fill="#fff"/><circle cx="66" cy="60" r="5" fill="#fff"/><path d="M26 88 L36 74 M74 88 L64 74" stroke="${a2}" stroke-width="6" stroke-linecap="round"/>`;
    case 'land':
      return `<rect x="14" y="18" width="72" height="64" rx="6" fill="none" stroke="${a}" stroke-width="4"/><path d="M14 48 L38 30 L58 50 L72 38 L86 52 V82 H14 Z" fill="${a2}" fill-opacity="0.75"/><circle cx="32" cy="30" r="6" fill="#fff"/>`;
    case 'stamp':
      return `<rect x="16" y="72" width="68" height="14" rx="4" fill="${a}"/><rect x="24" y="54" width="52" height="18" rx="4" fill="${a2}"/><path d="M40 54 V36 Q34 22 50 14 Q66 22 60 36 V54 Z" fill="${a}" stroke="#fff" stroke-width="2"/>`;
    case 'calendar':
      return `<rect x="14" y="22" width="72" height="64" rx="8" fill="none" stroke="${a}" stroke-width="4.5"/><rect x="14" y="22" width="72" height="18" rx="4" fill="${a}"/><line x1="34" y1="12" x2="34" y2="28" stroke="#fff" stroke-width="5" stroke-linecap="round"/><line x1="66" y1="12" x2="66" y2="28" stroke="#fff" stroke-width="5" stroke-linecap="round"/><path d="M36 62 L46 72 L66 52" stroke="${a2}" stroke-width="6" fill="none" stroke-linecap="round"/>`;
    default:
      return `<circle cx="50" cy="50" r="30" fill="${a}"/>`;
  }
}

function asciiFeeLabel(rawPrice) {
  if (!rawPrice) return '';
  const cleaned = String(rawPrice).replace(/₹/g, 'Rs.').replace(/[^\x20-\x7E]/g, '').trim();
  return cleaned ? `FEE: ${cleaned.slice(0, 18)}` : '';
}

function buildBannerSvg(key) {
  const t = BANNER_THEME[key] || BANNER_THEME.welcome;
  const [c1, c2, c3] = t.gradient;
  const a = t.accent;
  const a2 = t.accent2 || t.accent;
  const W = 1200;
  const H = 628;
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const textX = 78;
  const title1Size = t.title.length > 18 ? 46 : 54;
  const title2Size = t.title2.length > 22 ? 30 : 36;
  const pillWidth = Math.max(270, t.pill.length * 14 + 68);
  const icon = iconSvg(t.icon, a, a2);
  const feeTag = customRates[key]?.price ? asciiFeeLabel(customRates[key].price) : '';
  const feeBadgeSvg = feeTag
    ? `<rect x="${textX + pillWidth + 16}" y="78" rx="22" ry="22" width="${Math.max(170, feeTag.length * 13 + 36)}" height="44" fill="#16a34a" stroke="#86efac" stroke-width="2"/><text x="${textX + pillWidth + 34}" y="107" font-family="DejaVu Sans, Liberation Sans, Arial, sans-serif" font-size="18" font-weight="800" fill="#ffffff">${esc(feeTag)}</text>`
    : '';

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="${c1}"/><stop offset="0.52" stop-color="${c2}"/><stop offset="1" stop-color="${c3}"/>
    </linearGradient>
    <radialGradient id="glowA" cx="0.86" cy="0.42" r="0.55">
      <stop offset="0" stop-color="${a}" stop-opacity="0.32"/><stop offset="1" stop-color="${a}" stop-opacity="0"/>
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
  ${feeBadgeSvg}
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

let bannerRev = 1;
async function getBannerBuffer(key) {
  const safeKey = BANNER_THEME[key] ? key : 'welcome';
  const custom = path.join(BANNERS_DIR, `${safeKey}.png`);
  if (fs.existsSync(custom)) return fs.readFileSync(custom);
  if (bannerCache.has(safeKey)) {
    const existing = bannerCache.get(safeKey);
    bannerCache.delete(safeKey);
    bannerCache.set(safeKey, existing);
    return existing;
  }
  if (!sharp) return null;
  const buf = await sharp(Buffer.from(buildBannerSvg(safeKey), 'utf8'), { density: 144 })
    .resize(1200, 628, { fit: 'cover' })
    .png({ compressionLevel: 8 })
    .toBuffer();
  if (bannerCache.size >= BANNER_CACHE_MAX) {
    bannerCache.delete(bannerCache.keys().next().value);
  }
  bannerCache.set(safeKey, buf);
  return buf;
}

function bannerUrl(key) {
  const safeKey = BANNER_THEME[key] ? key : 'welcome';
  return `${HOSTED_URL}/banner/${safeKey}.png?v=${BANNER_VERSION}_${bannerRev}`;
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
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const textX = 78;
  const title1Size = t.title.length > 18 ? 48 : 54;
  const title2Size = t.title2.length > 22 ? 32 : 36;
  const pillWidth = Math.max(270, t.pill.length * 14 + 68);
  const icon = iconSvg(t.icon, a, a2);

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="${c1}"/><stop offset="0.52" stop-color="${c2}"/><stop offset="1" stop-color="${c3}"/>
    </linearGradient>
    <radialGradient id="glowA" cx="0.86" cy="0.42" r="0.55">
      <stop offset="0" stop-color="${a}" stop-opacity="0.32"/><stop offset="1" stop-color="${a}" stop-opacity="0"/>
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
  const buf = await sharp(Buffer.from(buildBannerSvg(safeKey), 'utf8'), { density: 144 })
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
   COMPLETE 35+ SERVICES CATALOG + LIVE VERIFIED RATE INJECTION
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
    category: 'aadhaar', titleHi: 'आधार मोबाइल नंबर अपडेट', titleEn: 'Aadhaar Mobile Link',
    docsShort: 'मूल आधार कार्ड, नया चालू मोबाइल नंबर', timeShort: '24–72 घंटे (अधिकतम 7 दिन)',
    body: '*🆔 आधार में मोबाइल नंबर जोड़ना / अपडेट*\n\n*✅ आवश्यक दस्तावेज़:*\n• मूल आधार कार्ड व नया चालू मोबाइल नंबर\n\n*🔍 वेरिफिकेशन:* सेंटर पर बायोमेट्रिक (अंगूठा) + UIDAI OTP\n*⏱️ अनुमानित समय:* 24–72 घंटे (अधिकतम 7 दिन)\n\n💡 *सुझाव:* मोबाइल लिंक होने पर PAN, जन आधार व बैंकिंग e-KYC आसान हो जाती हैं।',
  },
  bal_aadhaar: {
    category: 'aadhaar', titleHi: '5 वर्ष से कम बच्चों का आधार', titleEn: 'Bal Aadhaar (Under 5 Yrs)',
    docsShort: 'बच्चे का जन्म प्रमाण पत्र, माता/पिता का मूल आधार', timeShort: '7 से 15 कार्यदिवस',
    body: '*👶 5 वर्ष से कम बच्चों का नया आधार (बाल आधार)*\n\n*✅ आवश्यक दस्तावेज़:*\n• बच्चे का मूल जन्म प्रमाण पत्र\n• माता या पिता का मूल आधार कार्ड\n\n*🔍 वेरिफिकेशन:* बच्चे की लाइव फोटो + माता/पिता बायोमेट्रिक\n*⏱️ अनुमानित समय:* 7 से 15 कार्यदिवस\n\n💡 *सुझाव:* जन्म प्रमाण व जन आधार में नाम जुड़वाना भी यहीं एक साथ हो जाता है।',
  },
  aadhaar_download: {
    category: 'aadhaar', titleHi: 'आधार डाउनलोड व पता सुधार', titleEn: 'Aadhaar Download & Update',
    docsShort: 'आधार नंबर + OTP, पते का वैध प्रमाण', timeShort: 'डाउनलोड 5 मिनट | सुधार 7–15 दिन',
    body: '*🆔 आधार डाउनलोड व पता सुधार*\n\n*✅ आवश्यक दस्तावेज़:*\n• आधार नंबर + लिंक मोबाइल OTP\n• पता सुधार हेतु वैध प्रमाण (बिजली बिल / राशन कार्ड / जन आधार)\n\n*🔍 वेरिफिकेशन:* UIDAI ऑनलाइन OTP सत्यापन\n*⏱️ अनुमानित समय:* डाउनलोड 5 मिनट | पता सुधार 7–15 दिन\n\n💡 *सुझाव:* डाउनलोड के साथ 5 मिनट में वाटरप्रूफ HD PVC कार्ड प्रिंट करवाएँ।',
  },
  pan_card: {
    category: 'cards_print', titleHi: 'पैन कार्ड (NSDL / UTI)', titleEn: 'PAN Card Service',
    docsShort: 'आधार कार्ड, 2 रंगीन फोटो, हस्ताक्षर', timeShort: 'E-PAN 2–3 दिन | कार्ड 10–15 दिन',
    body: '*🪪 पैन कार्ड — नया / सुधार / री-प्रिंट*\n\n*✅ आवश्यक दस्तावेज़:*\n• आधार कार्ड, 2 रंगीन फोटो व हस्ताक्षर\n\n*🔍 वेरिफिकेशन:* आधार OTP या बायोमेट्रिक e-KYC (NSDL/UTI)\n*⏱️ अनुमानित समय:* E-PAN 2–3 दिन | फिजिकल कार्ड 10–15 दिन\n\n💡 *सुझाव:* पैन के साथ *ITR फाइलिंग* व *उद्यम (MSME)* सुविधा भी उपलब्ध है।',
  },
  jan_aadhaar: {
    category: 'cards_print', titleHi: 'जन आधार कार्ड सेवा', titleEn: 'Jan Aadhaar Card',
    docsShort: 'परिवार आधार, बैंक पासबुक, जन्म/विवाह प्रमाण', timeShort: 'प्रिंट तुरंत | अपडेट 7–15 दिन',
    body: '*🪪 जन आधार — नया / नाम जोड़ना / सुधार / प्रिंट*\n\n*✅ आवश्यक दस्तावेज़:*\n• परिवार के आधार कार्ड व बैंक पासबुक (नए सदस्य हेतु जन्म/विवाह प्रमाण)\n\n*🔍 वेरिफिकेशन:* OTP / बायोमेट्रिक + विभागीय अनुमोदन\n*⏱️ अनुमानित समय:* प्रिंट तुरंत | अपडेट 7–15 कार्यदिवस\n\n💡 *सुझाव:* जन आधार अपडेट रखने से पेंशन, आयुष्मान व छात्रवृत्ति बिना रुकावट मिलती है।',
  },
  abha_card: {
    category: 'cards_print', titleHi: 'आभा (ABHA) हेल्थ कार्ड', titleEn: 'ABHA Health Card',
    docsShort: 'आधार कार्ड व लिंक मोबाइल नंबर', timeShort: 'तुरंत 5 मिनट',
    body: '*🏥 आभा कार्ड (ABHA Digital Health ID)*\n\n*✅ आवश्यक:* आधार कार्ड व लिंक मोबाइल नंबर\n*🔍 वेरिफिकेशन:* Aadhaar OTP सत्यापन\n*⏱️ अनुमानित समय:* तुरंत 5 मिनट (HD PVC प्रिंट उपलब्ध)\n\n💡 *सुझाव:* आभा कार्ड के साथ *आयुष्मान कार्ड* भी बनवाकर सुरक्षित PVC प्रिंट ले जाएं।',
  },
  voter_id: {
    category: 'cards_print', titleHi: 'वोटर आईडी कार्ड', titleEn: 'Voter ID Card',
    docsShort: 'आधार, फोटो, आयु प्रमाण, परिवार वोटर ID', timeShort: 'डाउनलोड 5 मिनट | नया 15–30 दिन',
    body: '*🗳️ वोटर आईडी — नया / सुधार / डाउनलोड*\n\n*✅ आवश्यक:* आधार, फोटो, आयु प्रमाण व परिवार का वोटर ID नंबर\n*🔍 वेरिफिकेशन:* निर्वाचन पोर्टल + स्थानीय BLO सत्यापन\n*⏱️ अनुमानित समय:* डाउनलोड 5 मिनट | नया 15–30 दिन\n\n💡 *सुझाव:* डाउनलोड होते ही मज़बूत वाटरप्रूफ HD PVC प्रिंट करवाएँ।',
  },
  eshram_card: {
    category: 'cards_print', titleHi: 'ई-श्रम कार्ड (e-Shram)', titleEn: 'e-Shram Card',
    docsShort: 'आधार कार्ड, बैंक पासबुक, नॉमिनी विवरण', timeShort: 'तुरंत 5 मिनट',
    body: '*👷 ई-श्रम कार्ड (असंगठित कामगार)*\n\n*✅ आवश्यक:* आधार, बैंक पासबुक व नॉमिनी विवरण\n*🔍 वेरिफिकेशन:* Aadhaar OTP / बायोमेट्रिक KYC\n*⏱️ अनुमानित समय:* तुरंत 5 मिनट\n\n💡 *सुझाव:* सरकारी श्रमिक योजनाओं व दुर्घटना बीमा का सीधा लाभ।',
  },
  pvc_print: {
    category: 'cards_print', titleHi: 'HD PVC, फोटो व प्रिंट सेवा', titleEn: 'HD PVC & Photo Printing',
    docsShort: 'डिजिटल कार्ड / फोटो (पासपोर्ट, पोस्टकार्ड, A4, लेमिनेशन)', timeShort: 'तुरंत 5 मिनट',
    body: '*🖨️ HD PVC कार्ड, फोटो व कलर प्रिंटिंग*\n\n*✅ सेवाएँ:* वाटरप्रूफ HD PVC कार्ड (आधार, PAN, DL, RC, आयुष्मान), पासपोर्ट/पोस्टकार्ड/A4 फोटो, कलर प्रिंट व लेमिनेशन\n*⏱️ समय:* तुरंत 5 मिनट में तैयार\n\n💡 *सुझाव:* भर्ती फॉर्म व पासपोर्ट के लिए उच्च क्वालिटी फोटो तुरंत पाएं।',
  },
  marriage: {
    category: 'certificates', bannerKey: 'marriage', titleHi: 'विवाह प्रमाण पत्र', titleEn: 'Marriage Certificate',
    docsShort: 'वर-वधू आधार, जन आधार, आयु प्रमाण, शादी कार्ड/निकाहनामा, 2 संयुक्त फोटो, 2 गवाह', timeShort: '7 से 15 कार्यदिवस',
    body: '*💍 विवाह प्रमाण पत्र (राजस्थान सरकार)*\n\n*✅ आवश्यक दस्तावेज़:*\n• वर-वधू दोनों का आधार, जन आधार व आयु प्रमाण (10वीं/जन्म प्रमाण)\n• शादी कार्ड / निकाहनामा + 2 संयुक्त फोटो\n• 2 गवाहों (Witness) के आधार व फोटो\n\n*🔍 वेरिफिकेशन:* पहचान पोर्टल + नगर परिषद/पंचायत अनुमोदन\n*⏱️ अनुमानित समय:* 7 से 15 कार्यदिवस\n\n💡 *सुझाव:* इसके बाद पत्नी का *जन आधार नाम जोड़ना* व *आधार पता* अपडेट भी यहीं हो जाता है।',
  },
  birth: {
    category: 'certificates', bannerKey: 'birth', titleHi: 'जन्म प्रमाण पत्र', titleEn: 'Birth Certificate',
    docsShort: 'अस्पताल डिस्चार्ज कार्ड, माता-पिता आधार व जन आधार', timeShort: '7 से 15 कार्यदिवस',
    body: '*📜 जन्म प्रमाण पत्र (पहचान पोर्टल)*\n\n*✅ आवश्यक दस्तावेज़:*\n• अस्पताल डिस्चार्ज स्लिप + माता-पिता का आधार व जन आधार\n• _1 वर्ष से पुराने जन्म पर शपथ पत्र व स्कूल रिकॉर्ड अनिवार्य_\n\n*🔍 वेरिफिकेशन:* अस्पताल रिकॉर्ड मिलान + नगर परिषद/पंचायत अनुमोदन\n*⏱️ अनुमानित समय:* 7–15 कार्यदिवस (पुराने केस 15–30 दिन)\n\n💡 *सुझाव:* इसके साथ *5 वर्ष से कम बच्चे का बाल आधार* भी बनवाएँ।',
  },
  death: {
    category: 'certificates', bannerKey: 'birth', titleHi: 'मृत्यु प्रमाण पत्र', titleEn: 'Death Certificate',
    docsShort: 'अस्पताल/श्मशान पर्ची, मृतक व आवेदक का आधार', timeShort: '7 से 15 कार्यदिवस',
    body: '*📜 मृत्यु प्रमाण पत्र (पहचान पोर्टल)*\n\n*✅ आवश्यक:* अस्पताल/श्मशान पर्ची, मृतक व आवेदक का आधार\n*🔍 वेरिफिकेशन:* पहचान पोर्टल + नगर परिषद/पंचायत सत्यापन\n*⏱️ अनुमानित समय:* 7 से 15 कार्यदिवस\n\n💡 *सुझाव:* विधवा पेंशन व जन आधार अपडेट में भी पूरी सहायता उपलब्ध है।',
  },
  caste: {
    category: 'certificates', bannerKey: 'caste', titleHi: 'जाति व EWS प्रमाण पत्र', titleEn: 'Caste & EWS Certificate',
    docsShort: 'आधार, जन आधार, 2 फोटो, पिता जाति/जमाबंदी, 10वीं मार्कशीट, 2 अधिकारी हस्ताक्षर', timeShort: '5 से 10 कार्यदिवस',
    body: '*🏛️ जाति व EWS प्रमाण पत्र (State & Central)*\n\n*✅ आवश्यक दस्तावेज़:*\n• आधार, जन आधार, 2 फोटो, राशन कार्ड व 10वीं मार्कशीट\n• पिता का जाति प्रमाण / जमाबंदी रिकॉर्ड + 2 राजपत्रित अधिकारी हस्ताक्षर (EWS हेतु आय प्रमाण)\n\n*🔍 वेरिफिकेशन:* ई-मित्र आवेदन + पटवारी/तहसीलदार सत्यापन\n*⏱️ अनुमानित समय:* 5 से 10 कार्यदिवस\n\n💡 *सुझाव:* भर्तियों के लिए जाति, मूल निवास व आय प्रमाण एक साथ तैयार रखें।',
  },
  income: {
    category: 'certificates', titleHi: 'आय प्रमाण पत्र (1 व 4 पेज)', titleEn: 'Income Certificate',
    docsShort: 'मुखिया आधार, जन आधार, फोटो, राशन कार्ड, स्वघोषणा नोटरी', timeShort: '1 से 2 कार्यदिवस',
    body: '*📄 आय प्रमाण पत्र (1 पेज व 4 पेज)*\n\n*✅ आवश्यक:* मुखिया आधार, जन आधार, फोटो, राशन कार्ड व स्वघोषणा फॉर्म\n*🔍 वेरिफिकेशन:* 2 उत्तरदायी हस्ताक्षर व नोटरी सत्यापन\n*⏱️ अनुमानित समय:* 1 से 2 कार्यदिवस\n\n💡 *सुझाव:* छात्रवृत्ति, EWS व सरकारी योजनाओं में आय प्रमाण अनिवार्य है।',
  },
  domicile: {
    category: 'certificates', titleHi: 'मूल निवास प्रमाण पत्र', titleEn: 'Domicile Certificate',
    docsShort: 'आधार, जन आधार, 2 फोटो, 10 वर्ष निवास प्रमाण, 2 अधिकारी हस्ताक्षर', timeShort: '5 से 10 कार्यदिवस',
    body: '*📄 मूल निवास / बोनाफाइड प्रमाण पत्र*\n\n*✅ आवश्यक:* आधार, जन आधार, 2 फोटो, 10 वर्ष निवास प्रमाण व 2 अधिकारी हस्ताक्षर फॉर्म\n*🔍 वेरिफिकेशन:* पटवारी व तहसीलदार ऑनलाइन सत्यापन\n*⏱️ अनुमानित समय:* 5 से 10 कार्यदिवस\n\n💡 *सुझाव:* मूल निवास के साथ जाति व आय प्रमाण एक साथ बनवाएँ।',
  },
  police_verification: {
    category: 'certificates', bannerKey: 'certificates', titleHi: 'पुलिस वेरिफिकेशन / चरित्र प्रमाण', titleEn: 'Police Verification',
    docsShort: 'आधार, जन आधार, फोटो, SSO ID, निवास प्रमाण', timeShort: '7 से 15 कार्यदिवस',
    body: '*🛡️ पुलिस वेरिफिकेशन (Character Certificate)*\n\n*✅ आवश्यक:* आधार, जन आधार, फोटो, SSO ID व निवास प्रमाण\n*🔍 वेरिफिकेशन:* राजस्थान पुलिस पोर्टल + स्थानीय थाना सत्यापन\n*⏱️ अनुमानित समय:* 7 से 15 कार्यदिवस\n\n💡 *सुझाव:* जॉब, किरायेदार सत्यापन व पासपोर्ट के लिए अनिवार्य है।',
  },
  jamabandi: {
    category: 'certificates', titleHi: 'जमाबंदी नकल (अपना खाता)', titleEn: 'Jamabandi Land Record',
    docsShort: 'गाँव/पटवार हल्का, खसरा/खाता संख्या, आधार', timeShort: 'तुरंत 5 मिनट',
    body: '*🏞️ डिजिटल हस्ताक्षरित जमाबंदी नकल*\n\n*✅ आवश्यक:* गाँव/पटवार हल्का, खसरा/खाता संख्या व आधार\n*🔍 वेरिफिकेशन:* राजस्थान अपना खाता पोर्टल डिजिटल साइन\n*⏱️ अनुमानित समय:* तुरंत 5 मिनट\n\n💡 *सुझाव:* प्रॉपर्टी कार्य हेतु *ई-स्टाम्प पेपर* भी यहीं तुरंत उपलब्ध है।',
  },
  estamp: {
    category: 'certificates', titleHi: 'ई-स्टाम्प पेपर (e-Stamp)', titleEn: 'e-Stamp Paper',
    docsShort: 'पक्षकारों का नाम/आधार, स्टाम्प राशि व उद्देश्य', timeShort: 'तुरंत 5 मिनट',
    body: '*📜 आधिकारिक ई-स्टाम्प पेपर*\n\n*✅ आवश्यक:* दोनों पक्षों का नाम व आधार, स्टाम्प राशि व उद्देश्य\n*🔍 वेरिफिकेशन:* राजस्थान ई-ग्रास / SHCIL बारकोड सत्यापित प्रिंट\n*⏱️ अनुमानित समय:* तुरंत 5 मिनट\n\n💡 *सुझाव:* किरायानामा, शपथ पत्र व *जमाबंदी नकल* एक ही काउंटर पर पाएं।',
  },
  itr: {
    category: 'business_tax', titleHi: 'ITR (इनकम टैक्स रिटर्न) फाइलिंग', titleEn: 'ITR Filing',
    docsShort: 'PAN, आधार (OTP), Form-16 या 1 वर्ष बैंक स्टेटमेंट', timeShort: 'उसी दिन (Same-Day)',
    body: '*💼 ITR फाइलिंग (Income Tax Return)*\n\n*✅ आवश्यक:* PAN, आधार (मोबाइल लिंक) व Form-16 या 1 वर्ष बैंक स्टेटमेंट\n*🔍 वेरिफिकेशन:* इनकम टैक्स पोर्टल Aadhaar OTP e-Verify\n*⏱️ अनुमानित समय:* उसी दिन (पक्की रसीद सहित)\n\n💡 *सुझाव:* बैंक लोन, वीज़ा व TDS रिफ़ंड के लिए समय पर ITR फाइल करवाएँ।',
  },
  udyam: {
    category: 'business_tax', titleHi: 'उद्यम आधार (MSME)', titleEn: 'Udyam MSME Registration',
    docsShort: 'आधार (OTP), PAN, बैंक विवरण, दुकान का पता', timeShort: 'तुरंत 10 मिनट',
    body: '*🏭 उद्यम आधार (MSME) रजिस्ट्रेशन*\n\n*✅ आवश्यक:* मालिक आधार (OTP), PAN, बैंक खाता व बिज़नेस पता\n*🔍 वेरिफिकेशन:* MSME पोर्टल Aadhaar OTP सत्यापन\n*⏱️ अनुमानित समय:* तुरंत 10 मिनट\n\n💡 *सुझाव:* लोन व सब्सिडी के लिए साथ में *BRN रजिस्ट्रेशन* भी करवाएँ।',
  },
  brn: {
    category: 'business_tax', titleHi: 'BRN / BNR रजिस्ट्रेशन', titleEn: 'BRN Registration',
    docsShort: 'आधार, PAN, जन आधार, दुकान बिजली बिल', timeShort: '3 से 7 कार्यदिवस',
    body: '*📋 BRN / BNR (राजस्थान बिज़नेस रजिस्ट्रेशन)*\n\n*✅ आवश्यक:* आधार, PAN, जन आधार व दुकान बिजली बिल\n*🔍 वेरिफिकेशन:* राजस्थान सांख्यिकी विभाग (SSO पोर्टल)\n*⏱️ अनुमानित समय:* 3 से 7 कार्यदिवस\n\n💡 *सुझाव:* करंट अकाउंट व लोन के लिए BRN + *उद्यम (MSME)* बेस्ट कॉम्बो है।',
  },
  pf_withdrawal: {
    category: 'business_tax', titleHi: 'EPFO से PF निकासी व KYC', titleEn: 'EPFO PF Withdrawal',
    docsShort: 'UAN नंबर, आधार (OTP), PAN, बैंक पासबुक/चेक', timeShort: 'क्लेम तुरंत | राशि 5–15 दिन',
    body: '*💰 EPFO से PF निकासी व KYC*\n\n*✅ आवश्यक:* UAN नंबर, आधार (OTP), PAN व बैंक पासबुक/कैंसिल चेक\n*🔍 वेरिफिकेशन:* EPFO पोर्टल Aadhaar OTP + KYC सत्यापन\n*⏱️ अनुमानित समय:* क्लेम तुरंत | राशि 5–15 कार्यदिवस\n\n💡 *सुझाव:* नाम/DOB सुधार व UAN पासवर्ड रीसेट भी यहीं होता है।',
  },
  govt_jobs: {
    category: 'jobs_exams', titleHi: 'सरकारी नौकरी व ऑनलाइन फॉर्म', titleEn: 'Government Jobs & Forms',
    docsShort: 'SSO ID/OTR, 10वीं/12वीं मार्कशीट, जाति/EWS/मूल, फोटो व साइन', timeShort: 'तुरंत 10–15 मिनट',
    body: '*🔥 सरकारी नौकरी, ऑनलाइन फॉर्म व परीक्षा अपडेट*\n\n• RPSC, RSSB, REET, CET, SSC, रेलवे, पुलिस, पटवारी, NEET/JEE फॉर्म व SSO OTR\n*✅ दस्तावेज़:* SSO ID, मार्कशीट, जाति/EWS/मूल, फोटो व साइन\n*⏱️ समय:* तुरंत 10–15 मिनट\n\n📢 *रोज़ाना भर्ती अलर्ट के लिए नीचे हमारी WhatsApp Community से जुड़ें!*\n💬 किसी परीक्षा की तारीख/रिज़ल्ट पूछने के लिए बोलकर या लिखकर भेजें!',
  },
  iibf: {
    category: 'jobs_exams', titleHi: 'IIBF EXAM सेन्टर (Authorized)', titleEn: 'IIBF Exam Center',
    docsShort: 'आधार, PAN, 10वीं/12वीं मार्कशीट, पासपोर्ट फोटो', timeShort: 'रजिस्ट्रेशन व स्लॉट तुरंत',
    body: '*🎓 अधिकृत IIBF BC/BF परीक्षा केंद्र*\n\nहमारा सेंटर *IIBF परीक्षा* का अधिकृत सेन्टर है — रजिस्ट्रेशन से परीक्षा तक सब यहीं!\n*✅ आवश्यक:* आधार, PAN, 10वीं/12वीं मार्कशीट व फोटो\n*🔍 वेरिफिकेशन:* IIBF पोर्टल + लाइव बायोमेट्रिक\n\n💡 *सुझाव:* बैंक BC शुरू करने के लिए IIBF सर्टिफिकेट अनिवार्य है।',
  },
  rscit: {
    category: 'jobs_exams', titleHi: 'RS-CIT कंप्यूटर कोर्स', titleEn: 'RS-CIT Course',
    docsShort: '10वीं मार्कशीट, आधार कार्ड, 2 पासपोर्ट फोटो', timeShort: '3 माह (हर माह नया बैच)',
    body: '*💻 RS-CIT कंप्यूटर कोर्स (CSC Academy)*\n\n*✅ आवश्यक:* 10वीं मार्कशीट, आधार व 2 फोटो\n*🔍 वेरिफिकेशन:* VMOU / RKCL पोर्टल ऑनलाइन एडमिशन\n*⏱️ अवधि:* 3 माह (हर महीने नया बैच)\n\n💡 *सुझाव:* राजस्थान की अधिकांश सरकारी भर्तियों में RS-CIT अनिवार्य है।',
  },
  passport: {
    category: 'travel_rto', titleHi: 'पासपोर्ट आवेदन (Fresh / Renewal)', titleEn: 'Passport Application',
    docsShort: 'आधार, PAN, 10वीं मार्कशीट/जन्म प्रमाण', timeShort: 'सामान्य 15–30 दिन | तत्काल 3–7 दिन',
    body: '*🛂 पासपोर्ट आवेदन (नया / रिन्यूअल / तत्काल)*\n\n*✅ आवश्यक:* आधार, PAN, 10वीं मार्कशीट (ECNR) / जन्म प्रमाण\n*🔍 वेरिफिकेशन:* PSK अपॉइंटमेंट + पुलिस वेरिफिकेशन\n*⏱️ समय:* सामान्य 15–30 दिन | तत्काल 3–7 दिन\n\n💡 *सुझाव:* डॉक्यूमेंट प्री-चेक व अपॉइंटमेंट स्लॉट बुकिंग तुरंत उपलब्ध।',
  },
  driving_license: {
    category: 'travel_rto', titleHi: 'ड्राइविंग लाइसेंस (RTO RJ-42)', titleEn: 'Driving License (RTO)',
    docsShort: 'आधार (18+), लिंक मोबाइल, 10वीं मार्कशीट', timeShort: 'लर्निंग 1–3 दिन | पक्का 30–45 दिन',
    body: '*🚗 ड्राइविंग लाइसेंस (RTO RJ-42)*\n\n*✅ आवश्यक:* आधार (18+), लिंक मोबाइल व 10वीं मार्कशीट (40+ पर फॉर्म-1A)\n*🔍 वेरिफिकेशन:* Aadhaar e-KYC + ऑनलाइन लर्निंग टेस्ट\n*⏱️ समय:* लर्निंग 1–3 दिन | पक्का DL 30–45 दिन\n\n💡 *सुझाव:* DL बनते ही 5 मिनट में *HD PVC कार्ड* प्रिंट करवाएँ।',
  },
  train_ticket: {
    category: 'travel_rto', titleHi: 'ट्रेन टिकट बुकिंग (IRCTC)', titleEn: 'IRCTC Train Ticket',
    docsShort: 'यात्री नाम, आयु, यात्रा तिथि, स्टेशन व ID', timeShort: 'तुरंत 2–5 मिनट',
    body: '*🚂 IRCTC ट्रेन टिकट बुकिंग (सामान्य व तत्काल)*\n\n*✅ आवश्यक:* यात्री नाम, आयु, लिंग, तिथि व स्टेशन विवरण\n*⏱️ समय:* तुरंत 2–5 मिनट में ई-टिकट प्रिंट\n\n💡 *सुझाव:* तत्काल हेतु सुबह 10:00 (AC) व 11:00 (SL) से 15 मिनट पहले संपर्क करें।',
  },
  bob_account: {
    category: 'banking', titleHi: 'बैंक ऑफ़ बड़ौदा खाता खोलना', titleEn: 'Bank of Baroda Account',
    docsShort: 'मूल आधार कार्ड, पैन कार्ड, 2 पासपोर्ट फोटो', timeShort: 'तुरंत 15 मिनट (e-KYC)',
    body: '*🏦 बैंक ऑफ़ बड़ौदा (BC पॉइंट) नया खाता खोलना*\n\n*✅ आवश्यक:* मूल आधार, PAN व 2 फोटो\n*🔍 वेरिफिकेशन:* BoB BC बायोमेट्रिक e-KYC\n*⏱️ समय:* तुरंत 15 मिनट\n\n💡 *सुझाव:* सरकारी सब्सिडी (DBT), पेंशन व AEPS निकासी तुरंत चालू।',
  },
  aeps: {
    category: 'banking', titleHi: 'AEPS आधार से नगद निकासी', titleEn: 'AEPS Cash Withdrawal',
    docsShort: 'बैंक लिंक आधार नंबर + बायोमेट्रिक अंगूठा', timeShort: 'तुरंत 2 मिनट',
    body: '*💳 AEPS — आधार से नगद निकासी व बैलेंस चेक*\n\n*✅ आवश्यक:* बैंक से लिंक आधार + बायोमेट्रिक अंगूठा\n*⏱️ समय:* तुरंत 2 मिनट (पक्की रसीद सहित)\n\n💡 *सुझाव:* बिजली/पानी बिल व *मनी ट्रांसफर* भी इसी काउंटर पर उपलब्ध।',
  },
  dmt: {
    category: 'banking', titleHi: 'डोमेस्टिक मनी ट्रांसफर (DMT)', titleEn: 'Domestic Money Transfer',
    docsShort: 'खाता नंबर, IFSC कोड, प्रेषक मोबाइल OTP', timeShort: 'तुरंत 2 मिनट',
    body: '*💸 डोमेस्टिक मनी ट्रांसफर (IMPS / NEFT)*\n\n*✅ आवश्यक:* प्राप्तकर्ता खाता नंबर, IFSC व प्रेषक OTP\n*⏱️ समय:* तुरंत 2 मिनट (भारत के किसी भी बैंक में)\n\n💡 *सुझाव:* हर लेनदेन की पक्की प्रिंटेड रसीद तुरंत प्राप्त करें।',
  },
  pension: {
    category: 'pension_schemes', titleHi: 'पेंशन आवेदन व वार्षिक सत्यापन', titleEn: 'Pension & Yearly e-KYC',
    docsShort: 'आधार, जन आधार, बैंक पासबुक, PPO नंबर', timeShort: 'सत्यापन 5 मिनट | नया 15–30 दिन',
    body: '*👵 सामाजिक सुरक्षा पेंशन व वार्षिक सत्यापन*\n\n*✅ आवश्यक:* आधार, जन आधार, बैंक पासबुक व PPO नंबर\n*🔍 वेरिफिकेशन:* RajSSP बायोमेट्रिक सत्यापन\n*⏱️ समय:* सत्यापन 5 मिनट | नया आवेदन 15–30 दिन\n\n💡 *सुझाव:* समय पर वार्षिक e-KYC करवाएँ ताकि पेंशन निरंतर आती रहे।',
  },
  jeevan_pramaan: {
    category: 'pension_schemes', titleHi: 'जीवन प्रमाण (Life Certificate)', titleEn: 'Jeevan Pramaan Certificate',
    docsShort: 'PPO नंबर, आधार, बैंक खाता संख्या, मोबाइल', timeShort: 'तुरंत 5 मिनट',
    body: '*📜 जीवन प्रमाण (डिजिटल लाइफ सर्टिफिकेट)*\n\n*केंद्र/राज्य/रेलवे/आर्मी/बैंक पेंशनर्स हेतु*\n*✅ आवश्यक:* PPO नंबर, आधार, बैंक खाता व मोबाइल नंबर\n*🔍 वेरिफिकेशन:* बायोमेट्रिक अंगूठा सत्यापन\n*⏱️ समय:* तुरंत 5 मिनट (डिजिटल ID + प्रिंटेड रसीद)\n\n💡 *सुझाव:* बैंक लाइन से बचें—5 मिनट में यहीं जमा करवाएँ।',
  },
  ayushman: {
    category: 'pension_schemes', titleHi: 'आयुष्मान कार्ड (PMJAY)', titleEn: 'Ayushman Health Card',
    docsShort: 'जन आधार, आधार कार्ड, राशन कार्ड', timeShort: 'तुरंत 10 मिनट',
    body: '*🏥 आयुष्मान भारत / मुख्यमंत्री आयुष्मान कार्ड*\n\n*✅ आवश्यक:* जन आधार, आधार व राशन कार्ड\n*🔍 वेरिफिकेशन:* OTP / बायोमेट्रिक e-KYC\n*⏱️ समय:* तुरंत 10 मिनट (HD PVC प्रिंट उपलब्ध)\n\n💡 *सुझाव:* साथ में *आभा हेल्थ कार्ड* भी बनवाएँ।',
  },
  scholarship: {
    category: 'pension_schemes', titleHi: 'छात्रवृत्ति आवेदन (SJE)', titleEn: 'SJE Scholarship',
    docsShort: 'जन आधार, आधार, आय/जाति/मूल, मार्कशीट, फीस रसीद', timeShort: 'फॉर्म 15 मिनट',
    body: '*🎓 उत्तर मैट्रिक छात्रवृत्ति (SJE Portal)*\n\n*✅ आवश्यक:* जन आधार, आधार, आय/जाति/मूल, मार्कशीट व पक्की फीस रसीद\n*🔍 वेरिफिकेशन:* SSO बायोमेट्रिक + संस्थान सत्यापन\n*⏱️ समय:* फॉर्म तुरंत 15 मिनट\n\n💡 *सुझाव:* आय प्रमाण व जन आधार बैंक अपडेट पहले से तैयार रखें।',
  },
  new_sim: {
    category: 'telecom', titleHi: 'नया सिम (Airtel / Jio)', titleEn: 'New SIM (Airtel / Jio)',
    docsShort: 'मूल आधार कार्ड + ग्राहक उपस्थिति (लाइव फोटो)', timeShort: '15–30 मिनट में चालू',
    body: '*📱 नया सिम कार्ड (एयरटेल एवं जियो)*\n\n*✅ आवश्यक:* मूल आधार + ग्राहक उपस्थिति (लाइव फोटो)\n*🔍 वेरिफिकेशन:* टेलीकॉम डिजिटल e-KYC\n*⏱️ समय:* 15–30 मिनट में चालू\n\n💡 *सुझाव:* बेस्ट FRC प्लान व *आधार मोबाइल लिंक* सुविधा भी उपलब्ध।',
  },
  sim_port: {
    category: 'telecom', titleHi: 'सिम पोर्ट (MNP — Airtel / Jio)', titleEn: 'SIM Port (MNP)',
    docsShort: 'मूल आधार, पुराना सिम, 1900 से UPC कोड', timeShort: '3 से 5 कार्यदिवस',
    body: '*🔄 सिम पोर्ट — नंबर बदले बिना कंपनी बदलें (MNP)*\n\n*✅ आवश्यक:* मूल आधार, पुराना सिम + UPC कोड (PORT <नंबर> → 1900 पर SMS)\n*⏱️ समय:* 3–5 कार्यदिवस\n\n💡 *सुझाव:* बेहतर नेटवर्क व सस्ते प्लान के लिए आज ही पोर्ट करवाएँ।',
  },
  recharge: {
    category: 'telecom', titleHi: 'एयरटेल, जियो व DTH रिचार्ज', titleEn: 'Mobile & DTH Recharge',
    docsShort: 'मोबाइल नंबर या DTH कस्टमर ID', timeShort: 'तुरंत 1 मिनट',
    body: '*💰 एयरटेल, जियो मोबाइल व DTH रिचार्ज*\n\n*✅ आवश्यक:* मोबाइल नंबर या DTH ID\n*⏱️ समय:* तुरंत 1 मिनट\n\n💡 *सुझाव:* बिजली, पानी व फास्टैग बिल भी एक ही काउंटर पर जमा करवाएँ।',
  },
  contact: {
    category: 'contact', titleHi: 'दुकान पता व लाइव लोकेशन', titleEn: 'Shop Address & Location',
    docsShort: 'दुकान विज़िट / लाइव मैप', timeShort: 'प्रतिदिन सुबह 9:00 से रात 8:00',
    body: `*📍 STAR E-MITRA & SK-Emitra*\n_CSC Center • Bank of Baroda BC • IIBF Exam Center_\n\n• *पता:* ${SHOP_ADDR_HI}\n• *Plus Code:* ${SHOP_PLUS}\n• *समय:* प्रतिदिन सुबह 9:00 से रात 8:00 बजे तक\n• *वेबसाइट:* ${WEBSITE}\n\n👇 _नीचे लाइव गूगल मैप पिन भेजा गया है, 1 टैप में सीधे दुकान तक पहुँचें!_`,
  },
};

function getServiceBodyWithRate(svcKey) {
  const svc = SERVICES[svcKey];
  if (!svc) return '';
  const r = customRates[svcKey];
  if (!r || (!r.price && !r.note)) return svc.body;
  const priceLine = r.price ? `\n*💰 शुल्क / रेट:* ${r.price}` : '';
  const noteLine = r.note ? ` _(${r.note})_` : '';
  return `${svc.body}${priceLine}${noteLine}`;
}

function buildVerifiedRatesContext() {
  const entries = Object.entries(customRates)
    .filter(([, v]) => v && (v.price || v.note))
    .map(([k, v]) => `- ${SERVICES[k]?.titleHi || k}: ${v.price || ''}${v.note ? ` (${v.note})` : ''}`);
  if (!entries.length) return '';
  return `\nVERIFIED SHOP RATES (ONLY quote these exact rates if asked; never invent other fees):\n${entries.join('\n')}\n`;
}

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
      '• 👵 पेंशन e-KYC, छात्रवृत्ति व योजनाओं की आखिरी तारीख\n\n' +
      '👇 नीचे *"📢 कम्युनिटी जुड़ें"* पर टैप करके बिल्कुल मुफ़्त जुड़ें!',
    ctaText: '📢 कम्युनिटी जुड़ें',
    url: COMMUNITY_URL,
  });
}

async function mainListMenu(to, customerName) {
  trackEvent(to, 'menu_open', 'Main Digital Menu');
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
      `🎤 आप लिखने के बजाय *बोलकर (Voice Note)* पूछ सकते हैं या किसी भर्ती कटिंग/फ़ॉर्म की *फ़ोटो* भेज सकते हैं!`,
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
  trackEvent(to, 'category_open', cat.titleHi);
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
    bodyText: `*${cat.titleHi}*\n\nनीचे दी गई सूची से अपनी सटीक सेवा चुनें — आपको *दस्तावेज़ चेकलिस्ट, वेरिफिकेशन प्रक्रिया और समय* तुरंत मिलेगा:`,
    footerText: BRAND_FOOTER,
    buttonLabel: '📋 सेवा चुनें',
    sections: [{ title: safeTruncate(cat.titleEn, 24), rows }],
  });
}

async function sendServiceCard(to, svcKey) {
  const svc = SERVICES[svcKey];
  if (!svc) return mainListMenu(to);
  trackServiceStat(svc.titleHi);
  trackEvent(to, 'service_view', svc.titleHi);
  const cat = svc.category;
  const bannerKey = BANNER_THEME[svcKey] ? svcKey : svc.bannerKey || CATEGORIES[cat]?.bannerKey || cat;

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
    bodyText: getServiceBodyWithRate(svcKey),
    footerText: BRAND_FOOTER,
    buttons: btns,
  });
  if (svcKey === 'contact') await sendLocation(to).catch(() => {});
}

async function sendApplicationStatus(to, queryText, customerName) {
  const tokenMatch = String(queryText || '').match(/\b(SE-\d+)\b/i);
  const myDigits = normalizePhone12(to);
  let matches = [];
  if (tokenMatch) {
    const tk = tokenMatch[1].toUpperCase();
    matches = appTracker.filter((a) => String(a.token || '').toUpperCase() === tk);
  } else {
    matches = appTracker.filter((a) => a.customerWa === myDigits);
  }

  if (!matches.length) {
    await sendButtons(to, {
      imageLink: bannerUrl('tracker'),
      headerText: '🎫 आवेदन स्टेटस ट्रैकर',
      bodyText:
        `🙏 नमस्ते ${customerName ? `*${customerName} जी*` : ''}!\n\n` +
        `इस मोबाइल नंबर (${formatPhoneDisplay(myDigits)}) पर अभी कोई सक्रिय टोकन दर्ज नहीं मिला।\n\n` +
        `• यदि आपके पास टोकन नंबर है तो सीधे लिखकर भेजें (जैसे: *SE-101*)\n` +
        `• नया काम करवाने के लिए नीचे विकल्प चुनें:`,
      footerText: BRAND_FOOTER,
      buttons: [
        { id: 'svc_menu', title: '📋 सभी सेवाएँ' },
        { id: 'book_slot', title: '🗓️ समय बुक करें' },
        { id: 'agent_tracker', title: '❓ ऑपरेटर से बात' },
      ],
    });
    return;
  }

  const iconFor = (st) =>
    st === 'Ready' ? '✅ तैयार है (दुकान से ले जाएँ!)' : st === 'Delivered' ? '🎉 डिलीवर हो चुका' : st === 'Received' ? '📥 प्राप्त हुआ' : '⏳ प्रक्रिया में है';

  const lines = matches.slice(0, 4).map(
    (a) =>
      `🎫 *${a.token}* — *${a.service}*\n` +
      `   📌 स्टेटस: *${iconFor(a.status)}*\n` +
      (a.feeDue ? `   💰 बकाया शुल्क: ${a.feeDue}\n` : '') +
      (a.note ? `   📝 नोट: ${a.note}\n` : '') +
      `   ⏰ अपडेट: ${a.updatedAt || a.createdAt}`
  );

  await sendButtons(to, {
    imageLink: bannerUrl('tracker'),
    headerText: '🎫 आपका लाइव आवेदन स्टेटस',
    bodyText:
      `🙏 नमस्ते ${customerName ? `*${customerName} जी*` : ''}! आपके आवेदन की ताज़ा स्थिति:\n\n` +
      `${lines.join('\n\n')}\n\n` +
      `${getShopStatusLine()}`,
    footerText: BRAND_FOOTER,
    buttons: [
      { id: 'svc_contact', title: '📍 दुकान लोकेशन' },
      { id: 'svc_menu', title: '📋 सभी सेवाएँ' },
      { id: 'agent_tracker', title: '❓ ऑपरेटर से बात' },
    ],
  });
}

async function sendAppointmentSlots(to, session, customerName) {
  const topic = session.lastTopicTitle || 'STAR E-MITRA सेवा';
  await sendButtons(to, {
    imageLink: bannerUrl('appointment'),
    headerText: '🗓️ दुकान विज़िट समय बुक करें',
    bodyText:
      `*🗓️ बिना इंतज़ार (Zero-Wait) स्लॉट बुकिंग*\n\n` +
      `📋 *सेवा:* ${topic}\n` +
      `${getShopStatusLine()}\n\n` +
      `कृपया दुकान पधारने के लिए अपना पसंदीदा समय चुनें — आपका काउंटर टोकन तुरंत रिज़र्व हो जाएगा:`,
    footerText: BRAND_FOOTER,
    buttons: [
      { id: 'slot_morning', title: '🌅 सुबह 9–12' },
      { id: 'slot_afternoon', title: '☀️ दोपहर 12–4' },
      { id: 'slot_evening', title: '🌆 शाम 4–8' },
    ],
  });
}

async function sendEscalation(to, session, customerName, source = 'Operator Help Request') {
  trackEvent(to, 'agent_click', session.lastTopicTitle || 'General');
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

  await sendCtaUrl(to, {
    imageLink: bannerUrl(cat),
    headerText: 'ऑपरेटर सहायता डेस्क',
    bodyText:
      `*👨‍💻 ऑपरेटर सहायता डेस्क — ${topicHi}*\n\n` +
      `यदि आपको और विस्तार से जानकारी चाहिए या काम तुरंत करवाना है, तो नीचे *"💬 सीधी बात करें"* दबाकर सीधे जुड़ें:\n\n` +
      `• *शेख फ़िरोज़ (Owner):* ${OWNER_NUM}\n` +
      `• *कलीम (Co-Operator):* ${OP2_NUM}\n\n` +
      `⏰ *उपलब्धता:* प्रतिदिन सुबह 9:00 से रात 8:00 बजे तक`,
    ctaText: '💬 सीधी बात करें',
    url: `https://wa.me/${OWNER_WA}?text=${prefill}`,
  }).catch(() => {});

  await sendTeamContactCards(to).catch(() => {});
}

/* =========================================================================
   LIVE GOOGLE NEWS RESEARCH + 2026 GEMINI MULTIMODAL ENGINE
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
  const url = `https://news.google.com/rss/search?q=${encodeURIComponent(query)}&hl=${encodeURIComponent(hl)}&gl=IN&ceid=IN:${lang.split('-')[0]}`;
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 3500);
  try {
    const res = await fetch(url, { signal: ctrl.signal, headers: { 'User-Agent': 'Mozilla/5.0' } });
    clearTimeout(t);
    if (!res.ok) return [];
    return parseRssTitles(await res.text(), 6);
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

  const enQ = isGeneralJobs ? `latest sarkari naukri online form India ${year}` : `${query} India ${year}`;
  const hiQ = isGeneralJobs ? `राजस्थान सरकारी भर्ती ऑनलाइन आवेदन ${year}` : `${query} ${year}`;

  const [en, hi] = await Promise.all([fetchNewsFor(enQ, 'en-IN', 'en-IN'), fetchNewsFor(hiQ, 'hi', 'hi')]);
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

const GEMINI_TEXT_MODELS = [
  'gemini-3.8-flash',
  'gemini-3.6-flash',
  'gemini-3.5-flash-lite',
  'gemini-3.1-flash-lite',
  'gemini-2.5-flash',
  'gemma-4-31b-it',
];

const GEMINI_MULTIMODAL_MODELS = [
  'gemini-3.8-flash',
  'gemini-3.6-flash',
  'gemini-3.5-flash-lite',
  'gemini-3.1-flash-lite',
  'gemini-2.5-flash',
];

function buildSystemPrompt() {
  return (
    'You are the Senior Digital Research Advisor of STAR E-MITRA & SK-Emitra (Authorized CSC Center, Bank of Baroda BC & IIBF Exam Center), Kishangarh (Ajmer, Rajasthan).\n' +
    'Give confident, polite, well-researched answers in NATURAL HINDI (using common English terms like Admit Card, Result, Last Date, ITR, PF, SSO OTR, e-KYC).\n' +
    buildVerifiedRatesContext() +
    'STRICT RULES:\n' +
    '1. Answer the customer question COMPLETELY and ACCURATELY first using the provided live headlines and verified shop knowledge.\n' +
    '2. NEVER write any personal phone number (7849940660 / 8890184215) in your reply.\n' +
    '3. NEVER say "मैं एक AI हूँ" or "मैं अंदाजे से नहीं बताऊंगा". If an official board date has not been released yet, state confidently: "विभाग/बोर्ड द्वारा अभी आधिकारिक तिथि घोषित नहीं की गई है; पिछले सत्र के अनुसार संभावित समय ... है और नोटिफिकेशन जारी होते ही पोर्टल पर अपडेट उपलब्ध होगा।"\n' +
    '4. WhatsApp formatting ONLY: *Bold* and "• " bullets. Keep "reply" under 800 characters.\n' +
    '5. End with ONE helpful line starting with "💡 *सुझाव:* ...".\n' +
    '6. Set "isContentGap": true ONLY if the user asked something outside our known shop info or where live info was missing.\n' +
    '7. Return ONLY valid raw JSON:\n' +
    '{"category":"welcome|aadhaar|cards_print|certificates|marriage|birth|caste|business_tax|jobs_exams|travel_rto|banking|pension_schemes|telecom|contact","topicTitle":"Short Hindi Title","topicEn":"Short English Topic","isContentGap":false,"reply":"Complete Hindi WhatsApp reply"}'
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
        generationConfig: { temperature: 0.35, maxOutputTokens: 950, responseMimeType: 'application/json' },
      };

  try {
    const res = await fetch(url, {
      method: 'POST',
      signal: ctrl.signal,
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': GEMINI_API_KEY },
      body: JSON.stringify(payload),
    });
    clearTimeout(t);
    const json = await res.json().catch(() => ({}));
    if (!res.ok) return { ok: false, status: res.status };
    const text = json?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') || '';
    if (!text.trim()) return { ok: false, error: 'empty' };
    return { ok: true, text, model };
  } catch (e) {
    clearTimeout(t);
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
  try { return JSON.parse(candidate); }
  catch {
    try { return JSON.parse(candidate.replace(/,\s*}/g, '}').replace(/,\s*]/g, ']')); }
    catch { return null; }
  }
}

function validCategory(c, fallbackText = '') {
  const k = String(c || '').toLowerCase().trim();
  if (BANNER_KEYS.includes(k)) return k;
  const m = matchService(fallbackText);
  return m?.svc?.bannerKey || m?.category || 'welcome';
}

async function aiResearch(userText, session, liveNews) {
  const historyStr = (session.turns || []).slice(-6).map((t) => `${t.role === 'user' ? 'ग्राहक' : 'सहायक'}: ${t.text}`).join('\n');
  const newsStr = liveNews?.length
    ? liveNews.map((n, i) => `${i + 1}. ${n.title}${n.date ? ` (${n.date})` : ''}`).join('\n')
    : '(कोई विशेष हेडलाइन नहीं मिली)';

  const userPrompt =
    `आज: ${nowIST()} [ISO ${todayISOIST()}]\nपिछला विषय: ${session.lastTopicTitle || 'सामान्य'}\n\n` +
    `पिछली बातचीत:\n${historyStr || '(नई)'}\n\nताज़ा Google News हेडलाइन्स:\n${newsStr}\n\n` +
    `ग्राहक का सवाल: "${userText}"\n\nकेवल STRICT JSON उत्तर दें।`;

  const sys = buildSystemPrompt();
  for (const model of GEMINI_TEXT_MODELS) {
    const r = await callGeminiParts(model, sys, [{ text: userPrompt }], 12000);
    if (r.ok) {
      const parsed = extractJson(r.text);
      if (parsed && parsed.reply) {
        return {
          ok: true,
          model: r.model,
          isContentGap: Boolean(parsed.isContentGap),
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

/* --- UPGRADED VOICE NOTE AI (MARWARI / RAJASTHANI DIALECT + VOICE-TO-LEAD) --- */
async function analyzeVoiceAudio(audioData, session) {
  const sys =
    'You are the Senior Voice Assistant of STAR E-MITRA & SK-Emitra, Kishangarh (Ajmer, Rajasthan).\n' +
    'Listen carefully to the customer audio — it may be in Hindi, Hinglish, or Rajasthani/Marwari/Ajmeri dialect (e.g. "म्हारे छोरा रो आधार बणवाणो है", "जमाबंदी नकल काढ़णी है", "पेंसन रो सत्यापन कद होसी", "कागज़ कांई लागसी").\n' +
    buildVerifiedRatesContext() +
    '1. Accurately transcribe the customer question in clear Hindi ("transcript", max 120 chars).\n' +
    '2. Detect "dialect": "Hindi" | "Hinglish" | "Marwari-Rajasthani".\n' +
    '3. Set "wantsApplyOrCall": true if the speaker asks to fill a form, book an appointment, or requests a callback.\n' +
    '4. Set "needsLiveNews": true if asking about live exam dates, results, admit cards, or open vacancies, with a short "searchQuery".\n' +
    '5. Write a warm, confident Hindi WhatsApp reply ("reply", under 750 chars, *Bold* & "• " bullets, NO personal phone numbers, end with "💡 *सुझाव:* ...").\n' +
    '6. Return ONLY valid raw JSON:\n' +
    '{"transcript":"...","dialect":"Hindi|Hinglish|Marwari-Rajasthani","wantsApplyOrCall":false,"needsLiveNews":false,"searchQuery":"","category":"welcome|aadhaar|cards_print|certificates|marriage|birth|caste|business_tax|jobs_exams|travel_rto|banking|pension_schemes|telecom|contact","topicTitle":"Short Hindi Title","topicEn":"Short English Topic","reply":"Complete Hindi reply"}';

  const parts = [
    { inlineData: { mimeType: audioData.mimeType || 'audio/ogg', data: audioData.base64 } },
    { text: `आज की तारीख: ${nowIST()}। पिछला विषय: ${session.lastTopicTitle || 'सामान्य'}। STRICT JSON उत्तर दें।` },
  ];

  for (const model of GEMINI_MULTIMODAL_MODELS) {
    const r = await callGeminiParts(model, sys, parts, 18000);
    if (r.ok) {
      const parsed = extractJson(r.text);
      if (parsed && parsed.reply) {
        return {
          ok: true,
          model: r.model,
          transcript: String(parsed.transcript || '').slice(0, 120),
          dialect: String(parsed.dialect || 'Hindi').slice(0, 24),
          wantsApplyOrCall: Boolean(parsed.wantsApplyOrCall),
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

async function analyzeImageVision(imageData, caption, session) {
  const sys =
    'You are the Smart Document & Notification Vision Reader of STAR E-MITRA & SK-Emitra, Kishangarh, Rajasthan.\n' +
    '• CASE A (Job newspaper cutting / Official Notice / Admit Card / Result / Form Error Screenshot): Read thoroughly and explain clearly in Hindi — what it is, dates, required docs, or exact error fix.\n' +
    '• CASE B (Personal ID/Doc like Aadhaar, PAN, Jan Aadhaar, Marksheet, Wedding card, Ration card, Passbook): Confirm receipt warmly, NEVER repeat sensitive full ID digits, inform that our team has been notified.\n' +
    'NEVER include personal phone numbers. WhatsApp formatting only (*Bold*, "• "), under 780 chars, end with "💡 *सुझाव:* ...".\n' +
    'Return ONLY valid raw JSON:\n' +
    '{"isPersonalDoc":false,"category":"welcome|aadhaar|cards_print|certificates|marriage|birth|caste|business_tax|jobs_exams|travel_rto|banking|pension_schemes|telecom|contact","topicTitle":"Short Hindi Title","topicEn":"Short English Topic","summaryForAdmin":"1-line Hindi summary (no full ID digits)","reply":"Complete Hindi reply"}';

  const parts = [
    { inlineData: { mimeType: imageData.mimeType || 'image/jpeg', data: imageData.base64 } },
    { text: `आज: ${nowIST()}। कैप्शन: "${caption || '(कोई नहीं)'}"। STRICT JSON दें।` },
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
    ? `*📰 ताज़ा लाइव अपडेट — ${query.slice(0, 45)}*\n\n${bullets}\n\n💡 *सुझाव:* ऑनलाइन फॉर्म या अधिक जानकारी के लिए नीचे विकल्प चुनें।`
    : `*⭐ STAR E-MITRA स्मार्ट डेस्क*\n\nआपके सवाल *"${query.slice(0, 60)}"* की सटीक जानकारी के लिए नीचे *"❓ और मदद / एजेंट"* चुनें या सेवा का नाम लिखें।`;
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
const GREETING_RE = /^(hi+|hlo|hello+|hey+|namaste|namaskar|नमस्ते|नमस्कार|salaam|salam|हाय|हैलो|हेलो|jai\s*shri|ram\s*ram|राम\s*राम|good\s*(morning|evening|afternoon)|start)$/i;
const THANKS_RE = /^(ok|okay|thanks|thank\s*you|thx|dhanyav?aad|dhanyavad|dhanyawad|धन्यवाद|शुक्रिया|shukriya|samajh\s*(aa|a)\s*(gaya|gya)|समझ\s*आ\s*गया|ok\s*thanks|theek\s*hai|thik\s*hai|बढ़िया)$/i;
const ESCALATE_RE = /(operator|agent|baat\s*karni|number\s*do|number\s*de|call\s*kar|phone\s*number|mobile\s*number|helpline|बात\s*करनी|नंबर\s*दो|एजेंट|ऑपरेटर|संतुष्ट\s*नहीं|human|insaan|firoz|फिरोज़|फिरोज|kaleem|कलीम)/i;
const LOCATION_RE = /(address|pata|location|timing|samay|दुकान|पता|लोकेशन|समय|कहाँ|कहां|kahan|kaha|map|मैप|open\s*time)/i;
const MENU_RE = /^(menu|services|list|options|help|मेनू|सेवा|सेवाएं|मदद)$/i;
const COMMUNITY_RE = /(community|group\s*link|whatsapp\s*group|job\s*group|कम्युनिटी|ग्रुप\s*लिंक|जॉब\s*ग्रुप|चैनल\s*लिंक)/i;
const STATUS_CHECK_RE = /(\bSE-\d+\b|^(status|track|token|स्टेटस|टोकन)$|(mera\s*kaam|bana\s*kya|ready\s*hua|status\s*check|मेरा\s*काम|बना\s*क्या|तैयार\s*हुआ|डॉक्यूमेंट\s*स्टेटस))/i;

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
  if (STATUS_CHECK_RE.test(t) && t.length <= 75) return { type: 'status' };
  if (COMMUNITY_RE.test(lower) && t.length <= 70) return { type: 'community' };
  if (ESCALATE_RE.test(lower) && t.length <= 80) return { type: 'escalate' };
  if (LOCATION_RE.test(lower) && t.length <= 70) return { type: 'location' };

  const match = matchService(t);
  const isDynamic =
    /(kab|date|last\s*date|result|rijalt|admit|एडमिट|रिजल्ट|syllabus|सिलेबस|kaun|kon|कौन|start\s*hai|aane\s*wale|upcoming|latest|new\s*vacancy|neet|jee|reet|cet|ssc|rpsc|rssb|railway|patwari|bstc|ptet|vdo|ldc|ras|kaise|late|purana|reject|status|problem|error|mis\s*match|तिथि|कब|कैसे)/i.test(lower);

  if (match && !isDynamic && t.length <= 75) return { type: 'service', match };
  return { type: 'ai' };
}

/* =========================================================================
   VOICE, IMAGE & NATIVE WHATSAPP FLOW SUBMISSION HANDLERS
   ========================================================================= */
async function handleFlowSubmission(from, nfmReply, session, customerName) {
  ensureTodayStats();
  dailyStats.flowCount += 1;
  trackEvent(from, 'flow_submit', 'WhatsApp Native Form');

  let form = {};
  try {
    form = JSON.parse(nfmReply?.response_json || '{}');
  } catch {}

  const serviceName = form.service_type || session.lastTopicTitle || 'ऑनलाइन सेवा आवेदन';
  const applicantName = form.full_name || customerName || 'आवेदक';
  const fatherName = form.father_husband_name || '—';
  const dobOrDate = form.dob_or_date || '—';
  const address = form.address || '—';
  const altMobile = form.mobile || formatPhoneDisplay(from);
  const remarks = form.remarks || '';

  const structuredSummary = `आवेदक: ${applicantName} | पिता/पति: ${fatherName} | तिथि: ${dobOrDate} | पता: ${address}${remarks ? ` | नोट: ${remarks}` : ''}`;

  await notifyAdminsAndSaveLead({
    customerWa: from,
    customerName: applicantName,
    serviceTitle: serviceName,
    source: 'WhatsApp Flow Form (📝)',
    note: structuredSummary,
    formJson: form,
    forceBypassCooldown: true,
  });

  await upsertConversation(from, {
    customer_name: applicantName,
    last_message: `[📝 Flow फॉर्म सबमिट] ${serviceName}`,
    last_topic: serviceName,
    unread_count: (conversationsMap.get(from)?.unread_count || 0) + 1,
  });

  await sendButtons(from, {
    imageLink: bannerUrl(session.lastCategory || 'welcome'),
    headerText: '✅ आवेदन विवरण प्राप्त हुआ',
    bodyText:
      `*🎉 धन्यवाद ${applicantName} जी!*\n` +
      `आपका *${serviceName}* का आवेदन विवरण हमारे सिस्टम में सुरक्षित दर्ज हो गया है:\n\n` +
      `• *आवेदक:* ${applicantName}\n` +
      `• *पिता / पति:* ${fatherName}\n` +
      `• *तिथि / DOB:* ${dobOrDate}\n` +
      `• *पता:* ${address}\n` +
      `• *मोबाइल:* ${altMobile}\n\n` +
      `📌 *अगला कदम:* अपने मूल दस्तावेज़ों की साफ़ फ़ोटो यहीं भेजें या दुकान पधारें — हमारे ऑपरेटर शीघ्र संपर्क करेंगे!`,
    footerText: BRAND_FOOTER,
    buttons: [
      { id: 'svc_contact', title: '📍 दुकान लोकेशन' },
      { id: 'join_community', title: '📢 जॉब कम्युनिटी' },
      { id: 'svc_menu', title: '📋 सभी सेवाएँ' },
    ],
  });
}

async function handleVoiceNote(from, msg, session, customerName) {
  ensureTodayStats();
  dailyStats.voiceCount += 1;
  trackServiceStat('🎤 वॉइस AI सवाल');
  trackEvent(from, 'voice_note', 'Customer Voice Audio');

  const media = await downloadWhatsAppMedia(msg.audio?.id, msg.audio?.mime_type || 'audio/ogg');
  if (!media || media.tooLarge) {
    await sendButtons(from, {
      imageLink: bannerUrl('welcome'),
      headerText: '🎤 वॉइस मैसेज प्राप्त हुआ',
      bodyText: `नमस्ते ${customerName ? `*${customerName} जी*` : ''}! कृपया 15–30 सेकंड का छोटा वॉइस मैसेज भेजें या नीचे से अपनी सेवा चुनें:`,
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
      bodyText: `नमस्ते ${customerName ? `*${customerName} जी*` : ''}! आपका ऑडियो प्राप्त हुआ, कृपया स्पष्ट आवाज़ में दोबारा बोलें या *"📋 सभी सेवाएँ"* चुनें:`,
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
  if (voiceAi.needsLiveNews && (voiceAi.searchQuery || voiceAi.transcript)) {
    const q = voiceAi.searchQuery || voiceAi.transcript;
    const news = await researchLive(q).catch(() => []);
    if (news.length) {
      const enriched = await aiResearch(voiceAi.transcript || q, session, news);
      if (enriched.ok) finalResult = { ...voiceAi, ...enriched };
    }
  }

  const cat = BANNER_THEME[finalResult.category] ? finalResult.category : 'welcome';
  session.lastCategory = cat;
  session.lastServiceKey = null;
  session.lastTopicTitle = finalResult.topicTitle;
  session.lastTopicEn = finalResult.topicEn;
  session.updatedAt = Date.now();
  pushTurn(from, `[🎤 ${voiceAi.dialect}] ${voiceAi.transcript || finalResult.topicTitle}`, finalResult.reply);

  recordMessage({
    waId: from,
    waMsgId: msg.id,
    direction: 'in',
    sender: 'customer',
    msgType: 'audio',
    body: `🎤 [${voiceAi.dialect}] ${voiceAi.transcript || '(Audio Message)'}`,
    status: 'received',
  }).catch(() => {});

  upsertConversation(from, {
    customer_name: customerName || formatPhoneDisplay(from),
    last_message: `🎤 ${voiceAi.transcript || finalResult.topicTitle}`,
    last_category: cat,
    last_topic: finalResult.topicTitle,
  }).catch(() => {});

  if (voiceAi.wantsApplyOrCall) {
    notifyAdminsAndSaveLead({
      customerWa: from,
      customerName,
      serviceTitle: finalResult.topicTitle,
      source: `Voice-to-Lead (🎤 ${voiceAi.dialect})`,
      note: voiceAi.transcript,
    }).catch(() => {});
  }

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
  trackEvent(from, 'image_vision', 'Customer Photo Upload');

  const caption = String(msg.image?.caption || '').trim();
  const media = await downloadWhatsAppMedia(msg.image?.id, msg.image?.mime_type || 'image/jpeg');

  if (!media || media.tooLarge) {
    notifyAdminsAndSaveLead({
      customerWa: from, customerName,
      serviceTitle: session.lastTopicTitle || 'फ़ोटो अपलोड',
      source: 'Image Upload', note: caption || 'ग्राहक ने फ़ोटो भेजी है',
    }).catch(() => {});
    await sendButtons(from, {
      imageLink: bannerUrl(session.lastCategory || 'welcome'),
      headerText: 'फ़ोटो प्राप्त हुई ✅',
      bodyText: `धन्यवाद ${customerName ? `*${customerName} जी*` : ''}! आपकी फ़ोटो सुरक्षित प्राप्त हो गई है। कृपया लिखकर बताएँ कि कौन-सी सेवा करवानी है:`,
      footerText: BRAND_FOOTER,
      buttons: satisfactionButtons(session.lastCategory || 'welcome', session.lastServiceKey || 'topic'),
    });
    return;
  }

  const vision = await analyzeImageVision(media, caption, session);
  if (!vision.ok) {
    notifyAdminsAndSaveLead({
      customerWa: from, customerName,
      serviceTitle: session.lastTopicTitle || 'फ़ोटो / दस्तावेज़',
      source: 'Image Upload', note: caption || 'ग्राहक ने फ़ोटो भेजी है',
    }).catch(() => {});
    await sendButtons(from, {
      imageLink: bannerUrl(session.lastCategory || 'welcome'),
      headerText: 'फ़ोटो प्राप्त हुई ✅',
      bodyText: `धन्यवाद ${customerName ? `*${customerName} जी*` : ''}! आपकी फ़ोटो प्राप्त हो गई है और हमारी टीम को अलर्ट भेज दिया गया है।`,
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

  recordMessage({
    waId: from,
    waMsgId: msg.id,
    direction: 'in',
    sender: 'customer',
    msgType: 'image',
    body: `👁️ [Photo] ${caption ? `${caption} — ` : ''}${vision.summaryForAdmin}`,
    status: 'received',
  }).catch(() => {});

  notifyAdminsAndSaveLead({
    customerWa: from, customerName,
    serviceTitle: vision.topicTitle,
    source: vision.isPersonalDoc ? 'Document Photo (📄)' : 'Notice/Job Cutting (👁️)',
    note: vision.summaryForAdmin,
  }).catch(() => {});

  await sendButtons(from, {
    imageLink: bannerUrl(cat),
    headerText: vision.topicTitle,
    bodyText: `👁️ *${vision.topicTitle}*\n━━━━━━━━━━━━━━━━━━\n${vision.reply}`,
    footerText: BRAND_FOOTER,
    buttons: satisfactionButtons(cat, 'topic'),
  });
}

/* =========================================================================
   MAIN MESSAGE HANDLER (WITH HUMAN TAKEOVER / BOT PAUSE CHECK)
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
    if (msg.type === 'text') {
      const handledByAdmin = await handleAdminCommand(from, msg.text?.body || '');
      if (handledByAdmin) return;
    }

    trackMessageStat(from);

    const existingConvo = getOrCreateLocalConvo(from, customerName);
    const previewBody =
      msg.type === 'text'
        ? msg.text?.body || ''
        : msg.type === 'interactive'
        ? msg.interactive?.button_reply?.title ||
          msg.interactive?.list_reply?.title ||
          (msg.interactive?.type === 'nfm_reply' ? '[📝 Flow Form Submitted]' : '[Interactive]')
        : `[${msg.type}]`;

    if (msg.type !== 'audio' && msg.type !== 'image') {
      recordMessage({
        waId: from,
        waMsgId: msgId,
        direction: 'in',
        sender: 'customer',
        msgType: msg.type,
        body: previewBody,
        status: 'received',
      }).catch(() => {});
    }

    upsertConversation(from, {
      customer_name: customerName || existingConvo.customer_name,
      last_message: previewBody.slice(0, 140),
      unread_count: (existingConvo.unread_count || 0) + 1,
    }).catch(() => {});

    if (existingConvo.bot_paused && msg.type !== 'interactive') {
      log(`Bot paused for ${from} — message logged in Live Inbox only.`);
      return;
    }

    if (msg.type === 'interactive') {
      const it = msg.interactive || {};
      if (it.type === 'nfm_reply') {
        await handleFlowSubmission(from, it.nfm_reply, session, customerName);
        return;
      }
      const id = it.button_reply?.id || it.list_reply?.id || '';
      const label = it.button_reply?.title || it.list_reply?.title || '';
      if (id) {
        await handleInteractive(from, id, label, session, customerName);
        return;
      }
    }

    if (msg.type === 'audio') {
      await handleVoiceNote(from, msg, session, customerName);
      return;
    }

    if (msg.type === 'image') {
      await handleImageMessage(from, msg, session, customerName);
      return;
    }

    if (msg.type !== 'text') {
      const cat = session.lastCategory || 'welcome';
      notifyAdminsAndSaveLead({
        customerWa: from, customerName,
        serviceTitle: session.lastTopicTitle || 'फ़ाइल / दस्तावेज़ अपलोड',
        source: `File Upload (${msg.type})`,
        note: msg.document?.filename || `ग्राहक ने ${msg.type} फ़ाइल भेजी है`,
      }).catch(() => {});
      await sendButtons(from, {
        imageLink: bannerUrl(cat),
        headerText: 'फ़ाइल / दस्तावेज़ प्राप्त ✅',
        bodyText: `धन्यवाद ${customerName ? `*${customerName} जी*` : ''}! आपकी फ़ाइल सुरक्षित प्राप्त हो गई है और हमारी टीम को तुरंत सूचना भेज दी गई है। कृपया अपना नाम व सेवा लिखें।`,
        footerText: BRAND_FOOTER,
        buttons: satisfactionButtons(cat, session.lastServiceKey || 'topic'),
      });
      return;
    }

    await handleUserText(from, msg.text?.body || '', session, customerName);
  } catch (e) {
    log('handleIncoming error:', e.message);
    await sendText(from, 'क्षमा करें, थोड़ी तकनीकी रुकावट आई है। कृपया अपना संदेश दोबारा भेजें।\n\n' + BRAND_FOOTER).catch(() => {});
  }
}

async function handleInteractive(from, id, label, session, customerName) {
  const legacyMap = {
    menu: 'svc_menu', jobs: 'svc_govt_jobs', birth: 'svc_birth', marriage: 'svc_marriage',
    caste: 'svc_caste', income: 'svc_income', income_domicile: 'svc_income', cards: 'svc_pan_card',
    passport: 'svc_passport', passport_dl: 'svc_passport', schemes: 'svc_pension',
    banking: 'svc_bob_account', csc: 'svc_rscit', contact: 'svc_contact',
    ready_to_apply: `apply_${session.lastServiceKey || 'topic'}`,
    satisfied_ok: `done_${session.lastCategory || 'welcome'}`,
    need_human_help: `agent_${session.lastCategory || 'welcome'}`,
  };
  const nid = legacyMap[id] || id;

  if (nid === 'svc_menu') return mainListMenu(from, customerName);
  if (nid === 'loc_shop') return sendLocation(from);
  if (nid === 'join_community') return sendCommunityInvite(from);
  if (nid === 'check_status') return sendApplicationStatus(from, '', customerName);
  if (nid === 'book_slot') return sendAppointmentSlots(from, session, customerName);

  if (nid.startsWith('slot_')) {
    const slotMap = {
      slot_morning: '🌅 सुबह 9:00 – 12:00',
      slot_afternoon: '☀️ दोपहर 12:00 – 4:00',
      slot_evening: '🌆 शाम 4:00 – 8:00',
    };
    const slotLabel = slotMap[nid] || 'दुकान विज़िट स्लॉट';
    const topic = session.lastTopicTitle || 'STAR E-MITRA सेवा';
    notifyAdminsAndSaveLead({
      customerWa: from,
      customerName,
      serviceTitle: `${topic} (${slotLabel})`,
      source: 'Appointment Slot (🗓️)',
      note: `ग्राहक ने काउंटर विज़िट समय बुक किया: ${slotLabel}`,
      forceBypassCooldown: true,
    }).catch(() => {});

    return sendButtons(from, {
      imageLink: bannerUrl('appointment'),
      headerText: '✅ विज़िट स्लॉट बुक हो गया',
      bodyText:
        `*🎉 आपका प्रायोरिटी स्लॉट कन्फर्म हो गया!*\n\n` +
        `• *सेवा:* ${topic}\n` +
        `• *चुना गया समय:* ${slotLabel}\n` +
        `• *पता:* ${SHOP_ADDR_HI}\n\n` +
        `💡 कृपया अपने मूल दस्तावेज़ साथ लाएँ ताकि आपका काम तुरंत हो सके!`,
      footerText: BRAND_FOOTER,
      buttons: [
        { id: 'svc_contact', title: '📍 दुकान लोकेशन' },
        { id: 'svc_menu', title: '📋 सभी सेवाएँ' },
        { id: 'join_community', title: '📢 जॉब कम्युनिटी' },
      ],
    });
  }

  if (nid.startsWith('cat_')) return categoryMenu(from, nid.replace('cat_', ''));

  if (nid.startsWith('svc_')) {
    const svcKey = nid.replace('svc_', '');
    const svc = SERVICES[svcKey];
    if (!svc) return mainListMenu(from, customerName);
    session.lastCategory = BANNER_THEME[svcKey] ? svcKey : svc.bannerKey || CATEGORIES[svc.category]?.bannerKey || svc.category;
    session.lastServiceKey = svcKey;
    session.lastTopicTitle = svc.titleHi;
    session.lastTopicEn = svc.titleEn;
    session.updatedAt = Date.now();
    upsertConversation(from, { last_category: session.lastCategory, last_topic: svc.titleHi }).catch(() => {});
    pushTurn(from, `[चयन] ${svc.titleHi}`, `[कार्ड] ${svc.titleEn}`);
    return sendServiceCard(from, svcKey);
  }

  if (nid.startsWith('apply_')) {
    const svcKey = nid.replace('apply_', '');
    const svc = svcKey !== 'topic' ? SERVICES[svcKey] : null;
    const topic = svc?.titleHi || session.lastTopicTitle || 'ऑनलाइन सेवा आवेदन';
    const cat = svc?.bannerKey || (svc ? CATEGORIES[svc.category]?.bannerKey : null) || session.lastCategory || 'welcome';
    session.lastCategory = BANNER_THEME[cat] ? cat : 'welcome';
    if (svc) {
      session.lastServiceKey = svcKey;
      session.lastTopicTitle = svc.titleHi;
      session.lastTopicEn = svc.titleEn;
    }
    session.updatedAt = Date.now();
    trackEvent(from, 'apply_click', topic);

    if (WA_FLOW_ID) {
      const flowRes = await sendWhatsAppFlow(from, {
        headerText: `📝 ऑनलाइन फॉर्म — ${topic}`,
        bodyText:
          `आप घर बैठे *${topic}* के लिए अपना विवरण सीधे WhatsApp के अंदर भर सकते हैं!\n\n` +
          `👇 नीचे *"📝 फॉर्म भरें"* दबाएं — 30 सेकंड में आपका डेटा सीधे हमारे काउंटर पर पहुँच जाएगा।`,
        ctaText: '📝 फॉर्म भरें',
        flowToken: `se_${from}_${Date.now()}`,
      });
      if (flowRes.ok) return;
    }

    notifyAdminsAndSaveLead({
      customerWa: from, customerName,
      serviceTitle: topic,
      source: 'Form Apply Button (📝)',
      note: session.lastUserText || 'ग्राहक फॉर्म भरवाना चाहता है',
    }).catch(() => {});

    await sendButtons(from, {
      imageLink: bannerUrl(session.lastCategory),
      headerText: 'आवेदन प्रक्रिया गाइड',
      bodyText:
        `*📝 आवेदन प्रक्रिया — ${topic}*\n\n` +
        `1️⃣ *दस्तावेज़ तैयार रखें:* ऊपर दी गई चेकलिस्ट के अनुसार मूल दस्तावेज़ साथ रखें।\n` +
        `2️⃣ *दुकान पधारें या यहीं भेजें:* दस्तावेज़ की साफ़ फ़ोटो यहीं भेज सकते हैं।\n` +
        `3️⃣ *पक्की रसीद व लाइव ट्रैकिंग:* फॉर्म भरते ही टोकन नंबर मिलेगा जिससे आप घर बैठे *Status* देख सकेंगे!\n\n` +
        `${getShopStatusLine()}\n📍 *पता:* ${SHOP_ADDR_HI}`,
      footerText: BRAND_FOOTER,
      buttons: [
        { id: 'book_slot', title: '🗓️ समय बुक करें' },
        { id: `agent_${session.lastCategory}`, title: '❓ ऑपरेटर से बात' },
        { id: 'svc_contact', title: '📍 दुकान लोकेशन' },
      ],
    });
    return;
  }

  if (nid.startsWith('done_')) {
    const thanksLine = customerName ? `🙏 धन्यवाद *${customerName} जी!*` : '🙏 *धन्यवाद!*';
    if (shopSettings.reviewUrl) {
      await sendCtaUrl(from, {
        imageLink: bannerUrl('welcome'),
        headerText: 'धन्यवाद! ⭐ आपका फीडबैक',
        bodyText:
          `${thanksLine} आपकी संतुष्टि ही हमारी सबसे बड़ी पूंजी है।\n\n` +
          `यदि हमारी सेवा पसंद आई हो, तो कृपया नीचे *"⭐ 5-स्टार रिव्यू"* पर 1 टैप करके Google पर हमारा हौसला बढ़ाएँ!`,
        ctaText: '⭐ 5-स्टार रिव्यू',
        url: shopSettings.reviewUrl,
      });
      return;
    }
    return sendButtons(from, {
      imageLink: bannerUrl('welcome'),
      headerText: 'धन्यवाद! 🙏',
      bodyText: `${thanksLine} आपकी संतुष्टि ही हमारी प्राथमिकता है।\n\n📢 रोज़ाना *नई सरकारी भर्ती, रिज़ल्ट व योजना अलर्ट* पाने के लिए हमारी *WhatsApp Community* से ज़रूर जुड़ें!`,
      footerText: BRAND_FOOTER,
      buttons: [
        { id: 'join_community', title: '📢 जॉब कम्युनिटी' },
        { id: 'check_status', title: '🎫 मेरा स्टेटस' },
        { id: 'svc_menu', title: '📋 सभी सेवाएँ' },
      ],
    });
  }

  if (nid.startsWith('agent_')) {
    const cat = nid.replace('agent_', '') || session.lastCategory || 'welcome';
    session.lastCategory = BANNER_THEME[cat] ? cat : 'welcome';
    return sendEscalation(from, session, customerName, 'Agent Help Button (❓)');
  }

  return mainListMenu(from, customerName);
}

async function handleUserText(from, text, session, customerName) {
  const cleanText = String(text || '').trim();
  if (!cleanText) return;

  session.lastUserText = cleanText.slice(0, 220);
  const intent = classifyIntent(cleanText);
  const greetLine = customerName ? `🙏 नमस्ते *${customerName} जी!*` : '🙏 *नमस्ते!*';

  if (intent.type === 'greeting') {
    trackEvent(from, 'greeting', 'Welcome');
    session.lastCategory = 'welcome';
    session.lastServiceKey = null;
    session.lastTopicTitle = 'स्वागत';
    session.lastTopicEn = 'Welcome';
    const noticeBlock = activeNotice ? `\n\n📢 *ताज़ा सूचना:* ${activeNotice}` : '';

    await sendButtons(from, {
      imageLink: bannerUrl('welcome'),
      headerText: 'STAR E-MITRA में स्वागत है',
      bodyText:
        `${greetLine}\n\n` +
        `*STAR E-MITRA & SK-Emitra (किशनगढ़)* में आपका हार्दिक स्वागत है।\n` +
        `_CSC Center • Bank of Baroda BC • IIBF Exam Center_\n\n` +
        `${getShopStatusLine()}\n` +
        `यहाँ *38+ सरकारी व बैंकिंग सेवाएँ* उपलब्ध हैं — *लिखकर*, *🎤 बोलकर*, *👁️ फ़ोटो भेजकर* या *"Status"* लिखकर टोकन चेक करें!` +
        `${noticeBlock}\n\n👇 नीचे विकल्प चुनें:`,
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
  if (intent.type === 'status') return sendApplicationStatus(from, cleanText, customerName);
  if (intent.type === 'community') return sendCommunityInvite(from);
  if (intent.type === 'thanks') return handleInteractive(from, `done_${session.lastCategory}`, 'धन्यवाद', session, customerName);
  if (intent.type === 'escalate') return sendEscalation(from, session, customerName, 'Direct Operator Text Request');
  if (intent.type === 'location') {
    session.lastCategory = 'contact';
    session.lastServiceKey = 'contact';
    session.lastTopicTitle = 'दुकान लोकेशन व समय';
    return sendServiceCard(from, 'contact');
  }

  if (intent.type === 'service' && intent.match) {
    const svc = intent.match.svc;
    const key = intent.match.key;
    session.lastCategory = BANNER_THEME[key] ? key : svc.bannerKey || CATEGORIES[svc.category]?.bannerKey || svc.category;
    session.lastServiceKey = key;
    session.lastTopicTitle = svc.titleHi;
    session.lastTopicEn = svc.titleEn;
    upsertConversation(from, { last_category: session.lastCategory, last_topic: svc.titleHi }).catch(() => {});
    pushTurn(from, cleanText, `[सेवा] ${svc.titleHi}`);
    return sendServiceCard(from, key);
  }

  trackEvent(from, 'ai_query', cleanText.slice(0, 80));
  let news = [];
  try { news = await researchLive(cleanText); } catch {}

  const ai = await aiResearch(cleanText, session, news);
  const result = ai.ok ? ai : fallbackFromNews(cleanText, news, session);

  if (!ai.ok || ai.isContentGap) {
    trackEvent(from, 'content_gap', cleanText);
  }

  trackServiceStat(result.topicTitle);
  session.lastCategory = BANNER_THEME[result.category] ? result.category : 'welcome';
  session.lastServiceKey = null;
  session.lastTopicTitle = result.topicTitle;
  session.lastTopicEn = result.topicEn;
  upsertConversation(from, { last_category: session.lastCategory, last_topic: result.topicTitle }).catch(() => {});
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
   MULTI-AGENT DASHBOARD API & CLEAN UI (/dashboard)
   ========================================================================= */
function resolveAgentByPin(pin) {
  const p = String(pin || '').trim();
  if (p && p === FIROZ_PIN) return { name: 'Shekh Firoz', role: 'Owner' };
  if (p && p === KALEEM_PIN) return { name: 'Kaleem', role: 'Co-Operator' };
  return null;
}

function requireAgentAuth(req, res, next) {
  const pin = req.headers['x-admin-pin'] || req.query.pin || '';
  const agent = resolveAgentByPin(pin);
  if (!agent) return res.status(401).json({ ok: false, error: 'Invalid Agent PIN' });
  req.agent = agent;
  return next();
}

app.get('/api/dashboard-data', requireAgentAuth, async (req, res) => {
  ensureTodayStats();
  const topServices = Object.entries(dailyStats.serviceHits)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([name, count]) => ({ name, count }));

  const conversations = Array.from(conversationsMap.values())
    .sort((a, b) => new Date(b.updated_at || 0) - new Date(a.updated_at || 0))
    .slice(0, 50);

  const ratesList = Object.entries(SERVICES)
    .filter(([k]) => k !== 'contact')
    .map(([key, s]) => ({
      key,
      titleHi: s.titleHi,
      titleEn: s.titleEn,
      category: CATEGORIES[s.category]?.titleHi || s.category,
      price: customRates[key]?.price || '',
      note: customRates[key]?.note || '',
    }));

  res.json({
    ok: true,
    version: '12.0',
    agent: req.agent,
    today: nowIST(),
    shopOpenNow: isShopOpenIST(),
    totalBanners: BANNER_KEYS.length,
    integrations: {
      supabase: hasSupabase() && supabaseStatus.verified,
      googleSheets: Boolean(GOOGLE_SHEET_WEBHOOK_URL),
      whatsappFlow: Boolean(WA_FLOW_ID),
      webhookSecurity: Boolean(META_APP_SECRET),
    },
    activeNotice,
    shopSettings,
    stats: {
      uniqueUsers: dailyStats.uniqueUsers.size,
      totalMessages: dailyStats.totalMessages,
      leadsCount: dailyStats.leadsCount,
      voiceCount: dailyStats.voiceCount,
      imageCount: dailyStats.imageCount,
      flowCount: dailyStats.flowCount,
      trackedCount: appTracker.length,
    },
    deliveryStats,
    funnelCounts,
    contentGaps: contentGaps.slice(0, 12),
    topServices,
    conversations,
    recentLeads: recentLeads.slice(0, 40),
    appTracker: appTracker.slice(0, 60),
    ratesList,
  });
});

app.get('/api/inbox/:waId', requireAgentAuth, async (req, res) => {
  const waId = String(req.params.waId || '').replace(/\D/g, '');
  let msgs = messagesByWa.get(waId) || [];
  if (hasSupabase() && msgs.length < 5) {
    const r = await sbFetch(`bot_messages?wa_id=eq.${encodeURIComponent(waId)}&order=created_at.asc&limit=80`);
    if (r.ok && Array.isArray(r.data) && r.data.length) {
      msgs = r.data;
      messagesByWa.set(waId, msgs);
    }
  }
  const convo = conversationsMap.get(waId);
  if (convo && convo.unread_count > 0) {
    upsertConversation(waId, { unread_count: 0 }).catch(() => {});
  }
  res.json({ ok: true, conversation: convo || null, messages: msgs });
});

app.post('/api/inbox/reply', requireAgentAuth, async (req, res) => {
  const waId = String(req.body?.waId || '').replace(/\D/g, '');
  const text = String(req.body?.text || '').trim();
  if (!waId || !text) return res.status(400).json({ ok: false, error: 'Missing waId or text' });

  const r = await sendText(waId, text, false, req.agent.name, false);
  if (!r.ok) return res.status(502).json({ ok: false, error: r.json?.error?.message || 'WhatsApp send failed' });

  await upsertConversation(waId, {
    last_message: `[${req.agent.name}] ${text.slice(0, 120)}`,
    unread_count: 0,
  });
  res.json({ ok: true, waMsgId: r.waMsgId });
});

app.post('/api/inbox/settings', requireAgentAuth, async (req, res) => {
  const waId = String(req.body?.waId || '').replace(/\D/g, '');
  if (!waId) return res.status(400).json({ ok: false });
  const patch = {};
  if (typeof req.body?.bot_paused === 'boolean') patch.bot_paused = req.body.bot_paused;
  if (typeof req.body?.assigned_to === 'string') patch.assigned_to = req.body.assigned_to.slice(0, 30);
  const updated = await upsertConversation(waId, patch);
  res.json({ ok: true, conversation: updated });
});

app.post('/api/leads/update', requireAgentAuth, async (req, res) => {
  const id = req.body?.id;
  const status = String(req.body?.status || '').slice(0, 24);
  const assignedTo = String(req.body?.assignedTo || '').slice(0, 30);
  const target = recentLeads.find((l) => String(l.id) === String(id));
  if (target) {
    if (status) target.status = status;
    if (assignedTo) target.assignedTo = assignedTo;
  }
  if (hasSupabase() && id && !String(id).startsWith('ld_')) {
    await sbFetch(`bot_leads?id=eq.${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: { ...(status ? { status } : {}), ...(assignedTo ? { assigned_to: assignedTo } : {}) },
    });
  }
  res.json({ ok: true });
});

app.post('/api/rates/save', requireAgentAuth, async (req, res) => {
  const incoming = req.body?.rates;
  if (!incoming || typeof incoming !== 'object') return res.status(400).json({ ok: false });
  const cleaned = {};
  for (const [k, v] of Object.entries(incoming)) {
    if (!SERVICES[k]) continue;
    const price = String(v?.price || '').trim().slice(0, 40);
    const note = String(v?.note || '').trim().slice(0, 80);
    if (price || note) cleaned[k] = { price, note };
  }
  customRates = cleaned;
  bannerCache.clear();
  bannerRev += 1;
  const saved = await dbSaveKV('CUSTOM_RATES', customRates);
  res.json({ ok: true, count: Object.keys(customRates).length, supabaseSaved: saved });
});

app.post('/api/tracker/save', requireAgentAuth, async (req, res) => {
  const rawToken = String(req.body?.token || '').trim().toUpperCase();
  const customerWa = normalizePhone12(req.body?.customerWa || '');
  const customerName = String(req.body?.customerName || '').trim().slice(0, 50);
  const service = String(req.body?.service || '').trim().slice(0, 80);
  const status = String(req.body?.status || 'Received').trim().slice(0, 24);
  const feeDue = String(req.body?.feeDue || '').trim().slice(0, 30);
  const note = String(req.body?.note || '').trim().slice(0, 160);

  if (!customerWa || !service) return res.status(400).json({ ok: false, error: 'मोबाइल नंबर और सेवा ज़रूरी है' });

  let item = rawToken ? appTracker.find((a) => a.token === rawToken) : null;
  if (item) {
    item.customerWa = customerWa;
    item.customerPhone = formatPhoneDisplay(customerWa);
    item.customerName = customerName || item.customerName;
    item.service = service;
    item.status = status;
    item.feeDue = feeDue;
    item.note = note;
    item.updatedAt = nowTimeIST();
    item.updatedBy = req.agent.name;
  } else {
    item = {
      token: nextTokenId(),
      customerWa,
      customerPhone: formatPhoneDisplay(customerWa),
      customerName: customerName || conversationsMap.get(customerWa)?.customer_name || formatPhoneDisplay(customerWa),
      service,
      status,
      feeDue,
      note,
      createdAt: nowTimeIST(),
      updatedAt: nowTimeIST(),
      updatedBy: req.agent.name,
    };
    appTracker.unshift(item);
  }
  await saveAppTracker();
  res.json({ ok: true, item });
});

app.post('/api/tracker/notify', requireAgentAuth, async (req, res) => {
  const token = String(req.body?.token || '').trim().toUpperCase();
  const item = appTracker.find((a) => a.token === token);
  if (!item) return res.status(404).json({ ok: false, error: 'Token not found' });

  const msg =
    `🎉 *खुशखबरी ${item.customerName} जी! — STAR E-MITRA*\n` +
    `━━━━━━━━━━━━━━━━━━\n` +
    `🎫 *टोकन:* ${item.token}\n` +
    `📋 *सेवा:* ${item.service}\n` +
    `✅ *स्टेटस:* ${item.status === 'Ready' ? 'तैयार है (Ready for Pickup)' : item.status}\n` +
    (item.feeDue ? `💰 *बकाया शुल्क:* ${item.feeDue}\n` : '') +
    (item.note ? `📝 *नोट:* ${item.note}\n` : '') +
    `\n📍 कृपया सुबह 9:00 से रात 8:00 के बीच दुकान से प्राप्त करें।\n${BRAND_FOOTER}`;

  const r = await sendText(item.customerWa, msg, false, req.agent.name, false);
  const waFallback = `https://wa.me/${item.customerWa}?text=${encodeURIComponent(msg.replace(/\*/g, ''))}`;
  res.json({ ok: r.ok, waFallback, error: r.ok ? null : '24h विंडो बंद — WA बटन से भेजें' });
});

app.post('/api/tracker/delete', requireAgentAuth, async (req, res) => {
  const token = String(req.body?.token || '').trim().toUpperCase();
  appTracker = appTracker.filter((a) => a.token !== token);
  await saveAppTracker();
  res.json({ ok: true });
});

app.post('/api/shop-settings', requireAgentAuth, async (req, res) => {
  const reviewUrl = String(req.body?.reviewUrl || '').trim().slice(0, 300);
  shopSettings = { reviewUrl };
  await saveShopSettings();
  res.json({ ok: true, shopSettings });
});

app.post('/api/dashboard-notice', requireAgentAuth, async (req, res) => {
  const rawNotice = String(req.body?.notice || '').replace(/[*_~`]/g, '').trim().slice(0, 180);
  activeNotice = rawNotice;
  noticeUpdatedBy = req.agent.name;
  noticeUpdatedAt = nowTimeIST();
  await Promise.allSettled([
    dbSaveKV('ACTIVE_NOTICE', { notice: activeNotice, updatedBy: noticeUpdatedBy, updatedAt: noticeUpdatedAt }),
    postToGoogleSheet({ action: 'set_notice', notice: activeNotice, updatedBy: noticeUpdatedBy, updatedAt: noticeUpdatedAt }),
  ]);
  res.json({ ok: true, activeNotice, updatedAt: noticeUpdatedAt });
});

app.get('/dashboard', (_req, res) => {
  res.type('html').send(`<!doctype html>
<html lang="hi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>STAR E-MITRA — Multi-Agent Workspace</title>
<style>
  *{box-sizing:border-box;margin:0;padding:0}
  body{font-family:system-ui,'Noto Sans Devanagari',Arial,sans-serif;background:#071124;color:#f1f5f9;min-height:100vh}
  .topbar{background:linear-gradient(90deg,#0b1e3a,#153160);border-bottom:2px solid #fbbf24;padding:14px 22px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:12px}
  .brand{font-size:19px;font-weight:800;color:#fbbf24}
  .sub{font-size:12px;color:#cbd5e1}
  .btn{border:0;border-radius:8px;padding:8px 13px;font-weight:700;cursor:pointer;font-size:13px;text-decoration:none;display:inline-flex;align-items:center;gap:6px;font-family:inherit}
  .gold{background:#fbbf24;color:#081730}.green{background:#16a34a;color:#fff}.red{background:#dc2626;color:#fff}.dark{background:#1e293b;color:#e2e8f0;border:1px solid #334155}.amber{background:#d97706;color:#fff}
  .wrap{max-width:1320px;margin:18px auto;padding:0 16px}
  .login-box{max-width:400px;margin:80px auto;background:#0f1d36;border:2px solid #fbbf24;border-radius:16px;padding:28px;text-align:center}
  .login-box h2{color:#fbbf24;margin-bottom:8px}
  .login-box p{color:#94a3b8;font-size:13px;margin-bottom:16px}
  input,textarea,select{background:#071124;border:1.5px solid #334155;color:#fff;border-radius:9px;padding:9px 12px;font-size:13.5px;font-family:inherit}
  input:focus,textarea:focus,select:focus{outline:none;border-color:#fbbf24}
  .tabs{display:flex;gap:8px;margin-bottom:16px;flex-wrap:wrap}
  .tab{background:#0f1d36;color:#cbd5e1;border:1px solid #1e3a5f;padding:9px 16px;border-radius:10px;font-weight:700;cursor:pointer;font-size:13.5px}
  .tab.active{background:#fbbf24;color:#081730;border-color:#fbbf24}
  .cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:12px;margin-bottom:16px}
  .card{background:#0f1d36;border:1px solid #1e3a5f;border-radius:12px;padding:14px}
  .card .lbl{font-size:12px;color:#94a3b8;font-weight:600}
  .card .val{font-size:26px;font-weight:800;color:#fbbf24;margin-top:4px}
  .panel{background:#0f1d36;border:1px solid #1e3a5f;border-radius:14px;padding:16px;margin-bottom:16px}
  .panel h3{color:#fbbf24;font-size:15.5px;margin-bottom:12px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px}
  .grid2{display:grid;grid-template-columns:1.1fr 1fr;gap:16px}
  .inbox{display:grid;grid-template-columns:320px 1fr;gap:14px;min-height:540px}
  @media(max-width:860px){.grid2,.inbox{grid-template-columns:1fr}}
  .convo-list{background:#0b172c;border:1px solid #1e3a5f;border-radius:12px;overflow-y:auto;max-height:580px}
  .convo-item{padding:12px 14px;border-bottom:1px solid #172847;cursor:pointer;transition:.15s}
  .convo-item:hover,.convo-item.active{background:#152a4f}
  .convo-top{display:flex;justify-content:space-between;align-items:center;gap:6px;margin-bottom:4px}
  .convo-name{font-weight:700;font-size:14px;color:#fff}
  .convo-msg{font-size:12px;color:#94a3b8;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .badge{display:inline-block;padding:2px 7px;border-radius:99px;font-size:11px;font-weight:700}
  .b-green{background:#14532d;color:#86efac}.b-gold{background:#78350f;color:#fde68a}.b-blue{background:#1e3a8a;color:#93c5fd}.b-red{background:#7f1d1d;color:#fca5a5}
  .chat-box{background:#0b172c;border:1px solid #1e3a5f;border-radius:12px;display:flex;flex-direction:column;height:580px}
  .chat-hd{padding:12px 14px;border-bottom:1px solid #1e3a5f;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;background:#0f1d36;border-radius:12px 12px 0 0}
  .chat-msgs{flex:1;overflow-y:auto;padding:14px;display:flex;flex-direction:column;gap:8px}
  .bubble{max-width:78%;padding:9px 12px;border-radius:12px;font-size:13px;line-height:1.45;white-space:pre-wrap;word-break:break-word}
  .b-in{align-self:flex-start;background:#1e293b;color:#f1f5f9;border-bottom-left-radius:3px}
  .b-out{align-self:flex-end;background:#14532d;color:#f0fdf4;border-bottom-right-radius:3px}
  .b-meta{font-size:10.5px;color:#cbd5e1;margin-top:4px;opacity:.8;display:flex;justify-content:space-between;gap:10px}
  .chat-ft{padding:10px;border-top:1px solid #1e3a5f;display:flex;gap:8px}
  .qchips{padding:6px 10px 2px;display:flex;gap:6px;flex-wrap:wrap;border-top:1px solid #172847;background:#0d1a31}
  .qchip{background:#172a4a;color:#e2e8f0;border:1px solid #2a436e;border-radius:99px;padding:4px 10px;font-size:11.5px;cursor:pointer;font-family:inherit}
  .qchip:hover{background:#fbbf24;color:#081730;border-color:#fbbf24}
  .form-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:10px;margin-bottom:12px}
  table{width:100%;border-collapse:collapse;font-size:13px}
  th,td{padding:9px 8px;text-align:left;border-bottom:1px solid #1e293b;vertical-align:top}
  th{color:#fbbf24;font-size:11.5px;text-transform:uppercase}
  .bar-row{margin-bottom:9px}
  .bar-meta{display:flex;justify-content:space-between;font-size:12.5px;margin-bottom:3px}
  .bar-bg{height:8px;background:#1e293b;border-radius:99px;overflow:hidden}
  .bar-fill{height:100%;background:linear-gradient(90deg,#fbbf24,#f59e0b);border-radius:99px}
  .status-row{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:14px}
  .hide{display:none}
</style></head><body>
  <div class="topbar">
    <div>
      <div class="brand">⭐ STAR E-MITRA &amp; SK-Emitra — Live Workspace</div>
      <div class="sub">CSC Center • Bank of Baroda BC • IIBF Exam Center • Kishangarh</div>
    </div>
    <div style="display:flex;align-items:center;gap:10px">
      <span id="agentBadge" class="badge b-gold hide"></span>
      <button id="logoutBtn" class="btn dark hide" onclick="logout()">🔒 लॉक</button>
    </div>
  </div>

  <div id="loginView" class="login-box">
    <h2>🛡️ Multi-Agent लॉगिन</h2>
    <p>शेख फ़िरोज़ या कलीम जी का 4-अंकों का PIN डालें:</p>
    <input id="pinInput" type="password" style="width:100%" placeholder="Agent PIN डालें" onkeydown="if(event.key==='Enter')login(false)"/>
    <button class="btn gold" style="width:100%;justify-content:center;margin-top:12px" onclick="login(false)">🔓 वर्कस्पेस खोलें</button>
    <div id="loginErr" style="color:#f87171;font-size:13px;margin-top:10px"></div>
  </div>

  <div id="dashView" class="wrap hide">
    <div class="tabs">
      <button class="tab active" data-tab="inbox" onclick="switchTab('inbox')">💬 Live Inbox</button>
      <button class="tab" data-tab="leads" onclick="switchTab('leads')">🔔 लीड्स व फॉर्म</button>
      <button class="tab" data-tab="tracker" onclick="switchTab('tracker')">🎫 आवेदन ट्रैकर</button>
      <button class="tab" data-tab="analytics" onclick="switchTab('analytics')">📊 रिपोर्ट, नोटिस व सेटिंग्स</button>
      <button class="tab" data-tab="rates" onclick="switchTab('rates')">💰 Live रेट मैनेजर</button>
    </div>

    <div id="tab_inbox">
      <div class="inbox">
        <div style="display:flex;flex-direction:column;gap:8px">
          <input id="inboxSearch" placeholder="🔍 नाम या नंबर खोजें..." oninput="renderConvoList()"/>
          <div class="convo-list" id="convoList"><div style="padding:18px;color:#94a3b8;font-size:13px">अभी कोई चैट नहीं...</div></div>
        </div>
        <div class="chat-box">
          <div class="chat-hd">
            <div>
              <b id="chatTitle" style="color:#fbbf24">बाएँ से किसी ग्राहक को चुनें</b>
              <div id="chatSub" style="font-size:11.5px;color:#94a3b8"></div>
            </div>
            <div id="chatControls" class="hide" style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
              <select id="assignSelect" onchange="updateConvoSetting({assigned_to:this.value})">
                <option value="Unassigned">👤 Unassigned</option>
                <option value="Shekh Firoz">👤 Shekh Firoz</option>
                <option value="Kaleem">👤 Kaleem</option>
              </select>
              <button id="pauseBtn" class="btn amber" onclick="toggleBotPause()">⏸️ Bot Pause</button>
            </div>
          </div>
          <div class="chat-msgs" id="chatMsgs"><div style="margin:auto;color:#64748b;font-size:13px">कंप्यूटर से सीधे ग्राहक से WhatsApp चैट करें।</div></div>
          <div class="qchips">
            <button class="qchip" data-q="✅ आपका काम तैयार हो गया है, कृपया दुकान (सुबह 9–रात 8) से प्राप्त करें।" onclick="useQuick(this.dataset.q)">✅ काम तैयार है</button>
            <button class="qchip" data-q="📄 कृपया अपने मूल आधार व जन आधार की साफ़ फ़ोटो यहीं भेजें।" onclick="useQuick(this.dataset.q)">📄 डॉक्यूमेंट मंगाएँ</button>
            <button class="qchip" data-q="🙏 आपका आवेदन सफलतापूर्वक दर्ज हो गया है, रसीद जल्द भेजी जाएगी।" onclick="useQuick(this.dataset.q)">🙏 आवेदन दर्ज</button>
            <button class="qchip" data-q="📍 कृपया कल सुबह 9 से रात 8 के बीच दुकान पधारें, काम प्राथमिकता से होगा।" onclick="useQuick(this.dataset.q)">📍 दुकान बुलाएँ</button>
          </div>
          <div id="replyStatus" style="padding:0 12px 4px;font-size:12px;color:#fbbf24"></div>
          <div class="chat-ft">
            <input id="replyInput" style="flex:1" placeholder="यहाँ सीधा रिप्लाई लिखें (Enter दबाएँ)..." onkeydown="if(event.key==='Enter')sendDirectReply()"/>
            <button class="btn green" onclick="sendDirectReply()">📤 भेजें</button>
          </div>
        </div>
      </div>
    </div>

    <div id="tab_leads" class="hide">
      <div class="panel">
        <h3>
          <span>🔔 ग्राहक लीड्स एवं WhatsApp Flow आवेदन</span>
          <div style="display:flex;gap:8px;align-items:center">
            <input id="leadSearch" placeholder="🔍 नाम/सेवा खोजें..." oninput="renderLeadsTable()" style="width:200px"/>
            <button class="btn dark" onclick="loadData()">🔄 रिफ्रेश</button>
          </div>
        </h3>
        <div style="overflow-x:auto">
          <table>
            <thead><tr><th>समय</th><th>ग्राहक</th><th>सेवा व स्रोत</th><th>विवरण / फॉर्म डेटा</th><th>स्टेटस</th><th>एक्शन</th></tr></thead>
            <tbody id="leadsBody"></tbody>
          </table>
        </div>
      </div>
    </div>

    <div id="tab_tracker" class="hide">
      <div class="panel">
        <h3>➕ नया आवेदन टोकन बनाएँ (ग्राहक WhatsApp पर "Status" या टोकन से चेक कर सकेगा)</h3>
        <div class="form-grid">
          <input id="tkPhone" placeholder="ग्राहक मोबाइल (जैसे 9829012345)"/>
          <input id="tkName" placeholder="ग्राहक का नाम"/>
          <input id="tkService" placeholder="सेवा (जैसे जाति प्रमाण / PAN)"/>
          <select id="tkStatus">
            <option value="Received">📥 Received</option>
            <option value="Under Process">⏳ Under Process</option>
            <option value="Ready">✅ Ready (तैयार है)</option>
            <option value="Delivered">🎉 Delivered</option>
          </select>
          <input id="tkFee" placeholder="बकाया शुल्क (वैकल्पिक ₹)"/>
          <input id="tkNote" placeholder="नोट / रसीद नंबर (वैकल्पिक)"/>
        </div>
        <button class="btn gold" onclick="createToken()">🎫 टोकन सेव करें</button>
        <span id="tkMsg" style="color:#4ade80;font-size:13px;margin-left:10px"></span>
      </div>

      <div class="panel">
        <h3>🎫 सक्रिय आवेदन टोकन सूची <button class="btn dark" onclick="loadData()">🔄 रिफ्रेश</button></h3>
        <div style="overflow-x:auto">
          <table>
            <thead><tr><th>टोकन</th><th>ग्राहक</th><th>सेवा व नोट</th><th>स्टेटस</th><th>अपडेट / रसीद</th></tr></thead>
            <tbody id="trackerBody"></tbody>
          </table>
        </div>
      </div>
    </div>

    <div id="tab_analytics" class="hide">
      <div class="status-row" id="integRow"></div>
      <div class="status-row">
        <a class="btn dark" target="_blank" href="/preview-banners">🖼️ सभी 41 बैनर गैलरी</a>
        <a class="btn dark" target="_blank" href="/qr-poster">🖨️ काउंटर QR स्टैंडी</a>
        <a class="btn dark" target="_blank" href="/download-price-list.doc">📄 Word रेट लिस्ट (.doc)</a>
      </div>
      <div class="cards">
        <div class="card"><div class="lbl">👥 आज के ग्राहक</div><div class="val" id="sUsers">0</div></div>
        <div class="card"><div class="lbl">💬 कुल मैसेज</div><div class="val" id="sMsgs">0</div></div>
        <div class="card"><div class="lbl">🔥 लीड्स</div><div class="val" id="sLeads">0</div></div>
        <div class="card"><div class="lbl">🎫 ट्रैक्ड टोकन</div><div class="val" id="sTracked">0</div></div>
        <div class="card"><div class="lbl">🎤 वॉइस AI</div><div class="val" id="sVoice">0</div></div>
        <div class="card"><div class="lbl">👁️ फ़ोटो AI</div><div class="val" id="sImage">0</div></div>
        <div class="card"><div class="lbl">✅ रीड रेट</div><div class="val" id="sRead">0%</div></div>
      </div>

      <div class="grid2">
        <div class="panel">
          <h3>📢 वेलकम कार्ड ताज़ा सूचना (/notice)</h3>
          <textarea id="noticeBox" rows="3" style="width:100%" placeholder="नई भर्ती, ऑफर या दुकान के समय की सूचना लिखें..."></textarea>
          <div style="display:flex;gap:8px;margin-top:10px;flex-wrap:wrap">
            <button class="btn green" onclick="saveNotice(false)">📢 नोटिस लाइव करें</button>
            <button class="btn red" onclick="saveNotice(true)">🗑️ हटाएं</button>
          </div>
          <div id="noticeMsg" style="color:#4ade80;font-size:12.5px;margin-top:8px"></div>

          <h3 style="margin-top:18px">⭐ Google Maps 5-स्टार रिव्यू लिंक</h3>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            <input id="reviewUrlBox" style="flex:1;min-width:200px" placeholder="https://g.page/r/..../review"/>
            <button class="btn gold" onclick="saveShopSettingsUi()">💾 सेव करें</button>
          </div>
          <div id="reviewMsg" style="color:#4ade80;font-size:12px;margin-top:6px"></div>
        </div>

        <div class="panel">
          <h3>📈 कस्टमर जर्नी Funnel</h3>
          <div id="funnelBox"></div>
        </div>
      </div>

      <div class="grid2">
        <div class="panel">
          <h3>🏆 आज की टॉप सेवाएँ</h3>
          <div id="topServicesBox"></div>
        </div>
        <div class="panel">
          <h3>🔍 Content Gap (सुधार योग्य सवाल)</h3>
          <div id="gapsBox"></div>
        </div>
      </div>
    </div>

    <div id="tab_rates" class="hide">
      <div class="panel">
        <h3>
          <span>💰 Live Verified रेट मैनेजर (बॉट व AI सीधे यहीं से सही रेट बताएँगे)</span>
          <button class="btn gold" onclick="saveAllRates()">💾 सभी रेट सेव करें</button>
        </h3>
        <div id="ratesMsg" style="color:#4ade80;font-size:13px;margin-bottom:10px"></div>
        <div style="overflow-x:auto">
          <table>
            <thead><tr><th>सेवा का नाम</th><th>श्रेणी</th><th>मेरा सटीक रेट (जैसे ₹150)</th><th>विशेष नोट (वैकल्पिक)</th></tr></thead>
            <tbody id="ratesBody"></tbody>
          </table>
        </div>
      </div>
    </div>
  </div>

<script>
  var savedPin = localStorage.getItem('star_emitra_pin') || '';
  var currentWaId = '';
  var currentPaused = false;
  var lastData = null;

  if (savedPin) {
    document.getElementById('pinInput').value = savedPin;
    login(true);
  }

  function switchTab(id) {
    ['inbox', 'leads', 'tracker', 'analytics', 'rates'].forEach(function(t) {
      document.getElementById('tab_' + t).classList.add('hide');
    });
    document.getElementById('tab_' + id).classList.remove('hide');
    document.querySelectorAll('.tab').forEach(function(b) {
      if (b.getAttribute('data-tab') === id) b.classList.add('active');
      else b.classList.remove('active');
    });
  }

  function useQuick(txt) {
    var inp = document.getElementById('replyInput');
    inp.value = txt;
    inp.focus();
  }

  function prefillTrackerFromLead(wa, name, svc) {
    switchTab('tracker');
    document.getElementById('tkPhone').value = wa || '';
    document.getElementById('tkName').value = name || '';
    document.getElementById('tkService').value = svc || '';
    document.getElementById('tkStatus').value = 'Received';
    document.getElementById('tkNote').focus();
  }

  function switchTab(id) {
    ['inbox', 'leads', 'analytics', 'rates'].forEach(function(t) {
      document.getElementById('tab_' + t).classList.add('hide');
    });
    document.getElementById('tab_' + id).classList.remove('hide');
    document.querySelectorAll('.tab').forEach(function(b) {
      if (b.getAttribute('data-tab') === id) b.classList.add('active');
      else b.classList.remove('active');
    });
  }

  function jumpToInbox(waId) {
    switchTab('inbox');
    openConvo(waId, false);
  }

  async function login(silent) {
    var errEl = document.getElementById('loginErr');
    var pin = document.getElementById('pinInput').value.trim();
    if (!pin) {
      if (!silent) errEl.textContent = 'कृपया 4-अंकों का PIN डालें।';
      return;
    }
    errEl.textContent = silent ? '' : '⏳ जांच हो रही है...';
    try {
      var res = await fetch('/api/dashboard-data', { headers: { 'x-admin-pin': pin } });
      if (!res.ok) {
        localStorage.removeItem('star_emitra_pin');
        if (!silent) errEl.textContent = '❌ गलत PIN! सही PIN डालें (7849 या 8890)।';
        return;
      }
      var d = await res.json();
      savedPin = pin;
      localStorage.setItem('star_emitra_pin', pin);
      errEl.textContent = '';
      document.getElementById('loginView').classList.add('hide');
      document.getElementById('dashView').classList.remove('hide');
      document.getElementById('logoutBtn').classList.remove('hide');
      var ab = document.getElementById('agentBadge');
      ab.textContent = '👤 ' + d.agent.name + ' (' + d.agent.role + ')';
      ab.classList.remove('hide');
      renderData(d, true);
    } catch (e) {
      if (!silent) errEl.textContent = '⚠️ नेटवर्क त्रुटि: ' + e.message;
    }
  }

  function logout() {
    localStorage.removeItem('star_emitra_pin');
    location.reload();
  }

  async function loadData() {
    if (!savedPin) return;
    try {
      var res = await fetch('/api/dashboard-data', { headers: { 'x-admin-pin': savedPin } });
      if (res.ok) renderData(await res.json(), false);
      if (currentWaId) openConvo(currentWaId, true);
    } catch (e) {}
  }

  function esc(s) {
    return String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function renderData(d, rebuildRates) {
    lastData = d;
    document.getElementById('sUsers').textContent = d.stats.uniqueUsers;
    document.getElementById('sMsgs').textContent = d.stats.totalMessages;
    document.getElementById('sLeads').textContent = d.stats.leadsCount;
    document.getElementById('sTracked').textContent = d.stats.trackedCount || 0;
    document.getElementById('sVoice').textContent = d.stats.voiceCount;
    document.getElementById('sImage').textContent = d.stats.imageCount;
    var rr = d.deliveryStats.delivered > 0 ? Math.round((d.deliveryStats.read / d.deliveryStats.delivered) * 100) + '%' : '—';
    document.getElementById('sRead').textContent = rr;
    if (document.activeElement && document.activeElement.id !== 'noticeBox') {
      document.getElementById('noticeBox').value = d.activeNotice || '';
    }
    if (document.activeElement && document.activeElement.id !== 'reviewUrlBox') {
      document.getElementById('reviewUrlBox').value = (d.shopSettings && d.shopSettings.reviewUrl) || '';
    }

    var ig = d.integrations;
    document.getElementById('integRow').innerHTML = [
      ['Supabase DB', ig.supabase],
      ['Google Sheets', ig.googleSheets],
      ['WhatsApp Flows', ig.whatsappFlow],
      ['HMAC Security', ig.webhookSecurity],
      [d.shopOpenNow ? '🟢 दुकान खुली है' : '🌙 दुकान बंद है', d.shopOpenNow],
      ['🎨 ' + (d.totalBanners || 41) + ' बैनर', true]
    ].map(function(item) {
      var k = item[0], v = item[1];
      return '<span class="badge ' + (v ? 'b-green' : 'b-blue') + '">' + (v ? '✅ ' : '⚙️ ') + k + '</span>';
    }).join('');

    renderConvoList();
    renderLeadsTable();
    renderTrackerTable();

    var f = d.funnelCounts;
    var fRows = [
      ['1. स्वागत (Hi)', f.greeting],
      ['2. डिजिटल मेनू खोला', f.menu_open],
      ['3. सेवा देखी', f.service_view],
      ['4. फॉर्म / आवेदन क्लिक', f.apply_click],
      ['5. Flow फॉर्म सबमिट', f.flow_submit],
      ['6. एजेंट मदद माँगी', f.agent_click]
    ];
    var fMax = Math.max.apply(null, [1].concat(fRows.map(function(r) { return r[1]; })));
    document.getElementById('funnelBox').innerHTML = fRows.map(function(r) {
      return '<div class="bar-row"><div class="bar-meta"><span>' + r[0] + '</span><b>' + r[1] + '</b></div><div class="bar-bg"><div class="bar-fill" style="width:' + Math.round((r[1] / fMax) * 100) + '%"></div></div></div>';
    }).join('');

    var tMax = d.topServices.length ? d.topServices[0].count : 1;
    document.getElementById('topServicesBox').innerHTML = d.topServices.length ? d.topServices.map(function(s) {
      return '<div class="bar-row"><div class="bar-meta"><span>' + esc(s.name) + '</span><b>' + s.count + '</b></div><div class="bar-bg"><div class="bar-fill" style="width:' + Math.round((s.count / tMax) * 100) + '%"></div></div></div>';
    }).join('') : '<span style="color:#94a3b8;font-size:13px">अभी कोई डेटा नहीं।</span>';

    document.getElementById('gapsBox').innerHTML = d.contentGaps.length ? d.contentGaps.map(function(g) {
      return '<div style="padding:6px 0;border-bottom:1px solid #1e293b;display:flex;justify-content:space-between;font-size:13px"><span>' + esc(g.query) + '</span><span class="badge b-gold">' + g.count + '×</span></div>';
    }).join('') : '<span style="color:#94a3b8;font-size:13px">बढ़िया! अभी कोई अनुत्तरित सवाल नहीं।</span>';

    if (rebuildRates && d.ratesList) {
      document.getElementById('ratesBody').innerHTML = d.ratesList.map(function(r) {
        return '<tr><td><b>' + esc(r.titleHi) + '</b><br><span style="color:#94a3b8;font-size:11.5px">' + esc(r.titleEn) + '</span></td>' +
          '<td><span class="badge b-blue">' + esc(r.category) + '</span></td>' +
          '<td><input data-rate-price="' + esc(r.key) + '" value="' + esc(r.price) + '" placeholder="जैसे ₹100" style="width:140px"/></td>' +
          '<td><input data-rate-note="' + esc(r.key) + '" value="' + esc(r.note) + '" placeholder="सरकारी फीस अलग आदि" style="width:200px"/></td></tr>';
      }).join('');
    }
  }

  function renderConvoList() {
    if (!lastData) return;
    var q = (document.getElementById('inboxSearch').value || '').toLowerCase().trim();
    var list = (lastData.conversations || []).filter(function(c) {
      if (!q) return true;
      return (c.customer_name || '').toLowerCase().indexOf(q) !== -1 || (c.wa_id || '').indexOf(q) !== -1;
    });
    var cl = document.getElementById('convoList');
    cl.innerHTML = list.length ? list.map(function(c) {
      return '<div class="convo-item ' + (c.wa_id === currentWaId ? 'active' : '') + '" data-wa="' + esc(c.wa_id) + '" onclick="openConvo(this.dataset.wa,false)">' +
        '<div class="convo-top"><span class="convo-name">' + esc(c.customer_name) + '</span>' +
        (c.unread_count > 0 ? '<span class="badge b-green">' + c.unread_count + '</span>' : '') + '</div>' +
        '<div class="convo-msg">' + esc(c.last_message || c.last_topic) + '</div>' +
        '<div style="margin-top:5px;display:flex;gap:5px;flex-wrap:wrap">' +
        '<span class="badge b-blue">' + esc(c.assigned_to || 'Unassigned') + '</span>' +
        (c.bot_paused ? '<span class="badge b-red">⏸️ Bot Paused</span>' : '') + '</div></div>';
    }).join('') : '<div style="padding:18px;color:#94a3b8;font-size:13px">कोई चैट नहीं मिली।</div>';
  }

  function renderLeadsTable() {
    if (!lastData) return;
    var q = (document.getElementById('leadSearch').value || '').toLowerCase().trim();
    var list = (lastData.recentLeads || []).filter(function(l) {
      if (!q) return true;
      return (l.customerName || '').toLowerCase().indexOf(q) !== -1 || (l.service || '').toLowerCase().indexOf(q) !== -1 || (l.customerPhone || '').indexOf(q) !== -1;
    });
    document.getElementById('leadsBody').innerHTML = list.length ? list.map(function(l) {
      var wa = 'https://wa.me/' + encodeURIComponent(l.customerWa || '');
      var opts = ['New', 'Called', 'In Process', 'Done'].map(function(st) {
        return '<option ' + (l.status === st ? 'selected' : '') + '>' + st + '</option>';
      }).join('');
      return '<tr><td>' + esc(l.timestamp) + '</td><td><b>' + esc(l.customerName) + '</b><br><span style="color:#94a3b8;font-size:12px">' + esc(l.customerPhone) + '</span></td>' +
        '<td><b>' + esc(l.service) + '</b><br><span class="badge b-blue">' + esc(l.source) + '</span></td>' +
        '<td style="max-width:240px;font-size:12px;color:#cbd5e1">' + esc(l.note) + '</td>' +
        '<td><select data-lead-id="' + esc(l.id) + '" onchange="updateLead(this.dataset.leadId,this.value,null)">' + opts + '</select></td>' +
        '<td style="display:flex;gap:4px;flex-wrap:wrap">' +
        '<button class="btn green" style="padding:5px 8px;font-size:11.5px" data-wa="' + esc(l.customerWa) + '" onclick="jumpToInbox(this.dataset.wa)">💬</button>' +
        '<button class="btn gold" style="padding:5px 8px;font-size:11.5px" data-wa="' + esc(l.customerWa) + '" data-nm="' + esc(l.customerName) + '" data-sv="' + esc(l.service) + '" onclick="prefillTrackerFromLead(this.dataset.wa,this.dataset.nm,this.dataset.sv)">🎫 टोकन</button>' +
        '<a class="btn dark" style="padding:5px 8px;font-size:11.5px" target="_blank" href="' + wa + '">WA</a></td></tr>';
    }).join('') : '<tr><td colspan="6" style="color:#94a3b8">कोई लीड नहीं मिली।</td></tr>';
  }

  function renderTrackerTable() {
    if (!lastData) return;
    var list = lastData.appTracker || [];
    document.getElementById('trackerBody').innerHTML = list.length ? list.map(function(a) {
      var opts = ['Received', 'Under Process', 'Ready', 'Delivered'].map(function(st) {
        return '<option value="' + st + '" ' + (a.status === st ? 'selected' : '') + '>' + st + '</option>';
      }).join('');
      return '<tr><td><b style="color:#fbbf24">' + esc(a.token) + '</b><br><span style="font-size:11px;color:#94a3b8">' + esc(a.updatedAt || a.createdAt) + '</span></td>' +
        '<td><b>' + esc(a.customerName) + '</b><br><span style="font-size:12px;color:#94a3b8">' + esc(a.customerPhone) + '</span></td>' +
        '<td><b>' + esc(a.service) + '</b>' + (a.feeDue ? ' <span class="badge b-gold">बकाया: ' + esc(a.feeDue) + '</span>' : '') + '<br><span style="font-size:12px;color:#cbd5e1">' + esc(a.note) + '</span></td>' +
        '<td><select data-tk="' + esc(a.token) + '" data-wa="' + esc(a.customerWa) + '" data-nm="' + esc(a.customerName) + '" data-sv="' + esc(a.service) + '" data-fee="' + esc(a.feeDue) + '" data-nt="' + esc(a.note) + '" onchange="updateTokenStatus(this)">' + opts + '</select></td>' +
        '<td style="display:flex;gap:5px;flex-wrap:wrap">' +
        '<button class="btn green" style="padding:5px 9px;font-size:11.5px" data-tk="' + esc(a.token) + '" onclick="notifyToken(this.dataset.tk)">📢 Ready भेजें</button>' +
        '<a class="btn dark" style="padding:5px 9px;font-size:11.5px" target="_blank" href="/receipt/' + encodeURIComponent(a.token) + '">🖨️ रसीद</a>' +
        '<button class="btn red" style="padding:5px 8px;font-size:11.5px" data-tk="' + esc(a.token) + '" onclick="deleteToken(this.dataset.tk)">🗑️</button></td></tr>';
    }).join('') : '<tr><td colspan="5" style="color:#94a3b8">अभी कोई टोकन दर्ज नहीं है। ऊपर से पहला टोकन बनाएँ!</td></tr>';
  }

  async function createToken() {
    var msg = document.getElementById('tkMsg');
    var body = {
      customerWa: document.getElementById('tkPhone').value.trim(),
      customerName: document.getElementById('tkName').value.trim(),
      service: document.getElementById('tkService').value.trim(),
      status: document.getElementById('tkStatus').value,
      feeDue: document.getElementById('tkFee').value.trim(),
      note: document.getElementById('tkNote').value.trim(),
    };
    if (!body.customerWa || !body.service) {
      msg.textContent = '⚠️ मोबाइल नंबर और सेवा भरें।';
      return;
    }
    var res = await fetch('/api/tracker/save', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-admin-pin': savedPin },
      body: JSON.stringify(body),
    });
    var d = await res.json();
    if (d.ok) {
      msg.textContent = '✅ टोकन ' + d.item.token + ' सेव हो गया!';
      ['tkPhone', 'tkName', 'tkService', 'tkFee', 'tkNote'].forEach(function(id) { document.getElementById(id).value = ''; });
      loadData();
    } else {
      msg.textContent = '❌ ' + (d.error || 'सेव विफल');
    }
  }

  async function updateTokenStatus(sel) {
    await fetch('/api/tracker/save', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-admin-pin': savedPin },
      body: JSON.stringify({
        token: sel.dataset.tk,
        customerWa: sel.dataset.wa,
        customerName: sel.dataset.nm,
        service: sel.dataset.sv,
        feeDue: sel.dataset.fee,
        note: sel.dataset.nt,
        status: sel.value,
      }),
    });
    loadData();
  }

  async function notifyToken(tk) {
    var msg = document.getElementById('tkMsg');
    msg.textContent = '⏳ WhatsApp भेजा जा रहा है...';
    var res = await fetch('/api/tracker/notify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-admin-pin': savedPin },
      body: JSON.stringify({ token: tk }),
    });
    var d = await res.json();
    if (d.ok) {
      msg.textContent = '✅ टोकन ' + tk + ' का Ready अलर्ट ग्राहक के WhatsApp पर चला गया!';
    } else if (d.waFallback) {
      msg.innerHTML = '⚠️ 24h विंडो बंद — <a target="_blank" style="color:#fbbf24" href="' + esc(d.waFallback) + '">यहाँ क्लिक करके WhatsApp से भेजें</a>';
    }
  }

  async function deleteToken(tk) {
    await fetch('/api/tracker/delete', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-admin-pin': savedPin },
      body: JSON.stringify({ token: tk }),
    });
    loadData();
  }

  async function saveShopSettingsUi() {
    var url = document.getElementById('reviewUrlBox').value.trim();
    var res = await fetch('/api/shop-settings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-admin-pin': savedPin },
      body: JSON.stringify({ reviewUrl: url }),
    });
    var d = await res.json();
    document.getElementById('reviewMsg').textContent = d.ok ? '✅ Google Review लिंक सेव हो गया!' : '❌ विफल';
  }
    box.innerHTML = d.messages.length ? d.messages.map(function(m) {
      return '<div class="bubble ' + (m.direction === 'in' ? 'b-in' : 'b-out') + '">' + esc(m.body) +
        '<div class="b-meta"><span>' + esc(m.sender) + '</span><span>' + (m.direction === 'out' ? tick(m.status) : '') + '</span></div></div>';
    }).join('') : '<div style="margin:auto;color:#64748b">अभी कोई संदेश नहीं।</div>';
    if (!silent) box.scrollTop = box.scrollHeight;
  }

  async function sendDirectReply() {
    var st = document.getElementById('replyStatus');
    if (!currentWaId) {
      st.textContent = '⚠️ पहले बाएँ से किसी ग्राहक को चुनें।';
      return;
    }
    var inp = document.getElementById('replyInput');
    var text = inp.value.trim();
    if (!text) return;
    inp.value = '';
    st.textContent = '⏳ भेजा जा रहा है...';
    var res = await fetch('/api/inbox/reply', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-admin-pin': savedPin },
      body: JSON.stringify({ waId: currentWaId, text: text }),
    });
    if (!res.ok) {
      st.textContent = '❌ रिप्लाई भेजने में त्रुटि (24h विंडो या नेटवर्क चेक करें)।';
    } else {
      st.textContent = '';
    }
    openConvo(currentWaId, false);
  }

  async function updateConvoSetting(patch) {
    if (!currentWaId) return;
    var payload = Object.assign({ waId: currentWaId }, patch);
    await fetch('/api/inbox/settings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-admin-pin': savedPin },
      body: JSON.stringify(payload),
    });
    loadData();
  }

  function toggleBotPause() {
    updateConvoSetting({ bot_paused: !currentPaused });
  }

  async function updateLead(id, status, assignedTo) {
    await fetch('/api/leads/update', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-admin-pin': savedPin },
      body: JSON.stringify({ id: id, status: status, assignedTo: assignedTo }),
    });
  }

  async function saveAllRates() {
    var rates = {};
    document.querySelectorAll('[data-rate-price]').forEach(function(el) {
      var k = el.getAttribute('data-rate-price');
      var noteEl = document.querySelector('[data-rate-note="' + k + '"]');
      rates[k] = { price: el.value.trim(), note: noteEl ? noteEl.value.trim() : '' };
    });
    var res = await fetch('/api/rates/save', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-admin-pin': savedPin },
      body: JSON.stringify({ rates: rates }),
    });
    var d = await res.json();
    document.getElementById('ratesMsg').textContent = d.ok
      ? '✅ ' + d.count + ' सेवाओं के रेट लाइव हो गए! अब बॉट व AI यही सटीक रेट बताएँगे।'
      : '❌ रेट सेव नहीं हो पाए।';
  }

  async function saveNotice(clear) {
    var notice = clear ? '' : document.getElementById('noticeBox').value.trim();
    var res = await fetch('/api/dashboard-notice', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-admin-pin': savedPin },
      body: JSON.stringify({ notice: notice }),
    });
    var d = await res.json();
    document.getElementById('noticeMsg').textContent = d.ok ? (clear ? '🗑️ नोटिस हटा दिया गया!' : '✅ नोटिस लाइव हो गया!') : '❌ विफल';
    if (clear) document.getElementById('noticeBox').value = '';
  }

  setInterval(loadData, 15000);
</script>
</body></html>`);
});

/* --- 1-CLICK EDITABLE MS WORD (.doc) RATE LIST --- */
app.get('/download-price-list.doc', (_req, res) => {
/* --- 1-CLICK PRINTABLE CUSTOMER APPLICATION RECEIPT SLIP (/receipt/:tokenId) --- */
app.get('/receipt/:tokenId', (req, res) => {
  const tk = String(req.params.tokenId || '').trim().toUpperCase();
  const item = appTracker.find((a) => String(a.token || '').toUpperCase() === tk);
  if (!item) return res.status(404).type('text/plain').send('Token not found');
  const qrUrl = 'https://api.qrserver.com/v1/create-qr-code/?size=220x220&margin=1&data=' + encodeURIComponent(`https://wa.me/${BOT_WA}?text=${item.token}`);
  res.type('html').send(`<!doctype html><html lang="hi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Receipt ${escapeHtml(item.token)}</title><style>*{box-sizing:border-box;margin:0;padding:0}body{font-family:system-ui,'Noto Sans Devanagari',Arial;background:#0f172a;padding:20px;display:flex;flex-direction:column;align-items:center}.slip{width:360px;max-width:100%;background:#fff;color:#0f172a;border:2px solid #0b1e3a;border-radius:12px;padding:18px;box-shadow:0 12px 30px rgba(0,0,0,.4)}.hd{text-align:center;border-bottom:2px dashed #cbd5e1;padding-bottom:10px;margin-bottom:12px}.hd h2{color:#0b1e3a;font-size:19px}.hd p{font-size:11.5px;color:#475569;margin-top:3px}.tk{background:#0b1e3a;color:#fbbf24;text-align:center;padding:8px;border-radius:8px;font-size:20px;font-weight:800;margin-bottom:12px;letter-spacing:1px}.row{display:flex;justify-content:space-between;font-size:13px;padding:5px 0;border-bottom:1px solid #f1f5f9;gap:8px}.row span{color:#64748b}.row b{text-align:right}.qr{text-align:center;margin-top:14px;padding-top:10px;border-top:2px dashed #cbd5e1}.qr img{width:130px;height:130px}.qr p{font-size:11.5px;color:#334155;margin-top:6px}.ft{text-align:center;font-size:11px;color:#475569;margin-top:10px}.btn{margin-bottom:12px;background:#fbbf24;color:#081730;border:0;border-radius:8px;padding:9px 18px;font-weight:800;cursor:pointer}@media print{body{background:#fff;padding:0}.btn{display:none}.slip{box-shadow:none;border:1px solid #000}}</style></head><body><button class="btn" onclick="window.print()">🖨️ रसीद प्रिंट करें</button><div class="slip"><div class="hd"><h2>⭐ STAR E-MITRA &amp; SK-Emitra</h2><p>CSC Center • Bank of Baroda BC • IIBF Exam Center</p><p>आशीष मेडिकल के पास, कृष्णपुरी, किशनगढ़</p></div><div class="tk">टोकन: ${escapeHtml(item.token)}</div><div class="row"><span>ग्राहक:</span><b>${escapeHtml(item.customerName)}</b></div><div class="row"><span>मोबाइल:</span><b>${escapeHtml(item.customerPhone)}</b></div><div class="row"><span>सेवा:</span><b>${escapeHtml(item.service)}</b></div><div class="row"><span>स्टेटस:</span><b>${escapeHtml(item.status)}</b></div>${item.feeDue ? `<div class="row"><span>बकाया शुल्क:</span><b>${escapeHtml(item.feeDue)}</b></div>` : ''}${item.note ? `<div class="row"><span>विवरण:</span><b>${escapeHtml(item.note)}</b></div>` : ''}<div class="row"><span>तिथि:</span><b>${escapeHtml(item.createdAt)}</b></div><div class="qr"><img src="${qrUrl}" alt="Track QR"/><p>📱 WhatsApp पर स्टेटस जानने के लिए स्कैन करें<br>या <b>${escapeHtml(item.token)}</b> लिखकर <b>+91 80006 51016</b> पर भेजें</p></div><div class="ft">सहायता: ${OWNER_NUM} | ${OP2_NUM} • रोज़ 9AM–8PM</div></div></body></html>`);
});

/* =========================================================================
   CORE ROUTES, QR POSTER, BANNERS & SECURE META WEBHOOK
   ========================================================================= */
app.get('/', (_req, res) => {
  res.status(200).type('text/plain').send(`STAR E-MITRA & SK-Emitra Bot v12.0 LIVE! (${nowIST()})`);
});

app.get('/health', (_req, res) => {
  ensureTodayStats();
  res.json({
    ok: true,
    version: '12.0',
    sharpLoaded: Boolean(sharp),
    totalBanners: BANNER_KEYS.length,
    shopOpenNow: isShopOpenIST(),
    supabaseConnected: hasSupabase(),
    supabaseVerified: supabaseStatus.verified,
    supabaseLastError: supabaseStatus.lastError,
    googleSheetConnected: Boolean(GOOGLE_SHEET_WEBHOOK_URL),
    whatsappFlowActive: Boolean(WA_FLOW_ID),
    hmacSecurityActive: Boolean(META_APP_SECRET),
    customRatesCount: Object.keys(customRates).length,
    trackedAppsCount: appTracker.length,
    todayUsers: dailyStats.uniqueUsers.size,
    todayLeads: dailyStats.leadsCount,
    deliveryStats,
    uptimeSec: Math.round(process.uptime()),
    time: nowIST(),
  });
});

app.get('/qr-poster', (_req, res) => {
  const qrImgUrl = 'https://api.qrserver.com/v1/create-qr-code/?size=480x480&ecc=H&margin=2&data=' + encodeURIComponent(`https://wa.me/${BOT_WA}?text=Hi`);
  res.type('html').send(`<!doctype html><html lang="hi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>STAR E-MITRA QR Standee</title><style>*{box-sizing:border-box;margin:0;padding:0}body{font-family:system-ui,'Noto Sans Devanagari',Arial;background:#0f172a;color:#fff;padding:18px;display:flex;flex-direction:column;align-items:center}.bar{display:flex;gap:10px;margin-bottom:14px}.btn{border:0;border-radius:10px;padding:10px 18px;font-weight:700;cursor:pointer;text-decoration:none}.gold{background:#fbbf24;color:#081730}.green{background:#22c55e;color:#fff}.poster{width:210mm;max-width:100%;background:linear-gradient(160deg,#06132b,#0d2552 50%,#040d1e);border:4px solid #fbbf24;border-radius:18px;overflow:hidden;text-align:center}.top{height:10px;background:#fbbf24}.hd{padding:20px 18px 10px}h1{font-size:36px;color:#fde68a}.sub{color:#93c5fd;font-size:14px;font-weight:700;margin-top:6px}.cta{display:inline-block;background:#16a34a;color:#fff;padding:10px 20px;border-radius:12px;font-size:19px;font-weight:800;margin:14px 18px}.qrf{display:inline-block;background:#fbbf24;padding:6px;border-radius:20px;margin:6px auto 12px}.qrb{background:#fff;padding:16px;border-radius:16px}.qrb img{width:240px;height:240px;display:block}.num{margin-top:10px;background:#075e54;color:#fff;padding:6px 16px;border-radius:99px;font-weight:700}.grid{margin:10px 22px 16px;padding:14px;border:1.5px solid rgba(251,191,36,.35);border-radius:12px;background:rgba(255,255,255,.05);display:grid;grid-template-columns:1fr 1fr;gap:8px 14px;text-align:left;font-size:13.5px}.ft{background:rgba(0,0,0,.45);border-top:2px solid #fbbf24;padding:14px 18px;font-size:14px;color:#fde68a;font-weight:700}.ft p{margin-top:6px;color:#fff}@media print{body{background:#fff;padding:0;-webkit-print-color-adjust:exact;print-color-adjust:exact}.bar{display:none}.poster{border-radius:0}}</style></head><body><div class="bar"><button class="btn gold" onclick="window.print()">🖨️ Print / Save PDF</button><a class="btn green" href="${qrImgUrl}" download="STAR-EMITRA-QR.png" target="_blank">📥 QR PNG</a></div><div class="poster"><div class="top"></div><div class="hd"><h1>STAR E-MITRA &amp; SK-Emitra</h1><div class="sub">CSC CENTER • BANK OF BARODA BC • IIBF EXAM CENTER</div></div><div class="cta">📱 स्कैन करें — 🎤 बोलकर या 👁️ फ़ोटो भेजकर 24×7 जानकारी पाएं!</div><br><div class="qrf"><div class="qrb"><img src="${qrImgUrl}" alt="QR"><div class="num">WhatsApp Bot: +91 80006 51016</div></div></div><div class="grid"><div>✔ आधार मोबाइल लिंक व बाल आधार</div><div>✔ पैन, जन आधार, वोटर, आभा व PVC</div><div>✔ विवाह, जन्म, मृत्यु, जाति, आय, मूल</div><div>✔ पुलिस वेरिफिकेशन, जमाबंदी, ई-स्टाम्प</div><div>✔ ITR, उद्यम (MSME), BRN व PF निकासी</div><div>✔ सरकारी भर्ती फॉर्म, RS-CIT व IIBF सेन्टर</div><div>✔ पासपोर्ट, DL व IRCTC ट्रेन टिकट</div><div>✔ बैंक ऑफ़ बड़ौदा BC, AEPS, जीवन प्रमाण</div></div><div class="ft">📍 ${SHOP_ADDR_HI}<p>👤 शेख फ़िरोज़: ${OWNER_NUM} | 👤 कलीम: ${OP2_NUM} | ⏰ रोज़ 9AM–8PM</p></div></div></body></html>`);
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
    return res.status(500).send('banner_error');
  }
});

app.get('/preview-banners', (_req, res) => {
  const cards = BANNER_KEYS.map((k) => `<div class="card"><img loading="lazy" src="/banner/${k}.png?v=${BANNER_VERSION}_${bannerRev}" alt="${k}"/><div class="meta"><b>${k}</b><span>${BANNER_THEME[k].title}</span></div></div>`).join('');
  res.type('html').send(`<!doctype html><html><head><meta charset="utf-8"><title>STAR E-MITRA v12.0 — All ${BANNER_KEYS.length} Banners</title><style>body{font-family:system-ui;background:#041028;color:#fff;margin:0;padding:24px}h1{color:#fbbf24;margin:0 0 18px}.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(340px,1fr));gap:16px}.card{background:#0b1e3a;border-radius:12px;overflow:hidden;border:1px solid #1e293b}.card img{width:100%;display:block}.meta{padding:10px 14px;display:flex;justify-content:space-between;font-size:13px}.meta b{color:#fbbf24}</style></head><body><h1>STAR E-MITRA v12.0 — All ${BANNER_KEYS.length} Dedicated Service Banners</h1><div class="grid">${cards}</div></body></html>`);
});

app.get('/test-ai', async (req, res) => {
  const q = String(req.query.q || 'Neet exam result date');
  const session = { turns: [], lastCategory: 'welcome', lastTopicTitle: 'सामान्य' };
  const news = await researchLive(q).catch(() => []);
  const ai = await aiResearch(q, session, news);
  res.json({ ok: ai.ok, query: q, today: nowIST(), modelUsed: ai.model || null, result: ai.ok ? ai : fallbackFromNews(q, news, session) });
});

function verifyMetaSignature(req) {
  if (!META_APP_SECRET) return true;
  const sig = req.headers['x-hub-signature-256'];
  if (!sig || !req.rawBody) return false;
  const expected = 'sha256=' + crypto.createHmac('sha256', META_APP_SECRET).update(req.rawBody).digest('hex');
  try {
    return crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected));
  } catch {
    return false;
  }
}

app.get('/webhook', (req, res) => {
  if (req.query['hub.mode'] === 'subscribe' && req.query['hub.verify_token'] === VERIFY_TOKEN) {
    return res.status(200).send(String(req.query['hub.challenge'] || ''));
  }
  return res.sendStatus(403);
});

app.post('/webhook', (req, res) => {
  if (!verifyMetaSignature(req)) {
    log('⚠️ Rejected webhook: Invalid HMAC-SHA256 signature');
    return res.sendStatus(401);
  }
  res.sendStatus(200);
  try {
    const body = req.body;
    if (!body || body.object !== 'whatsapp_business_account') return;
    for (const entry of body.entry || []) {
      for (const ch of entry.changes || []) {
        const v = ch.value || {};
        if (Array.isArray(v.statuses)) {
          for (const st of v.statuses) {
            const errTxt = st.errors?.[0]?.title || st.errors?.[0]?.message || '';
            updateMessageStatus(st.id, st.status, errTxt).catch(() => {});
          }
        }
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
  log(`🚀 STAR E-MITRA & SK-Emitra v12.0 LIVE on port ${PORT} | banners=${BANNER_KEYS.length} | sharp=${Boolean(sharp)} | supabase=${hasSupabase()}`);
  hydrateFromSupabase().then(() => loadSavedNoticeFromSheet()).catch(() => {});
  (async () => {
    if (!sharp) return;
    try {
      for (const k of ['welcome', 'govt_jobs', 'contact', 'pan_card', 'marriage']) {
        await getBannerBuffer(k);
      }
      log('Priority banners ready ✅');
    } catch (e) {
      log('pre-warm warn:', e.message);
    }
  })();
});