/**
 * ============================================================================
 * STAR E-MITRA & CSC CENTER — ENTERPRISE WHATSAPP SMART ASSISTANT (v3.0)
 * Location: Bade Ganesh Mandir Wali Gali, Krishnapuri, Madanganj, Kishangarh
 * ============================================================================
 */

const express = require("express");
const fs = require("fs");
const path = require("path");
const Jimp = require("jimp");

const app = express();
app.use(express.json());

// Environment Variables (Render Dashboard se aate hain)
const PORT = process.env.PORT || 3000;
const WHATSAPP_TOKEN = process.env.WHATSAPP_TOKEN;
const PHONE_NUMBER_ID = process.env.PHONE_NUMBER_ID;
const VERIFY_TOKEN = process.env.VERIFY_TOKEN || "staremitra2026";
const GEMINI_API_KEY = process.env.GEMINI_API_KEY || "";
const BASE_URL =
  process.env.RENDER_EXTERNAL_URL || "https://star-emitra-bot.onrender.com";

// Shop Constant Details
const SHOP_PHONE_DISPLAY = "7849940660";
const SHOP_PHONE_WA = "917849940660";
const SHOP_ADDRESS =
  "Bade Ganesh Mandir Wali Gali, Krishnapuri, Madanganj, Kishangarh (Ajmer)";

// Customer Session Memory (G्राहक kis service par baat kar raha hai, yaad rakhne ke liye)
const userSessions = new Map();
const processedMessages = new Set();

// ============================================================================
// 1. LATEST GOVT JOBS DATA (Yahan se kabhi bhi nayi bharti update karein)
// ============================================================================
const LATEST_JOBS = [
  {
    title: "राजस्थान नई भर्ती (CET / पुलिस / पटवारी / चतुर्थ श्रेणी)",
    qualification: "10वीं / 12वीं पास / स्नातक (पद अनुसार)",
    lastDate: "ऑनलाइन आवेदन चालू (अंतिम तिथि से पहले भरें)",
    fees: "Gen: Rs. 600 | OBC / SC / ST / EWS: Rs. 400",
  },
  {
    title: "केंद्र सरकार भर्ती (SSC / रेलवे / बैंक / आर्मी अग्निवीर)",
    qualification: "10वीं / 12वीं / ITI पास",
    lastDate: "आवेदन प्रक्रिया सक्रिय",
    fees: "Gen/OBC: Rs. 100 | SC/ST/महिला: Rs. 0 (निःशुल्क)",
  },
  {
    title: "SSO वन टाइम रजिस्ट्रेशन (OTR) व फॉर्म सुधार",
    qualification: "सभी राजस्थान भर्तियों के लिए अनिवार्य",
    lastDate: "रोज़ाना उपलब्ध (STAR E-MITRA पर)",
    fees: "एक बार OTR फीस के बाद सभी फॉर्म निःशुल्क",
  },
];

// ============================================================================
// 2. VISUAL BANNER ENGINE (100% Clean ASCII - Zero '?' Broken Characters)
// ============================================================================
const BANNERS_DIR = path.join(__dirname, "banners_v3");
if (!fs.existsSync(BANNERS_DIR)) {
  fs.mkdirSync(BANNERS_DIR, { recursive: true });
}
app.use("/banners", express.static(BANNERS_DIR));

const BANNER_THEMES = {
  welcome: {
    bg: "#091526",
    cardBg: "#0F2342",
    accent: "#F59E0B",
    badge: "24x7 OFFICIAL DIGITAL HELPDESK  |  KISHANGARH",
    title: "STAR E-MITRA & CSC",
    subtitle: "Govt Jobs  |  Certificates  |  Jan Aadhaar  |  Banking",
  },
  jobs: {
    bg: "#17133B",
    cardBg: "#231D59",
    accent: "#F97316",
    badge: "LIVE RECRUITMENT & EXAM PORTAL",
    title: "SARKARI NAUKRI ALERTS",
    subtitle: "Latest Vacancy  |  Last Date  |  Fees  |  SSO OTR",
  },
  birth: {
    bg: "#052E22",
    cardBg: "#094735",
    accent: "#10B981",
    badge: "NAGAR PARISHAD & GRAM PANCHAYAT SEVA",
    title: "BIRTH & DEATH CERTIFICATE",
    subtitle: "New Registration  |  Name Correction  |  Online Copy",
  },
  marriage: {
    bg: "#3B0D26",
    cardBg: "#571439",
    accent: "#F43F5E",
    badge: "OFFICIAL MARRIAGE REGISTRATION DESK",
    title: "MARRIAGE CERTIFICATE",
    subtitle: "Pehchan Portal Apply  |  Document Check  |  Fast Process",
  },
  caste: {
    bg: "#102347",
    cardBg: "#18356B",
    accent: "#38BDF8",
    badge: "RAJASTHAN REVENUE DEPARTMENT SEVA",
    title: "CASTE & EWS CERTIFICATE",
    subtitle: "OBC  |  SC  |  ST  |  MBC  |  State & Central Format",
  },
  income_domicile: {
    bg: "#0C2D48",
    cardBg: "#144269",
    accent: "#2DD4BF",
    badge: "E-MITRA CITIZEN VERIFICATION SEVA",
    title: "AAY & MOOL NIWAS",
    subtitle: "Income Certificate (1 & 4 Page)  |  Bonafide Domicile",
  },
  cards: {
    bg: "#26184D",
    cardBg: "#37236E",
    accent: "#FACC15",
    badge: "DIGITAL IDENTITY & INSTANT PVC STUDIO",
    title: "JAN AADHAAR & PAN CARD",
    subtitle: "New Card  |  Correction  |  5-Min HD PVC Card Print",
  },
  passport_dl: {
    bg: "#0D2137",
    cardBg: "#153252",
    accent: "#22D3EE",
    badge: "PASSPORT SEVA & RTO (RJ-42) DESK",
    title: "PASSPORT & LICENCE",
    subtitle: "Fresh Passport  |  Renewal  |  Learning & Driving DL",
  },
  schemes: {
    bg: "#33144D",
    cardBg: "#491E6E",
    accent: "#E879F9",
    badge: "RAJASTHAN JAN-KALYAN YOJANA KENDRA",
    title: "PENSION & AYUSHMAN",
    subtitle: "Vridhjan Pension  |  e-KYC  |  Scholarship  |  Ayushman",
  },
  banking: {
    bg: "#0B331E",
    cardBg: "#114D2D",
    accent: "#4ADE80",
    badge: "BANK OF BARODA BC & AEPS MINI BANK",
    title: "BANKING & BILL PAY",
    subtitle: "Aadhaar Cash Withdrawal  |  Money Transfer  |  Bills",
  },
  csc: {
    bg: "#3D1C0A",
    cardBg: "#592A10",
    accent: "#FBBF24",
    badge: "AUTHORIZED CSC ACADEMY CENTER",
    title: "RS-CIT & COMPUTER",
    subtitle: "RS-CIT  |  Tally Prime GST  |  Basic Computer Course",
  },
  contact: {
    bg: "#0A192F",
    cardBg: "#122B4F",
    accent: "#F59E0B",
    badge: "MADANGANJ  |  KISHANGARH (AJMER)",
    title: "STAR E-MITRA LOCATION",
    subtitle: "Open: 9:00 AM to 8:00 PM  |  Call: 7849940660",
  },
};

/**
 * Generates clean, high-contrast studio PNG banners on server startup.
 * Note: Only ASCII characters are printed via Jimp bitmap fonts to avoid '?' glyphs.
 */
async function generateStudioBanners() {
  try {
    const fontTitle = await Jimp.loadFont(Jimp.FONT_SANS_64_WHITE);
    const fontSub = await Jimp.loadFont(Jimp.FONT_SANS_32_WHITE);
    const fontBadge = await Jimp.loadFont(Jimp.FONT_SANS_16_WHITE);

    for (const [key, theme] of Object.entries(BANNER_THEMES)) {
      const outPath = path.join(BANNERS_DIR, `${key}.png`);
      if (fs.existsSync(outPath)) continue;

      // 1200x628 WhatsApp Header Optimal Aspect Ratio
      const canvas = new Jimp(1200, 628, theme.bg);

      // Outer top & bottom accent bars
      const topBar = new Jimp(1200, 14, theme.accent);
      canvas.composite(topBar, 0, 0);
      canvas.composite(topBar, 0, 614);

      // Inner elevated card frame
      const cardFrame = new Jimp(1100, 500, theme.cardBg);
      canvas.composite(cardFrame, 50, 64);

      // Left vertical accent pillar inside card
      const leftPillar = new Jimp(14, 500, theme.accent);
      canvas.composite(leftPillar, 50, 64);

      // Subtle divider line above footer
      const divider = new Jimp(1000, 3, theme.accent);
      canvas.composite(divider, 100, 465);

      // Clean ASCII Typography
      canvas.print(fontBadge, 100, 105, theme.badge);
      canvas.print(fontTitle, 100, 185, theme.title);
      canvas.print(fontSub, 100, 315, theme.subtitle);
      canvas.print(
        fontBadge,
        100,
        500,
        "STAR E-MITRA & CSC CENTER   |   KRISHNAPURI, KISHANGARH   |   HELPLINE: 7849940660"
      );

      await canvas.writeAsync(outPath);
    }
    console.log("Studio v3 banners ready.");
  } catch (err) {
    console.error("Banner generation error:", err.message);
  }
}

// ============================================================================
// 3. TOPIC-SPECIFIC SERVICE CARDS (Crisp, Focused & Customer-Friendly)
// ============================================================================
function buildJobsCardBody() {
  const list = LATEST_JOBS.map(
    (job, idx) =>
      `*${idx + 1}. ${job.title}*\n` +
      `   🎓 *योग्यता:* ${job.qualification}\n` +
      `   📅 *अंतिम तिथि:* ${job.lastDate}\n` +
      `   💳 *आवेदन शुल्क:* ${job.fees}`
  ).join("\n\n");

  return (
    `🔥 *ताज़ा सरकारी नौकरी व भर्ती अपडेट*\n` +
    `━━━━━━━━━━━━━━━━━━━━\n` +
    `${list}\n` +
    `━━━━━━━━━━━━━━━━━━━━\n` +
    `📋 *फॉर्म भरने हेतु दस्तावेज़:*\n` +
    `• SSO ID, आधार कार्ड, जन आधार, 10वीं/12वीं मार्कशीट, फोटो व साइन।\n\n` +
    `👇 _नीचे बटन दबाकर अपना फॉर्म घर बैठे बुक करें या सभी सेवाएँ देखें:_`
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
      `⚠️ *महत्वपूर्ण नियम:*\n` +
      `• *21 दिन के भीतर:* सामान्य प्रक्रिया से तुरंत बनता है।\n` +
      `• *1 वर्ष से अधिक पुराना:* शपथ पत्र (Affidavit) व स्कूल/आंगनवाड़ी रिकॉर्ड अनिवार्य।\n\n` +
      `⏱️ *अनुमानित समय:* 7 से 15 कार्यदिवस (नगर परिषद / पंचायत)`,
    buttons: [
      { type: "reply", reply: { id: "apply_birth", title: "📤 डॉक्यूमेंट भेजें" } },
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
      `⏱️ *अनुमानित समय:* 7 से 15 कार्यदिवस (Pehchan Portal)`,
    buttons: [
      { type: "reply", reply: { id: "apply_marriage", title: "📤 डॉक्यूमेंट भेजें" } },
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
      `• आवेदक का आधार कार्ड व जन आधार कार्ड (मोबाइल लिंक हो)\n` +
      `• 2 पासपोर्ट साइज़ रंगीन फोटो व राशन कार्ड / वोटर ID\n` +
      `• 10वीं की मार्कशीट या स्कूल प्रमाण पत्र\n` +
      `• *पिता का जाति प्रमाण पत्र* / ज़मीन की जमाबंदी / पुराना रिकॉर्ड\n` +
      `• 2 राजपत्रित अधिकारियों (Gazetted Officer) के हस्ताक्षर वाला फॉर्म\n\n` +
      `📌 *नोट:* राज्य (State) व केंद्र (Central) दोनों फॉर्मेट उपलब्ध हैं।\n` +
      `⏱️ *समय:* लगभग 5 से 10 कार्यदिवस`,
    buttons: [
      { type: "reply", reply: { id: "apply_caste", title: "📤 डॉक्यूमेंट भेजें" } },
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
      `🏠 *1. मूल निवास प्रमाण पत्र के दस्तावेज़:*\n` +
      `• आधार कार्ड, जन आधार कार्ड व 2 पासपोर्ट फोटो\n` +
      `• 10 वर्ष पुराना निवास प्रमाण (राशन कार्ड / वोटर ID / बिजली बिल / मार्कशीट)\n` +
      `• 2 राजपत्रित अधिकारियों के हस्ताक्षर वाला फॉर्म\n\n` +
      `💵 *2. आय प्रमाण पत्र (1 पेज व 4 पेज फॉर्मेट):*\n` +
      `• परिवार के मुखिया का आधार, जन आधार व फोटो\n` +
      `• 2 गवाहों के हस्ताक्षर व नोटरी सत्यापन (दुकान पर उपलब्ध)\n\n` +
      `⏱️ *मूल निवास समय:* 5-10 दिन | *आय प्रमाण:* 1-2 दिन`,
    buttons: [
      { type: "reply", reply: { id: "apply_income", title: "📤 डॉक्यूमेंट भेजें" } },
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
      `• सभी सदस्यों के आधार कार्ड, जन्म प्रमाण व बैंक पासबुक\n\n` +
      `🖨️ *3. HD PVC प्लास्टिक कार्ड प्रिंट (ATM जैसा):*\n` +
      `• आधार, पैन, वोटर ID, आयुष्मान, RC व श्रमिक कार्ड\n` +
      `• _दुकान पर मात्र 5 मिनट में तुरंत प्रिंट प्राप्त करें!_`,
    buttons: [
      { type: "reply", reply: { id: "apply_cards", title: "📤 डॉक्यूमेंट भेजें" } },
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
      `• जन्म प्रमाण पत्र (यदि 10वीं पास नहीं हैं)\n\n` +
      `🚗 *2. लर्निंग व पक्का ड्राइविंग लाइसेंस (Bike / Car):*\n` +
      `• आधार कार्ड (आयु 18+ वर्ष), मोबाइल नंबर व 10वीं मार्कशीट\n` +
      `• _घर बैठे ऑनलाइन लर्निंग टेस्ट की सुविधा उपलब्ध है_`,
    buttons: [
      { type: "reply", reply: { id: "apply_passport", title: "📤 डॉक्यूमेंट भेजें" } },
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
      `• जन आधार कार्ड व आधार से लिंक मोबाइल नंबर\n\n` +
      `🎓 *3. उत्तर मैट्रिक छात्रवृत्ति (Scholarship):*\n` +
      `• जन आधार, आय प्रमाण, पिछली मार्कशीट व कॉलेज फीस रसीद`,
    buttons: [
      { type: "reply", reply: { id: "apply_schemes", title: "📤 डॉक्यूमेंट भेजें" } },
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
      `📍 *STAR E-MITRA & CSC CENTER — संपर्क विवरण*\n` +
      `━━━━━━━━━━━━━━━━━━━━\n` +
      `🏪 *पता:* बड़े गणेश मंदिर वाली गली, कृष्णपुरी, मदनगंज, किशनगढ़ (अजमेर)\n` +
      `⏰ *समय:* सुबह 9:00 बजे से रात 8:00 बजे तक\n` +
      `📞 *सीधी बात / WhatsApp:* *+91 78499-40660*\n` +
      `🌐 *वेबसाइट:* https://shekh-firoz.netlify.app/\n\n` +
      `👇 _नीचे गूगल मैप लोकेशन और Contact Card भेजा गया है, 1 टैप में नंबर सेव करें:_`,
    buttons: [
      { type: "reply", reply: { id: "menu", title: "📋 सभी सेवाएँ" } },
      { type: "reply", reply: { id: "jobs", title: "🔥 सरकारी नौकरी" } },
      { type: "reply", reply: { id: "cards", title: "🪪 पैन/जन आधार" } },
    ],
  },
};

// ============================================================================
// 4. WHATSAPP CLOUD API MESSAGING HELPERS
// ============================================================================
async function callMetaMessagesAPI(payload) {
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
}

/**
 * Marks message as read (Blue Ticks) & shows native WhatsApp "Typing..." bubble
 */
async function sendReadAndTyping(messageId) {
  if (!messageId) return;
  await callMetaMessagesAPI({
    messaging_product: "whatsapp",
    status: "read",
    message_id: messageId,
    typing_indicator: { type: "text" },
  });
}

/**
 * Sends a rich Visual Banner Card with up to 3 quick-reply buttons
 */
async function sendVisualBannerCard(to, bannerFile, bodyText, buttons) {
  await callMetaMessagesAPI({
    messaging_product: "whatsapp",
    to,
    type: "interactive",
    interactive: {
      type: "button",
      header: {
        type: "image",
        image: { link: `${BASE_URL}/banners/${bannerFile}` },
      },
      body: { text: bodyText.slice(0, 1020) },
      footer: { text: `STAR E-MITRA • किशनगढ़ • 📞 ${SHOP_PHONE_DISPLAY}` },
      action: { buttons },
    },
  });
}

/**
 * Sends the Categorized 10-Service Interactive List Menu
 */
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
          `🙏 नमस्ते ${greeting}नीचे दी गई सूची से अपनी आवश्यकता के अनुसार सेवा चुनें।\n\n` +
          `हर सेवा के साथ आपको *आवश्यक दस्तावेज़, समय व पूरी जानकारी* तुरंत मिल जाएगी:`,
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
                title: "🔥 सरकारी नौकरी (Jobs)",
                description: "नई भर्ती, अंतिम तिथि, योग्यता व आवेदन फीस",
              },
              {
                id: "birth",
                title: "📜 जन्म व मृत्यु प्रमाण",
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
                title: "🪪 जन आधार, पैन व PVC",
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
                title: "📍 पता, समय व संपर्क",
                description: "दुकान लोकेशन, समय व सीधी कॉल नंबर",
              },
            ],
          },
        ],
      },
    },
  });
}

/**
 * Sends Live Google Map Pin + Official vCard Contact for 1-tap save
 */
async function sendLocationAndContactCard(to) {
  await callMetaMessagesAPI({
    messaging_product: "whatsapp",
    to,
    type: "location",
    location: {
      latitude: 26.5867,
      longitude: 74.8565,
      name: "STAR E-MITRA & CSC CENTER",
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
          company: "STAR E-MITRA & CSC CENTER",
          title: "Authorized E-Mitra & CSC Operator",
        },
        phones: [
          {
            phone: "+91 78499 40660",
            type: "WORK",
            wa_id: SHOP_PHONE_WA,
          },
        ],
        urls: [{ url: "https://shekh-firoz.netlify.app/", type: "WORK" }],
      },
    ],
  });
}

/**
 * Handles Service Selection & Apply Flow
 */
async function sendServiceResponse(to, serviceId, customerName) {
  userSessions.set(to, { lastTopic: serviceId, updatedAt: Date.now() });

  if (serviceId === "menu") {
    return sendFullServiceMenu(to, customerName);
  }

  // Apply / Send Documents Handoff Flow
  if (serviceId.startsWith("apply_")) {
    const rawKey = serviceId.replace("apply_", "");
    const topicLabel =
      SERVICE_DATA[rawKey]?.label ||
      (rawKey === "jobs" ? "सरकारी नौकरी फॉर्म" : "ई-मित्र सेवा");

    userSessions.set(to, {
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
        `2️⃣ *सीधी बात करें:* ऑपरेटर से तुरंत बात करने के लिए नीचे दिए लिंक पर टैप करें:\n` +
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
// 5. SMART INTENT RECOGNITION & GEMINI AI FALLBACK
// ============================================================================
function detectSmartIntent(rawText) {
  const text = rawText.trim().toLowerCase();

  // Greetings -> Single clean Executive Welcome Card
  if (
    /^(hi+|hello+|hey+|namaste|namaskar|ram\s*ram|salam|start|begin|हाय|हेलो|नमस्ते|राम\s*राम)$/i.test(
      text
    )
  ) {
    return "welcome";
  }

  // Menu request
  if (/^(menu|services|list|options|help|मेनू|सेवा|सेवाएं|मदद)$/i.test(text)) {
    return "menu";
  }

  // Specific Certificates (Separated so customer gets exact answer!)
  if (/(birth|death|janm|mrityu|जन्म|मृत्यु)/.test(text)) {
    return "birth";
  }
  if (/(marriage|vivah|shadi|shaadi|विवाह|शादी)/.test(text)) {
    return "marriage";
  }
  if (/(jati|caste|obc|sc\b|st\b|mbc|ews|जाति)/.test(text)) {
    return "caste";
  }
  if (/(aay|income|mool|domicile|bonafide|आय|मूल\s*निवास)/.test(text)) {
    return "income_domicile";
  }

  // Govt Jobs & Exams
  if (
    /(job|jobs|vacancy|bharti|naukri|form|exam|admit|result|otr|ssc|police|patwari|reet|cet|railway|नौकरी|भर्ती|वैकेंसी|फॉर्म|एडमिट)/.test(
      text
    )
  ) {
    return "jobs";
  }

  // Cards & PVC
  if (
    /(pan\b|jan\s*aadhaar|janaadhaar|pvc|voter|aadhaar|aadhar|card|पैन|जन\s*आधार|कार्ड)/.test(
      text
    )
  ) {
    return "cards";
  }

  // Passport & Driving Licence
  if (/(passport|licence|license|driving|rto|पासपोर्ट|लाइसेंस)/.test(text)) {
    return "passport_dl";
  }

  // Schemes & Pension
  if (
    /(pension|scholarship|ayushman|chiranjeevi|yojana|ekyc|e-kyc|पेंशन|छात्रवृत्ति|आयुष्मान|योजना)/.test(
      text
    )
  ) {
    return "schemes";
  }

  // Banking & Bill Pay
  if (
    /(bank|aeps|paisa|cash|withdraw|transfer|bill|bijli|pani|recharge|बैंक|पैसे|निकासी|बिल)/.test(
      text
    )
  ) {
    return "banking";
  }

  // Computer Courses
  if (/(rscit|rs-cit|computer|tally|course|csc|कंप्यूटर|कोर्स)/.test(text)) {
    return "csc";
  }

  // Location / Contact / Timings
  if (
    /(address|location|pata|time|timing|open|close|contact|number|kaha|kidhar|पता|लोकेशन|कहाँ|समय|नंबर|दुकान)/.test(
      text
    )
  ) {
    return "contact";
  }

  return "custom_query";
}

async function askGeminiSmartAssistant(userQuestion, customerName) {
  if (!GEMINI_API_KEY) return null;
  try {
    const systemContext =
      `You are the official WhatsApp Smart Assistant for "STAR E-MITRA & CSC CENTER" in Madanganj, Kishangarh (Ajmer, Rajasthan). ` +
      `Owner: Shekh Firoz | Helpline/WhatsApp: 7849940660 | Address: Bade Ganesh Mandir Wali Gali, Krishnapuri, Madanganj, Kishangarh | Timings: 9:00 AM - 8:00 PM. ` +
      `Customer Name: ${customerName || "Customer"}. ` +
      `Customer Question: "${userQuestion}". ` +
      `Answer in polite, clear, trustworthy Hindi (with simple English terms where helpful) using WhatsApp *bold* formatting and bullet points. ` +
      `Keep it concise (under 650 characters) and end with a helpful note to visit STAR E-MITRA or call 7849940660.`;

    const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${GEMINI_API_KEY}`;
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ parts: [{ text: systemContext }] }],
      }),
    });
    const data = await res.json();
    return data?.candidates?.[0]?.content?.parts?.[0]?.text || null;
  } catch (err) {
    console.error("Gemini AI Error:", err.message);
    return null;
  }
}

// ============================================================================
// 6. EXPRESS ROUTES & META WEBHOOK ENDPOINT
// ============================================================================
app.get("/", (req, res) => {
  res.send("STAR E-MITRA Smart Visual Assistant v3.0 is LIVE!");
});

// Owner ke liye sabhi banners ek saath dekhne ka preview page
app.get("/preview-banners", (req, res) => {
  const cardsHtml = Object.keys(BANNER_THEMES)
    .map(
      (key) =>
        `<div style="margin:16px;display:inline-block;text-align:center;font-family:sans-serif;">
          <img src="/banners/${key}.png" style="width:420px;border-radius:10px;box-shadow:0 4px 12px rgba(0,0,0,0.25);"/><br/>
          <strong>${key}.png</strong>
        </div>`
    )
    .join("");
  res.send(`<html><body style="background:#f1f5f9;padding:20px;"><h2>STAR E-MITRA Banner Gallery</h2>${cardsHtml}</body></html>`);
});

// Meta Webhook Verification
app.get("/webhook", (req, res) => {
  const mode = req.query["hub.mode"];
  const token = req.query["hub.verify_token"];
  const challenge = req.query["hub.challenge"];

  if (mode === "subscribe" && token === VERIFY_TOKEN) {
    return res.status(200).send(challenge);
  }
  return res.sendStatus(403);
});

// Incoming Customer Messages Handler
app.post("/webhook", async (req, res) => {
  res.sendStatus(200);

  try {
    const value = req.body?.entry?.[0]?.changes?.[0]?.value;
    const msg = value?.messages?.[0];
    if (!msg) return;

    // Duplicate message protection
    if (processedMessages.has(msg.id)) return;
    processedMessages.add(msg.id);
    if (processedMessages.size > 500) {
      const oldest = processedMessages.values().next().value;
      processedMessages.delete(oldest);
    }

    const from = msg.from;
    const customerName = value?.contacts?.[0]?.profile?.name || "";

    // 1. Instant Blue Ticks + Native "Typing..." Indicator
    await sendReadAndTyping(msg.id);

    // 2. Interactive List or Button Tap
    if (msg.type === "interactive") {
      const selectedId =
        msg.interactive?.list_reply?.id || msg.interactive?.button_reply?.id;
      return await sendServiceResponse(from, selectedId, customerName);
    }

    // 3. Text Message from Customer
    if (msg.type === "text") {
      const userText = msg.text?.body || "";
      const intent = detectSmartIntent(userText);

      // Single, clean Executive Welcome Card (No double-message clutter!)
      if (intent === "welcome") {
        const personalGreet = customerName
          ? `🙏 *नमस्ते ${customerName} जी!*`
          : `🙏 *नमस्ते!*`;

        return await sendVisualBannerCard(
          from,
          "welcome.png",
          `${personalGreet}\n` +
            `*STAR E-MITRA & CSC CENTER (किशनगढ़)* में आपका हार्दिक स्वागत है।\n` +
            `━━━━━━━━━━━━━━━━━━━━\n` +
            `आप घर बैठे *सरकारी नौकरी, जन्म/विवाह/जाति प्रमाण पत्र, जन आधार, पैन कार्ड, पासपोर्ट व बैंकिंग* की हर जानकारी ले सकते हैं।\n\n` +
            `👇 *नीचे बटन दबाकर सभी सेवाएँ देखें या सीधे अपनी ज़रूरत लिखें:*`,
          [
            { type: "reply", reply: { id: "menu", title: "📋 सभी सेवाएँ" } },
            { type: "reply", reply: { id: "jobs", title: "🔥 सरकारी नौकरी" } },
            { type: "reply", reply: { id: "contact", title: "📍 दुकान लोकेशन" } },
          ]
        );
      }

      if (intent !== "custom_query") {
        return await sendServiceResponse(from, intent, customerName);
      }

      // Custom / Complex Question -> Try Gemini AI first
      const aiAnswer = await askGeminiSmartAssistant(userText, customerName);
      if (aiAnswer) {
        return await sendVisualBannerCard(
          from,
          "welcome.png",
          `🤖 *STAR E-MITRA स्मार्ट सहायक*\n` +
            `━━━━━━━━━━━━━━━━━━━━\n` +
            `${aiAnswer}`,
          [
            { type: "reply", reply: { id: "menu", title: "📋 सभी सेवाएँ" } },
            { type: "reply", reply: { id: "jobs", title: "🔥 सरकारी नौकरी" } },
            { type: "reply", reply: { id: "contact", title: "📍 दुकान लोकेशन" } },
          ]
        );
      }

      // Friendly fallback if Gemini key is not configured
      return await sendFullServiceMenu(from, customerName);
    }

    // 4. Customer Sent Image / PDF / Document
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

// Initialize Studio Banners and Start Server
generateStudioBanners().then(() => {
  app.listen(PORT, () => {
    console.log(`STAR E-MITRA Smart Visual Bot v3.0 running on port ${PORT}`);
  });
});