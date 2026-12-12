/**
 * ============================================================================
 * STAR E-MITRA & CSC CENTER — UX-FIRST SMART AI & RESEARCH BOT (v6.0)
 * ============================================================================
 * Shop: STAR E-MITRA & CSC CENTER, Madanganj, Kishangarh (Ajmer, Rajasthan)
 * Owner: Shekh Firoz | Escalation Helpline: +91 7849940660
 * Exact Pin: 26.577486, 74.838831 (Plus Code: HRGQ+XGW)
 *
 * Major Upgrades in v6.0 (Customer-First UX Architecture):
 *   1. Fixed AI Engine for 2026 Free Tier — Active Gemini 3.8 Flash / 3.6 Flash
 *      / 3.5 Flash-Lite / 3.1 Flash-Lite / 4 Hydrogen cascade (zero dead 2.5 calls!)
 *   2. Multi-Query Live Web/News Research — Searches both Hindi & English live
 *      feeds in parallel for Govt Jobs, NEET/Exam Results, Admit Cards & Dates
 *   3. UX-First Satisfaction Flow — NEVER spams owner's personal phone number!
 *      Resolves doubts first -> Offers [📝 फॉर्म भरवाना है] [✅ जानकारी मिल गई]
 *      [❓ और मदद / एजेंट] -> Escalates to owner ONLY when customer asks!
 *   4. Smart Live-Search Fallback — Even if AI quota hits 429, customer STILL
 *      receives analyzed live search headlines instead of a dumb menu dump!
 * ============================================================================
 */

const express = require("express");
const fs = require("fs");
const path = require("path");
const Jimp = require("jimp");

const app = express();
app.use(express.json());

// ============================================================================
// 1. ENVIRONMENT & SHOP CONFIGURATION
// ============================================================================
const PORT = process.env.PORT || 3000;
const WHATSAPP_TOKEN = (process.env.WHATSAPP_TOKEN || "").trim();
const PHONE_NUMBER_ID = (process.env.PHONE_NUMBER_ID || "").trim();
const VERIFY_TOKEN = (process.env.VERIFY_TOKEN || "staremitra2026").trim();
const GEMINI_API_KEY = (process.env.GEMINI_API_KEY || "").trim();
const BASE_URL = (
  process.env.RENDER_EXTERNAL_URL || "https://star-emitra-bot.onrender.com"
).replace(/\/+$/, "");

// Shop Exact Details (Verified from Owner's Google Maps Pin)
const SHOP_NAME = "STAR E-MITRA & CSC CENTER";
const SHOP_PHONE_DISPLAY = "7849940660";
const SHOP_PHONE_WA = "917849940660";
const SHOP_WEBSITE = "https://shekh-firoz.netlify.app/";
const SHOP_LAT = 26.577486;
const SHOP_LNG = 74.838831;
const SHOP_PLUS_CODE = "HRGQ+XGW";
const SHOP_ADDRESS =
  "Near Bade Ganesh Mandir, Krishnapuri Rd, Patel Nagar, Prithviraj Nagar, Kishangarh, Rajasthan 305801";

// Clean Brand Footer (Does NOT expose owner's personal number on routine replies!)
const BRAND_FOOTER = "⭐ STAR E-MITRA • 24×7 स्मार्ट सहायक • किशनगढ़";

// Cache-buster version tag for fresh v6 banners
const BANNER_VERSION = "v60";

// Track in-progress banner generations to avoid duplicate CPU work
const inFlightBanners = new Map();

// Active 2026 Free-Tier Gemini Model Cascade (Works with AQ. Auth Keys!)
const GEMINI_MODELS = [
  "gemini-3.8-flash",
  "gemini-3.6-flash",
  "gemini-3.5-flash-lite",
  "gemini-3.1-flash-lite",
  "gemini-4-hydrogen",
];

// Customer Session Memory & Duplicate Webhook Protection
const userSessions = new Map();
const processedMessages = new Set();

// Clean up expired sessions every 30 minutes to keep server RAM lean
setInterval(() => {
  const expiryMs = 1000 * 60 * 60 * 6; // 6 hours
  const now = Date.now();
  for (const [key, session] of userSessions.entries()) {
    if (now - (session.updatedAt || 0) > expiryMs) {
      userSessions.delete(key);
    }
  }
}, 1000 * 60 * 30);

// ============================================================================
// 2. LATEST GOVT JOBS QUICK BOARD (Update Anytime from GitHub)
// ============================================================================
const LATEST_JOBS = [
  {
    title: "राजस्थान नई भर्ती अपडेट (CET / पुलिस / पटवारी / चतुर्थ श्रेणी)",
    qualification: "10वीं / 12वीं पास / स्नातक (पद अनुसार)",
    lastDate: "ऑनलाइन आवेदन व बोर्ड अपडेट सक्रिय",
    fees: "Gen: ₹600 | OBC / SC / ST / EWS: ₹400",
  },
  {
    title: "केंद्र सरकार भर्ती (SSC / रेलवे RRB / बैंक / आर्मी अग्निवीर)",
    qualification: "10वीं / 12वीं / ITI / स्नातक",
    lastDate: "विभाग अनुसार ऑनलाइन आवेदन चालू",
    fees: "Gen/OBC: ₹100 | SC/ST/महिला: ₹0 (निःशुल्क)",
  },
  {
    title: "SSO वन टाइम रजिस्ट्रेशन (OTR) व फॉर्म करेक्शन",
    qualification: "सभी राजस्थान सरकारी भर्तियों के लिए अनिवार्य",
    lastDate: "रोज़ाना उपलब्ध (STAR E-MITRA पर)",
    fees: "एक बार OTR फीस के बाद सभी फॉर्म निःशुल्क",
  },
];

// ============================================================================
// 3. STUDIO v5 VISUAL BANNER ENGINE (Unique Service Icons + Official Design)
// ============================================================================
const CUSTOM_BANNERS_DIR = path.join(__dirname, "banners");
const GENERATED_BANNERS_DIR = path.join(__dirname, "banners_v5");

if (!fs.existsSync(GENERATED_BANNERS_DIR)) {
  fs.mkdirSync(GENERATED_BANNERS_DIR, { recursive: true });
}

// 12 Distinct Official Visual Themes (Pure ASCII Text -> Zero '?' Font Errors)
const BANNER_THEMES = {
  welcome: {
    bg1: [7, 19, 42],
    bg2: [18, 52, 102],
    accent: [245, 184, 38],
    badge: "OFFICIAL 24x7 DIGITAL HELPDESK",
    title1: "STAR E-MITRA",
    title2: "& CSC CENTER",
    subtitle: "Govt Jobs | Certificates | Cards | Banking",
    chips: ["SMART AI DESK", "100% OFFICIAL", "KISHANGARH"],
    emblemTag: "AUTHORIZED CENTER",
  },
  jobs: {
    bg1: [26, 14, 62],
    bg2: [72, 26, 118],
    accent: [255, 132, 28],
    badge: "SARKARI NAUKRI & EXAM PORTAL",
    title1: "GOVT JOBS &",
    title2: "EXAM ALERTS",
    subtitle: "Bharti Form | Last Date | Admit Card | Result",
    chips: ["SSO OTR READY", "FAST FORM FILL", "LIVE UPDATES"],
    emblemTag: "CAREER & EXAM DESK",
  },
  birth: {
    bg1: [5, 44, 36],
    bg2: [14, 98, 76],
    accent: [52, 211, 153],
    badge: "NAGAR PARISHAD & PANCHAYAT SEVA",
    title1: "BIRTH & DEATH",
    title2: "CERTIFICATE",
    subtitle: "New Registration | Name Correction | Copy",
    chips: ["PEHCHAN PORTAL", "NAME UPDATE", "VERIFIED DOCS"],
    emblemTag: "OFFICIAL REGISTRY",
  },
  marriage: {
    bg1: [68, 12, 38],
    bg2: [132, 24, 72],
    accent: [253, 186, 116],
    badge: "OFFICIAL MARRIAGE REGISTRATION",
    title1: "MARRIAGE",
    title2: "CERTIFICATE",
    subtitle: "Vivah Praman Patra | Legal Registration Desk",
    chips: ["PEHCHAN PORTAL", "WITNESS GUIDE", "7-15 DAYS"],
    emblemTag: "VIVAH PRAMAN SEVA",
  },
  caste: {
    bg1: [12, 32, 74],
    bg2: [24, 74, 148],
    accent: [56, 189, 248],
    badge: "RAJASTHAN REVENUE DEPARTMENT",
    title1: "CASTE & EWS",
    title2: "CERTIFICATE",
    subtitle: "OBC | SC | ST | MBC | State & Central Format",
    chips: ["STATE FORMAT", "CENTRAL FORMAT", "FAST VERIFY"],
    emblemTag: "REVENUE SEVA",
  },
  income_domicile: {
    bg1: [10, 44, 68],
    bg2: [18, 96, 126],
    accent: [45, 212, 191],
    badge: "CITIZEN VERIFICATION SERVICES",
    title1: "AAY & MOOL",
    title2: "NIWAS PRAMAN",
    subtitle: "Income (1 & 4 Page) | Bonafide Domicile",
    chips: ["MOOL NIWAS", "AAY PRAMAN", "NOTARY HELP"],
    emblemTag: "CITIZEN RECORD",
  },
  cards: {
    bg1: [38, 18, 82],
    bg2: [78, 40, 154],
    accent: [250, 204, 21],
    badge: "DIGITAL ID & HD PVC CARD STUDIO",
    title1: "JAN AADHAAR",
    title2: "& PAN CARD",
    subtitle: "New Card | Correction | 5-Min HD PVC Print",
    chips: ["2-3 DAY E-PAN", "JAN AADHAAR", "HD PVC PRINT"],
    emblemTag: "SMART CARD DESK",
  },
  passport_dl: {
    bg1: [11, 28, 56],
    bg2: [22, 66, 112],
    accent: [34, 211, 238],
    badge: "PASSPORT SEVA & RTO (RJ-42) DESK",
    title1: "PASSPORT &",
    title2: "DRIVING DL",
    subtitle: "Fresh Passport | Renewal | Learning & DL",
    chips: ["ONLINE SLOT", "HOME LL TEST", "RTO RJ-42"],
    emblemTag: "TRAVEL & RTO DESK",
  },
  schemes: {
    bg1: [52, 16, 82],
    bg2: [104, 32, 148],
    accent: [244, 114, 182],
    badge: "RAJASTHAN JAN-KALYAN YOJANA",
    title1: "PENSION &",
    title2: "AYUSHMAN CARD",
    subtitle: "Vridhjan Pension | e-KYC | Scholarship | PM Kisan",
    chips: ["PENSION KYC", "AYUSHMAN PVC", "SCHOLARSHIP"],
    emblemTag: "YOJANA KENDRA",
  },
  banking: {
    bg1: [8, 48, 28],
    bg2: [18, 102, 56],
    accent: [74, 222, 128],
    badge: "BANK OF BARODA BC & AEPS POINT",
    title1: "BANKING &",
    title2: "BILL PAYMENT",
    subtitle: "Aadhaar Cash Out | Money Transfer | Bijli Bill",
    chips: ["AEPS CASH OUT", "MONEY TRANSFER", "BIJLI / PANI"],
    emblemTag: "MINI BANK POINT",
  },
  csc: {
    bg1: [68, 28, 10],
    bg2: [128, 54, 18],
    accent: [251, 191, 36],
    badge: "AUTHORIZED CSC ACADEMY CENTER",
    title1: "RS-CIT &",
    title2: "COMPUTER LAB",
    subtitle: "RS-CIT | Tally Prime GST | MS Office | Typing",
    chips: ["GOVT CERTIFIED", "NEW BATCH", "PRACTICAL LAB"],
    emblemTag: "EDUCATION HUB",
  },
  contact: {
    bg1: [10, 26, 52],
    bg2: [24, 58, 106],
    accent: [245, 184, 38],
    badge: "NEAR BADE GANESH MANDIR, KRISHNAPURI",
    title1: "STAR E-MITRA",
    title2: "SHOP LOCATION",
    subtitle: "Open Daily: 9:00 AM - 8:00 PM | 7849940660",
    chips: ["LIVE MAP PIN", "HRGQ+XGW", "DIRECT CALL"],
    emblemTag: "VISIT OUR SHOP",
  },
};

// Cached bitmap fonts for instant banner rendering
let cachedFonts = null;
async function getFonts() {
  if (!cachedFonts) {
    const [white64, black64, white32, black32, white16, black16] =
      await Promise.all([
        Jimp.loadFont(Jimp.FONT_SANS_64_WHITE),
        Jimp.loadFont(Jimp.FONT_SANS_64_BLACK),
        Jimp.loadFont(Jimp.FONT_SANS_32_WHITE),
        Jimp.loadFont(Jimp.FONT_SANS_32_BLACK),
        Jimp.loadFont(Jimp.FONT_SANS_16_WHITE),
        Jimp.loadFont(Jimp.FONT_SANS_16_BLACK),
      ]);
    cachedFonts = { white64, black64, white32, black32, white16, black16 };
  }
  return cachedFonts;
}

// --- Pixel Vector Drawing Primitives (Safe, Clamped & Fast) ---

function blendPixel(img, x, y, rgb, alpha = 1) {
  const ix = Math.round(x);
  const iy = Math.round(y);
  const W = img.bitmap.width;
  const H = img.bitmap.height;
  if (ix < 0 || ix >= W || iy < 0 || iy >= H) return;
  const idx = (iy * W + ix) << 2;
  const data = img.bitmap.data;
  if (alpha >= 0.999) {
    data[idx] = rgb[0];
    data[idx + 1] = rgb[1];
    data[idx + 2] = rgb[2];
    data[idx + 3] = 255;
  } else {
    data[idx] = Math.round(data[idx] * (1 - alpha) + rgb[0] * alpha);
    data[idx + 1] = Math.round(data[idx + 1] * (1 - alpha) + rgb[1] * alpha);
    data[idx + 2] = Math.round(data[idx + 2] * (1 - alpha) + rgb[2] * alpha);
    data[idx + 3] = 255;
  }
}

function fillCircle(img, cx, cy, r, rgb, alpha = 1) {
  const rSq = r * r;
  for (let py = Math.floor(cy - r); py <= Math.ceil(cy + r); py++) {
    for (let px = Math.floor(cx - r); px <= Math.ceil(cx + r); px++) {
      const dx = px - cx;
      const dy = py - cy;
      if (dx * dx + dy * dy <= rSq) {
        blendPixel(img, px, py, rgb, alpha);
      }
    }
  }
}

function strokeCircle(img, cx, cy, r, thickness, rgb, alpha = 1) {
  const outerR = r + thickness / 2;
  const innerR = Math.max(0, r - thickness / 2);
  const outerSq = outerR * outerR;
  const innerSq = innerR * innerR;
  for (let py = Math.floor(cy - outerR); py <= Math.ceil(cy + outerR); py++) {
    for (let px = Math.floor(cx - outerR); px <= Math.ceil(cx + outerR); px++) {
      const dx = px - cx;
      const dy = py - cy;
      const dSq = dx * dx + dy * dy;
      if (dSq <= outerSq && dSq >= innerSq) {
        blendPixel(img, px, py, rgb, alpha);
      }
    }
  }
}

function drawRoundedRect(img, x, y, w, h, radius, fillRgb, fillAlpha, borderRgb) {
  const xEnd = Math.min(img.bitmap.width - 1, Math.round(x + w));
  const yEnd = Math.min(img.bitmap.height - 1, Math.round(y + h));
  const xStart = Math.max(0, Math.round(x));
  const yStart = Math.max(0, Math.round(y));

  for (let py = yStart; py <= yEnd; py++) {
    for (let px = xStart; px <= xEnd; px++) {
      let dx = 0;
      let dy = 0;
      if (px < x + radius) dx = x + radius - px;
      else if (px > x + w - radius) dx = px - (x + w - radius);
      if (py < y + radius) dy = y + radius - py;
      else if (py > y + h - radius) dy = py - (y + h - radius);

      const distSq = dx * dx + dy * dy;
      if (distSq > radius * radius) continue;

      const isBorder =
        borderRgb &&
        (distSq > (radius - 2.2) * (radius - 2.2) ||
          px <= x + 1 ||
          px >= x + w - 1 ||
          py <= y + 1 ||
          py >= y + h - 1);

      if (isBorder) {
        blendPixel(img, px, py, borderRgb, 1);
      } else {
        blendPixel(img, px, py, fillRgb, fillAlpha);
      }
    }
  }
}

function drawLine(img, x0, y0, x1, y1, thickness, rgb) {
  const dist = Math.hypot(x1 - x0, y1 - y0);
  const steps = Math.max(1, Math.ceil(dist * 2));
  const rad = Math.max(1, thickness / 2);
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    fillCircle(img, x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, rad, rgb, 1);
  }
}

function fillTriangle(img, x1, y1, x2, y2, x3, y3, rgb) {
  const minX = Math.floor(Math.min(x1, x2, x3));
  const maxX = Math.ceil(Math.max(x1, x2, x3));
  const minY = Math.floor(Math.min(y1, y2, y3));
  const maxY = Math.ceil(Math.max(y1, y2, y3));
  const sign = (px, py, ax, ay, bx, by) =>
    (px - bx) * (ay - by) - (ax - bx) * (py - by);

  for (let py = minY; py <= maxY; py++) {
    for (let px = minX; px <= maxX; px++) {
      const d1 = sign(px, py, x1, y1, x2, y2);
      const d2 = sign(px, py, x2, y2, x3, y3);
      const d3 = sign(px, py, x3, y3, x1, y1);
      const hasNeg = d1 < 0 || d2 < 0 || d3 < 0;
      const hasPos = d1 > 0 || d2 > 0 || d3 > 0;
      if (!(hasNeg && hasPos)) {
        blendPixel(img, px, py, rgb, 1);
      }
    }
  }
}

function isPointInStar(px, py, cx, cy, outerR, innerR) {
  const points = [];
  for (let i = 0; i < 10; i++) {
    const angle = (Math.PI / 5) * i - Math.PI / 2;
    const r = i % 2 === 0 ? outerR : innerR;
    points.push([cx + Math.cos(angle) * r, cy + Math.sin(angle) * r]);
  }
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const [xi, yi] = points[i];
    const [xj, yj] = points[j];
    const intersect =
      yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

/**
 * Draws a unique, instantly recognizable official icon inside the right-side medallion
 * so even non-readers can immediately understand the topic of the WhatsApp message!
 */
function drawThemeIcon(img, key, cx, cy, accent, darkBg) {
  const white = [255, 255, 255];
  const gold = [255, 210, 64];
  const softLight = [
    Math.min(255, accent[0] + 55),
    Math.min(255, accent[1] + 55),
    Math.min(255, accent[2] + 55),
  ];

  switch (key) {
    case "marriage": {
      // Two Interlocking Golden Wedding Rings + Diamond Sparkle on top
      strokeCircle(img, cx - 26, cy + 8, 38, 10, accent, 1);
      strokeCircle(img, cx + 26, cy + 8, 38, 10, white, 1);
      // Diamond gem on right ring
      fillTriangle(img, cx + 26, cy - 48, cx + 10, cy - 30, cx + 42, cy - 30, softLight);
      fillTriangle(img, cx + 26, cy - 18, cx + 10, cy - 30, cx + 42, cy - 30, white);
      // Small heart/sparkle dot on left ring
      fillCircle(img, cx - 26, cy - 30, 8, gold, 1);
      break;
    }

    case "birth": {
      // Official Certificate Document + Ribbon Seal
      drawRoundedRect(img, cx - 50, cy - 58, 100, 116, 12, white, 0.96, accent);
      // Header bar & text lines on certificate
      drawRoundedRect(img, cx - 32, cy - 40, 64, 10, 4, accent, 1, null);
      drawRoundedRect(img, cx - 32, cy - 18, 64, 7, 3, darkBg, 0.75, null);
      drawRoundedRect(img, cx - 32, cy - 2, 48, 7, 3, darkBg, 0.65, null);
      // Wax seal + ribbon tails
      fillTriangle(img, cx + 12, cy + 36, cx + 4, cy + 68, cx + 20, cy + 56, accent);
      fillTriangle(img, cx + 28, cy + 36, cx + 36, cy + 68, cx + 20, cy + 56, accent);
      fillCircle(img, cx + 20, cy + 30, 20, gold, 1);
      strokeCircle(img, cx + 20, cy + 30, 13, 3, darkBg, 0.85);
      break;
    }

    case "jobs": {
      // Official Briefcase + Green/Gold Verification Checkmark Badge
      drawRoundedRect(img, cx - 26, cy - 54, 52, 24, 8, accent, 1, null);
      drawRoundedRect(img, cx - 16, cy - 45, 32, 14, 4, darkBg, 1, null);
      drawRoundedRect(img, cx - 60, cy - 34, 120, 82, 14, white, 0.96, accent);
      drawRoundedRect(img, cx - 60, cy - 4, 120, 8, 2, accent, 1, null);
      drawRoundedRect(img, cx - 12, cy - 14, 24, 24, 6, gold, 1, darkBg);
      // Checkmark badge bottom right
      fillCircle(img, cx + 44, cy + 40, 24, [34, 197, 94], 1);
      drawLine(img, cx + 34, cy + 40, cx + 41, cy + 48, 5, white);
      drawLine(img, cx + 41, cy + 48, cx + 56, cy + 32, 5, white);
      break;
    }

    case "caste": {
      // Official Government Revenue Shield + Verified Check
      drawRoundedRect(img, cx - 48, cy - 56, 96, 70, 12, white, 0.96, accent);
      fillTriangle(img, cx - 48, cy + 6, cx + 48, cy + 6, cx, cy + 64, white);
      // Inner blue shield fill
      drawRoundedRect(img, cx - 36, cy - 44, 72, 52, 8, accent, 0.95, null);
      fillTriangle(img, cx - 36, cy + 4, cx + 36, cy + 4, cx, cy + 48, accent);
      // Bold checkmark inside shield
      drawLine(img, cx - 20, cy - 2, cx - 4, cy + 16, 8, darkBg);
      drawLine(img, cx - 4, cy + 16, cx + 24, cy - 18, 8, darkBg);
      break;
    }

    case "income_domicile": {
      // House Silhouette (Mool Niwas) + Rupee/Document Accent
      fillTriangle(img, cx, cy - 60, cx - 62, cy - 8, cx + 62, cy - 8, accent);
      drawRoundedRect(img, cx - 46, cy - 10, 92, 66, 6, white, 0.96, null);
      // Door & windows
      drawRoundedRect(img, cx - 14, cy + 18, 28, 38, 4, darkBg, 1, null);
      drawRoundedRect(img, cx - 36, cy + 4, 16, 16, 3, accent, 1, null);
      drawRoundedRect(img, cx + 20, cy + 4, 16, 16, 3, accent, 1, null);
      break;
    }

    case "cards": {
      // Realistic Smart PVC / PAN / Jan Aadhaar Card Illustration
      drawRoundedRect(img, cx - 64, cy - 42, 128, 84, 12, white, 0.96, accent);
      // Top color header strip on the ID card
      drawRoundedRect(img, cx - 64, cy - 42, 128, 18, 6, accent, 1, null);
      // Photo silhouette box on left
      drawRoundedRect(img, cx - 52, cy - 14, 34, 42, 5, darkBg, 0.85, accent);
      fillCircle(img, cx - 35, cy - 1, 9, white, 0.9);
      drawRoundedRect(img, cx - 46, cy + 11, 22, 14, 6, white, 0.9, null);
      // Gold EMV chip + info lines on right
      drawRoundedRect(img, cx - 6, cy - 12, 24, 18, 4, gold, 1, darkBg);
      drawRoundedRect(img, cx - 6, cy + 14, 58, 6, 3, darkBg, 0.8, null);
      drawRoundedRect(img, cx - 6, cy + 26, 44, 6, 3, darkBg, 0.65, null);
      break;
    }

    case "passport_dl": {
      // Official Passport Booklet with Globe Emblem
      drawRoundedRect(img, cx - 46, cy - 60, 92, 120, 12, accent, 1, white);
      drawRoundedRect(img, cx - 36, cy - 50, 72, 100, 8, darkBg, 0.88, null);
      // Globe in center
      strokeCircle(img, cx, cy - 4, 24, 4, white, 1);
      drawLine(img, cx - 24, cy - 4, cx + 24, cy - 4, 3, white);
      drawLine(img, cx, cy - 28, cx, cy + 20, 3, white);
      // Top & bottom gold bands
      drawRoundedRect(img, cx - 22, cy - 40, 44, 6, 3, gold, 1, null);
      drawRoundedRect(img, cx - 26, cy + 32, 52, 7, 3, gold, 1, null);
      break;
    }

    case "schemes": {
      // Ayushman & Pension Welfare Medical/Protection Shield + Plus Cross
      fillCircle(img, cx, cy, 56, white, 0.96);
      fillCircle(img, cx, cy, 46, accent, 1);
      // Bold Medical / Welfare Cross
      drawRoundedRect(img, cx - 12, cy - 32, 24, 64, 6, white, 1, null);
      drawRoundedRect(img, cx - 32, cy - 12, 64, 24, 6, white, 1, null);
      break;
    }

    case "banking": {
      // Classic Bank Building with Pillars (AEPS / BOB BC)
      fillTriangle(img, cx, cy - 58, cx - 60, cy - 20, cx + 60, cy - 20, accent);
      drawRoundedRect(img, cx - 56, cy - 20, 112, 10, 3, white, 1, null);
      // 3 Bank Pillars
      drawRoundedRect(img, cx - 44, cy - 8, 16, 48, 3, white, 0.96, null);
      drawRoundedRect(img, cx - 8, cy - 8, 16, 48, 3, white, 0.96, null);
      drawRoundedRect(img, cx + 28, cy - 8, 16, 48, 3, white, 0.96, null);
      // Steps / Base
      drawRoundedRect(img, cx - 58, cy + 40, 116, 12, 4, accent, 1, null);
      fillCircle(img, cx, cy - 34, 8, darkBg, 1);
      break;
    }

    case "csc": {
      // Modern Computer / Laptop Monitor (RS-CIT & Computer Academy)
      drawRoundedRect(img, cx - 56, cy - 44, 112, 72, 10, white, 0.96, accent);
      drawRoundedRect(img, cx - 46, cy - 34, 92, 52, 5, darkBg, 0.92, null);
      // Glowing code/screen lines inside monitor
      drawRoundedRect(img, cx - 34, cy - 20, 48, 7, 3, accent, 1, null);
      drawRoundedRect(img, cx - 34, cy - 6, 66, 6, 3, white, 0.85, null);
      drawRoundedRect(img, cx - 34, cy + 6, 40, 6, 3, softLight, 0.85, null);
      // Keyboard base
      drawRoundedRect(img, cx - 70, cy + 32, 140, 14, 7, accent, 1, white);
      break;
    }

    case "contact": {
      // Iconic Bold Map Location Pin + Radar Ring
      strokeCircle(img, cx, cy + 46, 36, 4, accent, 0.85);
      fillTriangle(img, cx - 36, cy + 2, cx + 36, cy + 2, cx, cy + 56, [239, 68, 68]);
      fillCircle(img, cx, cy - 12, 40, [239, 68, 68], 1);
      strokeCircle(img, cx, cy - 12, 40, 4, white, 1);
      fillCircle(img, cx, cy - 12, 16, white, 1);
      break;
    }

    case "welcome":
    default: {
      // Classic Metallic 5-Point Golden Star Emblem
      for (let py = cy - 78; py <= cy + 78; py++) {
        for (let px = cx - 78; px <= cx + 78; px++) {
          if (isPointInStar(px, py, cx, cy, 74, 31)) {
            const sheen = 0.85 + 0.35 * ((cy - py + 74) / 148);
            blendPixel(
              img,
              px,
              py,
              [
                Math.min(255, Math.round(accent[0] * sheen)),
                Math.min(255, Math.round(accent[1] * sheen)),
                Math.min(255, Math.round(accent[2] * sheen)),
              ],
              1
            );
          }
        }
      }
      break;
    }
  }
}

/**
 * Generates a studio-grade 1200x628 PNG banner with:
 * - Diagonal royal gradient + radial glow behind right emblem
 * - Sleek official accent strip + unique theme icon medallion
 * - High-contrast category badge + bold drop-shadow typography + readable chips
 */
async function generateSingleBanner(key) {
  const theme = BANNER_THEMES[key] || BANNER_THEMES.welcome;
  const outPath = path.join(GENERATED_BANNERS_DIR, `${key}.png`);
  if (fs.existsSync(outPath)) return outPath;

  // Deduplicate concurrent requests for the same banner
  if (inFlightBanners.has(key)) {
    return inFlightBanners.get(key);
  }

  const job = (async () => {
    const W = 1200;
    const H = 628;
    const img = new Jimp(W, H, 0x091526ff);
    const data = img.bitmap.data;

    const [r1, g1, b1] = theme.bg1;
    const [r2, g2, b2] = theme.bg2;
    const [ar, ag, ab] = theme.accent;

    const ex = 975;
    const ey = 262;
    const glowMaxSq = 390 * 390;

    // 1. Diagonal Gradient + Radial Spotlight + Medallion Rings + Official Strips
    for (let y = 0; y < H; y++) {
      // Yield frequently so Render's single-core CPU responds to webhooks instantly!
      if (y % 40 === 0) {
        await new Promise((resolve) => setImmediate(resolve));
      }

      const dy = y - ey;
      const dySq = dy * dy;

      for (let x = 0; x < W; x++) {
        const idx = (y * W + x) << 2;

        const t = (x * 0.65 + y * 0.35) / (W * 0.65 + H * 0.35);
        let r = r1 + (r2 - r1) * t;
        let g = g1 + (g2 - g1) * t;
        let b = b1 + (b2 - b1) * t;

        const dx = x - ex;
        const distSq = dx * dx + dySq;

        if (distSq < glowMaxSq) {
          const dist = Math.sqrt(distSq);
          const glow = Math.pow(1 - dist / 390, 2.1) * 0.44;
          r = r * (1 - glow) + ar * glow;
          g = g * (1 - glow) + ag * glow;
          b = b * (1 - glow) + ab * glow;

          // Right Circular Medallion Frame
          if (dist >= 136 && dist <= 144) {
            r = ar;
            g = ag;
            b = ab;
          } else if (dist >= 118 && dist <= 122) {
            r = Math.min(255, ar * 0.8 + 55);
            g = Math.min(255, ag * 0.8 + 55);
            b = Math.min(255, ab * 0.8 + 55);
          } else if (dist < 118) {
            r = r1 * 0.78;
            g = g1 * 0.78;
            b = b1 * 0.78;
          }
        }

        // Subtle modern dot pattern on right canvas
        if (x % 30 === 0 && y % 30 === 0 && x > 740 && y < 520) {
          r = Math.min(255, r + 26);
          g = Math.min(255, g + 26);
          b = Math.min(255, b + 26);
        }

        // Top Official Accent Bar (10px)
        if (y < 10) {
          r = ar;
          g = ag;
          b = ab;
        }

        // Bottom Footer Ribbon (y >= 544)
        if (y >= 544 && y <= 548) {
          r = ar;
          g = ag;
          b = ab;
        } else if (y > 548) {
          r = Math.round(r1 * 0.5);
          g = Math.round(g1 * 0.5);
          b = Math.round(b1 * 0.5);
        }

        data[idx] = Math.max(0, Math.min(255, Math.round(r)));
        data[idx + 1] = Math.max(0, Math.min(255, Math.round(g)));
        data[idx + 2] = Math.max(0, Math.min(255, Math.round(b)));
        data[idx + 3] = 255;
      }
    }

    // 2. Draw Unique Service Icon Inside the Right Medallion
    drawThemeIcon(img, key, ex, ey, theme.accent, theme.bg1);

    // 3. Left Accent Bar + Category Pill Badge + High-Contrast Feature Chips
    drawRoundedRect(img, 40, 62, 12, 444, 6, theme.accent, 1.0, null);
    drawRoundedRect(img, 74, 64, 520, 44, 22, theme.accent, 0.98, null);

    const chipPositions = [74, 326, 578];
    chipPositions.forEach((cx) => {
      drawRoundedRect(img, cx, 438, 232, 52, 14, [0, 0, 0], 0.36, theme.accent);
    });

    // 4. Crisp High-Contrast Typography
    const fonts = await getFonts();

    img.print(fonts.black16, 98, 78, theme.badge);

    img.print(fonts.black64, 77, 138, theme.title1);
    img.print(fonts.white64, 74, 134, theme.title1);

    img.print(fonts.black64, 77, 210, theme.title2);
    img.print(fonts.white64, 74, 206, theme.title2);

    drawRoundedRect(img, 74, 294, 260, 6, 3, theme.accent, 1.0, null);

    img.print(fonts.black32, 76, 326, theme.subtitle);
    img.print(fonts.white32, 74, 324, theme.subtitle);

    theme.chips.forEach((chipText, idx) => {
      const cx = chipPositions[idx];
      img.print(fonts.white16, cx + 22, 456, chipText);
    });

    img.print(fonts.white16, 882, 428, theme.emblemTag);

    img.print(
      fonts.white16,
      74,
      576,
      "STAR E-MITRA & CSC CENTER   |   NEAR BADE GANESH MANDIR, KISHANGARH   |   CALL: 7849940660"
    );

    // Fast PNG encoding so Meta downloads banners rapidly
    img.deflateLevel(5);
    await img.writeAsync(outPath);
    return outPath;
  })();

  inFlightBanners.set(key, job);
  try {
    return await job;
  } finally {
    inFlightBanners.delete(key);
  }
}

async function preGenerateAllBanners() {
  try {
    for (const key of Object.keys(BANNER_THEMES)) {
      await generateSingleBanner(key);
      // Small breather between banners keeps HTTP webhooks 100% responsive
      await new Promise((resolve) => setTimeout(resolve, 120));
    }
    console.log("All 12 Studio v5.1 Custom-Icon Banners are ready!");
  } catch (err) {
    console.error("Background banner generation warning:", err.message);
  }
}

app.get("/banners/:filename", async (req, res) => {
  try {
    const safeName = path.basename(req.params.filename);
    res.setHeader("Cache-Control", "public, max-age=86400");
    const customPath = path.join(CUSTOM_BANNERS_DIR, safeName);
    if (fs.existsSync(customPath)) {
      return res.sendFile(customPath);
    }
    const key = safeName.replace(/\.png$/i, "");
    const targetKey = BANNER_THEMES[key] ? key : "welcome";
    const generatedPath = await generateSingleBanner(targetKey);
    return res.sendFile(generatedPath);
  } catch (err) {
    console.error("Banner serve error:", err.message);
    return res.sendStatus(500);
  }
});

// ============================================================================
// 4. VERIFIED RAJASTHAN E-MITRA SERVICE CARDS (UX-First, Zero Spam)
// ============================================================================
function buildJobsCardBody() {
  const list = LATEST_JOBS.map(
    (job, idx) =>
      `*${idx + 1}. ${job.title}*\n` +
      `   🎓 *योग्यता:* ${job.qualification}\n` +
      `   📅 *स्थिति:* ${job.lastDate}\n` +
      `   💳 *शुल्क:* ${job.fees}`
  ).join("\n\n");

  return (
    `🔥 *ताज़ा सरकारी नौकरी व भर्ती बोर्ड*\n` +
    `━━━━━━━━━━━━━━━━━━━━\n` +
    `${list}\n` +
    `━━━━━━━━━━━━━━━━━━━━\n` +
    `💬 *किसी खास परीक्षा या भर्ती के बारे में जानना है?*\n` +
    `सीधे नाम लिखकर पूछें _(जैसे: "NEET रिज़ल्ट डेट", "अभी कौन-कौन से फॉर्म चालू हैं", "SSC GD योग्यता")_ — हम तुरंत लाइव सर्च करके सटीक जानकारी देंगे!`
  );
}

const SERVICE_DATA = {
  birth: {
    label: "जन्म व मृत्यु प्रमाण पत्र",
    enLabel: "Birth or Death Certificate",
    banner: "birth.png",
    body:
      `📜 *जन्म एवं मृत्यु प्रमाण पत्र (Birth / Death)*\n` +
      `━━━━━━━━━━━━━━━━━━━━\n` +
      `👶 *जन्म प्रमाण पत्र के आवश्यक दस्तावेज़:*\n` +
      `• अस्पताल का डिस्चार्ज कार्ड / जन्म पर्ची\n` +
      `• माता-पिता दोनों के आधार कार्ड व जन आधार कार्ड\n` +
      `• माता-पिता का विवाह प्रमाण पत्र / राशन कार्ड\n\n` +
      `⚠️ *नियम:* 21 दिन में सामान्य प्रक्रिया; 1 वर्ष से पुराने जन्म पर शपथ पत्र व स्कूल/आंगनवाड़ी रिकॉर्ड अनिवार्य।\n` +
      `⏱️ *अनुमानित समय:* 7 से 15 कार्यदिवस (नगर परिषद / पंचायत)\n\n` +
      `💡 *उपयोगी सुझाव:* प्रमाण पत्र बनते ही बच्चे का नाम *जन आधार* में जुड़वाएं व *बाल आधार* बनवाएं।`,
    buttons: [
      { type: "reply", reply: { id: "ready_to_apply", title: "📝 फॉर्म भरवाना है" } },
      { type: "reply", reply: { id: "satisfied_ok", title: "✅ जानकारी मिल गई" } },
      { type: "reply", reply: { id: "need_human_help", title: "❓ और मदद / एजेंट" } },
    ],
  },
  marriage: {
    label: "विवाह प्रमाण पत्र (Marriage Certificate)",
    enLabel: "Marriage Certificate",
    banner: "marriage.png",
    body:
      `💍 *विवाह प्रमाण पत्र (Marriage Certificate)*\n` +
      `━━━━━━━━━━━━━━━━━━━━\n` +
      `✅ *आवश्यक दस्तावेज़ (वर एवं वधू दोनों के):*\n` +
      `• वर व वधू के आधार कार्ड और जन आधार कार्ड\n` +
      `• आयु प्रमाण हेतु 10वीं की मार्कशीट / जन्म प्रमाण पत्र\n` +
      `• शादी का निमंत्रण कार्ड (Wedding Card)\n` +
      `• वर-वधू की 2 संयुक्त पासपोर्ट फोटो + शादी की 1 फोटो\n` +
      `• 2 गवाहों (Witness) के आधार कार्ड व 1-1 फोटो\n\n` +
      `⏱️ *अनुमानित समय:* 7 से 15 कार्यदिवस (Pehchan Portal)\n` +
      `💡 *उपयोगी सुझाव:* प्रमाण पत्र बनने के बाद पत्नी का नाम *जन आधार* में जुड़वाने व *आधार पता* अपडेट करवाने की सुविधा भी सेंटर पर उपलब्ध है।`,
    buttons: [
      { type: "reply", reply: { id: "ready_to_apply", title: "📝 फॉर्म भरवाना है" } },
      { type: "reply", reply: { id: "satisfied_ok", title: "✅ जानकारी मिल गई" } },
      { type: "reply", reply: { id: "need_human_help", title: "❓ और मदद / एजेंट" } },
    ],
  },
  caste: {
    label: "जाति एवं EWS प्रमाण पत्र",
    enLabel: "Caste or EWS Certificate",
    banner: "caste.png",
    body:
      `🏛️ *जाति प्रमाण पत्र (OBC / SC / ST / MBC / EWS)*\n` +
      `━━━━━━━━━━━━━━━━━━━━\n` +
      `✅ *आवश्यक दस्तावेज़:*\n` +
      `• आवेदक का आधार व जन आधार कार्ड (मोबाइल लिंक हो)\n` +
      `• 2 पासपोर्ट रंगीन फोटो व राशन कार्ड / वोटर ID\n` +
      `• 10वीं की मार्कशीट या स्कूल प्रमाण पत्र\n` +
      `• *पिता का जाति प्रमाण पत्र* / ज़मीन की जमाबंदी / पुराना रिकॉर्ड\n` +
      `• 2 राजपत्रित अधिकारियों (Gazetted Officer) के हस्ताक्षर वाला फॉर्म\n\n` +
      `📌 *नोट:* राज्य (State) व केंद्र (Central) दोनों फॉर्मेट उपलब्ध हैं।\n` +
      `⏱️ *अनुमानित समय:* 5 से 10 कार्यदिवस`,
    buttons: [
      { type: "reply", reply: { id: "ready_to_apply", title: "📝 फॉर्म भरवाना है" } },
      { type: "reply", reply: { id: "income_domicile", title: "📄 आय/मूल निवास" } },
      { type: "reply", reply: { id: "need_human_help", title: "❓ और मदद / एजेंट" } },
    ],
  },
  income_domicile: {
    label: "आय एवं मूल निवास प्रमाण पत्र",
    enLabel: "Income or Mool Niwas Certificate",
    banner: "income_domicile.png",
    body:
      `📄 *आय (Income) व मूल निवास (Bonafide) प्रमाण पत्र*\n` +
      `━━━━━━━━━━━━━━━━━━━━\n` +
      `🏠 *1. मूल निवास प्रमाण पत्र:*\n` +
      `• आधार, जन आधार, 2 फोटो व 10 वर्ष पुराना निवास प्रमाण (राशन कार्ड / वोटर ID / बिजली बिल / मार्कशीट)\n` +
      `• 2 राजपत्रित अधिकारियों के हस्ताक्षर वाला फॉर्म\n\n` +
      `💵 *2. आय प्रमाण पत्र (1 पेज व 4 पेज फॉर्मेट):*\n` +
      `• मुखिया का आधार, जन आधार, फोटो व 2 गवाहों के साइन (नोटरी सुविधा सेंटर पर उपलब्ध)\n\n` +
      `⏱️ *मूल निवास:* 5-10 दिन | *आय प्रमाण:* 1-2 दिन`,
    buttons: [
      { type: "reply", reply: { id: "ready_to_apply", title: "📝 फॉर्म भरवाना है" } },
      { type: "reply", reply: { id: "caste", title: "🏛️ जाति प्रमाण" } },
      { type: "reply", reply: { id: "need_human_help", title: "❓ और मदद / एजेंट" } },
    ],
  },
  cards: {
    label: "जन आधार, पैन कार्ड व PVC प्रिंट",
    enLabel: "Jan Aadhaar, PAN or PVC Card",
    banner: "cards.png",
    body:
      `🪪 *जन आधार, पैन कार्ड व HD PVC प्रिंट*\n` +
      `━━━━━━━━━━━━━━━━━━━━\n` +
      `💳 *1. पैन कार्ड (नया / सुधार / खोया हुआ):*\n` +
      `• आधार कार्ड + 2 फोटो (मोबाइल लिंक हो तो *2-3 दिन में E-PAN*)\n\n` +
      `👨‍👩‍👧‍👦 *2. जन आधार कार्ड (नया / नाम जोड़ना / e-KYC):*\n` +
      `• सभी सदस्यों के आधार, जन्म प्रमाण व बैंक पासबुक\n\n` +
      `🖨️ *3. HD PVC प्लास्टिक कार्ड प्रिंट (ATM जैसा):*\n` +
      `• आधार, पैन, वोटर ID, आयुष्मान, RC व श्रमिक कार्ड — *मात्र 5 मिनट में!*`,
    buttons: [
      { type: "reply", reply: { id: "ready_to_apply", title: "📝 फॉर्म भरवाना है" } },
      { type: "reply", reply: { id: "satisfied_ok", title: "✅ जानकारी मिल गई" } },
      { type: "reply", reply: { id: "need_human_help", title: "❓ और मदद / एजेंट" } },
    ],
  },
  passport_dl: {
    label: "पासपोर्ट व ड्राइविंग लाइसेंस",
    enLabel: "Passport or Driving Licence",
    banner: "passport_dl.png",
    body:
      `🛂 *पासपोर्ट एवं ड्राइविंग लाइसेंस (RTO RJ-42)*\n` +
      `━━━━━━━━━━━━━━━━━━━━\n` +
      `✈️ *1. पासपोर्ट सेवा (नया / रिन्यूअल / पुलिस क्लियरेंस):*\n` +
      `• आधार कार्ड + पैन कार्ड + 10वीं की मार्कशीट (ECNR हेतु)\n` +
      `• जन्म प्रमाण पत्र (यदि 10वीं मार्कशीट उपलब्ध न हो)\n\n` +
      `🚗 *2. लर्निंग व पक्का ड्राइविंग लाइसेंस (Bike / Car):*\n` +
      `• आधार कार्ड (आयु 18+ वर्ष), मोबाइल नंबर व 10वीं मार्कशीट\n` +
      `• _घर बैठे ऑनलाइन लर्निंग टेस्ट की सुविधा उपलब्ध है_`,
    buttons: [
      { type: "reply", reply: { id: "ready_to_apply", title: "📝 फॉर्म भरवाना है" } },
      { type: "reply", reply: { id: "satisfied_ok", title: "✅ जानकारी मिल गई" } },
      { type: "reply", reply: { id: "need_human_help", title: "❓ और मदद / एजेंट" } },
    ],
  },
  schemes: {
    label: "पेंशन, छात्रवृत्ति व आयुष्मान कार्ड",
    enLabel: "Pension, Scholarship or Ayushman Card",
    banner: "schemes.png",
    body:
      `👵 *पेंशन, छात्रवृत्ति व आयुष्मान योजना*\n` +
      `━━━━━━━━━━━━━━━━━━━━\n` +
      `💰 *1. वृद्धावस्था / विधवा / दिव्यांग पेंशन:*\n` +
      `• आधार, जन आधार, बैंक पासबुक व वार्षिक अंगूठा सत्यापन (e-KYC)\n\n` +
      `🏥 *2. आयुष्मान भारत / मुख्यमंत्री आयुष्मान कार्ड:*\n` +
      `• जन आधार कार्ड व आधार से लिंक मोबाइल नंबर (+ तुरंत PVC प्रिंट)\n\n` +
      `🎓 *3. उत्तर मैट्रिक छात्रवृत्ति (Scholarship):*\n` +
      `• जन आधार, आय प्रमाण, पिछली मार्कशीट व फीस रसीद`,
    buttons: [
      { type: "reply", reply: { id: "ready_to_apply", title: "📝 फॉर्म भरवाना है" } },
      { type: "reply", reply: { id: "satisfied_ok", title: "✅ जानकारी मिल गई" } },
      { type: "reply", reply: { id: "need_human_help", title: "❓ और मदद / एजेंट" } },
    ],
  },
  banking: {
    label: "बैंकिंग, AEPS व बिल भुगतान",
    enLabel: "Banking, AEPS or Bill Payment",
    banner: "banking.png",
    body:
      `🏦 *बैंकिंग, आधार निकासी (AEPS) व बिल भुगतान*\n` +
      `━━━━━━━━━━━━━━━━━━━━\n` +
      `💵 *आधार से नगद निकासी (AEPS):* Bank of Baroda BC व सभी बैंकों से अंगूठा लगाकर तुरंत कैश निकालें व बैलेंस जांचें।\n\n` +
      `📲 *मनी ट्रांसफर (DMT):* किसी भी बैंक खाते में तुरंत सुरक्षित पैसे भेजें।\n\n` +
      `🧾 *बिल भुगतान:* बिजली, पानी, मोबाइल, DTH व फास्टैग रिचार्ज (पक्की रसीद सहित)।`,
    buttons: [
      { type: "reply", reply: { id: "contact", title: "📍 दुकान लोकेशन" } },
      { type: "reply", reply: { id: "satisfied_ok", title: "✅ जानकारी मिल गई" } },
      { type: "reply", reply: { id: "need_human_help", title: "❓ और मदद / एजेंट" } },
    ],
  },
  csc: {
    label: "RS-CIT एवं कंप्यूटर कोर्स",
    enLabel: "RS-CIT or Computer Course Admission",
    banner: "csc.png",
    body:
      `💻 *CSC Academy — RS-CIT व कंप्यूटर कोर्स*\n` +
      `━━━━━━━━━━━━━━━━━━━━\n` +
      `🎓 *प्रमाणित कोर्स:*\n` +
      `• *RS-CIT* (राजस्थान सरकारी भर्तियों के लिए अनिवार्य)\n` +
      `• *Basic Computer (MS Office)* व *Tally Prime with GST*\n\n` +
      `📋 *एडमिशन दस्तावेज़:* 10वीं मार्कशीट, आधार कार्ड व 2 पासपोर्ट फोटो।\n` +
      `⏰ *नए बैच हर महीने शुरू होते हैं* — प्रवेश हेतु सेंटर पर पधारें।`,
    buttons: [
      { type: "reply", reply: { id: "ready_to_apply", title: "📝 एडमिशन प्रक्रिया" } },
      { type: "reply", reply: { id: "contact", title: "📍 दुकान लोकेशन" } },
      { type: "reply", reply: { id: "need_human_help", title: "❓ और मदद / एजेंट" } },
    ],
  },
  contact: {
    label: "दुकान पता, समय व लोकेशन",
    enLabel: "Shop Location & Timings",
    banner: "contact.png",
    body:
      `📍 *${SHOP_NAME} — पता व समय*\n` +
      `━━━━━━━━━━━━━━━━━━━━\n` +
      `🏪 *पता:* ${SHOP_ADDRESS}\n` +
      `🧭 *Google Plus Code:* ${SHOP_PLUS_CODE}\n` +
      `⏰ *समय:* सुबह 9:00 बजे से रात 8:00 बजे तक _(प्रतिदिन)_\n` +
      `🌐 *वेबसाइट:* ${SHOP_WEBSITE}\n\n` +
      `👇 _नीचे लाइव गूगल मैप पिन भेजा गया है, 1 टैप में सीधे दुकान का रास्ता देखें!_`,
    buttons: [
      { type: "reply", reply: { id: "menu", title: "📋 सभी सेवाएँ" } },
      { type: "reply", reply: { id: "jobs", title: "🔥 सरकारी नौकरी" } },
      { type: "reply", reply: { id: "need_human_help", title: "💬 एजेंट से बात" } },
    ],
  },
};

// ============================================================================
// 5. WHATSAPP CLOUD API HELPERS (Clean Brand Footer + Official CTA URL)
// ============================================================================
async function callMetaMessagesAPI(payload) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10000);
  try {
    const url = `https://graph.facebook.com/v22.0/${PHONE_NUMBER_ID}/messages`;
    const res = await fetch(url, {
      method: "POST",
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${WHATSAPP_TOKEN}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const errTxt = await res.text();
      console.error("Meta API Error:", errTxt);
      return false;
    }
    return true;
  } catch (err) {
    console.error("Meta Fetch Error:", err.message);
    return false;
  } finally {
    clearTimeout(timeout);
  }
}

async function sendReadAndTyping(messageId) {
  if (!messageId) return;
  await callMetaMessagesAPI({
    messaging_product: "whatsapp",
    status: "read",
    message_id: messageId,
    typing_indicator: { type: "text" },
  });
}

function safeWhatsAppBody(text, maxLen = 1000) {
  if (!text) return "";
  let clean = text.trim();
  if (clean.length <= maxLen) return clean;
  clean = clean.slice(0, maxLen - 3);
  const lastNewline = clean.lastIndexOf("\n");
  if (lastNewline > maxLen * 0.7) {
    clean = clean.slice(0, lastNewline);
  }
  const starCount = (clean.match(/\*/g) || []).length;
  if (starCount % 2 !== 0) clean += "*";
  return clean + "...";
}

// Strict Meta Cloud API sanitizer: max 3 buttons, max 20 chars per button title
function sanitizeReplyButtons(buttons = []) {
  return buttons.slice(0, 3).map((btn, idx) => ({
    type: "reply",
    reply: {
      id: String(btn?.reply?.id || `btn_${idx}`).slice(0, 250),
      title: String(btn?.reply?.title || "चुनें").slice(0, 20),
    },
  }));
}

async function sendVisualBannerCard(
  to,
  bannerFile,
  bodyText,
  buttons,
  customFooter = BRAND_FOOTER
) {
  const safeButtons = sanitizeReplyButtons(buttons);
  const safeBody = safeWhatsAppBody(bodyText, 1000);
  const safeFooter = String(customFooter || BRAND_FOOTER).slice(0, 60);

  const sentWithImage = await callMetaMessagesAPI({
    messaging_product: "whatsapp",
    to,
    type: "interactive",
    interactive: {
      type: "button",
      header: {
        type: "image",
        image: {
          link: `${BASE_URL}/banners/${bannerFile}?v=${BANNER_VERSION}`,
        },
      },
      body: { text: safeBody },
      footer: { text: safeFooter },
      action: { buttons: safeButtons },
    },
  });

  // Safety fallback: If Meta CDN fails to fetch image, deliver clean text-header card immediately!
  if (!sentWithImage) {
    return callMetaMessagesAPI({
      messaging_product: "whatsapp",
      to,
      type: "interactive",
      interactive: {
        type: "button",
        header: { type: "text", text: "⭐ STAR E-MITRA • किशनगढ़" },
        body: { text: safeBody },
        footer: { text: safeFooter },
        action: { buttons: safeButtons },
      },
    });
  }
  return true;
}

/**
 * Official Meta CTA URL Card — Used ONLY for Human Escalation when customer
 * explicitly requests direct agent help or is not satisfied with automated info.
 */
async function sendOfficialCtaUrlCard(
  to,
  bannerFile,
  bodyText,
  buttonLabel,
  targetUrl
) {
  const sent = await callMetaMessagesAPI({
    messaging_product: "whatsapp",
    recipient_type: "individual",
    to,
    type: "interactive",
    interactive: {
      type: "cta_url",
      header: {
        type: "image",
        image: {
          link: `${BASE_URL}/banners/${bannerFile}?v=${BANNER_VERSION}`,
        },
      },
      body: { text: safeWhatsAppBody(bodyText, 1000) },
      footer: { text: `STAR E-MITRA सपोर्ट • मेनू हेतु "Menu" लिखें` },
      action: {
        name: "cta_url",
        parameters: {
          display_text: buttonLabel.slice(0, 20),
          url: targetUrl,
        },
      },
    },
  });

  if (!sent) {
    await sendVisualBannerCard(to, bannerFile, bodyText, [
      { type: "reply", reply: { id: "menu", title: "📋 सभी सेवाएँ" } },
      { type: "reply", reply: { id: "contact", title: "📍 दुकान लोकेशन" } },
    ]);
  }
}

async function sendFullServiceMenu(to, customerName) {
  const greeting = customerName ? `*${customerName} जी*, ` : "";
  const sent = await callMetaMessagesAPI({
    messaging_product: "whatsapp",
    to,
    type: "interactive",
    interactive: {
      type: "list",
      header: { type: "text", text: "⭐ STAR E-MITRA • डिजिटल मेनू" },
      body: {
        text:
          `🙏 नमस्ते ${greeting}नीचे दी गई सूची से अपनी सेवा चुनें।\n\n` +
          `💬 आप किसी भी *सरकारी नौकरी, एग्जाम डेट, रिज़ल्ट, एडमिट कार्ड या दस्तावेज़* के बारे में सीधे लिखकर भी पूछ सकते हैं:`,
      },
      footer: { text: BRAND_FOOTER },
      action: {
        button: "📋 सेवाएँ चुनें",
        sections: [
          {
            // Meta Cloud API strict limit: max 24 characters for section title
            title: "नौकरी व प्रमाण पत्र",
            rows: [
              {
                id: "jobs",
                title: "🔥 सरकारी नौकरी अपडेट",
                description: "नई भर्ती, अंतिम तिथि, योग्यता व आवेदन फीस",
              },
              {
                id: "birth",
                title: "📜 जन्म/मृत्यु प्रमाण",
                description: "जन्म व मृत्यु प्रमाण पत्र के दस्तावेज़ व नियम",
              },
              {
                id: "marriage",
                title: "💍 विवाह प्रमाण पत्र",
                description: "शादी का सर्टिफिकेट बनवाने के दस्तावेज़",
              },
              {
                id: "caste",
                title: "🏛️ जाति व EWS प्रमाण",
                description: "OBC, SC, ST व EWS प्रमाण पत्र दस्तावेज़",
              },
              {
                id: "income_domicile",
                title: "📄 आय व मूल निवास",
                description: "आय प्रमाण पत्र व मूल निवास की जानकारी",
              },
            ],
          },
          {
            // Meta Cloud API strict limit: max 24 characters for section title
            title: "कार्ड, योजना व सेवा",
            rows: [
              {
                id: "cards",
                title: "🪪 जन आधार व पैन कार्ड",
                description: "नया कार्ड, सुधार व 5-मिनट HD PVC प्रिंट",
              },
              {
                id: "passport_dl",
                title: "🛂 पासपोर्ट व लाइसेंस",
                description: "पासपोर्ट आवेदन व RTO ड्राइविंग लाइसेंस",
              },
              {
                id: "schemes",
                title: "👵 पेंशन व आयुष्मान",
                description: "वृद्धावस्था पेंशन, e-KYC, छात्रवृत्ति व आयुष्मान",
              },
              {
                id: "banking",
                title: "🏦 बैंकिंग व बिल पे",
                description: "आधार से कैश निकासी, मनी ट्रांसफर व बिजली बिल",
              },
              {
                id: "contact",
                title: "📍 दुकान पता व लोकेशन",
                description: "सेंटर का समय, पता व लाइव गूगल मैप पिन",
              },
            ],
          },
        ],
      },
    },
  });

  if (!sent) {
    await sendVisualBannerCard(
      to,
      "welcome.png",
      `🙏 नमस्ते ${greeting}नीचे से अपनी सेवा चुनें या सीधे अपना सवाल लिखकर भेजें:`,
      [
        { type: "reply", reply: { id: "jobs", title: "🔥 सरकारी नौकरी" } },
        { type: "reply", reply: { id: "marriage", title: "💍 विवाह प्रमाण" } },
        { type: "reply", reply: { id: "contact", title: "📍 दुकान लोकेशन" } },
      ]
    );
  }
}

/**
 * UX-First Central Router:
 *   - Routine replies stay 100% self-contained inside the bot (NO owner phone spam!)
 *   - "satisfied_ok" -> Warm completion & gentle cross-discovery
 *   - "ready_to_apply" -> Self-service shop visit / document drop guidance
 *   - "need_human_help" -> Escalates cleanly to Shekh Firoz (+91 7849940660) ONLY on demand!
 */
async function sendServiceResponse(to, actionId, customerName) {
  const id = (actionId || "menu").trim();
  const session = userSessions.get(to) || {};
  const activeCategory = BANNER_THEMES[session.lastCategory]
    ? session.lastCategory
    : "welcome";
  const activeTopicHi =
    session.lastTopicTitle ||
    SERVICE_DATA[activeCategory]?.label ||
    "ई-मित्र डिजिटल सेवा";
  const activeTopicEn =
    session.lastTopicEn ||
    SERVICE_DATA[activeCategory]?.enLabel ||
    "E-Mitra Service";

  // 1. Open Full Interactive Digital Menu
  if (id === "menu") {
    return await sendFullServiceMenu(to, customerName);
  }

  // 2. Customer is SATISFIED ("✅ जानकारी मिल गई") -> Warm, Respectful Closure!
  if (id === "satisfied_ok") {
    const greet = customerName ? `*${customerName} जी*, ` : "";
    return await sendVisualBannerCard(
      to,
      "welcome.png",
      `🙏 *धन्यवाद ${greet}आपकी संतुष्टि ही हमारी प्राथमिकता है!*\n` +
        `━━━━━━━━━━━━━━━━━━━━\n` +
        `आगे भी किसी *सरकारी भर्ती, एडमिट कार्ड, रिज़ल्ट, योजना या दस्तावेज़* की ताज़ा जानकारी के लिए बस इसी चैट में मैसेज करें — हम 24×7 आपकी सेवा में तत्पर हैं।\n\n` +
        `🏪 *सेंटर:* ${SHOP_NAME}, बड़े गणेश मंदिर के पास, कृष्णपुरी रोड, किशनगढ़ _(सुबह 9:00 से रात 8:00)_`,
      [
        { type: "reply", reply: { id: "menu", title: "📋 सभी सेवाएँ" } },
        { type: "reply", reply: { id: "jobs", title: "🔥 सरकारी नौकरी" } },
        { type: "reply", reply: { id: "contact", title: "📍 दुकान लोकेशन" } },
      ]
    );
  }

  // 3. Customer is Ready to Apply ("📝 फॉर्म भरवाना है") -> Clean Guided Process (NO immediate phone redirect!)
  if (id === "ready_to_apply") {
    return await sendVisualBannerCard(
      to,
      `${activeCategory}.png`,
      `📝 *आवेदन प्रक्रिया — ${activeTopicHi}*\n` +
        `━━━━━━━━━━━━━━━━━━━━\n` +
        `आप दो आसान तरीकों से अपना काम *STAR E-MITRA* पर पूरा करवा सकते हैं:\n\n` +
        `1️⃣ *सेंटर पर पधारें (सबसे तेज़):* अपने मूल दस्तावेज़ (आधार कार्ड, मार्कशीट, फोटो आदि) लेकर *बड़े गणेश मंदिर के पास, कृष्णपुरी रोड, किशनगढ़* पधारें _(समय: सुबह 9:00 से रात 8:00)_।\n\n` +
        `2️⃣ *यहीं दस्तावेज़ भेजें:* आप अपने ज़रूरी दस्तावेज़ की साफ़ फोटो या PDF इसी चैट में भेजकर अपना नाम लिख दें — हम तैयारी करके आपको समय बता देंगे।\n\n` +
        `👇 _अगर कोई विशेष शंका है तो आप हमारे ऑपरेटर से भी जुड़ सकते हैं:_`,
      [
        { type: "reply", reply: { id: "contact", title: "📍 दुकान लोकेशन" } },
        { type: "reply", reply: { id: "need_human_help", title: "💬 एजेंट से बात" } },
        { type: "reply", reply: { id: "menu", title: "📋 सभी सेवाएँ" } },
      ]
    );
  }

  // 4. Human Escalation ("❓ और मदद / एजेंट" or direct request) -> NOW share Owner's Number & Direct Chat!
  if (id === "need_human_help" || id.startsWith("apply_")) {
    const prefillMessage = `Namaste STAR E-MITRA, mujhe "${activeTopicEn}" ke baare mein operator se sidhi baat karni hai.`;
    const waDirectUrl = `https://wa.me/${SHOP_PHONE_WA}?text=${encodeURIComponent(
      prefillMessage
    )}`;

    const escalationBody =
      `👨‍💻 *ऑपरेटर सहायता डेस्क — ${activeTopicHi}*\n` +
      `━━━━━━━━━━━━━━━━━━━━\n` +
      `यदि आपकी शंका अभी भी बाकी है या आप सीधे हमारे ऑपरेटर *शेख फ़िरोज़* से बात करना चाहते हैं, तो नीचे दिए विकल्प से तुरंत जुड़ें:\n\n` +
      `📞 *हेल्पलाइन कॉल:* *+91 ${SHOP_PHONE_DISPLAY}*\n` +
      `⏰ *उपलब्ध समय:* सुबह 9:00 बजे से रात 8:00 बजे तक\n\n` +
      `👇 _ऑपरेटर को सीधा व्हाट्सएप मैसेज करने के लिए नीचे बटन दबाएं:_`;

    await sendOfficialCtaUrlCard(
      to,
      `${activeCategory}.png`,
      escalationBody,
      "💬 सीधी बात करें",
      waDirectUrl
    );

    // Send saveable Contact Card ONLY upon explicit human escalation!
    await callMetaMessagesAPI({
      messaging_product: "whatsapp",
      to,
      type: "contacts",
      contacts: [
        {
          name: {
            formatted_name: "STAR E-MITRA (Shekh Firoz)",
            first_name: "STAR E-MITRA",
            last_name: "Kishangarh",
          },
          org: {
            company: SHOP_NAME,
            title: "Authorized E-Mitra & CSC Center",
          },
          phones: [
            {
              phone: `+91 ${SHOP_PHONE_DISPLAY}`,
              type: "WORK",
              wa_id: SHOP_PHONE_WA,
            },
          ],
          urls: [{ url: SHOP_WEBSITE, type: "WORK" }],
        },
      ],
    });
    return;
  }

  // 5. Govt Jobs Quick Board
  if (id === "jobs") {
    userSessions.set(to, {
      ...session,
      lastCategory: "jobs",
      lastTopicTitle: "सरकारी नौकरी फॉर्म",
      lastTopicEn: "Govt Job Form",
      updatedAt: Date.now(),
    });

    return await sendVisualBannerCard(to, "jobs.png", buildJobsCardBody(), [
      { type: "reply", reply: { id: "ready_to_apply", title: "📝 फॉर्म भरवाना है" } },
      { type: "reply", reply: { id: "menu", title: "📋 सभी सेवाएँ" } },
      { type: "reply", reply: { id: "need_human_help", title: "❓ और मदद / एजेंट" } },
    ]);
  }

  // 6. Verified Standard Service Cards
  const card = SERVICE_DATA[id];
  if (card) {
    userSessions.set(to, {
      ...session,
      lastCategory: id,
      lastTopicTitle: card.label,
      lastTopicEn: card.enLabel,
      updatedAt: Date.now(),
    });

    await sendVisualBannerCard(to, card.banner, card.body, card.buttons);

    // For Shop Location -> Send Native Google Maps Pin (Exact Verified Pin)
    if (id === "contact") {
      await callMetaMessagesAPI({
        messaging_product: "whatsapp",
        to,
        type: "location",
        location: {
          latitude: SHOP_LAT,
          longitude: SHOP_LNG,
          name: SHOP_NAME,
          address: SHOP_ADDRESS,
        },
      });
    }
    return;
  }

  // 7. Fallback
  return await sendFullServiceMenu(to, customerName);
}

// ============================================================================
// 6. SMART INTENT DETECTION (UX-Aware + Hinglish/Voice-Typing Ready)
// ============================================================================
function detectSmartIntent(rawText) {
  const text = rawText.trim().toLowerCase();
  const wordCount = text.split(/\s+/).length;

  // 1. Greetings -> Executive Welcome Card
  if (
    /^(hi+|hlo|hello+|hey+|namaste|namaskar|ram\s*ram|radhe\s*radhe|salam|start|begin|हाय|हेलो|नमस्ते|राम\s*राम)$/i.test(
      text
    )
  ) {
    return "welcome";
  }

  // 2. Direct Satisfaction / Thank You -> Warm Closure
  if (
    /^(ok|okay|thanks|thank\s*you|thnx|dhanyawad|shukriya|theek\s*hai|thik\s*hai|samajh\s*gaya|samajh\s*aa\s*gaya|बढ़िया|धन्यवाद|शुक्रिया|ठीक\s*है)$/i.test(
      text
    )
  ) {
    return "satisfied_ok";
  }

  // 3. Explicit Human Agent / Owner Number Request -> Direct Escalation
  if (
    /(owner|operator|agent|insaan|human|call\s*karna|baat\s*karni|number\s*do|mobile\s*number|phone\s*number|helpline|संतुष्ट\s*नहीं|बात\s*करनी|नंबर\s*दो|एजेंट|ऑपरेटर)/.test(
      text
    ) &&
    wordCount <= 10
  ) {
    return "need_human_help";
  }

  // 4. Direct Menu Request
  if (/^(menu|services|list|options|help|मेनू|सेवा|सेवाएं|मदद)$/i.test(text)) {
    return "menu";
  }

  // 5. Shop Location / Address / Timings
  if (
    /(address|location|pata|time|timing|open|close|kaha|kidhar|map|dukan|dukaan|पता|लोकेशन|कहाँ|समय|दुकान)/.test(
      text
    ) &&
    wordCount <= 9
  ) {
    return "contact";
  }

  // 6. Research / Live / Specific Questions -> ALWAYS send to Live Research + Gemini AI!
  const isResearchOrSpecificQuestion =
    /(kab|date|last\s*date|admit|result|rijalt|cut\s*off|syllabus|age|umar|fees|kitne|kitna|kitni|kaun|kon|कौन|start\s*hai|aane\s*wale|upcoming|latest|new\s*vacancy|neet|jee|reet|cet|ssc|upsc|rpsc|rssb|railway|police|patwari|bstc|ptet|vdo|ldc|ras|late|purana|court|kaise|status|reject|correction|update|कब|तिथि|एडमिट|रिजल्ट|सिलेबस|आयु|फीस|कैसे|स्टेटस)/.test(
      text
    );

  if (isResearchOrSpecificQuestion) {
    return "custom_query";
  }

  // 7. Direct Standard Document/Info Queries (Handles ALL Hinglish & Voice-Typing Typos!)
  if (
    /(marriage|merrige|merriage|marige|marage|merrage|merij|marij|meriz|mariz|meri\s*cert|merry\s*cert|vivah|shadi|shaadi|विवाह|शादी|मैरिज)/.test(
      text
    )
  ) {
    return "marriage";
  }
  if (
    /(birth|berth|barth|borth|death|janm|janam|mrityu|जन्म|मृत्यु|बर्थ)/.test(
      text
    )
  ) {
    return "birth";
  }
  if (
    /(jati|jaati|caste|cast\b|obc|sc\b|st\b|mbc|ews|जाति)/.test(text) &&
    wordCount <= 10
  ) {
    return "caste";
  }
  if (
    /(aay|income|incam|mool|mul\s*niwas|domicile|bonafide|bonafaid|आय|मूल\s*निवास)/.test(
      text
    ) &&
    wordCount <= 10
  ) {
    return "income_domicile";
  }
  if (
    /^(job|jobs|vacancy|bharti|naukri|sarkari\s*naukri|latest\s*job|नौकरी|भर्ती|सरकारी\s*नौकरी)$/i.test(
      text
    )
  ) {
    return "jobs";
  }
  if (
    /(pan\s*card|pen\s*card|\bpan\b|jan\s*aadhaar|janaadhaar|jan\s*adhar|pvc|पैन|जन\s*आधार)/.test(
      text
    ) &&
    wordCount <= 8
  ) {
    return "cards";
  }
  if (
    /(passport|pasport|licence|license|laisens|driving|rto|पासपोर्ट|लाइसेंस)/.test(
      text
    ) &&
    wordCount <= 8
  ) {
    return "passport_dl";
  }
  if (
    /(pension|pensan|scholarship|ayushman|aayushman|chiranjeevi|पेंशन|छात्रवृत्ति|आयुष्मान)/.test(
      text
    ) &&
    wordCount <= 8
  ) {
    return "schemes";
  }
  if (
    /(bank|aeps|paisa|cash|withdraw|transfer|bijli\s*bill|pani\s*bill|बैंक|निकासी|बिजली\s*बिल)/.test(
      text
    ) &&
    wordCount <= 8
  ) {
    return "banking";
  }
  if (
    /(rscit|rs-cit|computer\s*course|tally|कंप्यूटर\s*कोर्स)/.test(text) &&
    wordCount <= 8
  ) {
    return "csc";
  }

  return "custom_query";
}

function fallbackBannerForQuestion(text) {
  const q = text.toLowerCase();
  if (/(marriage|merij|marij|marige|merrage|meri\s*cert|vivah|shadi|विवाह|शादी)/.test(q)) {
    return "marriage";
  }
  if (/(birth|berth|barth|death|janm|janam|जन्म|मृत्यु)/.test(q)) {
    return "birth";
  }
  if (/(jati|jaati|caste|cast\b|ews|obc|जाति)/.test(q)) {
    return "caste";
  }
  if (/(aay|income|mool|mul|domicile|bonafide|आय|मूल)/.test(q)) {
    return "income_domicile";
  }
  if (/(job|vacancy|bharti|naukri|form|exam|admit|result|rijalt|neet|jee|reet|cet|police|patwari|ssc|railway|ldc|ras|bstc|ptet|नौकरी|भर्ती|एडमिट|रिजल्ट|फॉर्म)/.test(q)) {
    return "jobs";
  }
  if (/(pan\b|pen\s*card|jan\s*aadhaar|jan\s*adhar|pvc|aadhaar|aadhar|ration|rashan|पैन|जन\s*आधार|राशन)/.test(q)) {
    return "cards";
  }
  if (/(passport|pasport|licence|license|laisens|driving|rto|पासपोर्ट|लाइसेंस)/.test(q)) {
    return "passport_dl";
  }
  if (/(pension|scholarship|ayushman|kisan|yojana|पेंशन|आयुष्मान|किसान|योजना)/.test(q)) {
    return "schemes";
  }
  if (/(bank|aeps|bill|bijli|बैंक|बिल)/.test(q)) {
    return "banking";
  }
  if (/(rscit|computer|tally|course|कंप्यूटर|कोर्स)/.test(q)) {
    return "csc";
  }
  return "welcome";
}

// ============================================================================
// 7. MULTI-SOURCE LIVE NEWS SEARCH + ACTIVE 2026 GEMINI AI RESEARCH BRAIN
// ============================================================================
function decodeXmlEntities(str) {
  return (str || "")
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

async function fetchRssFeedItems(rssUrl, limit = 5) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 3500);
  try {
    const res = await fetch(rssUrl, {
      signal: controller.signal,
      headers: { "User-Agent": "Mozilla/5.0" },
    });
    if (!res.ok) return [];
    const xml = await res.text();
    const items = [];
    const itemRegex = /<item>([\s\S]*?)<\/item>/g;
    let match;
    while ((match = itemRegex.exec(xml)) !== null && items.length < limit) {
      const block = match[1];
      const titleMatch = block.match(/<title>([\s\S]*?)<\/title>/);
      const dateMatch = block.match(/<pubDate>([\s\S]*?)<\/pubDate>/);
      if (titleMatch) {
        const headline = decodeXmlEntities(titleMatch[1]);
        const pubDate = dateMatch
          ? decodeXmlEntities(dateMatch[1]).slice(0, 16)
          : "";
        items.push({ headline, pubDate });
      }
    }
    return items;
  } catch {
    return [];
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * Builds clean, focused search queries from messy Hindi/Hinglish customer text
 * so Google News returns truly relevant current vacancies, exam dates & results!
 */
async function fetchLiveWebResearch(userQuestion) {
  const q = userQuestion.toLowerCase();
  const currentYear = new Date().getFullYear();
  const urls = [];

  // Case A: Customer asking generally "abhi kaun-kaun se govt job form start hain / upcoming"
  const isGeneralGovtJobQuery =
    /(kaun|kon|कौन|list|abhi|current|running|start|upcoming|aane\s*wale|new|latest)/i.test(q) &&
    /(job|vacancy|bharti|form|naukri|government|govt|सरकारी|भर्ती|फॉर्म)/i.test(q) &&
    !/(neet|jee|reet|cet|patwari|police|ssc\s*gd|railway|ldc|ras|bstc|ptet)/i.test(q);

  if (isGeneralGovtJobQuery) {
    urls.push(
      `https://news.google.com/rss/search?q=${encodeURIComponent(
        `latest sarkari naukri online form apply India ${currentYear}`
      )}&hl=en-IN&gl=IN&ceid=IN:en`,
      `https://news.google.com/rss/search?q=${encodeURIComponent(
        `राजस्थान सरकारी भर्ती ऑनलाइन आवेदन ${currentYear}`
      )}&hl=hi&gl=IN&ceid=IN:hi`
    );
  } else {
    // Case B: Specific Exam / Result / Scheme / Document Query (e.g., "NEET exam result date")
    const cleanedKeywords = userQuestion
      .replace(/\b(abhi|kaun|kon|se|ke|ki|ka|liye|batao|bataiye|chahiye|hai|hain|kya|plz|please|sir|ji)\b/gi, " ")
      .replace(/\s+/g, " ")
      .trim();
    const baseQuery = cleanedKeywords.length >= 3 ? cleanedKeywords : userQuestion;

    urls.push(
      `https://news.google.com/rss/search?q=${encodeURIComponent(
        `${baseQuery} India ${currentYear}`
      )}&hl=en-IN&gl=IN&ceid=IN:en`,
      `https://news.google.com/rss/search?q=${encodeURIComponent(
        `${baseQuery} ${currentYear}`
      )}&hl=hi&gl=IN&ceid=IN:hi`
    );
  }

  const results = await Promise.all(urls.map((u) => fetchRssFeedItems(u, 4)));
  const seen = new Set();
  const merged = [];
  for (const list of results) {
    for (const item of list) {
      const key = item.headline.toLowerCase().slice(0, 45);
      if (!seen.has(key)) {
        seen.add(key);
        merged.push(item);
      }
    }
  }
  return merged.slice(0, 7);
}

/**
 * Calls Active 2026 Free-Tier Gemini Models with Live Research Context.
 * Returns structured JSON: { category, topicTitle, topicEn, reply, modelUsed }
 */
async function askGeminiSmartAssistant(userId, userQuestion, customerName) {
  const session = userSessions.get(userId) || { history: [] };
  const history = session.history || [];
  const todayStr = new Date().toLocaleDateString("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "numeric",
    month: "long",
    year: "numeric",
  });

  // Always fetch live web/news data first for fresh accuracy
  const liveItems = await fetchLiveWebResearch(userQuestion);
  const liveNewsContext =
    liveItems.length > 0
      ? `LIVE WEB RESEARCH HEADLINES (Today: ${todayStr}):\n` +
        liveItems
          .map((it) => `• ${it.headline}${it.pubDate ? ` (${it.pubDate})` : ""}`)
          .join("\n")
      : "";

  const fallbackCategory = fallbackBannerForQuestion(userQuestion);

  if (!GEMINI_API_KEY) {
    console.warn("GEMINI_API_KEY missing — using Live Search fallback.");
    return buildResilientLiveFallback(userQuestion, liveItems, fallbackCategory);
  }

  const systemInstructionText =
    `Tum "${SHOP_NAME}" (Kishangarh, Ajmer, Rajasthan) ke Senior Official Research Advisor ho.\n` +
    `Aaj ki tarikh: ${todayStr}. Customer ka naam: ${customerName || "ग्राहक"}.\n\n` +
    `TUMHE HAMESHA SIRF VALID JSON RETURN KARNA HAI (bina kisi markdown fence ke) is exact schema mein:\n` +
    `{\n` +
    `  "category": "welcome|jobs|birth|marriage|caste|income_domicile|cards|passport_dl|schemes|banking|csc|contact",\n` +
    `  "topicTitle": "Customer ke sawal ka short clean Hindi title (jaise: NEET परीक्षा रिज़ल्ट अपडेट, ताज़ा सरकारी भर्ती 2026)",\n` +
    `  "topicEn": "Short clean English topic name (jaise: NEET Exam Result Date, Latest Govt Jobs 2026)",\n` +
    `  "reply": "WhatsApp ke liye complete, researched, confident Hindi jawab"\n` +
    `}\n\n` +
    `STRICT UX & QUALITY RULES FOR "reply":\n` +
    `1. COMPLETE ANALYZED ANSWER FIRST: Customer ke sawal ka poora, sateek aur structured jawab do — LIVE WEB RESEARCH HEADLINES ko dhyaan se padhkar taaza jaankari (exam/result date, ongoing forms, upcoming forms, eligibility, fees, official portal) saaf bullet points mein samjhao.\n` +
    `2. NEVER PUSH PERSONAL PHONE NUMBER: Apne reply mein KABHI BHI phone number (${SHOP_PHONE_DISPLAY}) ya "कॉल करें / व्हाट्सएप करें" MAT likho! Customer ko pehle poori jankari dekar santusht karo (escalate karne ke liye neeche alag button hai).\n` +
    `3. CONFIDENT HUMAN ADVISOR TONE: Ek anubhavi senior advisor ki tarah seedha, saaf aur bharosemand jawab do. Kabhi "मैं एक AI हूँ" ya "मैं अंदाजे से नहीं बताऊंगा" mat likho. Yadi koi official date abhi ghoshit nahi hui hai, to seedha aur confidently batao ki abhi aadhikarik notification/tithi jaari nahi hui hai aur pichle trend ke hisaab se kab aane ki sambhavna hai.\n` +
    `4. CLEAN WHATSAPP FORMATTING: Headings ke liye sirf *Bold Text* aur list ke liye "• " bullet use karo. Markdown ### ya links [text](url) mat lagao. Poora reply 750 characters ke andar crisp aur readable rakho.\n` +
    `5. HELPFUL NEXT-STEP TIP: Ant mein 1 chhoti line likho: "💡 *सुझाव:* ..." jo usi topic se judi kaam ki baat bataye (jaise form ke liye SSO OTR/documents taiyar rakhna ya result check/print karwana) — bina koi phone number diye.`;

  const enrichedUserMessage = liveNewsContext
    ? `${liveNewsContext}\n\nCustomer ka sawal: ${userQuestion}`
    : userQuestion;

  const contents = [
    ...history.slice(-4),
    { role: "user", parts: [{ text: enrichedUserMessage }] },
  ];

  const attemptErrors = [];

  for (const model of GEMINI_MODELS) {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
    const aiController = new AbortController();
    const aiTimeout = setTimeout(() => aiController.abort(), 12000);

    try {
      const res = await fetch(endpoint, {
        method: "POST",
        signal: aiController.signal,
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": GEMINI_API_KEY,
        },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemInstructionText }] },
          contents,
          generationConfig: {
            responseMimeType: "application/json",
            temperature: 0.3,
            maxOutputTokens: 900,
          },
        }),
      });
      clearTimeout(aiTimeout);

      const data = await res.json();
      const rawText = data?.candidates?.[0]?.content?.parts
        ?.map((p) => p.text || "")
        .join("")
        .trim();

      if (res.ok && rawText) {
        let parsed = null;
        try {
          const jsonMatch = rawText.match(/\{[\s\S]*\}/);
          parsed = JSON.parse(jsonMatch ? jsonMatch[0] : rawText);
        } catch {
          parsed = {
            category: fallbackCategory,
            topicTitle: SERVICE_DATA[fallbackCategory]?.label || "स्मार्ट जानकारी डेस्क",
            topicEn: SERVICE_DATA[fallbackCategory]?.enLabel || "E-Mitra Query",
            reply: rawText,
          };
        }

        const safeCategory = BANNER_THEMES[parsed.category]
          ? parsed.category
          : fallbackCategory;
        const safeTopicTitle =
          (parsed.topicTitle || "").trim() ||
          SERVICE_DATA[safeCategory]?.label ||
          "स्मार्ट जानकारी डेस्क";
        const safeTopicEn =
          (parsed.topicEn || "").trim() ||
          SERVICE_DATA[safeCategory]?.enLabel ||
          "E-Mitra Query";
        const safeReply = (parsed.reply || "").trim();

        if (!safeReply) continue;

        const updatedHistory = [
          ...history.slice(-4),
          { role: "user", parts: [{ text: userQuestion }] },
          { role: "model", parts: [{ text: safeReply }] },
        ];

        userSessions.set(userId, {
          ...session,
          history: updatedHistory,
          lastCategory: safeCategory,
          lastTopicTitle: safeTopicTitle,
          lastTopicEn: safeTopicEn,
          updatedAt: Date.now(),
        });

        return {
          category: safeCategory,
          topicTitle: safeTopicTitle,
          topicEn: safeTopicEn,
          reply: safeReply,
          modelUsed: model,
        };
      }

      const errMsg = data?.error?.message || `HTTP ${res.status}`;
      attemptErrors.push(`${model}: ${errMsg}`);
      console.warn(`Gemini [${model}] skipped (${res.status}): ${errMsg}`);
    } catch (err) {
      clearTimeout(aiTimeout);
      attemptErrors.push(`${model}: ${err.message}`);
      console.error(`Gemini [${model}] error:`, err.message);
    }
  }

  console.error("All Gemini models failed:", attemptErrors.join(" | "));
  // NEVER drop to a dumb menu! Return a real Live-Search analyzed response!
  return buildResilientLiveFallback(userQuestion, liveItems, fallbackCategory);
}

/**
 * Guarantees the customer NEVER gets a dumb menu when asking a real question,
 * even if Gemini hits a temporary quota limit!
 */
function buildResilientLiveFallback(userQuestion, liveItems, category) {
  if (liveItems && liveItems.length > 0) {
    const bullets = liveItems
      .slice(0, 4)
      .map((it) => `• ${it.headline}`)
      .join("\n");

    return {
      category,
      topicTitle:
        category === "jobs"
          ? "ताज़ा भर्ती व परीक्षा लाइव अपडेट"
          : "ताज़ा लाइव वेब अपडेट",
      topicEn: userQuestion.slice(0, 50),
      reply:
        `*आपके सवाल से जुड़े ताज़ा लाइव अपडेट:*\n\n` +
        `${bullets}\n\n` +
        `💡 *सुझाव:* विस्तृत योग्यता, अंतिम तिथि या ऑनलाइन आवेदन की प्रक्रिया जानने के लिए नीचे दिए बटन चुनें।`,
      modelUsed: "live-rss-fallback",
    };
  }

  return null;
}

// ============================================================================
// 8. EXPRESS ROUTES & META WEBHOOK HANDLER
// ============================================================================
app.get("/", (req, res) => {
  res.send("STAR E-MITRA UX-First Smart AI & Research Bot v6.0 is LIVE!");
});

// Preview all 12 Custom-Icon Studio Banners right in your browser
app.get("/preview-banners", (req, res) => {
  const cardsHtml = Object.keys(BANNER_THEMES)
    .map(
      (key) =>
        `<div style="margin:14px;display:inline-block;text-align:center;font-family:sans-serif;background:#fff;padding:10px;border-radius:12px;box-shadow:0 4px 14px rgba(0,0,0,0.18);">
          <img src="/banners/${key}.png?v=${BANNER_VERSION}" style="width:420px;border-radius:8px;display:block;margin-bottom:8px;"/>
          <strong>${key}.png</strong>
        </div>`
    )
    .join("");
  res.send(
    `<html><head><title>STAR E-MITRA Studio v6 Banners</title></head>` +
      `<body style="background:#0f172a;padding:24px;text-align:center;">` +
      `<h2 style="color:#f8fafc;font-family:sans-serif;">⭐ STAR E-MITRA — Studio v6 Custom-Icon Visual Banners</h2>` +
      `${cardsHtml}</body></html>`
  );
});

// Diagnostic route: Open /test-ai or /test-ai?q=Neet+exam+result+date in browser!
app.get("/test-ai", async (req, res) => {
  const testQuery =
    req.query.q || "Abhi kaun-kaun se government job ke form start hain?";
  const sample = await askGeminiSmartAssistant(
    "diagnostic_check",
    String(testQuery),
    "Admin"
  );
  return res.json({
    ok: Boolean(sample),
    hasApiKey: Boolean(GEMINI_API_KEY),
    query: testQuery,
    result: sample || "Check Render Logs for details.",
  });
});

app.get("/webhook", (req, res) => {
  const mode = req.query["hub.mode"];
  const token = req.query["hub.verify_token"];
  const challenge = req.query["hub.challenge"];

  if (mode === "subscribe" && token === VERIFY_TOKEN) {
    return res.status(200).send(challenge);
  }
  return res.sendStatus(403);
});

app.post("/webhook", async (req, res) => {
  res.sendStatus(200);

  try {
    const value = req.body?.entry?.[0]?.changes?.[0]?.value;
    const msg = value?.messages?.[0];
    if (!msg) return;

    if (processedMessages.has(msg.id)) return;
    processedMessages.add(msg.id);
    if (processedMessages.size > 500) {
      const oldest = processedMessages.values().next().value;
      processedMessages.delete(oldest);
    }

    const from = msg.from;
    const customerName = value?.contacts?.[0]?.profile?.name || "";

    // 1. Instant Blue Ticks + Native WhatsApp "Typing..." (Non-blocking!)
    sendReadAndTyping(msg.id).catch(() => {});

    // 2. Customer Tapped a Menu Item or UX Button
    if (msg.type === "interactive") {
      const selectedId =
        msg.interactive?.list_reply?.id || msg.interactive?.button_reply?.id;
      return await sendServiceResponse(from, selectedId, customerName);
    }

    // 3. Customer Sent a Text Message
    if (msg.type === "text") {
      const userText = msg.text?.body || "";
      const intent = detectSmartIntent(userText);

      // A. Executive Welcome Card (Clean Brand UX — NO phone spam!)
      if (intent === "welcome") {
        const personalGreet = customerName
          ? `🙏 *नमस्ते ${customerName} जी!*`
          : `🙏 *नमस्ते!*`;

        return await sendVisualBannerCard(
          from,
          "welcome.png",
          `${personalGreet}\n` +
            `*${SHOP_NAME} (किशनगढ़)* में आपका हार्दिक स्वागत है।\n` +
            `━━━━━━━━━━━━━━━━━━━━\n` +
            `यहाँ आपको *सरकारी नौकरी, एग्जाम डेट, रिज़ल्ट, एडमिट कार्ड, प्रमाण पत्र, जन आधार, पैन कार्ड व बैंकिंग* की 100% सटीक व ताज़ा जानकारी तुरंत मिलेगी।\n\n` +
            `💬 *सीधे अपना सवाल लिखकर पूछें* _(जैसे: "अभी कौन से सरकारी फॉर्म चालू हैं?", "NEET रिज़ल्ट डेट" या "विवाह प्रमाण पत्र दस्तावेज़")_ या नीचे से विकल्प चुनें:`,
          [
            { type: "reply", reply: { id: "menu", title: "📋 सभी सेवाएँ" } },
            { type: "reply", reply: { id: "jobs", title: "🔥 सरकारी नौकरी" } },
            { type: "reply", reply: { id: "contact", title: "📍 दुकान लोकेशन" } },
          ]
        );
      }

      // B. Verified Direct Service / Satisfaction / Escalation Route
      if (intent !== "custom_query") {
        return await sendServiceResponse(from, intent, customerName);
      }

      // C. Live Research + Active 2026 Gemini AI Smart Advisor (UX Satisfaction Flow!)
      const aiResult = await askGeminiSmartAssistant(
        from,
        userText,
        customerName
      );
      if (aiResult) {
        return await sendVisualBannerCard(
          from,
          `${aiResult.category}.png`,
          `⭐ *${aiResult.topicTitle}*\n` +
            `━━━━━━━━━━━━━━━━━━━━\n` +
            `${aiResult.reply}`,
          [
            { type: "reply", reply: { id: "ready_to_apply", title: "📝 फॉर्म भरवाना है" } },
            { type: "reply", reply: { id: "satisfied_ok", title: "✅ जानकारी मिल गई" } },
            { type: "reply", reply: { id: "need_human_help", title: "❓ और मदद / एजेंट" } },
          ]
        );
      }

      // D. Helpful Fallback (If neither AI nor Live Search returned data)
      return await sendVisualBannerCard(
        from,
        "welcome.png",
        `🙏 *${customerName ? customerName + " जी" : "नमस्ते"}, कृपया थोड़ा और स्पष्ट लिखें!*\n` +
          `━━━━━━━━━━━━━━━━━━━━\n` +
          `आप नीचे *"📋 सभी सेवाएँ"* चुन सकते हैं, किसी परीक्षा/दस्तावेज़ का नाम लिख सकते हैं, या सीधी सहायता के लिए हमारे एजेंट से जुड़ सकते हैं:`,
        [
          { type: "reply", reply: { id: "menu", title: "📋 सभी सेवाएँ" } },
          { type: "reply", reply: { id: "jobs", title: "🔥 सरकारी नौकरी" } },
          { type: "reply", reply: { id: "need_human_help", title: "💬 एजेंट से बात" } },
        ]
      );
    }

    // 4. Customer Sent an Image / PDF / Document
    if (msg.type === "image" || msg.type === "document") {
      const session = userSessions.get(from);
      const activeService =
        session?.lastTopicTitle ||
        SERVICE_DATA[session?.lastCategory]?.label ||
        "ई-मित्र / प्रिंट सेवा";
      const activeBanner = BANNER_THEMES[session?.lastCategory]
        ? `${session.lastCategory}.png`
        : "welcome.png";

      return await sendVisualBannerCard(
        from,
        activeBanner,
        `📎 *आपका दस्तावेज़ सफलतापूर्वक प्राप्त हो गया है!*\n` +
          `━━━━━━━━━━━━━━━━━━━━\n` +
          `📌 *संबंधित सेवा:* ${activeService}\n\n` +
          `कृपया नीचे अपना *पूरा नाम* और *काम का विवरण* लिखकर भेजें — हमारी टीम आपके दस्तावेज़ की जाँच करके प्रक्रिया आगे बढ़ाएगी।`,
        [
          { type: "reply", reply: { id: "satisfied_ok", title: "✅ धन्यवाद" } },
          { type: "reply", reply: { id: "contact", title: "📍 दुकान लोकेशन" } },
          { type: "reply", reply: { id: "need_human_help", title: "💬 एजेंट से बात" } },
        ]
      );
    }

    // 5. Voice Notes / Stickers / Other Media -> Polite UX Guidance
    return await sendVisualBannerCard(
      from,
      "welcome.png",
      `🙏 *धन्यवाद ${customerName ? customerName + " जी" : ""}!*\n` +
        `━━━━━━━━━━━━━━━━━━━━\n` +
        `सटीक और तुरंत जानकारी के लिए कृपया अपना सवाल *लिखकर भेजें* या नीचे *"📋 सभी सेवाएँ"* बटन से अपना विषय चुनें:`,
      [
        { type: "reply", reply: { id: "menu", title: "📋 सभी सेवाएँ" } },
        { type: "reply", reply: { id: "jobs", title: "🔥 सरकारी नौकरी" } },
        { type: "reply", reply: { id: "need_human_help", title: "💬 एजेंट से बात" } },
      ]
    );
  } catch (err) {
    console.error("Webhook Handler Error:", err);
  }
});

// Start Server Immediately & Pre-generate all 12 Studio v6 Custom-Icon Banners in background
app.listen(PORT, () => {
  console.log(`STAR E-MITRA UX-First Smart AI Bot v6.0 live on port ${PORT}`);
  setTimeout(() => preGenerateAllBanners(), 1500);
});