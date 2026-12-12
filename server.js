/* =========================================================================
   STAR E-MITRA & CSC CENTER — WhatsApp Business Bot (v7.0 Production)
   Owner: Shekh Firoz
   Address: Near Bade Ganesh Mandir, Krishnapuri Rd, Patel Nagar,
            Prithviraj Nagar, Madanganj, Kishangarh, Ajmer, Rajasthan - 305801
   Coordinates: 26.577486, 74.838831 | Plus Code: HRGQ+XGW
   Timings: Daily 9:00 AM - 8:00 PM
   Website: https://shekh-firoz.netlify.app/
   Bot Number: +91 80006 51016 | Escalation: +91 78499 40660
   ========================================================================= */

'use strict';

const express = require('express');
const fs = require('fs');
const path = require('path');

// Crash-proof sharp import: even if native binary fails, bot stays 100% online
let sharp = null;
try {
  sharp = require('sharp');
} catch (err) {
  console.warn('[WARN] sharp failed to load, falling back to text headers:', err.message);
}

/* -------------------------------------------------------------------------
   ENVIRONMENT & CONSTANTS
   ------------------------------------------------------------------------- */
const PORT = process.env.PORT || 3000;
const WHATSAPP_TOKEN = (process.env.WHATSAPP_TOKEN || '').trim();
const PHONE_NUMBER_ID = (process.env.PHONE_NUMBER_ID || '').trim();
const VERIFY_TOKEN = (process.env.VERIFY_TOKEN || 'staremitra2026').trim();
const GEMINI_API_KEY = (process.env.GEMINI_API_KEY || '').trim();
const GRAPH_VERSION = 'v22.0';
const GRAPH_BASE = `https://graph.facebook.com/${GRAPH_VERSION}`;
const HOSTED_URL = (
  process.env.RENDER_EXTERNAL_URL || 'https://star-emitra-bot.onrender.com'
).replace(/\/+$/, '');

const OWNER_WA = '917849940660';
const OWNER_NUMBER_DISPLAY = '+91 78499 40660';
const SHOP_LAT = 26.577486;
const SHOP_LNG = 74.838831;
const SHOP_PLUS_CODE = 'HRGQ+XGW';
const SHOP_ADDRESS =
  'Near Bade Ganesh Mandir, Krishnapuri Rd, Patel Nagar, Prithviraj Nagar, Madanganj, Kishangarh, Ajmer, Rajasthan - 305801';
const SHOP_MAPS_URL = `https://www.google.com/maps?q=${SHOP_LAT},${SHOP_LNG}`;
const SHOP_WEBSITE = 'https://shekh-firoz.netlify.app/';
const BRAND_FOOTER = '⭐ STAR E-MITRA • 24×7 स्मार्ट सहायक • किशनगढ़';
const BANNER_VERSION = 'v71';
const CUSTOM_BANNERS_DIR = path.join(__dirname, 'banners');

/* -------------------------------------------------------------------------
   GLOBAL STATE
   ------------------------------------------------------------------------- */
const seenMessages = new Set();
const SEEN_MAX = 500;
const sessions = new Map();
const SESSION_TTL_MS = 6 * 60 * 60 * 1000;
const bannerCache = new Map();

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

function todayISOIST() {
  const ist = new Date(Date.now() + 5.5 * 60 * 60 * 1000);
  const y = ist.getUTCFullYear();
  const m = String(ist.getUTCMonth() + 1).padStart(2, '0');
  const d = String(ist.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function safeTruncate(str, max) {
  if (!str) return '';
  const s = String(str).trim();
  if (s.length <= max) return s;
  let cut = s.slice(0, Math.max(0, max - 2)).trimEnd();
  // Balance unclosed * bold markers on the truncated string itself
  let open = false;
  for (const ch of cut) {
    if (ch === '*') open = !open;
  }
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
    const first = seenMessages.values().next().value;
    seenMessages.delete(first);
  }
  return true;
}

function getSession(waId) {
  const s = sessions.get(waId);
  if (!s || Date.now() - s.updatedAt > SESSION_TTL_MS) {
    const fresh = {
      turns: [],
      lastCategory: 'welcome',
      lastTopicTitle: 'ई-मित्र डिजिटल सेवा',
      lastTopicEn: 'E-Mitra Service',
      updatedAt: Date.now(),
    };
    sessions.set(waId, fresh);
    return fresh;
  }
  return s;
}

function pushTurn(waId, userText, modelText) {
  const s = getSession(waId);
  if (userText) s.turns.push({ role: 'user', text: userText });
  if (modelText) s.turns.push({ role: 'model', text: modelText });
  if (s.turns.length > 12) s.turns = s.turns.slice(-12);
  s.updatedAt = Date.now();
}

setInterval(() => {
  const now = Date.now();
  for (const [k, v] of sessions) {
    if (now - v.updatedAt > SESSION_TTL_MS) sessions.delete(k);
  }
}, 15 * 60 * 1000).unref?.();

/* -------------------------------------------------------------------------
   WHATSAPP CLOUD API HELPERS (STRICT META GUARDRAILS)
   ------------------------------------------------------------------------- */
async function waPost(payload) {
  if (!WHATSAPP_TOKEN || !PHONE_NUMBER_ID) {
    log('WA send skipped: missing WHATSAPP_TOKEN or PHONE_NUMBER_ID');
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
      log('WA post error:', res.status, JSON.stringify(json).slice(0, 400));
      return { ok: false, status: res.status, json };
    }
    return { ok: true, json };
  } catch (e) {
    clearTimeout(t);
    log('WA post exception:', e.message);
    return { ok: false, error: e.message };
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

async function sendText(to, body) {
  return waPost({
    messaging_product: 'whatsapp',
    recipient_type: 'individual',
    to,
    type: 'text',
    text: { preview_url: false, body: safeTruncate(body, 3800) },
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
      name: 'STAR E-MITRA & CSC CENTER',
      address: SHOP_ADDRESS,
    },
  });
}

async function sendContactCard(to) {
  return waPost({
    messaging_product: 'whatsapp',
    to,
    type: 'contacts',
    contacts: [
      {
        name: {
          formatted_name: 'STAR E-MITRA (Shekh Firoz)',
          first_name: 'Shekh',
          last_name: 'Firoz',
        },
        org: {
          company: 'STAR E-MITRA & CSC CENTER',
          title: 'Authorized E-Mitra & CSC Operator',
        },
        phones: [
          {
            phone: '+917849940660',
            type: 'WORK',
            wa_id: OWNER_WA,
          },
        ],
        addresses: [
          {
            street: 'Near Bade Ganesh Mandir, Krishnapuri Rd',
            city: 'Kishangarh',
            state: 'Rajasthan',
            zip: '305801',
            country: 'India',
            country_code: 'IN',
            type: 'WORK',
          },
        ],
        urls: [
          { url: SHOP_WEBSITE, type: 'WORK' },
          { url: SHOP_MAPS_URL, type: 'WORK' },
        ],
      },
    ],
  });
}

async function sendCtaUrl(to, { imageLink, headerText, bodyText, ctaText, url }) {
  const interactive = {
    type: 'cta_url',
    body: { text: safeTruncate(bodyText, 1020) },
    footer: { text: safeTruncate(BRAND_FOOTER, 60) },
    action: {
      name: 'cta_url',
      parameters: {
        display_text: safeTruncate(ctaText, 20),
        url,
      },
    },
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
      header: { type: 'text', text: safeTruncate(headerText || 'STAR E-MITRA सहायता', 60) },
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
      reply: {
        id: String(b.id).slice(0, 250),
        title: safeTruncate(String(b.title), 20),
      },
    });
  }
  return out;
}

async function sendButtons(to, { imageLink, headerText, bodyText, footerText, buttons }) {
  const cleanButtons = sanitizeButtons(buttons);
  if (cleanButtons.length === 0) {
    return sendText(to, bodyText || headerText || '');
  }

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
    log('Image header failed, retrying with text header');
    const alt = {
      ...interactive,
      header: { type: 'text', text: safeTruncate(headerText || '⭐ STAR E-MITRA', 60) },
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

// Meta Cloud API: List messages ONLY allow header.type = "text" (NEVER image)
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
      cleanSections.push({
        title: safeTruncate(String(sec.title || ''), 24),
        rows,
      });
    }
  }

  if (cleanSections.length === 0) return sendText(to, bodyText || '');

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
   STUDIO SVG -> PNG BANNER GENERATOR (PURE ASCII TEXT = ZERO BROKEN BOXES)
   ========================================================================= */
const BANNER_KEYS = [
  'welcome', 'jobs', 'birth', 'marriage', 'caste', 'income_domicile',
  'cards', 'passport_dl', 'schemes', 'banking', 'csc', 'contact',
];

const BANNER_THEME = {
  welcome: {
    gradient: ['#081730', '#16356b', '#091b38'],
    accent: '#fbbf24',
    title: 'STAR E-MITRA & CSC CENTER',
    subtitle: 'Govt Jobs | Certificates | Cards | Banking | CSC',
    pill: '24x7 SMART ASSISTANT',
    icon: 'star',
  },
  jobs: {
    gradient: ['#1a1345', '#4c1d95', '#17113b'],
    accent: '#fb923c',
    title: 'GOVERNMENT JOBS & EXAMS',
    subtitle: 'RPSC | RSSB | REET | CET | SSC | Railway | SSO OTR',
    pill: 'LIVE EXAM UPDATES',
    icon: 'briefcase',
  },
  birth: {
    gradient: ['#053b2c', '#065f46', '#02261d'],
    accent: '#6ee7b7',
    title: 'BIRTH & DEATH CERTIFICATE',
    subtitle: 'Pehchan Portal | New Registration | Name Correction',
    pill: 'PEHCHAN PORTAL',
    icon: 'baby',
  },
  marriage: {
    gradient: ['#6b1036', '#be185d', '#450721'],
    accent: '#fde68a',
    title: 'MARRIAGE CERTIFICATE',
    subtitle: 'Vivah Praman Patra | Rajasthan Govt Registration',
    pill: 'OFFICIAL SERVICE',
    icon: 'rings',
  },
  caste: {
    gradient: ['#3b1d06', '#92400e', '#1f1207'],
    accent: '#fcd34d',
    title: 'CASTE & EWS CERTIFICATE',
    subtitle: 'OBC | SC | ST | MBC | EWS - State & Central Format',
    pill: 'REVENUE DEPARTMENT',
    icon: 'shield',
  },
  income_domicile: {
    gradient: ['#0a3d5c', '#0369a1', '#072a40'],
    accent: '#67e8f9',
    title: 'INCOME & DOMICILE',
    subtitle: 'Aay Praman (1 & 4 Page) | Mool Niwas | Bonafide',
    pill: 'CITIZEN CERTIFICATES',
    icon: 'document',
  },
  cards: {
    gradient: ['#1a2333', '#334155', '#0f172a'],
    accent: '#facc15',
    title: 'JAN AADHAAR • PAN • PVC',
    subtitle: 'New Card | Correction | 5-Min HD PVC Card Print',
    pill: 'INSTANT SMART CARD',
    icon: 'chip',
  },
  passport_dl: {
    gradient: ['#0c1a38', '#1e40af', '#071024'],
    accent: '#93c5fd',
    title: 'PASSPORT & DRIVING DL',
    subtitle: 'Fresh / Renewal Passport | RTO RJ-42 Learning & DL',
    pill: 'TRAVEL & RTO DESK',
    icon: 'globe',
  },
  schemes: {
    gradient: ['#114023', '#15803d', '#062613'],
    accent: '#fde68a',
    title: 'PENSION & AYUSHMAN CARD',
    subtitle: 'Social Pension | e-KYC | SJE Scholarship | Ayushman',
    pill: 'WELFARE SCHEMES',
    icon: 'medshield',
  },
  banking: {
    gradient: ['#26236b', '#4338ca', '#181647'],
    accent: '#4ade80',
    title: 'BANKING & AEPS POINT',
    subtitle: 'Bank of Baroda BC | Aadhaar Cash Out | Bill Payment',
    pill: 'BANK OF BARODA BC',
    icon: 'bank',
  },
  csc: {
    gradient: ['#3d1778', '#6d28d9', '#250d4d'],
    accent: '#fbbf24',
    title: 'RS-CIT & COMPUTER LAB',
    subtitle: 'RS-CIT | Tally Prime GST | CCC | Basic Computer',
    pill: 'CSC ACADEMY CENTER',
    icon: 'laptop',
  },
  contact: {
    gradient: ['#661616', '#b91c1c', '#3d0909'],
    accent: '#fde68a',
    title: 'VISIT STAR E-MITRA SHOP',
    subtitle: 'Near Bade Ganesh Mandir, Krishnapuri, Kishangarh',
    pill: 'OPEN 9AM - 8PM DAILY',
    icon: 'pin',
  },
};

function iconSvg(name, accent) {
  const a = accent;
  switch (name) {
    case 'star':
      return `<path d="M50 8 L60 40 L94 40 L66 60 L77 92 L50 73 L23 92 L34 60 L6 40 L40 40 Z" fill="${a}" stroke="#fff" stroke-width="2" stroke-linejoin="round"/>`;
    case 'briefcase':
      return `<rect x="14" y="34" width="72" height="46" rx="6" fill="${a}" stroke="#fff" stroke-width="2"/><rect x="36" y="22" width="28" height="14" rx="3" fill="none" stroke="${a}" stroke-width="4"/><path d="M40 58 l10 10 l20 -20" stroke="#0b1e3a" stroke-width="6" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`;
    case 'baby':
      return `<rect x="22" y="14" width="56" height="72" rx="8" fill="${a}" stroke="#fff" stroke-width="2"/><path d="M34 34 H66 M34 48 H66 M34 62 H54" stroke="#0b1e3a" stroke-width="4" stroke-linecap="round"/><circle cx="72" cy="70" r="14" fill="#fbbf24" stroke="#0b1e3a" stroke-width="3"/>`;
    case 'rings':
      return `<circle cx="38" cy="56" r="22" fill="none" stroke="${a}" stroke-width="7"/><circle cx="62" cy="56" r="22" fill="none" stroke="#ffffff" stroke-width="7"/><polygon points="62,20 72,32 62,42 52,32" fill="${a}"/>`;
    case 'shield':
      return `<path d="M50 12 L82 24 L82 52 Q82 78 50 90 Q18 78 18 52 L18 24 Z" fill="${a}" stroke="#fff" stroke-width="2"/><path d="M36 52 l10 10 l20 -22" stroke="#0b1e3a" stroke-width="6" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`;
    case 'document':
      return `<path d="M26 12 L64 12 L78 26 L78 88 L26 88 Z" fill="${a}" stroke="#fff" stroke-width="2"/><path d="M64 12 L64 26 L78 26" fill="none" stroke="#0b1e3a" stroke-width="3"/><path d="M38 44 H66 M38 56 H66 M38 68 H56" stroke="#0b1e3a" stroke-width="4" stroke-linecap="round"/>`;
    case 'chip':
      return `<rect x="14" y="26" width="72" height="48" rx="8" fill="${a}" stroke="#fff" stroke-width="2"/><rect x="24" y="40" width="18" height="14" rx="3" fill="#0b1e3a"/><path d="M50 42 H76 M50 54 H70" stroke="#0b1e3a" stroke-width="4" stroke-linecap="round"/>`;
    case 'globe':
      return `<circle cx="50" cy="50" r="34" fill="none" stroke="${a}" stroke-width="4"/><ellipse cx="50" cy="50" rx="15" ry="34" fill="none" stroke="${a}" stroke-width="3"/><path d="M16 50 H84 M24 34 H76 M24 66 H76" stroke="${a}" stroke-width="3"/>`;
    case 'medshield':
      return `<path d="M50 12 L82 24 L82 52 Q82 78 50 90 Q18 78 18 52 L18 24 Z" fill="${a}" stroke="#fff" stroke-width="2"/><path d="M50 32 V68 M32 50 H68" stroke="#0b1e3a" stroke-width="8" stroke-linecap="round"/>`;
    case 'bank':
      return `<path d="M50 12 L88 34 L12 34 Z" fill="${a}"/><rect x="20" y="40" width="8" height="38" fill="${a}"/><rect x="36" y="40" width="8" height="38" fill="${a}"/><rect x="56" y="40" width="8" height="38" fill="${a}"/><rect x="72" y="40" width="8" height="38" fill="${a}"/><rect x="12" y="80" width="76" height="8" fill="${a}"/>`;
    case 'laptop':
      return `<rect x="18" y="24" width="64" height="42" rx="4" fill="${a}"/><rect x="24" y="30" width="52" height="30" rx="2" fill="#0b1e3a"/><rect x="10" y="70" width="80" height="8" rx="3" fill="${a}"/>`;
    case 'pin':
      return `<path d="M50 8 C34 8 22 20 22 36 C22 58 50 92 50 92 C50 92 78 58 78 36 C78 20 66 8 50 8 Z" fill="${a}" stroke="#fff" stroke-width="2"/><circle cx="50" cy="36" r="11" fill="#0b1e3a"/>`;
    default:
      return `<circle cx="50" cy="50" r="30" fill="${a}"/>`;
  }
}

function buildBannerSvg(key) {
  const t = BANNER_THEME[key] || BANNER_THEME.welcome;
  const [c1, c2, c3] = t.gradient;
  const accent = t.accent;
  const W = 1200;
  const H = 628;
  const esc = (s) =>
    String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

  const title = esc(t.title);
  const subtitle = esc(t.subtitle);
  const pill = esc(t.pill);
  const icon = iconSvg(t.icon, accent);
  const titleSize = title.length > 24 ? 50 : title.length > 19 ? 56 : 62;
  const pillWidth = Math.max(240, pill.length * 14 + 48);

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="${c1}"/>
      <stop offset="0.55" stop-color="${c2}"/>
      <stop offset="1" stop-color="${c3}"/>
    </linearGradient>
    <radialGradient id="glow" cx="0.86" cy="0.38" r="0.55">
      <stop offset="0" stop-color="${accent}" stop-opacity="0.30"/>
      <stop offset="1" stop-color="${accent}" stop-opacity="0"/>
    </radialGradient>
    <pattern id="grid" width="44" height="44" patternUnits="userSpaceOnUse">
      <path d="M44 0 L0 0 0 44" fill="none" stroke="#ffffff" stroke-opacity="0.06" stroke-width="1"/>
    </pattern>
  </defs>

  <rect width="${W}" height="${H}" fill="url(#bg)"/>
  <rect width="${W}" height="${H}" fill="url(#grid)"/>
  <rect width="${W}" height="${H}" fill="url(#glow)"/>
  <rect x="0" y="0" width="${W}" height="10" fill="${accent}"/>

  <!-- Left Accent Bar -->
  <rect x="52" y="72" width="8" height="420" rx="4" fill="${accent}"/>

  <!-- Status Pill -->
  <rect x="82" y="76" rx="22" ry="22" width="${pillWidth}" height="44" fill="${accent}" fill-opacity="0.18" stroke="${accent}" stroke-width="2"/>
  <text x="106" y="105" font-family="DejaVu Sans, Liberation Sans, Arial, sans-serif" font-size="20" font-weight="700" fill="${accent}" letter-spacing="1.5">${pill}</text>

  <!-- Title & Subtitle -->
  <text x="82" y="232" font-family="DejaVu Sans, Liberation Sans, Arial, sans-serif" font-size="${titleSize}" font-weight="800" fill="#ffffff">${title}</text>
  <rect x="82" y="258" width="160" height="5" rx="2.5" fill="${accent}"/>
  <text x="82" y="316" font-family="DejaVu Sans, Liberation Sans, Arial, sans-serif" font-size="25" font-weight="500" fill="#e2e8f0">${subtitle}</text>

  <!-- Brand Info -->
  <text x="82" y="418" font-family="DejaVu Sans, Liberation Sans, Arial, sans-serif" font-size="26" font-weight="800" fill="${accent}">STAR E-MITRA &amp; CSC CENTER</text>
  <text x="82" y="458" font-family="DejaVu Sans, Liberation Sans, Arial, sans-serif" font-size="20" font-weight="500" fill="#cbd5e1">Near Bade Ganesh Mandir, Krishnapuri, Kishangarh (Raj.)</text>
  <text x="82" y="490" font-family="DejaVu Sans, Liberation Sans, Arial, sans-serif" font-size="18" font-weight="500" fill="#94a3b8">Authorized Digital Seva Desk  |  Daily 9:00 AM - 8:00 PM</text>

  <!-- Right Medallion with Custom Icon -->
  <circle cx="995" cy="276" r="126" fill="#000000" fill-opacity="0.32" stroke="${accent}" stroke-width="5"/>
  <circle cx="995" cy="276" r="108" fill="none" stroke="#ffffff" stroke-opacity="0.30" stroke-width="2"/>
  <g transform="translate(915, 196) scale(1.6)">${icon}</g>
  <text x="995" y="440" text-anchor="middle" font-family="DejaVu Sans, Liberation Sans, Arial, sans-serif" font-size="16" font-weight="700" fill="${accent}" letter-spacing="1.5">OFFICIAL DESK</text>

  <!-- Bottom Strip -->
  <rect x="0" y="${H - 50}" width="${W}" height="50" fill="#000000" fill-opacity="0.38"/>
  <text x="52" y="${H - 18}" font-family="DejaVu Sans, Liberation Sans, Arial, sans-serif" font-size="18" font-weight="700" fill="${accent}">STAR E-MITRA &amp; CSC CENTER</text>
  <text x="${W - 52}" y="${H - 18}" text-anchor="end" font-family="DejaVu Sans, Liberation Sans, Arial, sans-serif" font-size="17" font-weight="600" fill="#e2e8f0">KRISHNAPURI RD, MADANGANJ, KISHANGARH - 305801</text>
</svg>`;
}

async function getBannerBuffer(key) {
  const safeKey = BANNER_THEME[key] ? key : 'welcome';
  const customFile = path.join(CUSTOM_BANNERS_DIR, `${safeKey}.png`);
  if (fs.existsSync(customFile)) {
    return fs.readFileSync(customFile);
  }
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
   OFFICIAL RAJASTHAN E-MITRA SERVICE CATALOG
   ========================================================================= */
const SERVICES = {
  jobs: {
    category: 'jobs',
    titleHi: 'सरकारी नौकरी व परीक्षा अपडेट',
    titleEn: 'Government Jobs & Exams',
    quick:
      '*🔥 सरकारी नौकरी व परीक्षा अपडेट*\n\n' +
      '• RPSC, RSSB, REET, CET, SSC, Railway, Police, Patwari, VDO\n' +
      '• नई भर्तियाँ, रिज़ल्ट, एडमिट कार्ड, सिलेबस व लास्ट डेट\n' +
      '• SSO OTR रजिस्ट्रेशन व प्रोफ़ाइल अपडेट\n\n' +
      '*ज़रूरी दस्तावेज़:*\n' +
      '• SSO ID / OTR व 10वीं/12वीं मार्कशीट\n' +
      '• जाति / EWS / मूल निवास प्रमाण पत्र\n' +
      '• रंगीन पासपोर्ट फोटो व हस्ताक्षर\n\n' +
      '💬 किसी खास परीक्षा की तारीख या रिज़ल्ट जानने के लिए उसका नाम लिखकर पूछें!\n' +
      '💡 *सुझाव:* नौकरी फॉर्म के साथ SSO OTR व जाति प्रमाण पत्र एक ही दिन में बनवा सकते हैं।',
  },
  birth: {
    category: 'birth',
    titleHi: 'जन्म व मृत्यु प्रमाण पत्र',
    titleEn: 'Birth & Death Certificate',
    quick:
      '*📜 जन्म व मृत्यु प्रमाण पत्र (पहचान पोर्टल)*\n\n' +
      '*जन्म प्रमाण पत्र दस्तावेज़:*\n' +
      '• अस्पताल का जन्म रिकॉर्ड / डिस्चार्ज स्लिप\n' +
      '• माता-पिता का आधार कार्ड व जन आधार कार्ड\n' +
      '• विवाह प्रमाण पत्र / राशन कार्ड (यदि उपलब्ध)\n' +
      '• _1 वर्ष से पुराने जन्म पर शपथ पत्र व स्कूल रिकॉर्ड अनिवार्य_\n\n' +
      '*मृत्यु प्रमाण पत्र हेतु:* अस्पताल रिकॉर्ड, मृतक व आवेदक का आधार कार्ड\n\n' +
      '💡 *सुझाव:* जन्म प्रमाण पत्र के साथ बच्चे का *जन आधार अपडेट* व *बाल आधार* भी बनवाएँ।',
  },
  marriage: {
    category: 'marriage',
    titleHi: 'विवाह प्रमाण पत्र',
    titleEn: 'Marriage Certificate',
    quick:
      '*💍 विवाह प्रमाण पत्र (राजस्थान सरकार)*\n\n' +
      '*दस्तावेज़ चेकलिस्ट:*\n' +
      '• वर व वधू दोनों का आधार कार्ड व जन आधार कार्ड\n' +
      '• आयु प्रमाण (10वीं की मार्कशीट या जन्म प्रमाण पत्र)\n' +
      '• शादी का कार्ड / निकाहनामा + शादी की 2 संयुक्त फोटो\n' +
      '• 2 गवाहों (Witness) के आधार कार्ड व पासपोर्ट फोटो\n\n' +
      '⏱️ *अनुमानित समय:* 7 से 15 कार्यदिवस (Pehchan Portal)\n' +
      '💡 *सुझाव:* विवाह प्रमाण पत्र के बाद पत्नी का नाम *जन आधार* में जुड़वाने व *आधार पता* अपडेट करवाने की सुविधा भी उपलब्ध है।',
  },
  caste: {
    category: 'caste',
    titleHi: 'जाति व EWS प्रमाण पत्र',
    titleEn: 'Caste & EWS Certificate',
    quick:
      '*🏛️ जाति व EWS प्रमाण पत्र (State & Central)*\n\n' +
      '*दस्तावेज़ चेकलिस्ट:*\n' +
      '• आवेदक का आधार कार्ड, जन आधार व 2 पासपोर्ट फोटो\n' +
      '• पिता का जाति प्रमाण पत्र / पुराना ज़मीन रिकॉर्ड\n' +
      '• 10वीं की मार्कशीट, राशन कार्ड व मूल निवास\n' +
      '• EWS हेतु आय प्रमाण पत्र अनिवार्य\n' +
      '• 2 राजपत्रित अधिकारियों के हस्ताक्षर वाला फॉर्म\n\n' +
      '⏱️ *अनुमानित समय:* 5 से 10 कार्यदिवस\n' +
      '💡 *सुझाव:* सरकारी भर्तियों के लिए जाति, आय व मूल निवास एक साथ तैयार रखें।',
  },
  income_domicile: {
    category: 'income_domicile',
    titleHi: 'आय व मूल निवास प्रमाण पत्र',
    titleEn: 'Income & Domicile Certificate',
    quick:
      '*📄 आय व मूल निवास प्रमाण पत्र*\n\n' +
      '*आय प्रमाण पत्र (1 व 4 पेज):*\n' +
      '• मुखिया का आधार, जन आधार, फोटो व स्वघोषणा फॉर्म (नोटरी सुविधा उपलब्ध)\n\n' +
      '*मूल निवास / बोनाफाइड प्रमाण पत्र:*\n' +
      '• आधार कार्ड, जन आधार, 2 फोटो व 10 वर्ष पुराना निवास प्रमाण (राशन कार्ड / बिजली बिल / मार्कशीट)\n' +
      '• 2 राजपत्रित अधिकारियों के हस्ताक्षर वाला फॉर्म\n\n' +
      '⏱️ *आय प्रमाण:* 1-2 दिन | *मूल निवास:* 5-10 दिन\n' +
      '💡 *सुझाव:* छात्रवृत्ति व भर्ती फॉर्म के लिए आय + मूल निवास एक साथ बनवाएँ।',
  },
  cards: {
    category: 'cards',
    titleHi: 'जन आधार, पैन कार्ड व PVC प्रिंट',
    titleEn: 'Jan Aadhaar, PAN & PVC Print',
    quick:
      '*🪪 जन आधार • पैन कार्ड • 5-मिनट HD PVC प्रिंट*\n\n' +
      '• *पैन कार्ड (NSDL/UTI):* आधार + 2 फोटो (आधार से मोबाइल लिंक हो तो 2-3 दिन में E-PAN)\n' +
      '• *जन आधार:* नया कार्ड, नाम जोड़ना/हटाना, बैंक व मोबाइल अपडेट\n' +
      '• *HD PVC प्लास्टिक कार्ड प्रिंट:* आधार, PAN, वोटर ID, आयुष्मान, RC व DL मात्र 5 मिनट में\n\n' +
      '💡 *सुझाव:* ATM जैसा मज़बूत वाटरप्रूफ PVC प्रिंट तुरंत प्राप्त करें।',
  },
  passport_dl: {
    category: 'passport_dl',
    titleHi: 'पासपोर्ट व ड्राइविंग लाइसेंस',
    titleEn: 'Passport & Driving License',
    quick:
      '*🛂 पासपोर्ट व ड्राइविंग लाइसेंस (RTO RJ-42)*\n\n' +
      '*पासपोर्ट (नया / रिन्यूअल):*\n' +
      '• आधार कार्ड, पैन कार्ड व 10वीं की मार्कशीट (ECNR हेतु) / जन्म प्रमाण पत्र\n\n' +
      '*ड्राइविंग लाइसेंस (Bike / Car):*\n' +
      '• आधार कार्ड (आयु 18+), मोबाइल नंबर व 10वीं मार्कशीट\n' +
      '• घर बैठे ऑनलाइन लर्निंग लाइसेंस टेस्ट की सुविधा\n\n' +
      '💡 *सुझाव:* पासपोर्ट अपॉइंटमेंट व RTO स्लॉट बुकिंग हमारे सेंटर पर तुरंत होती है।',
  },
  schemes: {
    category: 'schemes',
    titleHi: 'पेंशन, छात्रवृत्ति व आयुष्मान',
    titleEn: 'Pension, Scholarship & Ayushman',
    quick:
      '*👵 पेंशन • e-KYC • छात्रवृत्ति • आयुष्मान कार्ड*\n\n' +
      '• *सामाजिक सुरक्षा पेंशन:* वृद्धावस्था, विधवा व दिव्यांग पेंशन आवेदन व वार्षिक e-KYC\n' +
      '• *आयुष्मान कार्ड:* जन आधार व आधार OTP/बायोमेट्रिक से नया कार्ड व तुरंत PVC प्रिंट\n' +
      '• *छात्रवृत्ति (SJE):* जन आधार, आय प्रमाण, मार्कशीट व फीस रसीद\n\n' +
      '💡 *सुझाव:* पेंशन वार्षिक सत्यापन (e-KYC) समय पर करवाएँ ताकि पेंशन निरंतर आती रहे।',
  },
  banking: {
    category: 'banking',
    titleHi: 'बैंकिंग, AEPS व बिल भुगतान',
    titleEn: 'Banking, AEPS & Bill Payment',
    quick:
      '*🏦 बैंकिंग व AEPS सेवाएँ (Bank of Baroda BC)*\n\n' +
      '• *AEPS कैश निकासी:* अंगूठा लगाकर किसी भी बैंक से पैसे निकालें व बैलेंस चेक करें\n' +
      '• *मनी ट्रांसफर (IMPS/NEFT):* किसी भी खाते में तुरंत सुरक्षित पैसे भेजें\n' +
      '• *बिल भुगतान:* बिजली, पानी, गैस, मोबाइल, DTH व FASTag रिचार्ज\n\n' +
      '💡 *सुझाव:* हर लेनदेन की पक्की प्रिंटेड रसीद तुरंत प्राप्त करें।',
  },
  csc: {
    category: 'csc',
    titleHi: 'RS-CIT व कंप्यूटर कोर्स',
    titleEn: 'RS-CIT & Computer Courses',
    quick:
      '*💻 RS-CIT व कंप्यूटर कोर्स (CSC Academy)*\n\n' +
      '• *RS-CIT* (राजस्थान सरकारी भर्तियों हेतु अनिवार्य)\n' +
      '• *Tally Prime with GST*, *Basic Computer*, *CCC* व *Typing*\n\n' +
      '*एडमिशन दस्तावेज़:* 10वीं मार्कशीट, आधार कार्ड व 2 पासपोर्ट फोटो\n' +
      '💡 *सुझाव:* हर महीने नए बैच शुरू होते हैं — सरकारी नौकरी की तैयारी के साथ RS-CIT पूरा करें।',
  },
  contact: {
    category: 'contact',
    titleHi: 'दुकान पता व लोकेशन',
    titleEn: 'Shop Location & Timings',
    quick:
      '*📍 STAR E-MITRA & CSC CENTER*\n\n' +
      `• *पता:* ${SHOP_ADDRESS}\n` +
      `• *Plus Code:* ${SHOP_PLUS_CODE}\n` +
      '• *समय:* प्रतिदिन सुबह 9:00 से रात 8:00 बजे तक\n' +
      `• *वेबसाइट:* ${SHOP_WEBSITE}\n\n` +
      '👇 _नीचे लाइव गूगल मैप पिन भेजा गया है, 1 टैप में सीधे दुकान का रास्ता देखें!_',
  },
};

/* =========================================================================
   MENUS, UX BUTTONS & ESCALATION FLOW
   ========================================================================= */
function mainListMenu(to, customerName) {
  const greet = customerName ? `*${customerName} जी*, ` : '';
  return sendListMenu(to, {
    headerText: '⭐ STAR E-MITRA • डिजिटल मेनू',
    bodyText:
      `🙏 नमस्ते ${greet}नीचे दी गई सूची से अपनी सेवा चुनें।\n\n` +
      `💬 आप किसी भी *सरकारी नौकरी, एग्जाम डेट, रिज़ल्ट, एडमिट कार्ड या दस्तावेज़* के बारे में सीधे लिखकर भी पूछ सकते हैं:`,
    footerText: BRAND_FOOTER,
    buttonLabel: '📋 सेवाएँ चुनें',
    sections: [
      {
        title: 'नौकरी व प्रमाण पत्र',
        rows: [
          { id: 'svc_jobs', title: '🔥 सरकारी नौकरी', description: 'RPSC, RSSB, CET, REET, SSC, Railway + SSO OTR' },
          { id: 'svc_birth', title: '📜 जन्म/मृत्यु प्रमाण', description: 'पहचान पोर्टल — जन्म व मृत्यु प्रमाण पत्र' },
          { id: 'svc_marriage', title: '💍 विवाह प्रमाण पत्र', description: 'Marriage Certificate — आवश्यक दस्तावेज़' },
          { id: 'svc_caste', title: '🏛️ जाति व EWS प्रमाण', description: 'OBC, SC, ST, MBC, EWS — राज्य व केंद्र' },
          { id: 'svc_income', title: '📄 आय व मूल निवास', description: 'आय प्रमाण (1 व 4 पेज) + मूल निवास' },
        ],
      },
      {
        title: 'कार्ड, योजना व सेवा',
        rows: [
          { id: 'svc_cards', title: '🪪 जन आधार/PAN/PVC', description: 'जन आधार • पैन कार्ड • 5-मिनट HD PVC प्रिंट' },
          { id: 'svc_passport', title: '🛂 पासपोर्ट व DL', description: 'पासपोर्ट आवेदन व RTO RJ-42 ड्राइविंग लाइसेंस' },
          { id: 'svc_schemes', title: '👵 पेंशन व आयुष्मान', description: 'पेंशन e-KYC, छात्रवृत्ति व आयुष्मान कार्ड' },
          { id: 'svc_banking', title: '🏦 बैंकिंग व बिल पे', description: 'Bank of Baroda BC, AEPS व बिजली बिल' },
          { id: 'svc_csc', title: '💻 RS-CIT कोर्स', description: 'RS-CIT, Tally GST व कंप्यूटर कोर्स एडमिशन' },
        ],
      },
    ],
  });
}

function satisfactionButtons(topicCategory) {
  const cat = BANNER_THEME[topicCategory] ? topicCategory : 'welcome';
  return [
    { id: `apply_${cat}`, title: '📝 फॉर्म भरवाना है' },
    { id: `done_${cat}`, title: '✅ जानकारी मिल गई' },
    { id: `agent_${cat}`, title: '❓ और मदद / एजेंट' },
  ];
}

async function sendServiceCard(to, key) {
  const svc = SERVICES[key];
  if (!svc) return mainListMenu(to);
  await sendButtons(to, {
    imageLink: bannerUrl(svc.category),
    headerText: svc.titleHi,
    bodyText: svc.quick,
    footerText: BRAND_FOOTER,
    buttons:
      key === 'contact'
        ? [
            { id: 'svc_menu', title: '📋 सभी सेवाएँ' },
            { id: 'svc_jobs', title: '🔥 सरकारी नौकरी' },
            { id: 'agent_contact', title: '❓ और मदद / एजेंट' },
          ]
        : satisfactionButtons(svc.category),
  });
  if (key === 'contact') {
    await sendLocation(to).catch(() => {});
  }
}

async function sendEscalation(to, session) {
  const cat = BANNER_THEME[session.lastCategory] ? session.lastCategory : 'welcome';
  const topicHi = session.lastTopicTitle || 'ई-मित्र सहायता';
  const topicEn = session.lastTopicEn || 'E-Mitra Support';
  const prefilled = encodeURIComponent(
    `Namaste STAR E-MITRA, mujhe "${topicEn}" ke baare mein operator se sidhi baat karni hai.`
  );
  const waLink = `https://wa.me/${OWNER_WA}?text=${prefilled}`;

  const body =
    `*👨‍💻 ऑपरेटर सहायता डेस्क — ${topicHi}*\n\n` +
    `यदि आपकी शंका अभी भी बाकी है या आप सीधे हमारे ऑपरेटर *शेख फ़िरोज़* जी से बात करना चाहते हैं, तो नीचे *"💬 सीधी बात करें"* बटन पर टैप करें।\n\n` +
    `📞 *हेल्पलाइन:* ${OWNER_NUMBER_DISPLAY}\n` +
    `⏰ *समय:* प्रतिदिन सुबह 9:00 से रात 8:00 बजे तक`;

  await sendCtaUrl(to, {
    imageLink: bannerUrl(cat),
    headerText: 'ऑपरेटर सहायता डेस्क',
    bodyText: body,
    ctaText: '💬 सीधी बात करें',
    url: waLink,
  });
  await sendContactCard(to).catch(() => {});
}

/* =========================================================================
   LIVE NEWS RESEARCH (GOOGLE NEWS INDIA — EN + HI IN PARALLEL)
   ========================================================================= */
function parseRssTitles(xml, max) {
  const items = [];
  const itemRe = /<item>([\s\S]*?)<\/item>/g;
  let m;
  while ((m = itemRe.exec(xml)) && items.length < max) {
    const block = m[1];
    const titleMatch = block.match(/<title>([\s\S]*?)<\/title>/);
    const dateMatch = block.match(/<pubDate>([\s\S]*?)<\/pubDate>/);
    if (titleMatch) {
      const t = titleMatch[1]
        .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&#39;|&apos;/g, "'")
        .replace(/\s+/g, ' ')
        .trim();
      if (t) {
        items.push({
          title: t,
          date: dateMatch ? dateMatch[1].trim().slice(0, 16) : '',
        });
      }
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
    const res = await fetch(url, {
      signal: ctrl.signal,
      headers: { 'User-Agent': 'Mozilla/5.0' },
    });
    clearTimeout(t);
    if (!res.ok) return [];
    const xml = await res.text();
    return parseRssTitles(xml, 6);
  } catch (e) {
    clearTimeout(t);
    return [];
  }
}

async function researchLive(query) {
  const year = new Date().getFullYear();
  const qLower = query.toLowerCase();
  const isGeneralJobs =
    /(kaun|kon|कौन|start|running|abhi|upcoming|aane\s*wale|latest|new)/i.test(qLower) &&
    /(job|vacancy|bharti|form|naukri|government|govt|सरकारी|भर्ती|फॉर्म)/i.test(qLower) &&
    !/(neet|jee|reet|cet|patwari|police|ssc|railway|ldc|ras|bstc|ptet)/i.test(qLower);

  const enQuery = isGeneralJobs
    ? `latest sarkari naukri online form India ${year}`
    : `${query} India ${year}`;
  const hiQuery = isGeneralJobs
    ? `राजस्थान सरकारी भर्ती ऑनलाइन आवेदन ${year}`
    : `${query} ${year}`;

  const [en, hi] = await Promise.all([
    fetchNewsFor(enQuery, 'en-IN', 'en-IN'),
    fetchNewsFor(hiQuery, 'hi', 'hi'),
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
   ACTIVE 2026 FREE-TIER GEMINI AI ENGINE
   ========================================================================= */
const GEMINI_MODELS = [
  'gemini-3.8-flash',
  'gemini-3.6-flash',
  'gemini-3.5-flash-lite',
  'gemini-3.1-flash-lite',
  'gemma-4-31b-it',
];

function buildSystemPrompt() {
  return (
    'You are the Senior Digital Research Advisor of STAR E-MITRA & CSC CENTER, Kishangarh (Ajmer, Rajasthan).\n' +
    'Give confident, polite, well-researched answers in NATURAL HINDI (using natural English terms like Admit Card, Result, Last Date, SSO OTR, Official Website).\n' +
    'STRICT RULES:\n' +
    '1. Answer the customer question COMPLETELY and ACCURATELY first using the provided live headlines and verified knowledge.\n' +
    '2. NEVER write any personal phone number (7849940660) or tell the user to call/WhatsApp in your reply — a dedicated button handles escalation if needed.\n' +
    '3. NEVER say "मैं एक AI हूँ" or "मैं अंदाजे से नहीं बताऊंगा". If an official board date has not been released yet, state it confidently and professionally (e.g., "बोर्ड/विभाग द्वारा अभी आधिकारिक तिथि जारी नहीं की गई है; पिछले सत्र के अनुसार संभावित समय ... है और ऑफिशियल पोर्टल पर नोटिफिकेशन आते ही अपडेट उपलब्ध होगा।").\n' +
    '4. WhatsApp formatting ONLY: *Bold Headings* and "• " bullets. NO Markdown ### headings, NO [link](url) links.\n' +
    '5. Keep "reply" concise and crisp (under 820 characters total).\n' +
    '6. End with ONE helpful line starting with "💡 *सुझाव:* ..." suggesting a relevant STAR E-MITRA service (e.g., SSO OTR, Caste/EWS certificate, Jan Aadhaar update, HD PVC print).\n' +
    '7. Return ONLY valid raw JSON (no extra text) in this exact shape:\n' +
    '{"category":"welcome|jobs|birth|marriage|caste|income_domicile|cards|passport_dl|schemes|banking|csc|contact","topicTitle":"Short Hindi topic title","topicEn":"Short English topic","reply":"Complete Hindi WhatsApp reply"}'
  );
}

async function callGemini(model, systemPrompt, userPrompt) {
  if (!GEMINI_API_KEY) return { ok: false, error: 'missing_api_key' };
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 12000);
  const isGemma = model.startsWith('gemma-');

  const payload = isGemma
    ? {
        contents: [{ role: 'user', parts: [{ text: `${systemPrompt}\n\n${userPrompt}` }] }],
        generationConfig: { temperature: 0.35, maxOutputTokens: 900 },
      }
    : {
        systemInstruction: { parts: [{ text: systemPrompt }] },
        contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
        generationConfig: {
          temperature: 0.35,
          maxOutputTokens: 900,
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
      log(`Gemini ${model} HTTP ${res.status}:`, JSON.stringify(json).slice(0, 260));
      return { ok: false, status: res.status, error: json };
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
  const cleaned = String(text)
    .replace(/\x60{3}(?:json)?/gi, '')
    .trim();
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start === -1 || end === -1 || end <= start) return null;
  const candidate = cleaned.slice(start, end + 1);
  try {
    return JSON.parse(candidate);
  } catch (_) {
    try {
      return JSON.parse(candidate.replace(/,\s*}/g, '}').replace(/,\s*]/g, ']'));
    } catch (_) {
      return null;
    }
  }
}

function validCategory(c, fallbackText = '') {
  const k = String(c || '').toLowerCase().trim();
  if (BANNER_KEYS.includes(k)) return k;
  return matchService(fallbackText) || 'welcome';
}

async function aiResearch(userText, session, liveNews) {
  const today = nowIST();
  const todayISO = todayISOIST();
  const historyStr = (session.turns || [])
    .slice(-6)
    .map((t) => `${t.role === 'user' ? 'ग्राहक' : 'सहायक'}: ${t.text}`)
    .join('\n');

  const newsStr =
    liveNews && liveNews.length
      ? liveNews.map((n, i) => `${i + 1}. ${n.title}${n.date ? ` (${n.date})` : ''}`).join('\n')
      : '(कोई विशेष लाइव हेडलाइन नहीं मिली)';

  const userPrompt =
    `आज की तारीख: ${today} [ISO ${todayISO}]\n` +
    `पिछला विषय: ${session.lastTopicTitle || 'सामान्य'}\n\n` +
    `पिछली बातचीत:\n${historyStr || '(नई बातचीत)'}\n\n` +
    `ताज़ा लाइव न्यूज़ (Google News India):\n${newsStr}\n\n` +
    `ग्राहक का सवाल: "${userText}"\n\n` +
    `ऊपर दिए नियमों के अनुसार केवल STRICT JSON उत्तर दें।`;

  const sys = buildSystemPrompt();
  for (const model of GEMINI_MODELS) {
    const r = await callGemini(model, sys, userPrompt);
    if (r.ok) {
      const parsed = extractJson(r.text);
      if (parsed && parsed.reply) {
        return {
          ok: true,
          model: r.model,
          category: validCategory(parsed.category, userText),
          topicTitle: String(parsed.topicTitle || 'स्मार्ट जानकारी डेस्क').slice(0, 60),
          topicEn: String(parsed.topicEn || 'Information Query').slice(0, 60),
          reply: safeTruncate(String(parsed.reply), 920),
        };
      }
    }
    await sleep(100);
  }
  return { ok: false };
}

function fallbackFromNews(query, liveNews, session) {
  const cat = matchService(query) || session.lastCategory || 'jobs';
  const bullets = (liveNews || [])
    .slice(0, 5)
    .map((n) => `• ${n.title}`)
    .join('\n');

  const reply = bullets
    ? `*📰 ताज़ा लाइव अपडेट — ${query.slice(0, 45)}*\n\n${bullets}\n\n💡 *सुझाव:* ऑनलाइन फॉर्म, एडमिट कार्ड या दस्तावेज़ की विस्तृत जानकारी हेतु नीचे विकल्प चुनें।`
    : `*⭐ STAR E-MITRA स्मार्ट डेस्क*\n\nआपके सवाल *"${query.slice(0, 60)}"* से जुड़ी ताज़ा आधिकारिक जानकारी के लिए नीचे *"❓ और मदद / एजेंट"* चुनें या किसी विशेष परीक्षा/दस्तावेज़ का नाम लिखें।`;

  return {
    category: cat,
    topicTitle: SERVICES[cat]?.titleHi || 'ताज़ा लाइव अपडेट',
    topicEn: query.slice(0, 50),
    reply: safeTruncate(reply, 920),
  };
}

/* =========================================================================
   SMART INTENT CLASSIFIER (HINGLISH & VOICE-TYPING READY)
   ========================================================================= */
const GREETING_RE =
  /^(hi+|hlo|hello+|hey+|namaste|namaskar|नमस्ते|नमस्कार|salaam|salam|हाय|हैलो|हेलो|jai\s*shri|ram\s*ram|राम\s*राम|good\s*(morning|evening|afternoon)|start)$/i;
const THANKS_RE =
  /^(ok|okay|thanks|thank\s*you|thx|dhanyav?aad|dhanyavad|dhanyawad|धन्यवाद|शुक्रिया|shukriya|samajh\s*(aa|a)\s*(gaya|gya)|समझ\s*आ\s*गया|ok\s*thanks|theek\s*hai|thik\s*hai|बढ़िया)$/i;
const ESCALATE_RE =
  /(operator|agent|baat\s*karni|number\s*do|number\s*de|call\s*kar|phone\s*number|mobile\s*number|helpline|बात\s*करनी|नंबर\s*दो|एजेंट|ऑपरेटर|संतुष्ट\s*नहीं|human|insaan)/i;
const LOCATION_RE =
  /(address|pata|location|timing|samay|दुकान|पता|लोकेशन|समय|कहाँ|कहां|kahan|kaha|map|मैप|open\s*time)/i;
const MENU_RE = /^(menu|services|list|options|help|मेनू|सेवा|सेवाएं|मदद)$/i;

const SERVICE_KEYWORDS = [
  { key: 'marriage', re: /(marriage|marriege|merij|marij|merriage|merrage|marige|meri\s*cert|shadi|shaadi|विवाह|शादी|nikah|मैरिज)/i },
  { key: 'birth', re: /(birth|berth|barth|janm|janam|जन्म|death|mrityu|मृत्यु|बर्थ)/i },
  { key: 'caste', re: /(jati|jaati|जाति|caste|cast\b|obc|sc\s*cert|st\s*cert|ews|mbc)/i },
  { key: 'income_domicile', re: /(income|aay|आय|domicile|mool\s*ni[vw]as|मूल\s*निवास|bonafide|बोनाफाइड)/i },
  { key: 'cards', re: /(jan\s*aadhaar|janaadhaar|jan\s*adhar|जन\s*आधार|\bpan\b|pen\s*card|पैन|pvc)/i },
  { key: 'passport_dl', re: /(passport|pasport|पासपोर्ट|driving|dl\b|licen[cs]e|laisens|लाइसेंस|rto)/i },
  { key: 'schemes', re: /(pension|pensan|पेंशन|e-?kyc|ekyc|scholarship|छात्रवृत्ति|ayushman|आयुष्मान|widow|विधवा)/i },
  { key: 'banking', re: /(aeps|बैंक|bank|money\s*transfer|बैंकिंग|bill\s*pay|बिजली\s*बिल|baroda|बड़ौदा)/i },
  { key: 'csc', re: /(rs-?cit|rscit|rs\s*cit|tally|computer\s*course|कंप्यूटर\s*कोर्स|csc\s*academy)/i },
  { key: 'jobs', re: /(govt\s*job|government\s*job|सरकारी\s*नौकरी|naukri|नौकरी|vacancy|भर्ती|bharti|cet|reet|rpsc|rssb|ssc|railway|patwari|vdo|police|neet|jee|exam|result|rijalt|admit|sso|otr|syllabus)/i },
  { key: 'contact', re: LOCATION_RE },
];

function matchService(text) {
  const t = text || '';
  for (const { key, re } of SERVICE_KEYWORDS) {
    if (re.test(t)) return key;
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
  if (ESCALATE_RE.test(lower) && t.length <= 80) return { type: 'escalate' };
  if (LOCATION_RE.test(lower) && t.length <= 70) return { type: 'location' };

  const svc = matchService(t);
  const isComplexOrDynamic =
    /(kab|date|last\s*date|result|rijalt|admit|एडमिट|रिजल्ट|fees|फीस|syllabus|सिलेबस|kaun|kon|कौन|start\s*hai|aane\s*wale|upcoming|latest|new\s*vacancy|neet|jee|reet|cet|ssc|rpsc|rssb|railway|police|patwari|bstc|ptet|vdo|ldc|ras|kaise|late|purana|correction|status|reject|कब|कैसे|तिथि)/i.test(
      lower
    );

  if (svc && !isComplexOrDynamic && t.length <= 65) {
    return { type: 'service', service: svc };
  }

  return { type: 'ai' };
}

/* =========================================================================
   MAIN MESSAGE HANDLER
   ========================================================================= */
async function handleIncomingMessage(value) {
  const msg = value.messages?.[0];
  if (!msg) return;
  const from = msg.from;
  const msgId = msg.id;
  const profileName = value.contacts?.[0]?.profile?.name || '';

  if (!rememberMessage(msgId)) return;

  // Immediate blue tick + live typing indicator
  sendTypingAndRead(msgId).catch(() => {});

  const session = getSession(from);

  try {
    if (msg.type === 'interactive') {
      const it = msg.interactive || {};
      const id = it.button_reply?.id || it.list_reply?.id || '';
      const label = it.button_reply?.title || it.list_reply?.title || '';
      if (id) {
        await handleInteractive(from, id, label, session, profileName);
        return;
      }
    }

    if (msg.type !== 'text') {
      const cat = session.lastCategory || 'welcome';
      const nameTxt = profileName ? `*${profileName} जी*` : 'मित्र';
      await sendButtons(from, {
        imageLink: bannerUrl(cat),
        headerText: 'दस्तावेज़ प्राप्त हुआ ✅',
        bodyText:
          `धन्यवाद ${nameTxt}! आपका दस्तावेज़ हमें प्राप्त हो गया है।\n\n` +
          `कृपया नीचे अपना *पूरा नाम* और *काम का विवरण* लिखकर भेजें — हमारी टीम प्रक्रिया आगे बढ़ाएगी।`,
        footerText: BRAND_FOOTER,
        buttons: satisfactionButtons(cat),
      });
      return;
    }

    await handleUserText(from, msg.text?.body || '', session, profileName);
  } catch (e) {
    log('handleIncoming error:', e.message);
    await sendText(
      from,
      'क्षमा करें, थोड़ी तकनीकी रुकावट आई है। कृपया अपना संदेश दोबारा भेजें।\n\n' + BRAND_FOOTER
    ).catch(() => {});
  }
}

async function handleInteractive(from, id, label, session, profileName) {
  // Backward compatibility with old menu IDs (e.g. "banking", "caste", "menu", "jobs", "contact")
  const legacyMap = {
    menu: 'svc_menu',
    jobs: 'svc_jobs',
    birth: 'svc_birth',
    marriage: 'svc_marriage',
    caste: 'svc_caste',
    income_domicile: 'svc_income',
    cards: 'svc_cards',
    passport_dl: 'svc_passport',
    schemes: 'svc_schemes',
    banking: 'svc_banking',
    csc: 'svc_csc',
    contact: 'svc_contact',
    ready_to_apply: `apply_${session.lastCategory || 'welcome'}`,
    satisfied_ok: `done_${session.lastCategory || 'welcome'}`,
    need_human_help: `agent_${session.lastCategory || 'welcome'}`,
  };
  const normalizedId = legacyMap[id] || id;

  if (normalizedId === 'svc_menu') {
    await mainListMenu(from, profileName);
    return;
  }

  if (normalizedId === 'loc_shop') {
    await sendLocation(from);
    return;
  }

  if (normalizedId.startsWith('svc_')) {
    const rawKey = normalizedId.replace('svc_', '');
    const map = {
      jobs: 'jobs',
      birth: 'birth',
      marriage: 'marriage',
      caste: 'caste',
      income: 'income_domicile',
      cards: 'cards',
      passport: 'passport_dl',
      schemes: 'schemes',
      banking: 'banking',
      csc: 'csc',
      contact: 'contact',
    };
    const svcKey = map[rawKey] || 'jobs';
    const svc = SERVICES[svcKey];
    session.lastCategory = svc.category;
    session.lastTopicTitle = svc.titleHi;
    session.lastTopicEn = svc.titleEn;
    session.updatedAt = Date.now();
    pushTurn(from, `[मेनू] ${label || svc.titleHi}`, `[सेवा] ${svc.titleHi}`);
    await sendServiceCard(from, svcKey);
    return;
  }

  if (normalizedId.startsWith('apply_')) {
    const cat = normalizedId.replace('apply_', '') || session.lastCategory || 'welcome';
    const topic = session.lastTopicTitle || SERVICES[cat]?.titleHi || 'ई-मित्र सेवा';
    session.lastCategory = BANNER_THEME[cat] ? cat : 'welcome';
    session.updatedAt = Date.now();
    pushTurn(from, `[आवेदन] ${topic}`, '[आवेदन गाइड]');

    const body =
      `*📝 आवेदन प्रक्रिया — ${topic}*\n\n` +
      `1️⃣ *दस्तावेज़ तैयार करें:* ऊपर बताई गई सूची के अनुसार अपने मूल दस्तावेज़ साथ रखें।\n` +
      `2️⃣ *दुकान पर पधारें या यहीं भेजें:* आप सीधे हमारे सेंटर पर आ सकते हैं या दस्तावेज़ की साफ़ फोटो यहीं भेज सकते हैं।\n` +
      `3️⃣ *तेज़ व पक्का काम:* ऑनलाइन फॉर्म भरने के बाद रसीद व एप्लीकेशन नंबर तुरंत मिलेगा।\n\n` +
      `📍 ${SHOP_ADDRESS}\n` +
      `⏰ प्रतिदिन सुबह 9:00 से रात 8:00 बजे तक`;

    await sendButtons(from, {
      imageLink: bannerUrl(session.lastCategory),
      headerText: 'आवेदन प्रक्रिया',
      bodyText: body,
      footerText: BRAND_FOOTER,
      buttons: [
        { id: 'svc_contact', title: '📍 दुकान लोकेशन' },
        { id: `agent_${session.lastCategory}`, title: '❓ और मदद / एजेंट' },
        { id: `done_${session.lastCategory}`, title: '✅ जानकारी मिल गई' },
      ],
    });
    return;
  }

  if (normalizedId.startsWith('done_')) {
    const nameTxt = profileName ? `*${profileName} जी*` : 'आपका';
    await sendButtons(from, {
      imageLink: bannerUrl('welcome'),
      headerText: 'धन्यवाद! 🙏',
      bodyText:
        `🙏 *धन्यवाद ${nameTxt}!* आपकी संतुष्टि ही हमारी प्राथमिकता है।\n\n` +
        `आगे भी किसी *सरकारी नौकरी, रिज़ल्ट, एडमिट कार्ड या दस्तावेज़* की जानकारी के लिए बस इसी चैट में मैसेज करें — *STAR E-MITRA* 24×7 आपकी सेवा में तत्पर है।`,
      footerText: BRAND_FOOTER,
      buttons: [
        { id: 'svc_menu', title: '📋 सभी सेवाएँ' },
        { id: 'svc_jobs', title: '🔥 सरकारी नौकरी' },
        { id: 'svc_contact', title: '📍 दुकान लोकेशन' },
      ],
    });
    return;
  }

  if (normalizedId.startsWith('agent_')) {
    const cat = normalizedId.replace('agent_', '') || session.lastCategory || 'welcome';
    session.lastCategory = BANNER_THEME[cat] ? cat : 'welcome';
    session.updatedAt = Date.now();
    await sendEscalation(from, session);
    return;
  }

  await mainListMenu(from, profileName);
}

async function handleUserText(from, text, session, profileName) {
  const cleanText = String(text || '').trim();
  if (!cleanText) return;

  const intent = classifyIntent(cleanText);
  const greetingName = profileName ? ` *${profileName} जी*` : '';

  if (intent.type === 'greeting') {
    session.lastCategory = 'welcome';
    session.lastTopicTitle = 'स्वागत';
    session.lastTopicEn = 'Welcome';
    session.updatedAt = Date.now();
    await sendButtons(from, {
      imageLink: bannerUrl('welcome'),
      headerText: 'STAR E-MITRA में स्वागत है',
      bodyText:
        `🙏 *नमस्ते${greetingName}!*\n\n` +
        `*STAR E-MITRA & CSC CENTER (किशनगढ़)* में आपका हार्दिक स्वागत है।\n` +
        `यहाँ आपको *सरकारी नौकरी, एग्जाम डेट, रिज़ल्ट, जन्म/विवाह/जाति प्रमाण पत्र, पैन, जन आधार व बैंकिंग* की 100% सटीक जानकारी तुरंत मिलेगी।\n\n` +
        `💬 सीधे अपना सवाल लिखकर पूछें या नीचे विकल्प चुनें:`,
      footerText: BRAND_FOOTER,
      buttons: [
        { id: 'svc_menu', title: '📋 सभी सेवाएँ' },
        { id: 'svc_jobs', title: '🔥 सरकारी नौकरी' },
        { id: 'svc_contact', title: '📍 दुकान लोकेशन' },
      ],
    });
    return;
  }

  if (intent.type === 'menu') {
    await mainListMenu(from, profileName);
    return;
  }

  if (intent.type === 'thanks') {
    await handleInteractive(from, `done_${session.lastCategory}`, 'धन्यवाद', session, profileName);
    return;
  }

  if (intent.type === 'escalate') {
    await sendEscalation(from, session);
    return;
  }

  if (intent.type === 'location') {
    session.lastCategory = 'contact';
    session.lastTopicTitle = 'दुकान लोकेशन व समय';
    session.lastTopicEn = 'Shop Location';
    session.updatedAt = Date.now();
    await sendServiceCard(from, 'contact');
    return;
  }

  if (intent.type === 'service' && intent.service) {
    const svc = SERVICES[intent.service];
    session.lastCategory = svc.category;
    session.lastTopicTitle = svc.titleHi;
    session.lastTopicEn = svc.titleEn;
    session.updatedAt = Date.now();
    pushTurn(from, cleanText, `[सेवा] ${svc.titleHi}`);
    await sendServiceCard(from, intent.service);
    return;
  }

  // Dynamic Question -> Live Multi-Source News Research + Active 2026 Gemini AI
  let news = [];
  try {
    news = await researchLive(cleanText);
  } catch (e) {
    log('research error:', e.message);
  }

  const ai = await aiResearch(cleanText, session, news);
  const result = ai.ok ? ai : fallbackFromNews(cleanText, news, session);

  session.lastCategory = result.category;
  session.lastTopicTitle = result.topicTitle;
  session.lastTopicEn = result.topicEn;
  session.updatedAt = Date.now();
  pushTurn(from, cleanText, result.reply);

  await sendButtons(from, {
    imageLink: bannerUrl(result.category),
    headerText: result.topicTitle,
    bodyText: `⭐ *${result.topicTitle}*\n━━━━━━━━━━━━━━━━━━━━\n${result.reply}`,
    footerText: BRAND_FOOTER,
    buttons: satisfactionButtons(result.category),
  });
}

/* =========================================================================
   ROUTES & META WEBHOOK
   ========================================================================= */
app.get('/', (_req, res) => {
  res
    .status(200)
    .type('text/plain')
    .send(`STAR E-MITRA Smart Visual & AI Bot v7.0 is LIVE! (${nowIST()})`);
});

app.get('/health', (_req, res) => {
  res.json({
    ok: true,
    version: '7.0',
    sharpLoaded: Boolean(sharp),
    hasWhatsAppToken: Boolean(WHATSAPP_TOKEN),
    hasPhoneNumberId: Boolean(PHONE_NUMBER_ID),
    hasGeminiKey: Boolean(GEMINI_API_KEY),
    uptimeSec: Math.round(process.uptime()),
    time: nowIST(),
  });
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
    `<!doctype html><html><head><meta charset="utf-8"><title>STAR E-MITRA v7 Banners</title>` +
      `<style>body{font-family:system-ui,Arial;background:#0b1e3a;color:#fff;margin:0;padding:24px}` +
      `h1{color:#fbbf24;margin:0 0 18px}.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(360px,1fr));gap:18px}` +
      `.card{background:#111827;border-radius:10px;overflow:hidden;border:1px solid #1f2937}` +
      `.card img{width:100%;display:block}.meta{padding:10px 14px;display:flex;justify-content:space-between;font-size:13px}` +
      `.meta b{color:#fbbf24}.meta span{color:#94a3b8}</style></head>` +
      `<body><h1>⭐ STAR E-MITRA v7.0 — Studio Visual Banners</h1><div class="grid">${cards}</div></body></html>`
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

app.listen(PORT, () => {
  log(`🚀 STAR E-MITRA Bot v7.0 LIVE on port ${PORT} (sharp=${Boolean(sharp)})`);
});