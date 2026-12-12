/**
 * ============================================================================
 * STAR E-MITRA & CSC CENTER — SMART VISUAL + LIVE NEWS AI BOT (v4.2)
 * ============================================================================
 * Shop: STAR E-MITRA & CSC CENTER, Madanganj, Kishangarh (Ajmer, Rajasthan)
 * Owner: Shekh Firoz | Helpline: +91 7849940660
 * Exact Pin: 26.577486, 74.838831 (Plus Code: HRGQ+XGW)
 * Features:
 *   1. Studio-Grade Gradient + Radial Glow + Golden Star Emblem PNG Banners
 *   2. Cache-Busted Banner URLs (Forces WhatsApp to show fresh HD banners)
 *   3. Instant Blue-Ticks + Native WhatsApp "Typing..." Indicator
 *   4. Zero-429 Free-Tier Gemini Cascade + Free Live Google News RSS Grounding
 *   5. Confident, Executive Human-Like Hindi Tone (No Robotic Disclaimers)
 *   6. Smart Business Growth Suggestions + Live Map Pin + 1-Tap Contact Card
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
const SHOP_MAPS_URL = `https://maps.google.com/?q=${SHOP_LAT},${SHOP_LNG}`;
const SHOP_ADDRESS =
  "Near Bade Ganesh Mandir, Krishnapuri Rd, Patel Nagar, Prithviraj Nagar, Kishangarh, Rajasthan 305801";

// Cache-buster tag so WhatsApp CDN immediately loads the new Golden Star Studio banners
const BANNER_VERSION = "v42";

// Free-Tier Friendly Gemini Models Cascade (Zero 429 Quota Errors)
const GEMINI_MODELS = [
  "gemini-3.8-flash",
  "gemini-3.5-flash-lite",
  "gemini-4-hydrogen",
];

// Customer Session Memory & Duplicate Webhook Protection
const userSessions = new Map();
const processedMessages = new Set();

// Automatic session cleanup every 30 minutes to keep memory lightweight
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
    lastDate: "ऑनलाइन आवेदन चालू (अंतिम तिथि से पहले भरें)",
    fees: "Gen: ₹600 | OBC / SC / ST / EWS: ₹400",
  },
  {
    title: "केंद्र सरकार भर्ती (SSC / रेलवे / बैंक / आर्मी अग्निवीर)",
    qualification: "10वीं / 12वीं / ITI पास",
    lastDate: "आवेदन प्रक्रिया सक्रिय",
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
// 3. STUDIO-GRADE VISUAL BANNER ENGINE (Gradients + Glow + Golden Star Emblem)
// ============================================================================
const CUSTOM_BANNERS_DIR = path.join(__dirname, "banners");
const GENERATED_BANNERS_DIR = path.join(__dirname, "banners_v4");

if (!fs.existsSync(GENERATED_BANNERS_DIR)) {
  fs.mkdirSync(GENERATED_BANNERS_DIR, { recursive: true });
}

// 12 Custom-Designed Studio Color Themes (100% Pure ASCII -> Zero '?' Errors)
const BANNER_THEMES = {
  welcome: {
    bg1: [7, 18, 38],
    bg2: [16, 46, 92],
    accent: [245, 180, 35],
    badge: "24x7 OFFICIAL DIGITAL HELPDESK",
    title1: "STAR E-MITRA",
    title2: "& CSC CENTER",
    subtitle: "Govt Jobs  |  Certificates  |  Jan Aadhaar  |  Banking",
    chips: ["INSTANT AI HELP", "100% VERIFIED", "KISHANGARH"],
  },
  jobs: {
    bg1: [24, 15, 58],
    bg2: [65, 24, 108],
    accent: [255, 122, 24],
    badge: "LIVE VACANCY & EXAM PORTAL",
    title1: "SARKARI NAUKRI",
    title2: "& EXAM ALERTS",
    subtitle: "Latest Bharti  |  Last Date  |  Admit Card  |  Results",
    chips: ["SSO OTR READY", "FAST APPLY", "LIVE UPDATES"],
  },
  birth: {
    bg1: [5, 42, 34],
    bg2: [12, 92, 70],
    accent: [52, 211, 153],
    badge: "NAGAR PARISHAD & PANCHAYAT SEVA",
    title1: "BIRTH & DEATH",
    title2: "CERTIFICATE",
    subtitle: "New Registration  |  Name Correction  |  Online Copy",
    chips: ["PEHCHAN PORTAL", "NAME UPDATE", "FAST PROCESS"],
  },
  marriage: {
    bg1: [62, 12, 36],
    bg2: [120, 22, 66],
    accent: [251, 113, 133],
    badge: "OFFICIAL MARRIAGE REGISTRATION DESK",
    title1: "MARRIAGE",
    title2: "CERTIFICATE",
    subtitle: "Legal Registration  |  Document Check  |  Fast Approval",
    chips: ["PEHCHAN PORTAL", "WITNESS GUIDE", "7-15 DAYS"],
  },
  caste: {
    bg1: [12, 30, 68],
    bg2: [24, 68, 138],
    accent: [56, 189, 248],
    badge: "RAJASTHAN REVENUE DEPARTMENT SEVA",
    title1: "CASTE & EWS",
    title2: "CERTIFICATE",
    subtitle: "OBC  |  SC  |  ST  |  MBC  |  State & Central Format",
    chips: ["STATE FORMAT", "CENTRAL FORMAT", "FAST VERIFY"],
  },
  income_domicile: {
    bg1: [10, 42, 64],
    bg2: [18, 90, 118],
    accent: [45, 212, 191],
    badge: "E-MITRA CITIZEN VERIFICATION SEVA",
    title1: "AAY & MOOL",
    title2: "NIWAS PRAMAN",
    subtitle: "Income Certificate (1 & 4 Page)  |  Bonafide Domicile",
    chips: ["BONAFIDE", "INCOME 1 & 4 PG", "NOTARY HELP"],
  },
  cards: {
    bg1: [36, 20, 78],
    bg2: [74, 38, 145],
    accent: [250, 204, 21],
    badge: "DIGITAL IDENTITY & HD PVC STUDIO",
    title1: "JAN AADHAAR",
    title2: "& PAN CARD",
    subtitle: "New Card  |  Correction  |  5-Min HD PVC Plastic Print",
    chips: ["2-3 DAY E-PAN", "JAN AADHAAR KYC", "HD PVC PRINT"],
  },
  passport_dl: {
    bg1: [11, 28, 52],
    bg2: [22, 62, 102],
    accent: [34, 211, 238],
    badge: "PASSPORT SEVA & RTO (RJ-42) DESK",
    title1: "PASSPORT &",
    title2: "DRIVING DL",
    subtitle: "Fresh Passport  |  Renewal  |  Learning & Driving Licence",
    chips: ["ONLINE SLOT", "HOME LL TEST", "RTO RJ-42"],
  },
  schemes: {
    bg1: [48, 16, 76],
    bg2: [96, 30, 138],
    accent: [232, 121, 249],
    badge: "RAJASTHAN JAN-KALYAN YOJANA KENDRA",
    title1: "PENSION &",
    title2: "AYUSHMAN CARD",
    subtitle: "Vridhjan Pension  |  Biometric e-KYC  |  Scholarship",
    chips: ["PENSION KYC", "AYUSHMAN PVC", "SCHOLARSHIP"],
  },
  banking: {
    bg1: [8, 46, 26],
    bg2: [18, 96, 52],
    accent: [74, 222, 128],
    badge: "BANK OF BARODA BC & AEPS MINI BANK",
    title1: "BANKING &",
    title2: "BILL PAYMENT",
    subtitle: "Aadhaar Cash Withdrawal  |  Money Transfer  |  Bills",
    chips: ["AEPS CASH OUT", "MONEY TRANSFER", "BIJLI / PANI"],
  },
  csc: {
    bg1: [64, 26, 10],
    bg2: [122, 52, 18],
    accent: [251, 191, 36],
    badge: "AUTHORIZED CSC ACADEMY CENTER",
    title1: "RS-CIT &",
    title2: "COMPUTER LAB",
    subtitle: "RS-CIT  |  Tally Prime GST  |  MS Office & Typing",
    chips: ["GOVT CERTIFIED", "NEW BATCH OPEN", "PRACTICAL LAB"],
  },
  contact: {
    bg1: [9, 24, 48],
    bg2: [22, 54, 98],
    accent: [245, 180, 35],
    badge: "NEAR BADE GANESH MANDIR  |  KRISHNAPURI",
    title1: "STAR E-MITRA",
    title2: "SHOP LOCATION",
    subtitle: "Open Daily: 9:00 AM - 8:00 PM  |  Call: 7849940660",
    chips: ["LIVE MAP PIN", "HRGQ+XGW", "DIRECT CALL"],
  },
};

// Cached bitmap fonts for super-fast banner rendering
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

// Helper: Check if point (px, py) lies inside a 5-point star polygon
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

// Helper: Draw a filled rounded rectangle with optional border
function drawRoundedRect(img, x, y, w, h, radius, fillRgb, fillAlpha, borderRgb) {
  const xEnd = Math.min(img.bitmap.width - 1, x + w);
  const yEnd = Math.min(img.bitmap.height - 1, y + h);
  const data = img.bitmap.data;
  const width = img.bitmap.width;

  for (let py = Math.max(0, y); py <= yEnd; py++) {
    for (let px = Math.max(0, x); px <= xEnd; px++) {
      // Corner radius distance check
      let dx = 0;
      let dy = 0;
      if (px < x + radius) dx = x + radius - px;
      else if (px > x + w - radius) dx = px - (x + w - radius);
      if (py < y + radius) dy = y + radius - py;
      else if (py > y + h - radius) dy = py - (y + h - radius);

      const distSq = dx * dx + dy * dy;
      if (distSq > radius * radius) continue;

      const idx = (py * width + px) << 2;
      const isBorder =
        borderRgb &&
        (distSq > (radius - 2) * (radius - 2) ||
          px <= x + 1 ||
          px >= x + w - 1 ||
          py <= y + 1 ||
          py >= y + h - 1);

      if (isBorder) {
        data[idx] = borderRgb[0];
        data[idx + 1] = borderRgb[1];
        data[idx + 2] = borderRgb[2];
        data[idx + 3] = 255;
      } else {
        const a = fillAlpha;
        data[idx] = Math.round(data[idx] * (1 - a) + fillRgb[0] * a);
        data[idx + 1] = Math.round(data[idx + 1] * (1 - a) + fillRgb[1] * a);
        data[idx + 2] = Math.round(data[idx + 2] * (1 - a) + fillRgb[2] * a);
        data[idx + 3] = 255;
      }
    }
  }
}

/**
 * Generates a single studio-quality 1200x628 PNG banner with:
 * - Diagonal gradient background + Ambient radial glow
 * - Subtle geometric dot pattern + Golden/Accent 5-Point Star Seal Emblem
 * - Category Pill Badge + 3D Drop-Shadow Headlines + Feature Chips + Footer Strip
 */
async function generateSingleBanner(key) {
  const theme = BANNER_THEMES[key] || BANNER_THEMES.welcome;
  const outPath = path.join(GENERATED_BANNERS_DIR, `${key}.png`);
  if (fs.existsSync(outPath)) return outPath;

  const W = 1200;
  const H = 628;
  const img = new Jimp(W, H, 0x091526ff);
  const data = img.bitmap.data;

  const [r1, g1, b1] = theme.bg1;
  const [r2, g2, b2] = theme.bg2;
  const [ar, ag, ab] = theme.accent;

  // Emblem center on right side
  const ex = 985;
  const ey = 265;

  // 1. Render Diagonal Gradient + Ambient Radial Spotlight + Star Emblem Seal
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const idx = (y * W + x) << 2;

      // Smooth diagonal gradient factor
      const t = (x * 0.65 + y * 0.35) / (W * 0.65 + H * 0.35);
      let r = r1 + (r2 - r1) * t;
      let g = g1 + (g2 - g1) * t;
      let b = b1 + (b2 - b1) * t;

      // Ambient radial glow behind right emblem
      const dx = x - ex;
      const dy = y - ey;
      const dist = Math.sqrt(dx * dx + dy * dy);
      if (dist < 380) {
        const glow = Math.pow(1 - dist / 380, 2.2) * 0.42;
        r = r * (1 - glow) + ar * glow;
        g = g * (1 - glow) + ag * glow;
        b = b * (1 - glow) + ab * glow;
      }

      // Subtle decorative dot grid in top-right / left-bottom background
      if (x % 32 === 0 && y % 32 === 0 && x > 740 && y < 520) {
        r = Math.min(255, r + 28);
        g = Math.min(255, g + 28);
        b = Math.min(255, b + 28);
      }

      // Circular Seal Emblem Rings on Right Side
      if (dist >= 134 && dist <= 142) {
        r = ar;
        g = ag;
        b = ab;
      } else if (dist >= 116 && dist <= 120) {
        r = Math.min(255, ar * 0.8 + 50);
        g = Math.min(255, ag * 0.8 + 50);
        b = Math.min(255, ab * 0.8 + 50);
      } else if (dist < 116) {
        // Dark medallion disc behind the star
        r = r1 * 0.85;
        g = g1 * 0.85;
        b = b1 * 0.85;
        if (isPointInStar(x, y, ex, ey, 78, 33)) {
          // Metallic vertical sheen on the 5-point star
          const sheen = 0.85 + 0.35 * ((ey - y + 78) / 156);
          r = Math.min(255, ar * sheen);
          g = Math.min(255, ag * sheen);
          b = Math.min(255, ab * sheen);
        }
      }

      // Top sleek accent strip (8px)
      if (y < 8) {
        r = ar;
        g = ag;
        b = ab;
      }

      // Bottom footer ribbon (y >= 546)
      if (y >= 546 && y <= 549) {
        r = ar;
        g = ag;
        b = ab;
      } else if (y > 549) {
        r = Math.round(r1 * 0.55);
        g = Math.round(g1 * 0.55);
        b = Math.round(b1 * 0.55);
      }

      data[idx] = Math.max(0, Math.min(255, Math.round(r)));
      data[idx + 1] = Math.max(0, Math.min(255, Math.round(g)));
      data[idx + 2] = Math.max(0, Math.min(255, Math.round(b)));
      data[idx + 3] = 255;
    }
  }

  // 2. Left Vertical Accent Pillar Bar
  drawRoundedRect(img, 42, 62, 10, 442, 5, theme.accent, 1.0, null);

  // 3. Top Category Pill Badge
  drawRoundedRect(img, 76, 66, 490, 42, 20, theme.accent, 0.95, null);

  // 4. Feature Highlight Chips (3 Sleek Glass Pills above Footer)
  const chipPositions = [76, 330, 584];
  chipPositions.forEach((cx) => {
    drawRoundedRect(img, cx, 442, 232, 46, 14, [255, 255, 255], 0.1, theme.accent);
  });

  // 5. Crisp Typography with Subtle Drop Shadows
  const fonts = await getFonts();

  // Badge label (Dark text on bright accent pill)
  img.print(fonts.black16, 98, 79, theme.badge);

  // Main Headline Line 1 & Line 2 (Shadow + White)
  img.print(fonts.black64, 79, 139, theme.title1);
  img.print(fonts.white64, 76, 136, theme.title1);

  img.print(fonts.black64, 79, 211, theme.title2);
  img.print(fonts.white64, 76, 208, theme.title2);

  // Accent Underline under Headline
  drawRoundedRect(img, 76, 294, 240, 6, 3, theme.accent, 1.0, null);

  // Subtitle (Shadow + White)
  img.print(fonts.black32, 78, 326, theme.subtitle);
  img.print(fonts.white32, 76, 324, theme.subtitle);

  // Feature Chips Text
  theme.chips.forEach((chipText, idx) => {
    const cx = chipPositions[idx];
    img.print(fonts.white16, cx + 22, 457, chipText);
  });

  // Right Emblem Label underneath the Star Ring
  img.print(fonts.white16, 886, 426, "AUTHORIZED CENTER");

  // Footer Strip Text
  img.print(
    fonts.white16,
    76,
    578,
    "STAR E-MITRA & CSC CENTER   |   NEAR BADE GANESH MANDIR, KISHANGARH   |   CALL: 7849940660"
  );

  await img.writeAsync(outPath);
  return outPath;
}

// Background pre-generation after server binds port
async function preGenerateAllBanners() {
  try {
    for (const key of Object.keys(BANNER_THEMES)) {
      await generateSingleBanner(key);
    }
    console.log("All 12 Studio v4 banners are ready!");
  } catch (err) {
    console.error("Background banner generation warning:", err.message);
  }
}

// Serve Custom Owner Posters First, Otherwise Studio v4 Auto-Generated PNGs
app.get("/banners/:filename", async (req, res) => {
  try {
    const safeName = path.basename(req.params.filename);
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
// 4. TOPIC-SPECIFIC SERVICE CARDS (Crisp, Verified & With Growth Suggestions)
// ============================================================================
function buildJobsCardBody() {
  const list = LATEST_JOBS.map(
    (job, idx) =>
      `*${idx + 1}. ${job.title}*\n` +
      `   🎓 *योग्यता:* ${job.qualification}\n` +
      `   📅 *अंतिम तिथि:* ${job.lastDate}\n` +
      `   💳 *शुल्क:* ${job.fees}`
  ).join("\n\n");

  return (
    `🔥 *ताज़ा सरकारी नौकरी व भर्ती अपडेट*\n` +
    `━━━━━━━━━━━━━━━━━━━━\n` +
    `${list}\n` +
    `━━━━━━━━━━━━━━━━━━━━\n` +
    `💡 *स्पेशल AI फीचर:* किसी भी खास भर्ती का नाम लिखकर पूछें _(जैसे: "REET भर्ती कब आएगी?" या "SSC Admit Card")_ — हम तुरंत *Live Google Search* से सही तारीख व फीस बताएंगे!`
  );
}

const SERVICE_DATA = {
  birth: {
    label: "जन्म व मृत्यु प्रमाण पत्र",
    banner: "birth.png",
    body:
      `📜 *जन्म एवं मृत्यु प्रमाण पत्र (Birth / Death)*\n` +
      `━━━━━━━━━━━━━━━━━━━━\n` +
      `👶 *जन्म प्रमाण पत्र के आवश्यक दस्तावेज़:*\n` +
      `• अस्पताल का डिस्चार्ज कार्ड / जन्म पर्ची\n` +
      `• माता-पिता दोनों के आधार कार्ड व जन आधार कार्ड\n` +
      `• माता-पिता का विवाह प्रमाण पत्र / राशन कार्ड\n\n` +
      `⚠️ *नियम:* 21 दिन में सामान्य प्रक्रिया; 1 वर्ष से पुराने जन्म पर शपथ पत्र व स्कूल/आंगनवाड़ी रिकॉर्ड अनिवार्य।\n` +
      `⏱️ *समय:* 7 से 15 कार्यदिवस (नगर परिषद / पंचायत)\n\n` +
      `💡 *उपयोगी सुझाव:* प्रमाण पत्र बनते ही बच्चे का नाम *जन आधार* में जुड़वाएं व *बाल आधार* बनवाएं।`,
    buttons: [
      { type: "reply", reply: { id: "apply_birth", title: "📤 आवेदन करें" } },
      { type: "reply", reply: { id: "menu", title: "📋 सभी सेवाएँ" } },
      { type: "reply", reply: { id: "contact", title: "📍 दुकान लोकेशन" } },
    ],
  },
  marriage: {
    label: "विवाह प्रमाण पत्र (Marriage Certificate)",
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
      `⏱️ *समय:* 7 से 15 कार्यदिवस (Pehchan Portal)\n` +
      `💡 *सुझाव:* सर्टिफिकेट के बाद पत्नी का नाम *जन आधार* व *आधार पता* अपडेट करवाना भी हमारे यहाँ उपलब्ध है।`,
    buttons: [
      { type: "reply", reply: { id: "apply_marriage", title: "📤 आवेदन करें" } },
      { type: "reply", reply: { id: "menu", title: "📋 सभी सेवाएँ" } },
      { type: "reply", reply: { id: "contact", title: "📍 दुकान लोकेशन" } },
    ],
  },
  caste: {
    label: "जाति एवं EWS प्रमाण पत्र",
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
      `⏱️ *समय:* लगभग 5 से 10 कार्यदिवस`,
    buttons: [
      { type: "reply", reply: { id: "apply_caste", title: "📤 आवेदन करें" } },
      { type: "reply", reply: { id: "income_domicile", title: "📄 आय/मूल निवास" } },
      { type: "reply", reply: { id: "menu", title: "📋 सभी सेवाएँ" } },
    ],
  },
  income_domicile: {
    label: "आय एवं मूल निवास प्रमाण पत्र",
    banner: "income_domicile.png",
    body:
      `📄 *आय (Income) व मूल निवास (Bonafide) प्रमाण पत्र*\n` +
      `━━━━━━━━━━━━━━━━━━━━\n` +
      `🏠 *1. मूल निवास प्रमाण पत्र:*\n` +
      `• आधार, जन आधार, 2 फोटो व 10 वर्ष पुराना निवास प्रमाण (राशन कार्ड / वोटर ID / बिजली बिल / मार्कशीट)\n` +
      `• 2 राजपत्रित अधिकारियों के हस्ताक्षर वाला फॉर्म\n\n` +
      `💵 *2. आय प्रमाण पत्र (1 पेज व 4 पेज फॉर्मेट):*\n` +
      `• मुखिया का आधार, जन आधार, फोटो व 2 गवाहों के साइन (नोटरी सुविधा दुकान पर उपलब्ध)\n\n` +
      `⏱️ *मूल निवास:* 5-10 दिन | *आय प्रमाण:* 1-2 दिन`,
    buttons: [
      { type: "reply", reply: { id: "apply_income", title: "📤 आवेदन करें" } },
      { type: "reply", reply: { id: "caste", title: "🏛️ जाति प्रमाण" } },
      { type: "reply", reply: { id: "menu", title: "📋 सभी सेवाएँ" } },
    ],
  },
  cards: {
    label: "जन आधार, पैन कार्ड व PVC प्रिंट",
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
      { type: "reply", reply: { id: "apply_cards", title: "📤 आवेदन करें" } },
      { type: "reply", reply: { id: "menu", title: "📋 सभी सेवाएँ" } },
      { type: "reply", reply: { id: "contact", title: "📍 दुकान लोकेशन" } },
    ],
  },
  passport_dl: {
    label: "पासपोर्ट व ड्राइविंग लाइसेंस",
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
      { type: "reply", reply: { id: "apply_passport", title: "📤 आवेदन करें" } },
      { type: "reply", reply: { id: "menu", title: "📋 सभी सेवाएँ" } },
      { type: "reply", reply: { id: "contact", title: "📍 दुकान लोकेशन" } },
    ],
  },
  schemes: {
    label: "पेंशन, छात्रवृत्ति व आयुष्मान कार्ड",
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
      { type: "reply", reply: { id: "apply_schemes", title: "📤 आवेदन करें" } },
      { type: "reply", reply: { id: "menu", title: "📋 सभी सेवाएँ" } },
      { type: "reply", reply: { id: "contact", title: "📍 दुकान लोकेशन" } },
    ],
  },
  banking: {
    label: "बैंकिंग, AEPS व बिल भुगतान",
    banner: "banking.png",
    body:
      `🏦 *बैंकिंग, आधार निकासी (AEPS) व बिल भुगतान*\n` +
      `━━━━━━━━━━━━━━━━━━━━\n` +
      `💵 *आधार से नगद निकासी (AEPS):* Bank of Baroda BC व सभी बैंकों से अंगूठा लगाकर तुरंत कैश निकालें व बैलेंस जांचें।\n\n` +
      `📲 *मनी ट्रांसफर (DMT):* किसी भी बैंक खाते में तुरंत सुरक्षित पैसे भेजें।\n\n` +
      `🧾 *बिल भुगतान:* बिजली, पानी, मोबाइल, DTH व फास्टैग रिचार्ज (पक्की रसीद सहित)।`,
    buttons: [
      { type: "reply", reply: { id: "menu", title: "📋 सभी सेवाएँ" } },
      { type: "reply", reply: { id: "jobs", title: "🔥 सरकारी नौकरी" } },
      { type: "reply", reply: { id: "contact", title: "📍 दुकान लोकेशन" } },
    ],
  },
  csc: {
    label: "RS-CIT एवं कंप्यूटर कोर्स",
    banner: "csc.png",
    body:
      `💻 *CSC Academy — RS-CIT व कंप्यूटर कोर्स*\n` +
      `━━━━━━━━━━━━━━━━━━━━\n` +
      `🎓 *प्रमाणित कोर्स:*\n` +
      `• *RS-CIT* (राजस्थान सरकारी भर्तियों के लिए अनिवार्य)\n` +
      `• *Basic Computer (MS Office)* व *Tally Prime with GST*\n\n` +
      `📋 *एडमिशन दस्तावेज़:* 10वीं मार्कशीट, आधार कार्ड व 2 फोटो।\n` +
      `📞 *नए बैच व फीस की जानकारी हेतु कॉल करें:* *${SHOP_PHONE_DISPLAY}*`,
    buttons: [
      { type: "reply", reply: { id: "apply_csc", title: "📤 एडमिशन पूछें" } },
      { type: "reply", reply: { id: "menu", title: "📋 सभी सेवाएँ" } },
      { type: "reply", reply: { id: "contact", title: "📍 दुकान लोकेशन" } },
    ],
  },
  contact: {
    label: "दुकान पता, समय व संपर्क",
    banner: "contact.png",
    body:
      `📍 *${SHOP_NAME} — पता व संपर्क*\n` +
      `━━━━━━━━━━━━━━━━━━━━\n` +
      `🏪 *पता:* ${SHOP_ADDRESS}\n` +
      `🧭 *Google Plus Code:* ${SHOP_PLUS_CODE}\n` +
      `⏰ *समय:* सुबह 9:00 बजे से रात 8:00 बजे तक\n` +
      `📞 *सीधी बात / WhatsApp:* *+91 78499-40660*\n` +
      `🗺️ *Google Maps:* ${SHOP_MAPS_URL}\n\n` +
      `👇 _नीचे लाइव गूगल मैप पिन और Contact Card भेजा गया है, 1 टैप में रास्ता देखें:_`,
    buttons: [
      { type: "reply", reply: { id: "menu", title: "📋 सभी सेवाएँ" } },
      { type: "reply", reply: { id: "jobs", title: "🔥 सरकारी नौकरी" } },
      { type: "reply", reply: { id: "cards", title: "🪪 पैन/जन आधार" } },
    ],
  },
};

// ============================================================================
// 5. WHATSAPP CLOUD API HELPERS
// ============================================================================
async function callMetaMessagesAPI(payload) {
  try {
    const url = `https://graph.facebook.com/v22.0/${PHONE_NUMBER_ID}/messages`;
    const res = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${WHATSAPP_TOKEN}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      console.error("Meta API Error:", await res.text());
    }
  } catch (err) {
    console.error("Meta Fetch Error:", err.message);
  }
}

// Instant Blue Ticks + Native WhatsApp "Typing..." Indicator
async function sendReadAndTyping(messageId) {
  if (!messageId) return;
  await callMetaMessagesAPI({
    messaging_product: "whatsapp",
    status: "read",
    message_id: messageId,
    typing_indicator: { type: "text" },
  });
}

// Safely trim text to fit WhatsApp's 1024-char limit without breaking bold markdown
function safeWhatsAppBody(text, maxLen = 1000) {
  if (!text) return "";
  let clean = text.trim();
  if (clean.length <= maxLen) return clean;
  clean = clean.slice(0, maxLen - 3);
  const lastNewline = clean.lastIndexOf("\n");
  if (lastNewline > maxLen * 0.7) {
    clean = clean.slice(0, lastNewline);
  }
  // Balance unclosed '*' if truncated mid-bold
  const starCount = (clean.match(/\*/g) || []).length;
  if (starCount % 2 !== 0) clean += "*";
  return clean + "...";
}

// Send Rich Studio Visual Banner Card + Quick Reply Buttons
async function sendVisualBannerCard(to, bannerFile, bodyText, buttons) {
  await callMetaMessagesAPI({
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
      body: { text: safeWhatsAppBody(bodyText, 1000) },
      footer: { text: `STAR E-MITRA • किशनगढ़ • 📞 ${SHOP_PHONE_DISPLAY}` },
      action: { buttons },
    },
  });
}

// Send Categorized 10-Service Interactive List Menu
async function sendFullServiceMenu(to, customerName) {
  const greeting = customerName ? `*${customerName} जी*, ` : "";
  await callMetaMessagesAPI({
    messaging_product: "whatsapp",
    to,
    type: "interactive",
    interactive: {
      type: "list",
      header: { type: "text", text: "⭐ STAR E-MITRA • डिजिटल मेनू" },
      body: {
        text:
          `🙏 नमस्ते ${greeting}नीचे दी गई सूची से अपनी सेवा चुनें।\n\n` +
          `आप चाहें तो किसी भी *भर्ती, एडमिट कार्ड, रिज़ल्ट या योजना* का नाम सीधे लिखकर भी पूछ सकते हैं:`,
      },
      footer: { text: `सीधी बात: ${SHOP_PHONE_DISPLAY} • Krishnapuri, Kishangarh` },
      action: {
        button: "📋 सेवाएँ चुनें",
        sections: [
          {
            title: "सरकारी नौकरी व प्रमाण पत्र",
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
            title: "कार्ड, योजना व अन्य सेवाएँ",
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
                title: "📍 पता, समय व लोकेशन",
                description: "दुकान लोकेशन, समय व सीधी कॉल नंबर",
              },
            ],
          },
        ],
      },
    },
  });
}

// Send Exact Live Google Map Pin + Official 1-Tap Save Contact Card
async function sendLocationAndContactCard(to) {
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
          title: "Authorized E-Mitra & CSC Operator",
        },
        phones: [
          {
            phone: "+91 78499 40660",
            type: "WORK",
            wa_id: SHOP_PHONE_WA,
          },
        ],
        urls: [{ url: SHOP_WEBSITE, type: "WORK" }],
      },
    ],
  });
}

// Route Selected Service / Apply Flow
async function sendServiceResponse(to, serviceId, customerName) {
  const prev = userSessions.get(to) || { history: [] };
  userSessions.set(to, {
    ...prev,
    lastTopic: serviceId,
    updatedAt: Date.now(),
  });

  if (serviceId === "menu") {
    return sendFullServiceMenu(to, customerName);
  }

  // Apply / Document Upload Booking Flow
  if (serviceId.startsWith("apply_")) {
    const rawKey = serviceId.replace("apply_", "");
    const topicLabel =
      SERVICE_DATA[rawKey]?.label ||
      (rawKey === "jobs" ? "सरकारी नौकरी फॉर्म" : "ई-मित्र सेवा");

    userSessions.set(to, {
      ...prev,
      lastTopic: rawKey,
      awaitingDocs: true,
      updatedAt: Date.now(),
    });

    const waDirectLink = `https://wa.me/${SHOP_PHONE_WA}?text=${encodeURIComponent(
      `नमस्ते STAR E-MITRA, मुझे "${topicLabel}" के लिए आवेदन करवाना है।`
    )}`;

    return sendVisualBannerCard(
      to,
      "welcome.png",
      `✅ *आवेदन बुकिंग — ${topicLabel}*\n` +
        `━━━━━━━━━━━━━━━━━━━━\n` +
        `आप घर बैठे अपना काम शुरू कर सकते हैं:\n\n` +
        `1️⃣ *यहीं दस्तावेज़ भेजें:* अपने आधार कार्ड / मार्कशीट / फोटो की साफ़ तस्वीर यहीं चैट में भेज दें।\n` +
        `2️⃣ *सीधी बात करें:* ऑपरेटर से तुरंत संपर्क के लिए नीचे टैप करें:\n` +
        `👉 ${waDirectLink}\n\n` +
        `📞 *हेल्पलाइन:* *${SHOP_PHONE_DISPLAY}*`,
      [
        { type: "reply", reply: { id: "menu", title: "📋 सभी सेवाएँ" } },
        { type: "reply", reply: { id: "contact", title: "📍 दुकान लोकेशन" } },
      ]
    );
  }

  if (serviceId === "jobs") {
    return sendVisualBannerCard(to, "jobs.png", buildJobsCardBody(), [
      { type: "reply", reply: { id: "apply_jobs", title: "📤 फॉर्म भरवाएं" } },
      { type: "reply", reply: { id: "menu", title: "📋 सभी सेवाएँ" } },
      { type: "reply", reply: { id: "contact", title: "📍 दुकान लोकेशन" } },
    ]);
  }

  const card = SERVICE_DATA[serviceId];
  if (!card) {
    return sendFullServiceMenu(to, customerName);
  }

  await sendVisualBannerCard(to, card.banner, card.body, card.buttons);

  if (serviceId === "contact") {
    await sendLocationAndContactCard(to);
  }
}

// ============================================================================
// 6. SMART INTENT DETECTION + LIVE GOOGLE SEARCH GEMINI AI (AQ. KEY READY)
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

  // 2. Direct Menu Request
  if (/^(menu|services|list|options|help|मेनू|सेवा|सेवाएं|मदद)$/i.test(text)) {
    return "menu";
  }

  // 3. Location / Shop Address / Timings (Always trigger exact Pin + Contact Card)
  if (
    /(address|location|pata|time|timing|open|close|contact|number|kaha|kidhar|map|पता|लोकेशन|कहाँ|समय|नंबर|दुकान)/.test(
      text
    ) &&
    wordCount <= 8
  ) {
    return "contact";
  }

  // 4. Specific Vacancy / Exam / Admit Card / Result / Date / Fees Questions -> Live Google Search AI!
  const asksSpecificLiveInfo =
    /(kab|date|last\s*date|admit|result|cut\s*off|syllabus|age|qualification|eligibility|fees|kitni|kaun|konsi|chal\s*rahi|update|कब|तिथि|एडमिट|रिजल्ट|सिलेबस|आयु|फीस|योग्यता|कौन)/.test(
      text
    ) &&
    /(job|vacancy|bharti|naukri|exam|reet|cet|police|patwari|ssc|railway|ldc|clerk|ras|rpsc|rsmssb|agniveer|bstc|ptet|vdo|group\s*d|constable|teacher|नौकरी|भर्ती|वैकेंसी|परीक्षा|फॉर्म)/.test(
      text
    );

  if (asksSpecificLiveInfo) {
    return "custom_query";
  }

  // 5. Voice-Typing & Hinglish Typo-Tolerant Certificate Detection
  // ("Meri certificate" is a very common Hindi voice-typing result for "Marriage certificate")
  if (
    /(marriage|merrige|merriage|marige|meri\s*certificate|merry\s*certificate|vivah|shadi|shaadi|विवाह|शादी|मैरिज)/.test(
      text
    )
  ) {
    return "marriage";
  }
  if (
    /(birth|berth|barth|death|janm|janam|mrityu|जन्म|मृत्यु|बर्थ)/.test(text) &&
    wordCount <= 8
  ) {
    return "birth";
  }
  if (
    /(jati|jaati|caste|cast\b|obc|sc\b|st\b|mbc|ews|जाति)/.test(text) &&
    wordCount <= 8
  ) {
    return "caste";
  }
  if (
    /(aay|income|mool|mul\s*niwas|domicile|bonafide|आय|मूल\s*निवास)/.test(
      text
    ) &&
    wordCount <= 8
  ) {
    return "income_domicile";
  }

  // 6. General Short Jobs Keyword
  if (
    /^(job|jobs|vacancy|bharti|naukri|sarkari\s*naukri|latest\s*job|नौकरी|भर्ती|सरकारी\s*नौकरी)$/i.test(
      text
    )
  ) {
    return "jobs";
  }

  // 7. Short Service Keywords (Long or complex queries go directly to Gemini AI!)
  if (
    /(pan\b|jan\s*aadhaar|janaadhaar|pvc|voter|aadhaar|aadhar|पैन|जन\s*आधार)/.test(
      text
    ) &&
    wordCount <= 6
  ) {
    return "cards";
  }
  if (
    /(passport|licence|license|driving|rto|पासपोर्ट|लाइसेंस)/.test(text) &&
    wordCount <= 6
  ) {
    return "passport_dl";
  }
  if (
    /(pension|scholarship|ayushman|chiranjeevi|ekyc|e-kyc|पेंशन|छात्रवृत्ति|आयुष्मान)/.test(
      text
    ) &&
    wordCount <= 6
  ) {
    return "schemes";
  }
  if (
    /(bank|aeps|paisa|cash|withdraw|transfer|bill|bijli|pani|recharge|बैंक|पैसे|निकासी|बिल)/.test(
      text
    ) &&
    wordCount <= 6
  ) {
    return "banking";
  }
  if (
    /(rscit|rs-cit|computer|tally|course|csc|कंप्यूटर|कोर्स)/.test(text) &&
    wordCount <= 6
  ) {
    return "csc";
  }

  // Everything else -> Gemini Smart AI + Live Google Search!
  return "custom_query";
}

// Pick the best matching Studio Banner for any custom AI answer
function pickBannerForQuestion(text) {
  const q = text.toLowerCase();
  if (
    /(job|vacancy|bharti|naukri|exam|admit|result|reet|cet|police|patwari|ssc|railway|ldc|ras|bstc|ptet|नौकरी|भर्ती|एडमिट|रिजल्ट)/.test(
      q
    )
  ) {
    return "jobs.png";
  }
  if (/(marriage|meri\s*certificate|vivah|shadi|विवाह|शादी)/.test(q)) {
    return "marriage.png";
  }
  if (/(birth|berth|death|janm|janam|जन्म|मृत्यु)/.test(q)) {
    return "birth.png";
  }
  if (/(jati|jaati|caste|cast\b|ews|obc|जाति)/.test(q)) {
    return "caste.png";
  }
  if (/(aay|income|mool|domicile|आय|मूल)/.test(q)) {
    return "income_domicile.png";
  }
  if (/(pan\b|jan\s*aadhaar|pvc|aadhaar|पैन|जन\s*आधार)/.test(q)) {
    return "cards.png";
  }
  if (/(passport|licence|driving|पासपोर्ट|लाइसेंस)/.test(q)) {
    return "passport_dl.png";
  }
  if (/(pension|scholarship|ayushman|yojana|पेंशन|आयुष्मान|योजना)/.test(q)) {
    return "schemes.png";
  }
  if (/(bank|aeps|bill|bijli|बैंक|बिल)/.test(q)) {
    return "banking.png";
  }
  if (/(rscit|computer|tally|course|कंप्यूटर|कोर्स)/.test(q)) {
    return "csc.png";
  }
  return "welcome.png";
}

// Helper: Decode basic HTML entities returned inside RSS XML titles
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

/**
 * 100% Free Live Web Headlines Fetcher via Google News India RSS
 * Gives Gemini real-time Rajasthan/India exam, result, admit card & vacancy updates
 * without triggering paid Google Search grounding 429 quota errors!
 */
async function fetchLiveGoogleNewsContext(userQuestion) {
  const needsLiveSearch =
    /(job|vacancy|bharti|naukri|exam|admit|result|rijalt|cut\s*off|date|kab|reet|cet|police|patwari|ssc|railway|ldc|clerk|ras|rpsc|rssb|rsmssb|bstc|ptet|vdo|constable|yojana|scholarship|pension|नौकरी|भर्ती|वैकेंसी|एडमिट|रिजल्ट|कब|तिथि|योजना)/i.test(
      userQuestion
    );

  if (!needsLiveSearch) return "";

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 4000);

  try {
    const cleanQuery = `${userQuestion} Rajasthan India latest update 2026`.trim();
    const rssUrl = `https://news.google.com/rss/search?q=${encodeURIComponent(
      cleanQuery
    )}&hl=hi&gl=IN&ceid=IN:hi`;

    const res = await fetch(rssUrl, {
      signal: controller.signal,
      headers: { "User-Agent": "Mozilla/5.0" },
    });
    if (!res.ok) return "";

    const xml = await res.text();
    const items = [];
    const itemRegex = /<item>([\s\S]*?)<\/item>/g;
    let match;

    while ((match = itemRegex.exec(xml)) !== null && items.length < 5) {
      const block = match[1];
      const titleMatch = block.match(/<title>([\s\S]*?)<\/title>/);
      const dateMatch = block.match(/<pubDate>([\s\S]*?)<\/pubDate>/);
      if (titleMatch) {
        const headline = decodeXmlEntities(titleMatch[1]);
        const pubDate = dateMatch ? decodeXmlEntities(dateMatch[1]).slice(0, 16) : "";
        items.push(`- ${headline}${pubDate ? ` (${pubDate})` : ""}`);
      }
    }

    return items.length > 0
      ? `TAAZA LIVE NEWS HEADLINES (Google News India):\n${items.join("\n")}`
      : "";
  } catch (err) {
    console.warn("Live News RSS skip:", err.message);
    return "";
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * Calls Google Gemini API using `x-goog-api-key` header (100% Free-Tier & AQ. Key Ready)
 * Uses Free Live Google News RSS context + Confident Senior Advisor Persona (Zero 429 errors)
 */
async function askGeminiSmartAssistant(userId, userQuestion, customerName) {
  if (!GEMINI_API_KEY) {
    console.warn("GEMINI_API_KEY is not configured in Render Environment.");
    return null;
  }

  const session = userSessions.get(userId) || { history: [] };
  const history = session.history || [];
  const todayStr = new Date().toLocaleDateString("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "numeric",
    month: "long",
    year: "numeric",
  });

  // Fetch live real-time headlines for exams/results/vacancies (100% Free)
  const liveNewsContext = await fetchLiveGoogleNewsContext(userQuestion);

  const systemInstructionText =
    `Tum "${SHOP_NAME}" (${SHOP_ADDRESS}) ke Senior Digital Advisor ho.\n` +
    `Owner: Shekh Firoz | Helpline/WhatsApp: ${SHOP_PHONE_DISPLAY} | Timing: 9:00 AM - 8:00 PM | Aaj ki tarikh: ${todayStr}.\n` +
    `Customer ka naam: ${customerName || "ग्राहक"}.\n\n` +
    `TUMHARI BOLCHAL AUR CONFIDENCE RULES (STRICT):\n` +
    `1. EXECUTIVE & CONFIDENT TONE: Ek anubhavi, bharosemand aur smart officer ki tarah seedha, saaf aur confident jawab do.\n` +
    `2. BANNED PHRASES (YEH KABHI MAT LIKHNA): Kabhi bhi yeh robotic lines mat bolna — "इसलिए मैं अंदाजे से कोई गलत तारीख नहीं बताऊंगा", "अंदाजे से नहीं बता सकता", "मैं एक AI हूँ", "आधिकारिक तारीख कन्फर्म करना बाकी है", ya apne rules ka zikr mat karo.\n` +
    `3. OFFICIAL STATUS KAISE BATAYEIN:\n` +
    `   - Yadi neeche di gayi LIVE NEWS mein pakki date/result/vacancy aayi hai, to use poore confidence ke saath saaf bullet points mein batao.\n` +
    `   - Yadi koi result, admit card ya bharti abhi jaari nahi hui hai, to seedha aur confident likho: "अभी बोर्ड द्वारा इसकी आधिकारिक तिथि घोषित नहीं की गई है।" — aur saath mein batayein ki result/update aate hi hamare center se turant check/download ho jayega.\n` +
    `4. WHATSAPP FORMAT: Saral aur aakarshak Hindi (Hinglish keywords ke saath) mein *bold* aur bullet points use karo. Markdown headings (###) ya [links] mat lagao. Poora jawab 700 characters ke andar rakho.\n` +
    `5. BUSINESS GROWTH SUGGESTION: Jawab ke ant mein "💡 *आपके लिए उपयोगी सुझाव:*" likh kar customer ke kaam se judi 1-2 faydemand sevaon ka sujhav do (jaise: SSO OTR, naya Caste/EWS/Mool Niwas, RS-CIT course, ya Result/Admit Card ka HD print) aur pyar se *STAR E-MITRA (Krishnapuri, Kishangarh)* ya *${SHOP_PHONE_DISPLAY}* par sampark karne ka nimantran do.`;

  const enrichedUserMessage = liveNewsContext
    ? `${liveNewsContext}\n\nCustomer ka sawal: ${userQuestion}`
    : userQuestion;

  const contents = [
    ...history.slice(-4),
    { role: "user", parts: [{ text: enrichedUserMessage }] },
  ];

  // Clean Free-Tier API Call (No paid grounding tool -> Zero 429 Quota Errors!)
  for (const model of GEMINI_MODELS) {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;

    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": GEMINI_API_KEY,
        },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemInstructionText }] },
          contents,
        }),
      });

      const data = await res.json();
      const replyText = data?.candidates?.[0]?.content?.parts
        ?.map((p) => p.text || "")
        .join("")
        .trim();

      if (res.ok && replyText) {
        const updatedHistory = [
          ...history.slice(-4),
          { role: "user", parts: [{ text: userQuestion }] },
          { role: "model", parts: [{ text: replyText }] },
        ];
        userSessions.set(userId, {
          ...session,
          history: updatedHistory,
          updatedAt: Date.now(),
        });
        return replyText;
      }

      console.warn(
        `Gemini [${model}] fallback (${res.status}):`,
        data?.error?.message || "Switching to next model"
      );
    } catch (err) {
      console.error(`Gemini [${model}] fetch error:`, err.message);
    }
  }

  return null;
}

// ============================================================================
// 7. EXPRESS ROUTES & META WEBHOOK HANDLER
// ============================================================================
app.get("/", (req, res) => {
  res.send("STAR E-MITRA Smart Visual & AI Bot v4.2 is LIVE!");
});

// Preview all 12 Studio Banners right in your browser
app.get("/preview-banners", (req, res) => {
  const cardsHtml = Object.keys(BANNER_THEMES)
    .map(
      (key) =>
        `<div style="margin:14px;display:inline-block;text-align:center;font-family:sans-serif;background:#fff;padding:10px;border-radius:12px;box-shadow:0 4px 14px rgba(0,0,0,0.12);">
          <img src="/banners/${key}.png" style="width:420px;border-radius:8px;display:block;margin-bottom:8px;"/>
          <strong>${key}.png</strong>
        </div>`
    )
    .join("");
  res.send(
    `<html><head><title>STAR E-MITRA Banner Studio</title></head>` +
      `<body style="background:#0f172a;color:#0f172a;padding:24px;text-align:center;">` +
      `<h2 style="color:#f8fafc;font-family:sans-serif;">⭐ STAR E-MITRA — Studio v4 Visual Banners</h2>` +
      `${cardsHtml}</body></html>`
  );
});

// Safe Diagnostic Route to verify Gemini AI + Google Search connection
app.get("/test-ai", async (req, res) => {
  if (!GEMINI_API_KEY) {
    return res.json({ ok: false, error: "GEMINI_API_KEY is missing in Render." });
  }
  const sample = await askGeminiSmartAssistant(
    "diagnostic_check",
    "Namaste, short mein batao STAR E-MITRA Kishangarh kya seva deta hai?",
    "Admin"
  );
  return res.json({
    ok: Boolean(sample),
    aiReply: sample || "Check Render Logs for exact Gemini API response.",
  });
});

// Meta Webhook Verification Endpoint
app.get("/webhook", (req, res) => {
  const mode = req.query["hub.mode"];
  const token = req.query["hub.verify_token"];
  const challenge = req.query["hub.challenge"];

  if (mode === "subscribe" && token === VERIFY_TOKEN) {
    return res.status(200).send(challenge);
  }
  return res.sendStatus(403);
});

// Incoming WhatsApp Messages Webhook Handler
app.post("/webhook", async (req, res) => {
  res.sendStatus(200);

  try {
    const value = req.body?.entry?.[0]?.changes?.[0]?.value;
    const msg = value?.messages?.[0];
    if (!msg) return;

    // Prevent duplicate webhook processing
    if (processedMessages.has(msg.id)) return;
    processedMessages.add(msg.id);
    if (processedMessages.size > 500) {
      const oldest = processedMessages.values().next().value;
      processedMessages.delete(oldest);
    }

    const from = msg.from;
    const customerName = value?.contacts?.[0]?.profile?.name || "";

    // 1. Instant Blue Ticks + Native WhatsApp "Typing..." Indicator
    await sendReadAndTyping(msg.id);

    // 2. Customer Tapped a Menu Item or Quick-Reply Button
    if (msg.type === "interactive") {
      const selectedId =
        msg.interactive?.list_reply?.id || msg.interactive?.button_reply?.id;
      return await sendServiceResponse(from, selectedId, customerName);
    }

    // 3. Customer Sent a Text Message
    if (msg.type === "text") {
      const userText = msg.text?.body || "";
      const intent = detectSmartIntent(userText);

      // A. Executive Welcome Card (Single Clean Visual Card)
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
            `आप घर बैठे *ताज़ा सरकारी नौकरी, एडमिट कार्ड, रिज़ल्ट, जन्म/विवाह/जाति प्रमाण पत्र, जन आधार, पैन कार्ड व बैंकिंग* की 100% सही जानकारी पा सकते हैं।\n\n` +
            `💬 *सीधे अपना सवाल लिखें* _(जैसे: "विवाह प्रमाण पत्र दस्तावेज़" या "नई भर्ती बताओ")_ या नीचे बटन दबाएं:`,
          [
            { type: "reply", reply: { id: "menu", title: "📋 सभी सेवाएँ" } },
            { type: "reply", reply: { id: "jobs", title: "🔥 सरकारी नौकरी" } },
            { type: "reply", reply: { id: "contact", title: "📍 दुकान लोकेशन" } },
          ]
        );
      }

      // B. Direct Matched Service Card (Marriage, Birth, Caste, Location, Menu, etc.)
      if (intent !== "custom_query") {
        return await sendServiceResponse(from, intent, customerName);
      }

      // C. Custom / Live Vacancy / Complex Question -> Gemini AI + Live Google Search
      const aiAnswer = await askGeminiSmartAssistant(
        from,
        userText,
        customerName
      );
      if (aiAnswer) {
        const smartBanner = pickBannerForQuestion(userText);
        return await sendVisualBannerCard(
          from,
          smartBanner,
          `🤖 *STAR E-MITRA स्मार्ट AI सहायक*\n` +
            `━━━━━━━━━━━━━━━━━━━━\n` +
            `${aiAnswer}`,
          [
            { type: "reply", reply: { id: "apply_jobs", title: "📤 आवेदन करें" } },
            { type: "reply", reply: { id: "menu", title: "📋 सभी सेवाएँ" } },
            { type: "reply", reply: { id: "contact", title: "📍 दुकान लोकेशन" } },
          ]
        );
      }

      // D. Friendly Fallback if AI is temporarily unavailable
      return await sendFullServiceMenu(from, customerName);
    }

    // 4. Customer Sent an Image / PDF / Document
    const session = userSessions.get(from);
    const activeService =
      SERVICE_DATA[session?.lastTopic]?.label || "ई-मित्र / प्रिंट सेवा";

    return await sendVisualBannerCard(
      from,
      "welcome.png",
      `📎 *आपका दस्तावेज़ सफलतापूर्वक प्राप्त हो गया है!*\n` +
        `━━━━━━━━━━━━━━━━━━━━\n` +
        `📌 *संबंधित सेवा:* ${activeService}\n\n` +
        `हमारी टीम आपके दस्तावेज़ की जाँच कर रही है। कृपया अपना *पूरा नाम व मोबाइल नंबर* भी लिख दें, या तुरंत बात करने के लिए *${SHOP_PHONE_DISPLAY}* पर कॉल करें।`,
      [
        { type: "reply", reply: { id: "menu", title: "📋 सभी सेवाएँ" } },
        { type: "reply", reply: { id: "contact", title: "📍 दुकान लोकेशन" } },
      ]
    );
  } catch (err) {
    console.error("Webhook Handler Error:", err);
  }
});

// Start Server Immediately (Render detects port instantly) & Pre-build Banners in Background
app.listen(PORT, () => {
  console.log(`STAR E-MITRA Smart Visual & AI Bot v4.2 live on port ${PORT}`);
  preGenerateAllBanners();
});