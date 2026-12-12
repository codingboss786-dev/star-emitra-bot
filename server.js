/* =========================================================================
   STAR E-MITRA & CSC CENTER — WhatsApp Business Bot (Production Single File)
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
const sharp = require('sharp');
const crypto = require('crypto');

/* -------------------------------------------------------------------------
   ENVIRONMENT
   ------------------------------------------------------------------------- */
const PORT = process.env.PORT || 3000;
const WHATSAPP_TOKEN = process.env.WHATSAPP_TOKEN || '';
const PHONE_NUMBER_ID = process.env.PHONE_NUMBER_ID || '';
const VERIFY_TOKEN = process.env.VERIFY_TOKEN || 'staremitra2026';
const GEMINI_API_KEY = process.env.GEMINI_API_KEY || '';
const GRAPH_VERSION = 'v22.0';
const GRAPH_BASE = `https://graph.facebook.com/${GRAPH_VERSION}`;
const HOSTED_URL =
  process.env.RENDER_EXTERNAL_URL ||
  'https://star-emitra-bot.onrender.com';

const OWNER_WA = '917849940660';
const BOT_NUMBER_DISPLAY = '+91 80006 51016';
const OWNER_NUMBER_DISPLAY = '+91 78499 40660';
const SHOP_LAT = 26.577486;
const SHOP_LNG = 74.838831;
const SHOP_PLUS_CODE = 'HRGQ+XGW';
const SHOP_ADDRESS =
  'Near Bade Ganesh Mandir, Krishnapuri Rd, Patel Nagar, Prithviraj Nagar, Madanganj, Kishangarh, Ajmer, Rajasthan - 305801';
const SHOP_MAPS_URL = `https://www.google.com/maps?q=${SHOP_LAT},${SHOP_LNG}`;
const BRAND_FOOTER = '⭐ STAR E-MITRA • 24×7 स्मार्ट सहायक • किशनगढ़';
const BANNER_VERSION = 'v70';

/* -------------------------------------------------------------------------
   GLOBAL STATE
   ------------------------------------------------------------------------- */
const seenMessages = new Set();
const SEEN_MAX = 500;
const sessions = new Map(); // waId -> { turns:[], lastCategory, lastTopicTitle, lastTopicEn, updatedAt }
const SESSION_TTL_MS = 6 * 60 * 60 * 1000;

// In-memory banner cache: key -> Buffer (PNG)
const bannerCache = new Map();

/* -------------------------------------------------------------------------
   EXPRESS APP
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
  const days = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
  const months = ['January','February','March','April','May','June','July','August','September','October','November','December'];
  return `${days[ist.getUTCDay()]}, ${ist.getUTCDate()} ${months[ist.getUTCMonth()]} ${ist.getUTCFullYear()} (IST)`;
}

function todayISOIST() {
  const ist = new Date(Date.now() + 5.5 * 60 * 60 * 1000);
  const y = ist.getUTCFullYear();
  const m = String(ist.getUTCMonth() + 1).padStart(2, '0');
  const d = String(ist.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

// Safe truncate preserving bold markers
function safeTruncate(str, max) {
  if (!str) return '';
  str = String(str);
  if (str.length <= max) return str;
  // Count unbalanced asterisks
  let open = false;
  for (const ch of str) if (ch === '*') open = !open;
  const cut = str.slice(0, Math.max(0, max - (open ? 1 : 0) - 1)).trimEnd();
  return (open ? cut + '*' : cut) + '…';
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
  if (!s) {
    const fresh = {
      turns: [],
      lastCategory: 'welcome',
      lastTopicTitle: 'सामान्य सहायता',
      lastTopicEn: 'General Help',
      updatedAt: Date.now(),
    };
    sessions.set(waId, fresh);
    return fresh;
  }
  if (Date.now() - s.updatedAt > SESSION_TTL_MS) {
    sessions.delete(waId);
    return getSession(waId);
  }
  return s;
}

function pushTurn(waId, userText, modelText) {
  const s = getSession(waId);
  s.turns.push({ role: 'user', text: userText || '' });
  if (modelText) s.turns.push({ role: 'model', text: modelText });
  if (s.turns.length > 12) s.turns = s.turns.slice(-12); // 6 turns (user+model)
  s.updatedAt = Date.now();
}

// Periodic session cleanup
setInterval(() => {
  const now = Date.now();
  for (const [k, v] of sessions) {
    if (now - v.updatedAt > SESSION_TTL_MS) sessions.delete(k);
  }
}, 15 * 60 * 1000).unref?.();

/* -------------------------------------------------------------------------
   WHATSAPP SEND HELPERS
   ------------------------------------------------------------------------- */
async function waPost(payload) {
  if (!WHATSAPP_TOKEN || !PHONE_NUMBER_ID) {
    log('WA send skipped: missing token/phone_id');
    return { ok: false, error: 'missing_config' };
  }
  const url = `${GRAPH_BASE}/${PHONE_NUMBER_ID}/messages`;
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 12000);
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
    log('WA post exception:', e.message);
    return { ok: false, error: e.message };
  }
}

async function sendTypingAndRead(msgId) {
  if (!msgId) return;
  // Mark read + show typing
  await waPost({
    messaging_product: 'whatsapp',
    status: 'read',
    message_id: msgId,
    typing_indicator: { type: 'text' },
  }).catch(() => {});
}

async function sendText(to, body) {
  const safe = safeTruncate(body, 3800);
  return waPost({
    messaging_product: 'whatsapp',
    recipient_type: 'individual',
    to,
    type: 'text',
    text: { preview_url: false, body: safe },
  });
}

async function sendImage(to, link, caption) {
  return waPost({
    messaging_product: 'whatsapp',
    to,
    type: 'image',
    image: { link, caption: safeTruncate(caption || '', 900) },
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
          formatted_name: 'STAR E-MITRA & CSC CENTER',
          first_name: 'Shekh',
          last_name: 'Firoz',
        },
        org: {
          company: 'STAR E-MITRA & CSC CENTER',
          department: 'Owner / Operator',
          title: 'Proprietor',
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
          { url: 'https://shekh-firoz.netlify.app/', type: 'WORK' },
          { url: SHOP_MAPS_URL, type: 'WORK' },
        ],
      },
    ],
  });
}

async function sendCtaUrl(to, bodyText, ctaText, url) {
  // cta_url button message
  const safeBody = safeTruncate(bodyText, 1024);
  return waPost({
    messaging_product: 'whatsapp',
    recipient_type: 'individual',
    to,
    type: 'interactive',
    interactive: {
      type: 'cta_url',
      body: { text: safeBody },
      action: {
        name: 'cta_url',
        parameters: {
          display_text: safeTruncate(ctaText, 20),
          url,
        },
      },
    },
  });
}

/* -------------------------------------------------------------------------
   META VALIDATION GUARDRAILS
   ------------------------------------------------------------------------- */
function sanitizeButtons(buttons) {
  const out = [];
  for (const b of buttons.slice(0, 3)) {
    if (!b || !b.id || !b.title) continue;
    out.push({
      type: 'reply',
      reply: { id: String(b.id).slice(0, 256), title: safeTruncate(String(b.title), 20) },
    });
  }
  return out;
}

async function sendButtons(to, { imageLink, headerText, bodyText, footerText, buttons }) {
  const cleanButtons = sanitizeButtons(buttons || []);
  if (cleanButtons.length === 0) {
    return sendText(to, bodyText || headerText || '');
  }
  const body = safeTruncate(bodyText || '', 1024);
  const footer = safeTruncate(footerText || BRAND_FOOTER, 60);

  const interactive = {
    type: 'button',
    body: { text: body || 'STAR E-MITRA' },
    action: { buttons: cleanButtons },
  };
  if (footer) interactive.footer = { text: footer };
  if (imageLink) {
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

  // Media header fallback: if image failed, retry with text header
  if (!res.ok && imageLink) {
    log('Image header failed, retrying with text header');
    const alt = { ...interactive };
    alt.header = { type: 'text', text: safeTruncate(headerText || 'STAR E-MITRA', 60) };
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

async function sendListMenu(to, { imageLink, headerText, bodyText, footerText, buttonLabel, sections }) {
  // Enforce limits
  const cleanSections = [];
  let totalRows = 0;
  for (const sec of sections) {
    if (totalRows >= 10) break;
    const rows = [];
    for (const r of sec.rows) {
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
    body: { text: safeTruncate(bodyText || '', 1024) },
    action: {
      button: safeTruncate(buttonLabel || '📋 विकल्प देखें', 20),
      sections: cleanSections,
    },
  };
  const footer = safeTruncate(footerText || BRAND_FOOTER, 60);
  if (footer) interactive.footer = { text: footer };
  if (imageLink) {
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

  if (!res.ok && imageLink) {
    const alt = { ...interactive };
    alt.header = { type: 'text', text: safeTruncate(headerText || 'STAR E-MITRA', 60) };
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

/* =========================================================================
   BANNER GENERATOR (SVG -> PNG via sharp)
   ========================================================================= */

const BANNER_KEYS = [
  'welcome',
  'jobs',
  'birth',
  'marriage',
  'caste',
  'income_domicile',
  'cards',
  'passport_dl',
  'schemes',
  'banking',
  'csc',
  'contact',
];

const BANNER_THEME = {
  welcome: {
    gradient: ['#0b1e3a', '#1e3a8a', '#0b1e3a'],
    accent: '#fbbf24',
    title: 'STAR E-MITRA & CSC CENTER',
    subtitle: 'आपकी हर सरकारी सेवा • एक ही स्थान',
    pill: 'SMART ASSISTANT',
    icon: 'star',
  },
  jobs: {
    gradient: ['#1e1b4b', '#4c1d95', '#1e1b4b'],
    accent: '#fbbf24',
    title: 'GOVERNMENT JOBS & EXAMS',
    subtitle: 'सरकारी नौकरी • रिजल्ट • एडमिट कार्ड • SSO OTR',
    pill: 'LIVE UPDATES',
    icon: 'briefcase',
  },
  birth: {
    gradient: ['#064e3b', '#065f46', '#022c22'],
    accent: '#fde68a',
    title: 'BIRTH & DEATH CERTIFICATE',
    subtitle: 'जन्म व मृत्यु प्रमाण पत्र • पहचान पोर्टल',
    pill: 'PEHCHAN PORTAL',
    icon: 'baby',
  },
  marriage: {
    gradient: ['#831843', '#be185d', '#4c0519'],
    accent: '#fde68a',
    title: 'MARRIAGE CERTIFICATE',
    subtitle: 'विवाह प्रमाण पत्र • राजस्थान सरकार',
    pill: 'OFFICIAL SERVICE',
    icon: 'rings',
  },
  caste: {
    gradient: ['#422006', '#92400e', '#1c1917'],
    accent: '#fcd34d',
    title: 'CASTE & EWS CERTIFICATE',
    subtitle: 'जाति प्रमाण पत्र • OBC • SC • ST • MBC • EWS',
    pill: 'STATE & CENTRAL',
    icon: 'shield',
  },
  income_domicile: {
    gradient: ['#0c4a6e', '#0369a1', '#082f49'],
    accent: '#a7f3d0',
    title: 'INCOME & DOMICILE',
    subtitle: 'आय प्रमाण पत्र • मूल निवास • बोनाफाइड',
    pill: '1 & 4 PAGE',
    icon: 'document',
  },
  cards: {
    gradient: ['#1e293b', '#334155', '#0f172a'],
    accent: '#fbbf24',
    title: 'JAN AADHAAR • PAN • PVC PRINT',
    subtitle: 'जन आधार • पैन कार्ड • 5-मिनट HD PVC प्रिंट',
    pill: 'INSTANT PRINT',
    icon: 'chip',
  },
  passport_dl: {
    gradient: ['#0f172a', '#1e40af', '#020617'],
    accent: '#93c5fd',
    title: 'PASSPORT & DRIVING LICENSE',
    subtitle: 'पासपोर्ट सेवा • RTO RJ-42 ड्राइविंग लाइसेंस',
    pill: 'GOVT OF INDIA',
    icon: 'globe',
  },
  schemes: {
    gradient: ['#14532d', '#15803d', '#052e16'],
    accent: '#fde68a',
    title: 'PENSION • E-KYC • SCHOLARSHIP',
    subtitle: 'पेंशन • e-KYC • छात्रवृत्ति • आयुष्मान कार्ड',
    pill: 'WELFARE SCHEMES',
    icon: 'medshield',
  },
  banking: {
    gradient: ['#312e81', '#4338ca', '#1e1b4b'],
    accent: '#fbbf24',
    title: 'BANKING & AEPS SERVICES',
    subtitle: 'बैंक ऑफ बड़ौदा BC • मनी ट्रांसफर • बिल भुगतान',
    pill: 'BANK OF BARODA BC',
    icon: 'bank',
  },
  csc: {
    gradient: ['#4c1d95', '#6d28d9', '#2e1065'],
    accent: '#fde68a',
    title: 'RS-CIT & COMPUTER COURSES',
    subtitle: 'RS-CIT • कंप्यूटर कोर्स • CSC Academy',
    pill: 'CSC ACADEMY',
    icon: 'laptop',
  },
  contact: {
    gradient: ['#7f1d1d', '#b91c1c', '#450a0a'],
    accent: '#fde68a',
    title: 'VISIT OUR CENTER',
    subtitle: 'दुकान का पता • समय • लाइव गूगल मैप',
    pill: 'OPEN 9AM - 8PM DAILY',
    icon: 'pin',
  },
};

// SVG icon library — crisp vector paths, 100x100 viewBox
function iconSvg(name, accent) {
  const a = accent;
  switch (name) {
    case 'star':
      return `<path d="M50 8 L60 40 L94 40 L66 60 L77 92 L50 73 L23 92 L34 60 L6 40 L40 40 Z" fill="${a}" stroke="#fff" stroke-width="2" stroke-linejoin="round"/>`;
    case 'briefcase':
      return `<rect x="14" y="34" width="72" height="46" rx="6" fill="${a}" stroke="#fff" stroke-width="2"/><rect x="36" y="22" width="28" height="14" rx="3" fill="none" stroke="${a}" stroke-width="4"/><path d="M48 56 l8 8 l18 -18" stroke="#0b1e3a" stroke-width="6" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`;
    case 'baby':
      return `<circle cx="50" cy="42" r="20" fill="${a}"/><circle cx="43" cy="40" r="2.5" fill="#0b1e3a"/><circle cx="57" cy="40" r="2.5" fill="#0b1e3a"/><path d="M44 50 Q50 56 56 50" stroke="#0b1e3a" stroke-width="2.5" fill="none" stroke-linecap="round"/><rect x="34" y="64" width="32" height="26" rx="8" fill="${a}"/>`;
    case 'rings':
      return `<circle cx="38" cy="56" r="22" fill="none" stroke="${a}" stroke-width="6"/><circle cx="62" cy="56" r="22" fill="none" stroke="${a}" stroke-width="6"/><path d="M38 26 l4 8 l-8 0 Z" fill="${a}"/><path d="M62 26 l4 8 l-8 0 Z" fill="${a}"/>`;
    case 'shield':
      return `<path d="M50 12 L82 24 L82 52 Q82 78 50 90 Q18 78 18 52 L18 24 Z" fill="${a}" stroke="#fff" stroke-width="2"/><path d="M38 52 l10 10 l18 -20" stroke="#0b1e3a" stroke-width="6" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`;
    case 'document':
      return `<path d="M28 12 L64 12 L78 26 L78 88 L28 88 Z" fill="${a}"/><path d="M64 12 L64 26 L78 26" fill="none" stroke="#0b1e3a" stroke-width="2"/><path d="M38 42 L68 42 M38 54 L68 54 M38 66 L58 66" stroke="#0b1e3a" stroke-width="3" stroke-linecap="round"/>`;
    case 'chip':
      return `<rect x="20" y="30" width="60" height="46" rx="6" fill="${a}"/><rect x="32" y="42" width="14" height="10" rx="2" fill="#0b1e3a"/><path d="M50 76 V88 M60 76 V88 M70 76 V88" stroke="${a}" stroke-width="4"/><rect x="28" y="20" width="44" height="10" rx="3" fill="${a}"/>`;
    case 'globe':
      return `<circle cx="50" cy="50" r="34" fill="none" stroke="${a}" stroke-width="4"/><ellipse cx="50" cy="50" rx="14" ry="34" fill="none" stroke="${a}" stroke-width="3"/><path d="M16 50 H84 M24 34 H76 M24 66 H76" stroke="${a}" stroke-width="3"/>`;
    case 'medshield':
      return `<path d="M50 12 L82 24 L82 52 Q82 78 50 90 Q18 78 18 52 L18 24 Z" fill="${a}"/><path d="M50 32 V68 M32 50 H68" stroke="#0b1e3a" stroke-width="8" stroke-linecap="round"/>`;
    case 'bank':
      return `<path d="M50 12 L88 34 L12 34 Z" fill="${a}"/><rect x="20" y="40" width="8" height="40" fill="${a}"/><rect x="36" y="40" width="8" height="40" fill="${a}"/><rect x="56" y="40" width="8" height="40" fill="${a}"/><rect x="72" y="40" width="8" height="40" fill="${a}"/><rect x="12" y="82" width="76" height="8" fill="${a}"/>`;
    case 'laptop':
      return `<rect x="18" y="24" width="64" height="42" rx="4" fill="${a}"/><rect x="24" y="30" width="52" height="30" rx="2" fill="#0b1e3a"/><rect x="10" y="70" width="80" height="8" rx="3" fill="${a}"/>`;
    case 'pin':
      return `<path d="M50 8 C34 8 22 20 22 36 C22 58 50 92 50 92 C50 92 78 58 78 36 C78 20 66 8 50 8 Z" fill="${a}"/><circle cx="50" cy="36" r="10" fill="#0b1e3a"/>`;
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

  // Escape any reserved XML chars (all our strings are safe but be defensive)
  const esc = (s) =>
    String(s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');

  const title = esc(t.title);
  const subtitle = esc(t.subtitle);
  const pill = esc(t.pill);
  const icon = iconSvg(t.icon, accent);

  // Title font-size adaptive
  const titleSize = title.length > 28 ? 48 : title.length > 22 ? 56 : 64;
  const subSize = subtitle.length > 46 ? 22 : 26;

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="${c1}"/>
      <stop offset="0.55" stop-color="${c2}"/>
      <stop offset="1" stop-color="${c3}"/>
    </linearGradient>
    <radialGradient id="glow" cx="0.85" cy="0.2" r="0.75">
      <stop offset="0" stop-color="${accent}" stop-opacity="0.28"/>
      <stop offset="1" stop-color="${accent}" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="glow2" cx="0.1" cy="0.95" r="0.6">
      <stop offset="0" stop-color="${accent}" stop-opacity="0.16"/>
      <stop offset="1" stop-color="${accent}" stop-opacity="0"/>
    </radialGradient>
    <pattern id="grid" width="48" height="48" patternUnits="userSpaceOnUse">
      <path d="M48 0 L0 0 0 48" fill="none" stroke="#ffffff" stroke-opacity="0.06" stroke-width="1"/>
    </pattern>
    <linearGradient id="medal" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="${accent}" stop-opacity="0.95"/>
      <stop offset="1" stop-color="${accent}" stop-opacity="0.55"/>
    </linearGradient>
  </defs>

  <rect width="${W}" height="${H}" fill="url(#bg)"/>
  <rect width="${W}" height="${H}" fill="url(#grid)"/>
  <rect width="${W}" height="${H}" fill="url(#glow)"/>
  <rect width="${W}" height="${H}" fill="url(#glow2)"/>

  <!-- Accent top bar -->
  <rect x="0" y="0" width="${W}" height="8" fill="${accent}"/>

  <!-- Medallion -->
  <circle cx="118" cy="118" r="72" fill="url(#medal)" stroke="#ffffff" stroke-opacity="0.5" stroke-width="3"/>
  <circle cx="118" cy="118" r="60" fill="none" stroke="#ffffff" stroke-opacity="0.35" stroke-width="2"/>
  <g transform="translate(${118 - 42}, ${118 - 42}) scale(0.84)">${icon}</g>

  <!-- Status pill -->
  <rect x="230" y="90" rx="22" ry="22" width="${Math.max(220, pill.length * 15 + 40)}" height="44" fill="${accent}" fill-opacity="0.18" stroke="${accent}" stroke-width="2"/>
  <text x="${230 + 24}" y="120" font-family="Arial, Helvetica, sans-serif" font-size="20" font-weight="700" fill="${accent}" letter-spacing="2">${pill}</text>

  <!-- Title -->
  <text x="70" y="300" font-family="Arial, Helvetica, sans-serif" font-size="${titleSize}" font-weight="800" fill="#ffffff">${title}</text>

  <!-- Subtitle -->
  <text x="70" y="360" font-family="Arial, Helvetica, sans-serif" font-size="${subSize}" font-weight="500" fill="#e2e8f0">${subtitle}</text>

  <!-- Divider -->
  <rect x="70" y="400" width="120" height="4" fill="${accent}"/>

  <!-- Brand lines -->
  <text x="70" y="470" font-family="Arial, Helvetica, sans-serif" font-size="26" font-weight="800" fill="${accent}">STAR E-MITRA &amp; CSC CENTER</text>
  <text x="70" y="510" font-family="Arial, Helvetica, sans-serif" font-size="20" font-weight="500" fill="#cbd5e1">Near Bade Ganesh Mandir, Kishangarh, Ajmer (Raj.) - 305801</text>
  <text x="70" y="545" font-family="Arial, Helvetica, sans-serif" font-size="18" font-weight="500" fill="#94a3b8">Owner: Shekh Firoz   |   Daily 9:00 AM - 8:00 PM   |   +91 80006 51016</text>

  <!-- Bottom accent strip -->
  <rect x="0" y="${H - 44}" width="${W}" height="44" fill="#000000" fill-opacity="0.28"/>
  <text x="70" y="${H - 16}" font-family="Arial, Helvetica, sans-serif" font-size="18" font-weight="700" fill="${accent}" letter-spacing="1">STAR E-MITRA &amp; CSC CENTER</text>
  <text x="${W - 70}" y="${H - 16}" text-anchor="end" font-family="Arial, Helvetica, sans-serif" font-size="18" font-weight="600" fill="#e2e8f0">NEAR BADE GANESH MANDIR, KISHANGARH</text>
</svg>`;
}

async function renderBannerPng(key) {
  const svg = buildBannerSvg(key);
  return sharp(Buffer.from(svg, 'utf8'), { density: 144 })
    .resize(1200, 628, { fit: 'cover' })
    .png({ compressionLevel: 9, quality: 92 })
    .toBuffer();
}

async function getBannerBuffer(key) {
  if (!BANNER_THEME[key]) key = 'welcome';
  if (bannerCache.has(key)) return bannerCache.get(key);
  const buf = await renderBannerPng(key);
  bannerCache.set(key, buf);
  return buf;
}

function bannerUrl(key) {
  return `${HOSTED_URL}/banner/${key}.png?v=${BANNER_VERSION}`;
}

/* =========================================================================
   SERVICE CATALOG (Official Rajasthan E-Mitra)
   ========================================================================= */

const SERVICES = {
  jobs: {
    category: 'jobs',
    titleHi: 'सरकारी नौकरी अपडेट',
    titleEn: 'Government Jobs & Exams',
    quick:
      '*🔥 सरकारी नौकरी व परीक्षा अपडेट*\n\n' +
      '• RPSC, RSSB, REET, CET, SSC, Railway, Police, Patwari, VDO\n' +
      '• नई भर्तियाँ, रिजल्ट, एडमिट कार्ड, सिलेबस व लास्ट डेट\n' +
      '• SSO OTR रजिस्ट्रेशन व प्रोफाइल अपडेट\n\n' +
      '*ज़रूरी दस्तावेज़:*\n' +
      '• SSO ID / OTR\n' +
      '• 10वीं व 12वीं मार्कशीट\n' +
      '• जाति / EWS / मूल निवास प्रमाण पत्र\n' +
      '• फोटो व सिग्नेचर (स्कैन)\n\n' +
      '💡 सुझाव: नौकरी फॉर्म के साथ SSO OTR व जाति प्रमाण पत्र हमारे यहाँ एक ही दिन में बनवा सकते हैं।',
  },
  birth: {
    category: 'birth',
    titleHi: 'जन्म व मृत्यु प्रमाण पत्र',
    titleEn: 'Birth & Death Certificate',
    quick:
      '*📜 जन्म व मृत्यु प्रमाण पत्र (पहचान पोर्टल)*\n\n' +
      '*जन्म प्रमाण पत्र हेतु दस्तावेज़:*\n' +
      '• अस्पताल का जन्म रिकॉर्ड / डिस्चार्ज स्लिप\n' +
      '• माता-पिता का आधार कार्ड\n' +
      '• माता-पिता का जन आधार\n' +
      '• विवाह प्रमाण पत्र (यदि लागू)\n' +
      '• पते का प्रमाण\n\n' +
      '*मृत्यु प्रमाण पत्र हेतु:*\n' +
      '• मृत्यु का अस्पताल रिकॉर्ड / मेडिकल सर्टिफिकेट\n' +
      '• मृतक का आधार कार्ड\n' +
      '• आवेदक का आधार व संबंध प्रमाण\n\n' +
      '💡 सुझाव: नवजात के जन्म प्रमाण पत्र के साथ Bal Aadhaar व Jan Aadhaar अपडेट भी तुरंत हो जाता है।',
  },
  marriage: {
    category: 'marriage',
    titleHi: 'विवाह प्रमाण पत्र',
    titleEn: 'Marriage Certificate',
    quick:
      '*💍 विवाह प्रमाण पत्र (राजस्थान सरकार)*\n\n' +
      '*दस्तावेज़ चेकलिस्ट:*\n' +
      '• दूल्हा व दुल्हन का आधार कार्ड\n' +
      '• दोनों का जन आधार\n' +
      '• शादी की फोटो (जोड़ी की)\n' +
      '• दो गवाहों का आधार कार्ड\n' +
      '• निकाहनामा (मुस्लिम) / शादी कार्ड\n' +
      '• दोनों का पासपोर्ट साइज़ फोटो\n' +
      '• पते का प्रमाण\n\n' +
      '💡 सुझाव: विवाह प्रमाण पत्र बनवाते समय पत्नी के Jan Aadhaar में नाम जोड़ने (Name Addition) व Aadhaar Address Update की सुविधा भी उपलब्ध है।',
  },
  caste: {
    category: 'caste',
    titleHi: 'जाति व EWS प्रमाण पत्र',
    titleEn: 'Caste & EWS Certificate',
    quick:
      '*🏛️ जाति व EWS प्रमाण पत्र*\n\n' +
      '*दस्तावेज़ चेकलिस्ट:*\n' +
      '• आवेदक का आधार कार्ड\n' +
      '• जन आधार\n' +
      '• पिता / पति का जाति प्रमाण पत्र (यदि पुराना हो)\n' +
      '• 10वीं मार्कशीट (जाति व नाम प्रमाण)\n' +
      '• मूल निवास प्रमाण पत्र\n' +
      '• आय प्रमाण पत्र (EWS हेतु अनिवार्य)\n' +
      '• राशन कार्ड\n\n' +
      '*उपलब्ध जातियाँ:* OBC, SC, ST, MBC, EWS (State & Central)\n\n' +
      '💡 सुझाव: जाति प्रमाण पत्र + आय + मूल निवास एक साथ बनवाएँ — सरकारी नौकरी फॉर्म में सभी की ज़रूरत पड़ती है।',
  },
  income_domicile: {
    category: 'income_domicile',
    titleHi: 'आय व मूल निवास प्रमाण पत्र',
    titleEn: 'Income & Domicile Certificate',
    quick:
      '*📄 आय व मूल निवास प्रमाण पत्र*\n\n' +
      '*आय प्रमाण पत्र (1 & 4 पेज):*\n' +
      '• आवेदक का आधार कार्ड\n' +
      '• जन आधार\n' +
      '• राशन कार्ड\n' +
      '• स्वघोषणा पत्र (हमारे यहाँ बनता है)\n\n' +
      '*मूल निवास प्रमाण पत्र:*\n' +
      '• आधार कार्ड\n' +
      '• जन आधार\n' +
      '• 10वीं मार्कशीट (नाम/पिता नाम)\n' +
      '• राशन कार्ड\n' +
      '• पिता का मूल निवास (यदि उपलब्ध)\n\n' +
      '*बोनाफाइड:* 10वीं/12वीं मार्कशीट + आधार\n\n' +
      '💡 सुझाव: Income Certificate + Domicile + Caste एक साथ बनवाकर नौकरी व स्कॉलरशिप फॉर्म में सीधे उपयोग करें।',
  },
  cards: {
    category: 'cards',
    titleHi: 'जन आधार, पैन कार्ड व PVC प्रिंट',
    titleEn: 'Jan Aadhaar, PAN & PVC Print',
    quick:
      '*🪪 जन आधार • पैन कार्ड • 5-मिनट HD PVC प्रिंट*\n\n' +
      '*जन आधार सेवाएँ:*\n' +
      '• नया जन आधार रजिस्ट्रेशन\n' +
      '• नाम / पता / DOB करेक्शन\n' +
      '• फैमिली मेंबर जोड़ना / हटाना\n' +
      '• जन आधार प्रिंट\n\n' +
      '*PAN कार्ड (NSDL/UTI):*\n' +
      '• नया पैन आवेदन (आधार से e-KYC)\n' +
      '• करेक्शन / री-प्रिंट\n\n' +
      '*PVC प्रिंट (5 मिनट में):* आधार, PAN, जन आधार, DL, RC, Voter ID\n\n' +
      '💡 सुझाव: PVC प्रिंट पर प्रिंट क्वालिटी 600 DPI HD — बैंक व सरकारी कार्य में तुरंत मान्य।',
  },
  passport_dl: {
    category: 'passport_dl',
    titleHi: 'पासपोर्ट व ड्राइविंग लाइसेंस',
    titleEn: 'Passport & Driving License',
    quick:
      '*🛂 पासपोर्ट व ड्राइविंग लाइसेंस*\n\n' +
      '*पासपोर्ट सेवा:*\n' +
      '• नया पासपोर्ट आवेदन (Normal / Tatkaal)\n' +
      '• रीन्यूअल व करेक्शन\n' +
      '• अपॉइंटमेंट बुकिंग\n' +
      '• दस्तावेज़: आधार, जन आधार, 10वीं मार्कशीट, जन्म प्रमाण पत्र, फोटो\n\n' +
      '*ड्राइविंग लाइसेंस (RTO RJ-42):*\n' +
      '• लर्निंग लाइसेंस (LLR)\n' +
      '• परमानेंट DL अपॉइंटमेंट\n' +
      '• DL रीन्यूअल व करेक्शन\n' +
      '• दस्तावेज़: आधार, मेडिकल (फॉर्म 1A), फोटो\n\n' +
      '💡 सुझाव: LLR टेस्ट व DL फॉर्म के लिए सुबह 9-11 बजे आना सबसे तेज़ है।',
  },
  schemes: {
    category: 'schemes',
    titleHi: 'पेंशन, e-KYC, छात्रवृत्ति व आयुष्मान',
    titleEn: 'Pension, e-KYC, Scholarship & Ayushman',
    quick:
      '*👵 पेंशन • e-KYC • छात्रवृत्ति • आयुष्मान कार्ड*\n\n' +
      '*सेवाएँ:*\n' +
      '• वृद्धावस्था / विधवा / दिव्यांग पेंशन आवेदन\n' +
      '• पेंशन e-KYC (JSK)\n' +
      '• सामाजिक सुरक्षा पेंशन अपडेट\n' +
      '• छात्रवृत्ति (SC/ST/OBC/EWS) — SJE Portal\n' +
      '• आयुष्मान कार्ड नया / e-KYC / करेक्शन\n' +
      '• बैंक खाता (DBT) लिंक\n\n' +
      '*दस्तावेज़:* आधार, जन आधार, बैंक पासबुक, आय प्रमाण पत्र\n\n' +
      '💡 सुझाव: पेंशन e-KYC समय पर करवाएँ — समय बीतने पर पेंशन रुक जाती है।',
  },
  banking: {
    category: 'banking',
    titleHi: 'बैंकिंग, AEPS व बिल भुगतान',
    titleEn: 'Banking, AEPS & Bill Payment',
    quick:
      '*🏦 बैंकिंग व AEPS सेवाएँ (Bank of Baroda BC)*\n\n' +
      '*सेवाएँ:*\n' +
      '• बैंक ऑफ बड़ौदा BC — खाता खोलना\n' +
      '• AEPS कैश निकासी / बैलेंस चेक\n' +
      '• मनी ट्रांसफर (IMPS/NEFT)\n' +
      '• बिजली / पानी / गैस / DTH बिल भुगतान\n' +
      '• मोबाइल रिचार्ज व FASTag\n' +
      '• फिक्स्ड डिपॉजिट व RD\n\n' +
      '*दस्तावेज़:* आधार + बैंक पासबुक (खाता खोलने हेतु)\n\n' +
      '💡 सुझाव: आयुष्मान कार्ड + AEPS खाता एक साथ बनवाकर योजना का सीधा लाभ उठाएँ।',
  },
  csc: {
    category: 'csc',
    titleHi: 'RS-CIT व कंप्यूटर कोर्स',
    titleEn: 'RS-CIT & Computer Courses',
    quick:
      '*💻 RS-CIT व कंप्यूटर कोर्स (CSC Academy)*\n\n' +
      '*कोर्सेज़:*\n' +
      '• RS-CIT (Rajasthan State Certificate in IT)\n' +
      '• CCC / O Level / ADCA\n' +
      '• Tally + GST\n' +
      '• DTP व टाइपिंग (Hindi/English)\n' +
      '• इंटरनेट व स्मार्ट कंप्यूटर बेसिक\n\n' +
      '*फीस व अवधि:* स्टाफ से बात करें\n' +
      '*नया बैच:* हर महीने शुरू\n' +
      '*दस्तावेज़:* आधार, 10वीं मार्कशीट, फोटो\n\n' +
      '💡 सुझाव: RS-CIT सर्टिफिकेट सरकारी नौकरी में 10 अंक जोड़ता है — जल्दी एडमिशन लें।',
  },
  contact: {
    category: 'contact',
    titleHi: 'दुकान पता व समय',
    titleEn: 'Shop Location & Timings',
    quick:
      '*📍 STAR E-MITRA & CSC CENTER*\n\n' +
      '• *मालिक:* शेख फिरोज़ (Shekh Firoz)\n' +
      `• *पता:* ${SHOP_ADDRESS}\n` +
      `• *Google Maps:* ${SHOP_MAPS_URL}\n` +
      `• *Plus Code:* ${SHOP_PLUS_CODE}\n` +
      '• *समय:* रोज़ सुबह 9:00 से रात 8:00 बजे तक\n' +
      `• *वेबसाइट:* https://shekh-firoz.netlify.app/\n` +
      `• *बॉट:* ${BOT_NUMBER_DISPLAY}\n` +
      `• *मालिक हेल्पलाइन:* ${OWNER_NUMBER_DISPLAY}`,
  },
};

/* =========================================================================
   SERVICE LIST MENUS
   ========================================================================= */

function mainListMenu(to) {
  return sendListMenu(to, {
    imageLink: bannerUrl('welcome'),
    headerText: 'STAR E-MITRA सेवाएँ',
    bodyText:
      'नमस्ते! 🙏 *STAR E-MITRA & CSC CENTER* में आपका स्वागत है।\n\n' +
      'हमारी प्रमुख सरकारी सेवाएँ नीचे दी गई हैं। आप विकल्प चुनें या सीधे अपना प्रश्न टाइप करें।',
    footerText: BRAND_FOOTER,
    buttonLabel: '📋 सेवाएँ देखें',
    sections: [
      {
        title: 'लोकप्रिय सेवाएँ',
        rows: [
          {
            id: 'svc_jobs',
            title: '🔥 सरकारी नौकरी',
            description: 'RPSC, RSSB, CET, REET, SSC, Railway + SSO OTR',
          },
          {
            id: 'svc_birth',
            title: '📜 जन्म/मृत्यु प्रमाण',
            description: 'पहचान पोर्टल — Birth & Death Certificate',
          },
          {
            id: 'svc_marriage',
            title: '💍 विवाह प्रमाण',
            description: 'Marriage Certificate — दूल्हा-दुल्हन आधार चाहिए',
          },
          {
            id: 'svc_caste',
            title: '🏛️ जाति/EWS',
            description: 'OBC, SC, ST, MBC, EWS — State & Central',
          },
          {
            id: 'svc_income',
            title: '📄 आय/मूल निवास',
            description: 'Income 1 & 4 page + Domicile + Bonafide',
          },
        ],
      },
      {
        title: 'अन्य सेवाएँ',
        rows: [
          {
            id: 'svc_cards',
            title: '🪪 जन आधार/PAN/PVC',
            description: 'जन आधार • PAN • 5-मिनट HD PVC प्रिंट',
          },
          {
            id: 'svc_passport',
            title: '🛂 पासपोर्ट/DL',
            description: 'Passport Seva + RTO RJ-42 Driving License',
          },
          {
            id: 'svc_schemes',
            title: '👵 पेंशन/छात्रवृत्ति',
            description: 'Pension • e-KYC • Scholarship • Ayushman',
          },
          {
            id: 'svc_banking',
            title: '🏦 बैंकिंग/AEPS',
            description: 'Bank of Baroda BC • मनी ट्रांसफर • बिल',
          },
          {
            id: 'svc_csc',
            title: '💻 RS-CIT कोर्स',
            description: 'RS-CIT • CCC • ADCA • CSC Academy',
          },
        ],
      },
    ],
  });
}

function satisfactionButtons(topicCategory, topicTitleEn) {
  return [
    { id: `apply_${topicCategory}`, title: '📝 फॉर्म भरवाना है' },
    { id: `done_${topicCategory}`, title: '✅ जानकारी मिल गई' },
    { id: `agent_${topicCategory}`, title: '❓ और मदद / एजेंट' },
  ];
}

function sendServiceCard(to, key, bodyOverride) {
  const svc = SERVICES[key];
  if (!svc) return sendText(to, 'सेवा उपलब्ध नहीं।');
  const body = bodyOverride || svc.quick;
  return sendButtons(to, {
    imageLink: bannerUrl(svc.category),
    headerText: svc.titleHi,
    bodyText: body,
    footerText: BRAND_FOOTER,
    buttons: satisfactionButtons(svc.category, svc.titleEn),
  });
}

/* =========================================================================
   ESCALATION FLOW
   ========================================================================= */

function buildEscalationText(session) {
  const topic = session.lastTopicTitle || 'सामान्य सहायता';
  return (
    `*🙋 एजेंट से सीधी बात करें*\n\n` +
    `आपका विषय: *${topic}*\n\n` +
    `नीचे 💬 सीधी बात करें बटन दबाकर WhatsApp पर सीधे *शेख फिरोज़* जी से बात करें।\n\n` +
    `या हमारे दुकान समय (रोज़ 9AM-8PM) में कॉल करें।`
  );
}

async function sendEscalation(to, session) {
  const topic = session.lastTopicTitle || 'सामान्य सहायता';
  const prefilled = encodeURIComponent(
    `नमस्ते Shekh Firoz जी, मैं WhatsApp बॉट से आ रहा हूँ।\nविषय: ${topic}\nकृपया मेरी सहायता करें।`
  );
  const waLink = `https://wa.me/${OWNER_WA}?text=${prefilled}`;

  // 1. CTA URL button
  await sendCtaUrl(to, buildEscalationText(session), '💬 सीधी बात करें', waLink);
  // 2. Contact card
  await sendContactCard(to);
  // 3. Info footer
  await sendText(
    to,
    `आप WhatsApp पर सीधे *${OWNER_NUMBER_DISPLAY}* पर भी मैसेज कर सकते हैं।\n` +
      `🕘 उपलब्धता: रोज़ 9:00 AM – 8:00 PM\n\n${BRAND_FOOTER}`
  );
}

/* =========================================================================
   LIVE NEWS RESEARCH (Google News RSS)
   ========================================================================= */

async function fetchNewsFor(query, lang = 'en-IN', hl = 'en-IN') {
  const url =
    `https://news.google.com/rss/search?q=${encodeURIComponent(query)}` +
    `&hl=${encodeURIComponent(hl)}&gl=IN&ceid=IN:${lang.split('-')[0]}`;
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 3500);
  try {
    const res = await fetch(url, {
      signal: ctrl.signal,
      headers: {
        'User-Agent':
          'Mozilla/5.0 (compatible; StarEmitraBot/1.0; +https://star-emitra-bot.onrender.com)',
        Accept: 'application/rss+xml,application/xml,text/xml,*/*',
      },
    });
    clearTimeout(t);
    if (!res.ok) return [];
    const xml = await res.text();
    return parseRssTitles(xml, 8);
  } catch (e) {
    clearTimeout(t);
    log('fetchNews error:', e.message);
    return [];
  }
}

function parseRssTitles(xml, max) {
  const items = [];
  const itemRe = /<item>([\s\S]*?)<\/item>/g;
  let m;
  while ((m = itemRe.exec(xml)) && items.length < max) {
    const block = m[1];
    const titleMatch = block.match(/<title>([\s\S]*?)<\/title>/);
    const dateMatch = block.match(/<pubDate>([\s\S]*?)<\/pubDate>/);
    if (titleMatch) {
      let t = titleMatch[1]
        .replace(/<!\[CDATA\[/g, '')
        .replace(/\]\]>/g, '')
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'")
        .replace(/&apos;/g, "'")
        .trim();
      if (t) {
        items.push({
          title: t,
          date: dateMatch ? dateMatch[1].trim() : '',
        });
      }
    }
  }
  return items;
}

async function researchLive(query) {
  const [en, hi] = await Promise.all([
    fetchNewsFor(query, 'en-IN', 'en-IN'),
    fetchNewsFor(query, 'hi', 'hi'),
  ]);
  const seen = new Set();
  const all = [];
  for (const it of [...en, ...hi]) {
    const k = it.title.toLowerCase().slice(0, 60);
    if (seen.has(k)) continue;
    seen.add(k);
    all.push(it);
    if (all.length >= 10) break;
  }
  return all;
}

/* =========================================================================
   GEMINI AI ENGINE
   ========================================================================= */

const GEMINI_MODELS = [
  'gemini-2.0-flash',
  'gemini-2.0-flash-lite',
  'gemini-1.5-flash',
  'gemini-1.5-flash-8b',
];

function buildSystemPrompt() {
  return (
    'You are the executive digital assistant of STAR E-MITRA & CSC CENTER, Kishangarh (Ajmer, Rajasthan).\n' +
    'Owner: Shekh Firoz. Shop runs daily 9AM-8PM. Bot number +91 80006 51016. Owner helpline +91 7849940660.\n' +
    'Your job: give confident, warm, accurate answers in NATURAL HINDI (with natural English terms like Admit Card, Result, SSO OTR, Last Date where appropriate).\n' +
    'STYLE RULES:\n' +
    '1. Always polite, respectful, authoritative — like an elite banking concierge.\n' +
    '2. NEVER say "मैं एक AI हूँ", never apologise defensively, never say "अंदाजे से नहीं बता सकता".\n' +
    '3. If an official date is not announced yet, say it confidently e.g. "बोर्ड/विभाग द्वारा अभी आधिकारिक तिथि जारी नहीं की गई है; पिछले सत्र के अनुसार संभावित समय ... है; ऑफिशियल पोर्टल पर नोटिफिकेशन आते ही अपडेट उपलब्ध होगा।"\n' +
    '4. WhatsApp formatting only: *Bold*, • bullets. NO Markdown headings (###), NO [link](url) syntax, NO backticks.\n' +
    '5. Reply body MUST be under 850 characters total. Be structured and complete.\n' +
    '6. At the end, add ONE subtle helpful cross-sell line like "💡 सुझाव: ..." mentioning a related STAR E-MITRA service (e.g. Jan Aadhaar update, SSO OTR, caste certificate).\n' +
    '7. Output STRICT JSON only — no code fences, no commentary — of form:\n' +
    '{"category":"<welcome|jobs|birth|marriage|caste|income_domicile|cards|passport_dl|schemes|banking|csc|contact>","topicTitle":"<short Hindi topic title>","topicEn":"<short English topic>","reply":"<the Hindi reply body>"}\n' +
    '8. Choose category based on the user question: exam/job/vacancy/result/admit card → jobs; birth/death → birth; marriage → marriage; caste/EWS → caste; income/domicile → income_domicile; PAN/Jan Aadhaar/PVC → cards; passport/DL → passport_dl; pension/scholarship/ayushman → schemes; banking/AEPS → banking; RS-CIT/course → csc; address/timing → contact; else welcome.\n' +
    '9. Never fabricate exam names or dates; if the live headlines below are relevant, use them. If asked "currently running / upcoming jobs", list plausible categories (RPSC, RSSB, CET, REET, SSC GD, Railway, Police, Patwari, VDO) with a note to confirm on the official portal — but don\'t invent specific dates.'
  );
}

async function callGemini(model, systemPrompt, userPrompt) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 12000);
  try {
    const res = await fetch(url, {
      method: 'POST',
      signal: ctrl.signal,
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': GEMINI_API_KEY,
      },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemPrompt }] },
        contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
        generationConfig: {
          temperature: 0.65,
          maxOutputTokens: 1024,
          responseMimeType: 'application/json',
        },
        safetySettings: [
          { category: 'HARM_CATEGORY_HARASSMENT', threshold: 'BLOCK_NONE' },
          { category: 'HARM_CATEGORY_HATE_SPEECH', threshold: 'BLOCK_NONE' },
          { category: 'HARM_CATEGORY_SEXUALLY_EXPLICIT', threshold: 'BLOCK_NONE' },
          { category: 'HARM_CATEGORY_DANGEROUS_CONTENT', threshold: 'BLOCK_NONE' },
        ],
      }),
    });
    clearTimeout(t);
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      log(`Gemini ${model} HTTP ${res.status}`, JSON.stringify(json).slice(0, 300));
      return { ok: false, status: res.status, error: json };
    }
    const text =
      json?.candidates?.[0]?.content?.parts?.map((p) => p.text).join('') || '';
    if (!text) return { ok: false, error: 'empty' };
    return { ok: true, text, model };
  } catch (e) {
    clearTimeout(t);
    log(`Gemini ${model} error:`, e.message);
    return { ok: false, error: e.message };
  }
}

function extractJson(text) {
  if (!text) return null;
  let s = String(text).trim();
  // Strip code fences if any
  s = s.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/i, '').trim();
  // Find first { ... last }
  const start = s.indexOf('{');
  const end = s.lastIndexOf('}');
  if (start === -1 || end === -1 || end <= start) return null;
  try {
    return JSON.parse(s.slice(start, end + 1));
  } catch (_) {
    // Try to repair minimal issues
    try {
      const slice = s.slice(start, end + 1).replace(/,\s*}/g, '}').replace(/,\s*]/g, ']');
      return JSON.parse(slice);
    } catch (e2) {
      return null;
    }
  }
}

function validCategory(c) {
  if (!c) return 'welcome';
  const k = String(c).toLowerCase().trim();
  if (BANNER_KEYS.includes(k)) return k;
  if (k === 'govt_job' || k === 'job' || k === 'exams') return 'jobs';
  return 'welcome';
}

async function aiResearch(userText, session, liveNews) {
  const today = nowIST();
  const todayISO = todayISOIST();
  const historyStr = session.turns
    .map((t) => `${t.role === 'user' ? 'यूज़र' : 'बॉट'}: ${t.text}`)
    .join('\n');

  const newsStr =
    liveNews && liveNews.length
      ? liveNews
          .slice(0, 8)
          .map((n, i) => `${i + 1}. ${n.title}${n.date ? ' (' + n.date + ')' : ''}`)
          .join('\n')
      : '(कोई ताज़ा हेडलाइन नहीं मिली)';

  const userPrompt =
    `आज की तारीख: ${today} [ISO ${todayISO}]\n\n` +
    `पिछली बातचीत (संदर्भ हेतु):\n${historyStr || '(कोई नहीं)'}\n\n` +
    `पिछला विषय: ${session.lastTopicTitle || 'सामान्य'} / ${session.lastTopicEn || 'General'}\n\n` +
    `लाइव न्यूज़ हेडलाइन्स (Google News India — आज की):\n${newsStr}\n\n` +
    `ग्राहक का सवाल: "${userText}"\n\n` +
    `ऊपर दिए नियमों के अनुसार STRICT JSON उत्तर दें (एक लाइन, कोई code fence नहीं)।`;

  const sys = buildSystemPrompt();
  for (const model of GEMINI_MODELS) {
    const r = await callGemini(model, sys, userPrompt);
    if (r.ok) {
      const parsed = extractJson(r.text);
      if (parsed && parsed.reply) {
        return {
          ok: true,
          model: r.model,
          category: validCategory(parsed.category),
          topicTitle: String(parsed.topicTitle || 'सहायता').slice(0, 80),
          topicEn: String(parsed.topicEn || 'Help').slice(0, 80),
          reply: safeTruncate(String(parsed.reply), 1400),
        };
      }
      // If JSON failed but text is present, salvage as plain reply
      if (r.text && r.text.length > 20) {
        return {
          ok: true,
          model: r.model,
          category: 'welcome',
          topicTitle: 'सहायता',
          topicEn: 'Help',
          reply: safeTruncate(r.text, 1400),
        };
      }
    }
    await sleep(120);
  }
  return { ok: false };
}

function fallbackFromNews(query, liveNews, session) {
  const cat = session.lastCategory || 'jobs';
  let head = '';
  if (liveNews && liveNews.length) {
    head = liveNews
      .slice(0, 6)
      .map((n, i) => `${i + 1}. ${n.title}`)
      .join('\n');
  }
  const reply =
    `*📰 लाइव अपडेट — ${query}*\n\n` +
    (head
      ? `${head}\n\n_स्रोत: Google News India (आज)_\n\n`
      : `फ़िलहाल इस विषय पर ताज़ा हेडलाइन्स उपलब्ध नहीं हैं।\n\n`) +
    `💡 सुझाव: सटीक जानकारी व आवेदन हेतु STAR E-MITRA पर संपर्क करें — SSO OTR व जाति प्रमाण पत्र भी एक ही दिन में बन जाता है।`;
  return {
    category: cat,
    topicTitle: query.slice(0, 60),
    topicEn: 'Live Update',
    reply: safeTruncate(reply, 1400),
  };
}

/* =========================================================================
   INTENT CLASSIFIER
   ========================================================================= */

const GREETING_RE = /^(hi+|hello+|hey+|namaste|namaskar|नमस्ते|नमस्कार|salaam|salam|assalam|हाय|हैलो|हेलो|जय\s*श्री|jai\s*shri|ram\s*ram|राम\s*राम|g\s*$|gm|good\s*morning|good\s*evening|good\s*afternoon|suprabhat|सुप्रभात)/i;
const THANKS_RE = /(thank|thanks|thx|dhanyav?aad|dhanyavad|dhanyawad|धन्यवाद|शुक्रिया|shukriya|samajh\s*(aa|a)\s*(gaya|gya)|समझ\s*आ\s*गया|ok\s*bye|bye|good\s*bye|अलविदा|खुदा\s*हाफिज|khuda\s*hafiz|ok\s*thanks|theek\s*hai)/i;
const ESCALATE_RE = /(operator|agent|baat\s*karni|number\s*do|number\s*de|call\s*kar|call\s*kro|phone\s*number|mobile\s*number|helpline|madad\s*chahiye|मदद\s*चाहिए|बात\s*करनी|नंबर|एजेंट|ऑपरेटर|मालिक|owner|shekh|firoz|फिरोज़|फिरोज|शेख|manager|मैनेजर|human|insaan|इंसान|मानव)/i;
const LOCATION_RE = /(address|pata|location|timing|time|samay|दुकान|पता|लोकेशन|समय|कहाँ|कहां|kahan|kaha|map|मैप|near\s*by|shop\s*time|open\s*time|band\s*hota|कब\s*तक|kab\s*tak)/i;

const SERVICE_KEYWORDS = [
  { key: 'marriage', re: /(marriage|marriege|merij|merriage|merridg|shadi|shaadi|विवाह|शादी|nikah|निकाह|marriage\s*cert|marje)/i },
  { key: 'birth', re: /(birth|berth|barth|janm|जन्म|death|mrityu|मृत्यु|birth\s*cert|janm\s*praman|जन्म\s*प्रमाण)/i },
  { key: 'caste', re: /(jati|jaati|जाति|caste|obc|sc\s*cert|st\s*cert|ews|mbc|जाति\s*प्रमाण|jatipraman|jati\s*praman|caste\s*cert)/i },
  { key: 'income_domicile', re: /(income|aay|आय|domicile|mool\s*nivas|मूल\s*निवास|bonafide|बोनाफाइड|aay\s*praman|income\s*cert)/i },
  { key: 'cards', re: /(jan\s*aadhaar|janaadhar|जन\s*आधार|\bpan\b|पैन|pan\s*card|pvc|pvc\s*print|plastic\s*card)/i },
  { key: 'passport_dl', re: /(passport|पासपोर्ट|driving|dl\b|licen[cs]e|laisens|लाइसेंस|rto|learning\s*licen[cs]e)/i },
  { key: 'schemes', re: /(pension|पेंशन|e-?kyc|ekyc|scholarship|scholar|छात्रवृत्ति|ayushman|आयुष्मान|widow|विधवा|viklang|दिव्यांग)/i },
  { key: 'banking', re: /(aeps|बैंक|bank|money\s*transfer|बैंकिंग|neft|imps|bill\s*pay|बिल\s*भुगतान|bob|बड़ौदा|baroda)/i },
  { key: 'csc', re: /(rs-?cit|rscit|rs\s*cit|ccc|o\s*level|adca|tally|computer\s*course|कंप्यूटर\s*कोर्स|csc\s*academy)/i },
  { key: 'jobs', re: /(govt\s*job|government\s*job|सरकारी\s*नौकरी|naukri|नौकरी|vacancy|भर्ती|bharti|cet|reet|rpsc|rssb|ssc|railway|patwari|vdo|police|exam|result|admit|sso|otr|syllabus|eligibility)/i },
  { key: 'contact', re: /(address|pata|location|timing|दुकान|पता|लोकेशन|समय|map|मैप|kahan|कहाँ|कहां)/i },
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

  // Short greeting only
  if (t.length <= 25 && GREETING_RE.test(lower)) return { type: 'greeting' };
  // Thanks
  if (t.length <= 40 && THANKS_RE.test(lower)) return { type: 'thanks' };
  // Explicit escalation
  if (ESCALATE_RE.test(lower)) return { type: 'escalate' };
  // Location/timing
  if (LOCATION_RE.test(lower) && t.length <= 80) return { type: 'location' };

  // Direct service query — only if short & clearly a doc/checklist request
  const svc = matchService(t);
  if (svc) {
    const isComplex =
      /(date|कब|kab|result|rijalt|admit|एडमिट|fees|फीस|syllabus|सिलेबस|form|फॉर्म|vacancy|भर्ती|start|शुरू|last\s*date|open|apply|apply|कैसे|kaise|kya\s*process|process|correction|करेक्शन|late|लेट|status|स्टेटस|portal|पोर्टल)/i.test(
        lower
      );
    if (!isComplex && t.length <= 60) return { type: 'service', service: svc };
  }

  // Specific / dynamic → AI research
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
  const contact = value.contacts?.[0];
  const profileName = contact?.profile?.name || 'मित्र';

  // Dedup
  if (!rememberMessage(msgId)) return;

  // Fire read + typing indicator immediately (non-blocking)
  sendTypingAndRead(msgId).catch(() => {});

  const session = getSession(from);

  try {
    // Interactive replies
    if (msg.type === 'interactive') {
      const it = msg.interactive || {};
      let id = '';
      let label = '';
      if (it.type === 'button_reply') {
        id = it.button_reply?.id || '';
        label = it.button_reply?.title || '';
      } else if (it.type === 'list_reply') {
        id = it.list_reply?.id || '';
        label = it.list_reply?.title || '';
      }
      if (id) {
        await handleInteractive(from, id, label, session);
        return;
      }
    }

    // Non-text media (image, document, audio, etc.)
    if (msg.type !== 'text') {
      await handleMedia(from, msg, session, profileName);
      return;
    }

    // Text
    const text = msg.text?.body || '';
    await handleUserText(from, text, session, profileName);
  } catch (e) {
    log('handleIncoming error:', e.message, e.stack?.slice(0, 300));
    // Never leave customer silent
    try {
      await sendText(
        from,
        'क्षमा करें, थोड़ी तकनीकी रुकावट आई है। कृपया दोबारा भेजें या हमारी हेल्पलाइन पर संपर्क करें। 🙏\n\n' +
          BRAND_FOOTER
      );
    } catch (_) {}
  }
}

async function handleMedia(from, msg, session, profileName) {
  const cat = session.lastCategory || 'welcome';
  await sendButtons(from, {
    imageLink: bannerUrl(cat),
    headerText: 'आपका दस्तावेज़ प्राप्त हुआ ✅',
    bodyText:
      `धन्यवाद *${profileName}* जी! आपने ${msg.type} भेजा है — हमें प्राप्त हो गया।\n\n` +
      `कृपया अपना *नाम* और *कौन-सी सेवा* चाहिए (उदा: विवाह प्रमाण पत्र, जन्म प्रमाण पत्र, PAN कार्ड) टाइप करें। ` +
      `हमारी टीम आपकी सहायता करेगी।`,
    footerText: BRAND_FOOTER,
    buttons: satisfactionButtons(cat, session.lastTopicEn || 'Help'),
  });
}

async function handleInteractive(from, id, label, session) {
  // Service menu selection
  if (id.startsWith('svc_')) {
    const key = id.replace('svc_', '');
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
    const svcKey = map[key] || 'jobs';
    session.lastCategory = SERVICES[svcKey]?.category || 'jobs';
    session.lastTopicTitle = SERVICES[svcKey]?.titleHi || 'सहायता';
    session.lastTopicEn = SERVICES[svcKey]?.titleEn || 'Help';
    session.updatedAt = Date.now();
    pushTurn(from, `[menu] ${label}`, `[service] ${svcKey}`);
    await sendServiceCard(from, svcKey);
    return;
  }

  // Apply / Done / Agent buttons
  if (id.startsWith('apply_')) {
    const cat = id.replace('apply_', '') || session.lastCategory || 'welcome';
    const svc = Object.values(SERVICES).find((s) => s.category === cat);
    const topic = svc?.titleHi || session.lastTopicTitle || 'सेवा';
    session.lastCategory = cat;
    if (svc) {
      session.lastTopicTitle = svc.titleHi;
      session.lastTopicEn = svc.titleEn;
    }
    session.updatedAt = Date.now();
    pushTurn(from, `[apply] ${topic}`, '[apply guidance]');
    const body =
      `*📝 आवेदन प्रक्रिया — ${topic}*\n\n` +
      `*स्टेप 1:* आवश्यक दस्तावेज़ तैयार करें (ऊपर की चेकलिस्ट देखें)।\n` +
      `*स्टेप 2:* हमारी दुकान पर आएँ या WhatsApp पर दस्तावेज़ भेजें।\n` +
      `*स्टेप 3:* फॉर्म भरने, फीस भुगतान व सबमिट की पूरी प्रक्रिया हम करते हैं।\n` +
      `*स्टेप 4:* रसीद व अप्लीकेशन नंबर आपको WhatsApp पर भेजा जाएगा।\n\n` +
      `📍 ${SHOP_ADDRESS}\n` +
      `🕘 रोज़ 9AM – 8PM\n\n` +
      `अब क्या करें? नीचे चुनें या अपना दस्तावेज़ यहाँ भेजें।`;
    await sendButtons(from, {
      imageLink: bannerUrl(cat),
      headerText: 'आवेदन गाइड',
      bodyText: body,
      footerText: BRAND_FOOTER,
      buttons: [
        { id: `agent_${cat}`, title: '❓ और मदद / एजेंट' },
        { id: 'svc_menu', title: '📋 सभी सेवाएँ' },
        { id: 'done_' + cat, title: '✅ जानकारी मिल गई' },
      ],
    });
    await sendLocation(from).catch(() => {});
    return;
  }

  if (id.startsWith('done_')) {
    const cat = id.replace('done_', '') || session.lastCategory || 'welcome';
    const topic = session.lastTopicTitle || 'सहायता';
    session.lastCategory = cat;
    session.updatedAt = Date.now();
    pushTurn(from, `[done] ${topic}`, '[thank you]');
    await sendButtons(from, {
      imageLink: bannerUrl('welcome'),
      headerText: 'धन्यवाद! 🙏',
      bodyText:
        `*धन्यवाद ${topic} की जानकारी लेने के लिए!* 🌟\n\n` +
        `STAR E-MITRA & CSC CENTER हमेशा आपकी सेवा में तत्पर है।\n` +
        `कभी भी कोई नई सरकारी सेवा चाहिए तो यहाँ मैसेज करें।\n\n` +
        `📍 ${SHOP_ADDRESS}\n` +
        `🕘 रोज़ 9AM – 8PM\n` +
        `🌐 https://shekh-firoz.netlify.app/`,
      footerText: BRAND_FOOTER,
      buttons: [
        { id: 'svc_menu', title: '📋 सभी सेवाएँ' },
        { id: 'svc_jobs', title: '🔥 सरकारी नौकरी' },
        { id: 'svc_contact', title: '📍 दुकान लोकेशन' },
      ],
    });
    return;
  }

  if (id.startsWith('agent_')) {
    const cat = id.replace('agent_', '') || session.lastCategory || 'welcome';
    session.lastCategory = cat;
    session.updatedAt = Date.now();
    pushTurn(from, `[agent] ${session.lastTopicTitle}`, '[escalation]');
    await sendEscalation(from, session);
    return;
  }

  if (id === 'svc_menu') {
    await mainListMenu(from);
    return;
  }

  if (id === 'loc_shop') {
    await sendLocation(from);
    return;
  }

  // Unknown — menu
  await mainListMenu(from);
}

async function handleUserText(from, text, session, profileName) {
  const cleanText = String(text || '').trim();
  if (!cleanText) return;

  const intent = classifyIntent(cleanText);
  pushTurn(from, cleanText, null);

  // GREETING
  if (intent.type === 'greeting') {
    session.lastCategory = 'welcome';
    session.lastTopicTitle = 'स्वागत';
    session.lastTopicEn = 'Welcome';
    session.updatedAt = Date.now();
    await sendButtons(from, {
      imageLink: bannerUrl('welcome'),
      headerText: 'STAR E-MITRA में आपका स्वागत है',
      bodyText:
        `*नमस्ते ${profileName} जी! 🙏*\n\n` +
        `*STAR E-MITRA & CSC CENTER* में आपका हार्दिक स्वागत है।\n` +
        `हम आपकी हर सरकारी सेवा (जन्म/विवाह/जाति प्रमाण, पैन, पासपोर्ट, नौकरी फॉर्म) एक ही स्थान पर पूरी करते हैं।\n\n` +
        `आप क्या करना चाहेंगे?`,
      footerText: BRAND_FOOTER,
      buttons: [
        { id: 'svc_menu', title: '📋 सभी सेवाएँ' },
        { id: 'svc_jobs', title: '🔥 सरकारी नौकरी' },
        { id: 'svc_contact', title: '📍 दुकान लोकेशन' },
      ],
    });
    return;
  }

  // THANKS
  if (intent.type === 'thanks') {
    session.updatedAt = Date.now();
    pushTurn(from, cleanText, '[thanks]');
    await sendButtons(from, {
      imageLink: bannerUrl('welcome'),
      headerText: 'धन्यवाद! 🙏',
      bodyText:
        `*धन्यवाद ${profileName} जी!* 🌟\n\n` +
        `अगर भविष्य में कोई नई सरकारी सेवा, फॉर्म या नौकरी अपडेट चाहिए तो हमें यहीं WhatsApp पर मैसेज करें।\n\n` +
        `STAR E-MITRA हमेशा आपकी सेवा में है।`,
      footerText: BRAND_FOOTER,
      buttons: [
        { id: 'svc_menu', title: '📋 सभी सेवाएँ' },
        { id: 'svc_jobs', title: '🔥 सरकारी नौकरी' },
        { id: 'svc_contact', title: '📍 दुकान लोकेशन' },
      ],
    });
    return;
  }

  // ESCALATE
  if (intent.type === 'escalate') {
    session.updatedAt = Date.now();
    pushTurn(from, cleanText, '[escalation sent]');
    await sendEscalation(from, session);
    return;
  }

  // LOCATION
  if (intent.type === 'location') {
    session.lastCategory = 'contact';
    session.lastTopicTitle = 'दुकान लोकेशन व समय';
    session.lastTopicEn = 'Shop Location';
    session.updatedAt = Date.now();
    pushTurn(from, cleanText, '[location card]');
    await sendButtons(from, {
      imageLink: bannerUrl('contact'),
      headerText: 'STAR E-MITRA — दुकान',
      bodyText:
        `*📍 STAR E-MITRA & CSC CENTER*\n\n` +
        `• *मालिक:* शेख फिरोज़\n` +
        `• *पता:* ${SHOP_ADDRESS}\n` +
        `• *समय:* रोज़ 9:00 AM – 8:00 PM\n` +
        `• *Plus Code:* ${SHOP_PLUS_CODE}\n` +
        `• *वेबसाइट:* https://shekh-firoz.netlify.app/`,
      footerText: BRAND_FOOTER,
      buttons: [
        { id: 'loc_shop', title: '📍 मैप पर देखें' },
        { id: 'svc_menu', title: '📋 सभी सेवाएँ' },
        { id: 'agent_contact', title: '❓ और मदद / एजेंट' },
      ],
    });
    await sendLocation(from).catch(() => {});
    return;
  }

  // DIRECT SERVICE CARD
  if (intent.type === 'service' && intent.service) {
    const svc = SERVICES[intent.service];
    if (svc) {
      session.lastCategory = svc.category;
      session.lastTopicTitle = svc.titleHi;
      session.lastTopicEn = svc.titleEn;
      session.updatedAt = Date.now();
      pushTurn(from, cleanText, `[service: ${intent.service}]`);
      await sendServiceCard(from, intent.service);
      return;
    }
  }

  // AI RESEARCH
  session.updatedAt = Date.now();
  // Fetch live news for the query
  let news = [];
  try {
    news = await researchLive(cleanText);
  } catch (e) {
    log('research failed', e.message);
  }

  const ai = await aiResearch(cleanText, session, news);

  let cat, topicTitle, topicEn, reply;
  if (ai.ok) {
    cat = ai.category;
    topicTitle = ai.topicTitle;
    topicEn = ai.topicEn;
    reply = ai.reply;
    log(`AI reply via ${ai.model} | cat=${cat}`);
  } else {
    const fb = fallbackFromNews(cleanText, news, session);
    cat = fb.category;
    topicTitle = fb.topicTitle;
    topicEn = fb.topicEn;
    reply = fb.reply;
    log('AI failed — fallback to live news');
  }

  session.lastCategory = cat;
  session.lastTopicTitle = topicTitle;
  session.lastTopicEn = topicEn;
  session.updatedAt = Date.now();
  pushTurn(from, cleanText, reply);

  // Send with proper banner + satisfaction buttons
  await sendButtons(from, {
    imageLink: bannerUrl(cat),
    headerText: topicTitle.slice(0, 60),
    bodyText: reply,
    footerText: BRAND_FOOTER,
    buttons: satisfactionButtons(cat, topicEn),
  });
}

/* =========================================================================
   EXPRESS ROUTES
   ========================================================================= */

app.get('/', (_req, res) => {
  res
    .status(200)
    .type('text/plain')
    .send(
      `STAR E-MITRA & CSC CENTER — Bot is UP ✅\n` +
        `Owner: Shekh Firoz | Kishangarh, Ajmer (Raj.) 305801\n` +
        `Bot: +91 80006 51016 | Helpline: +91 78499 40660\n` +
        `Time: ${new Date().toISOString()}`
    );
});

app.get('/health', (_req, res) => {
  res.json({
    ok: true,
    service: 'STAR E-MITRA Bot',
    uptime: process.uptime(),
    sessions: sessions.size,
    banners: bannerCache.size,
    time: nowIST(),
  });
});

// Banner route
app.get('/banner/:key.png', async (req, res) => {
  const key = (req.params.key || '').replace(/[^a-z_]/gi, '');
  try {
    const buf = await getBannerBuffer(key || 'welcome');
    res.set('Content-Type', 'image/png');
    res.set('Cache-Control', 'public, max-age=86400');
    res.send(buf);
  } catch (e) {
    log('banner render error', e.message);
    res.status(500).send('banner_error');
  }
});

// Preview gallery
app.get('/preview-banners', async (_req, res) => {
  const cards = BANNER_KEYS.map(
    (k) => `
    <div class="card">
      <img src="/banner/${k}.png?v=${BANNER_VERSION}" alt="${k}" />
      <div class="meta"><b>${k}</b><span>${BANNER_THEME[k].title}</span></div>
    </div>`
  ).join('');
  res.type('html').send(`<!doctype html><html><head>
  <meta charset="utf-8"><title>STAR E-MITRA Banners</title>
  <style>
    body{font-family:system-ui,Arial;background:#0b1e3a;color:#fff;margin:0;padding:24px}
    h1{color:#fbbf24;margin:0 0 8px}
    p{color:#cbd5e1;margin:0 0 24px}
    .grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(360px,1fr));gap:18px}
    .card{background:#111827;border-radius:10px;overflow:hidden;border:1px solid #1f2937}
    .card img{width:100%;display:block}
    .meta{padding:10px 14px;display:flex;justify-content:space-between;gap:10px;font-size:13px}
    .meta b{color:#fbbf24}
    .meta span{color:#94a3b8}
  </style></head><body>
  <h1>⭐ STAR E-MITRA — Banner Preview Gallery</h1>
  <p>Total ${BANNER_KEYS.length} banners • version ${BANNER_VERSION} • rendered live via sharp (SVG → PNG)</p>
  <div class="grid">${cards}</div>
  </body></html>`);
});

// AI diagnostic
app.get('/test-ai', async (req, res) => {
  const q = String(req.query.q || 'Neet exam result date');
  const session = {
    turns: [],
    lastCategory: 'welcome',
    lastTopicTitle: 'सामान्य सहायता',
    lastTopicEn: 'General Help',
    updatedAt: Date.now(),
  };
  let news = [];
  try {
    news = await researchLive(q);
  } catch (_) {}
  const ai = await aiResearch(q, session, news);
  res.json({
    ok: true,
    query: q,
    today: nowIST(),
    live_headlines_count: news.length,
    live_headlines: news,
    gemini_ok: ai.ok,
    model_used: ai.model || null,
    category: ai.category || null,
    topicTitle: ai.topicTitle || null,
    topicEn: ai.topicEn || null,
    reply: ai.reply || null,
  });
});

// Meta webhook verify
app.get('/webhook', (req, res) => {
  const mode = req.query['hub.mode'];
  const token = req.query['hub.verify_token'];
  const challenge = req.query['hub.challenge'];
  if (mode === 'subscribe' && token === VERIFY_TOKEN) {
    log('Webhook verified ✅');
    return res.status(200).send(String(challenge || ''));
  }
  log('Webhook verification FAILED', mode, token);
  return res.sendStatus(403);
});

// Meta webhook events
app.post('/webhook', (req, res) => {
  // Immediate ack to Meta
  res.sendStatus(200);
  try {
    const body = req.body;
    if (!body || body.object !== 'whatsapp_business_account') return;
    const entries = body.entry || [];
    for (const entry of entries) {
      const changes = entry.changes || [];
      for (const ch of changes) {
        const v = ch.value || {};
        // Only handle messages
        if (v.messaging_product && Array.isArray(v.messages) && v.messages.length) {
          // Fire-and-forget, never block
          handleIncomingMessage(v).catch((e) =>
            log('handler promise error:', e.message)
          );
        }
      }
    }
  } catch (e) {
    log('webhook processing error:', e.message);
  }
});

// Generic error handling for JSON parse failures
app.use((err, _req, res, _next) => {
  log('express error:', err.message);
  if (res.headersSent) return;
  res.status(400).json({ ok: false, error: 'bad_request' });
});

/* =========================================================================
   STARTUP
   ========================================================================= */

app.listen(PORT, () => {
  log(`🚀 STAR E-MITRA Bot running on port ${PORT}`);
  log(`   Health: ${HOSTED_URL}/`);
  log(`   Banners: ${HOSTED_URL}/preview-banners`);
  log(`   AI test: ${HOSTED_URL}/test-ai?q=Neet+exam+result+date`);
  log(`   Webhook: ${HOSTED_URL}/webhook`);
  // Pre-warm a few banners so first customer gets instant image
  (async () => {
    try {
      for (const k of ['welcome', 'jobs', 'contact']) {
        await getBannerBuffer(k);
      }
      log('Banner pre-warm done ✅');
    } catch (e) {
      log('pre-warm warning:', e.message);
    }
  })();
});