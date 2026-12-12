const express = require("express");
const fs = require("fs");
const path = require("path");
const Jimp = require("jimp");

const app = express();
app.use(express.json());

const PORT = process.env.PORT || 3000;
const WHATSAPP_TOKEN = process.env.WHATSAPP_TOKEN;
const PHONE_NUMBER_ID = process.env.PHONE_NUMBER_ID;
const VERIFY_TOKEN = process.env.VERIFY_TOKEN || "staremitra2026";
const GEMINI_API_KEY = process.env.GEMINI_API_KEY || "";
const BASE_URL =
  process.env.RENDER_EXTERNAL_URL || "https://star-emitra-bot.onrender.com";

// ============================================================================
// 1. यहाँ से नई सरकारी नौकरियों (LATEST JOBS) की जानकारी कभी भी अपडेट करें
// ============================================================================
const LATEST_JOBS = [
  {
    name: "राजस्थान नई भर्ती अपडेट (CET / पुलिस / पटवारी)",
    qualification: "12वीं पास / स्नातक (पद अनुसार)",
    lastDate: "जल्द देखें / ऑनलाइन आवेदन चालू",
    fees: "Gen: ₹600 | OBC/SC/ST: ₹400",
  },
  {
    name: "SSC GD / रेलवे / केंद्र सरकार भर्ती",
    qualification: "10वीं / 12वीं / ITI पास",
    lastDate: "आवेदन प्रक्रिया सक्रिय",
    fees: "Gen/OBC: ₹100 | SC/ST/महिला: ₹0 (फ्री)",
  },
  {
    name: "वन टाइम रजिस्ट्रेशन (SSO OTR) सेवा",
    qualification: "सभी प्रतियोगी परीक्षाओं के लिए अनिवार्य",
    lastDate: "रोज़ाना उपलब्ध (STAR E-MITRA पर)",
    fees: "एक बार फीस जमा करने पर सभी भर्तियाँ फ्री",
  },
];

// ============================================================================
// 2. हर सर्विस के विज़ुअल बैनर की सेटिंग (ऑटो-जेनरेटेड PNG + कस्टम अपलोड सपोर्ट)
// ============================================================================
const BANNERS_DIR = path.join(__dirname, "banners");
if (!fs.existsSync(BANNERS_DIR)) {
  fs.mkdirSync(BANNERS_DIR, { recursive: true });
}
app.use("/banners", express.static(BANNERS_DIR));

const BANNER_CONFIGS = {
  welcome: {
    bg: "#0A192F",
    accent: "#F59E0B",
    tag: "24x7 DIGITAL HELPDESK • KISHANGARH",
    title: "STAR E-MITRA & CSC",
    sub: "Sarkari Yojana • Govt Jobs • Certificates • Banking",
  },
  jobs: {
    bg: "#1E1B4B",
    accent: "#F97316",
    tag: "LATEST VACANCY & EXAM UPDATES",
    title: "SARKARI NAUKRI ALERTS",
    sub: "Form Apply • Last Date • Fees • Qualification • OTR",
  },
  birth_marriage: {
    bg: "#064E3B",
    accent: "#10B981",
    tag: "NAGAR PARISHAD & PANCHAYAT SEVA",
    title: "BIRTH / DEATH / MARRIAGE",
    sub: "Praman Patra • Name Correction • Online Download",
  },
  certificates: {
    bg: "#1E3A8A",
    accent: "#38BDF8",
    tag: "RAJASTHAN E-MITRA REVENUE SEVA",
    title: "AAY / JATI / MOOL NIWAS",
    sub: "Income • Caste • Domicile • EWS Certificate",
  },
  cards: {
    bg: "#312E81",
    accent: "#FACC15",
    tag: "INSTANT DIGITAL & HD PVC PRINT",
    title: "JAN AADHAAR & PAN CARD",
    sub: "New Card • Update • Aadhaar Link • PVC Card Print",
  },
  passport: {
    bg: "#0F172A",
    accent: "#22D3EE",
    tag: "TRAVEL & TRANSPORT SERVICES",
    title: "PASSPORT & LICENCE",
    sub: "Fresh Passport • Renewal • Learning & Driving Licence",
  },
  schemes: {
    bg: "#4C1D95",
    accent: "#F472B6",
    tag: "SARKARI JAN-KALYAN YOJANA",
    title: "PENSION & AYUSHMAN",
    sub: "Vridhjan Pension • Scholarship • Palanhar • Chiranjeevi",
  },
  banking: {
    bg: "#14532D",
    accent: "#4ADE80",
    tag: "BANK OF BARODA BC & AEPS POINT",
    title: "BANKING & BILL PAYMENT",
    sub: "Aadhaar Cash Withdrawal • Money Transfer • Bijli/Pani Bill",
  },
  csc: {
    bg: "#7C2D12",
    accent: "#FBBF24",
    tag: "AUTHORIZED CSC ACADEMY CENTER",
    title: "RS-CIT & COMPUTER",
    sub: "RS-CIT • Tally • Basic Computer • Admission Open",
  },
  contact: {
    bg: "#0B1D3A",
    accent: "#F59E0B",
    tag: "MADANGANJ • KISHANGARH (AJMER)",
    title: "STAR E-MITRA LOCATION",
    sub: "Timing: 9:00 AM - 8:00 PM • Call: 7849940660",
  },
};

// सर्वर चालू होते ही हर कैटेगरी का असली PNG बैनर तैयार करना
async function ensureBannersExist() {
  try {
    const fontBig = await Jimp.loadFont(Jimp.FONT_SANS_64_WHITE);
    const fontMed = await Jimp.loadFont(Jimp.FONT_SANS_32_WHITE);
    const fontSmall = await Jimp.loadFont(Jimp.FONT_SANS_16_WHITE);

    for (const [key, cfg] of Object.entries(BANNER_CONFIGS)) {
      const filePath = path.join(BANNERS_DIR, `${key}.png`);
      if (fs.existsSync(filePath)) continue; // अगर आपने कस्टम फोटो अपलोड की है तो वही रहेगी

      const img = new Jimp(1200, 628, cfg.bg);
      const bar = new Jimp(1200, 18, cfg.accent);
      const badge = new Jimp(1080, 4, cfg.accent);

      img.composite(bar, 0, 0);
      img.composite(bar, 0, 610);
      img.composite(badge, 60, 165);
      img.composite(badge, 60, 445);

      img.print(fontMed, 60, 105, cfg.tag);
      img.print(fontBig, 60, 225, cfg.title);
      img.print(fontMed, 60, 345, cfg.sub);
      img.print(
        fontSmall,
        60,
        515,
        "STAR E-MITRA  |  Bade Ganesh Mandir Wali Gali, Krishnapuri, Kishangarh  |  Mo: 7849940660"
      );

      await img.writeAsync(filePath);
    }
    console.log("All visual service banners are ready!");
  } catch (err) {
    console.error("Banner generation warning:", err.message);
  }
}

// ============================================================================
// 3. हर सर्विस का प्रोफ़ेशनल हिंदी + इंग्लिश रिप्लाई कार्ड (1024 अक्षर सीमा के भीतर)
// ============================================================================
function getJobsText() {
  const jobLines = LATEST_JOBS.map(
    (j, i) =>
      `*${i + 1}. ${j.name}*\n   🎓 *योग्यता:* ${j.qualification}\n   📅 *अंतिम तिथि:* ${j.lastDate}\n   💳 *आवेदन शुल्क:* ${j.fees}`
  ).join("\n\n");

  return (
    `🔥 *ताज़ा सरकारी नौकरी व भर्ती अपडेट*\n` +
    `━━━━━━━━━━━━━━━━━━━━\n` +
    `${jobLines}\n` +
    `━━━━━━━━━━━━━━━━━━━━\n` +
    `📄 *फॉर्म भरने के लिए ज़रूरी दस्तावेज़:*\n` +
    `• SSO ID व पासवर्ड (नहीं है तो तुरंत बन जाएगी)\n` +
    `• आधार कार्ड, जन आधार कार्ड, 10वीं/12वीं मार्कशीट\n` +
    `• रंगीन पासपोर्ट फोटो व हस्ताक्षर (Signature)\n\n` +
    `💡 _किसी भी विशेष भर्ती की जानकारी पूछने के लिए उसका नाम लिखकर भेजें!_`
  );
}

const SERVICE_CARDS = {
  birth_marriage: {
    banner: "birth_marriage.png",
    body:
      `📜 *जन्म / मृत्यु / विवाह प्रमाण पत्र*\n` +
      `━━━━━━━━━━━━━━━━━━━━\n` +
      `👶 *1. जन्म प्रमाण पत्र (Birth Certificate):*\n` +
      `• अस्पताल का डिस्चार्ज कार्ड / जन्म पर्ची\n` +
      `• माता-पिता का आधार कार्ड व जन आधार कार्ड\n` +
      `• विवाह प्रमाण पत्र / राशन कार्ड (यदि उपलब्ध हो)\n` +
      `• _1 वर्ष से पुराने जन्म पर शपथ पत्र व स्कूल प्रमाण अनिवार्य_\n\n` +
      `💍 *2. विवाह प्रमाण पत्र (Marriage Certificate):*\n` +
      `• वर-वधू दोनों के आधार कार्ड व 10वीं मार्कशीट\n` +
      `• शादी का कार्ड + शादी की 2 संयुक्त फोटो\n` +
      `• 2 गवाहों के आधार कार्ड व फोटो\n\n` +
      `⏱️ *अनुमानित समय:* 7 से 15 कार्यदिवस (नगर परिषद/पंचायत)`,
  },
  certificates: {
    banner: "certificates.png",
    body:
      `📄 *आय / जाति / मूल निवास / EWS प्रमाण पत्र*\n` +
      `━━━━━━━━━━━━━━━━━━━━\n` +
      `✅ *आवश्यक दस्तावेज़:*\n` +
      `• आधार कार्ड व जन आधार कार्ड (मोबाइल नंबर लिंक हो)\n` +
      `• 2 पासपोर्ट साइज़ रंगीन फोटो\n` +
      `• राशन कार्ड / वोटर ID / बिजली बिल\n` +
      `• 10वीं की मार्कशीट या स्कूल टीसी\n` +
      `• जाति प्रमाण पत्र के लिए पिता का जाति/जमीन रिकॉर्ड\n` +
      `• 2 राजपत्रित अधिकारियों (Gazetted Officer) के हस्ताक्षर वाला फॉर्म\n\n` +
      `⏱️ *समय:* लगभग 5 से 10 कार्यदिवस\n` +
      `💡 _ऑफलाइन फॉर्म दुकान पर उपलब्ध है, पहले आकर फॉर्म ले जाएं।_`,
  },
  cards: {
    banner: "cards.png",
    body:
      `🪪 *जन आधार, पैन कार्ड व HD PVC प्रिंट*\n` +
      `━━━━━━━━━━━━━━━━━━━━\n` +
      `💳 *1. पैन कार्ड (नया / सुधार / खोया हुआ):*\n` +
      `• आधार कार्ड + 2 पासपोर्ट फोटो\n` +
      `• आधार से मोबाइल नंबर लिंक है तो *2-3 दिन में E-PAN*\n\n` +
      `👨‍👩‍👧‍👦 *2. जन आधार कार्ड (नया / नाम जोड़ना / सुधार):*\n` +
      `• सभी सदस्यों के आधार कार्ड, जन्म प्रमाण व बैंक पासबुक\n` +
      `• मुखिया की फोटो व मोबाइल नंबर\n\n` +
      `🖨️ *3. HD PVC प्लास्टिक कार्ड प्रिंट (तुरंत):*\n` +
      `• आधार, पैन, वोटर ID, आयुष्मान, RC व श्रमिक कार्ड\n` +
      `• _ATM कार्ड जैसा मज़बूत प्रिंट मात्र 5 मिनट में!_`,
  },
  passport: {
    banner: "passport.png",
    body:
      `🛂 *पासपोर्ट व ड्राइविंग लाइसेंस सेवा*\n` +
      `━━━━━━━━━━━━━━━━━━━━\n` +
      `✈️ *1. पासपोर्ट आवेदन (नया / रिन्यूअल):*\n` +
      `• आधार कार्ड + पैन कार्ड\n` +
      `• 10वीं की मार्कशीट (ECNR श्रेणी के लिए ज़रूरी)\n` +
      `• जन्म प्रमाण पत्र (यदि 10वीं मार्कशीट नहीं है)\n` +
      `• _अजमेर/जयपुर पासपोर्ट ऑफिस का अपॉइंटमेंट बुक किया जाता है_\n\n` +
      `🚗 *2. लर्निंग व पक्का ड्राइविंग लाइसेंस (RTO RJ-42):*\n` +
      `• आधार कार्ड (आयु 18+ वर्ष) व मोबाइल नंबर\n` +
      `• 10वीं मार्कशीट / जन्म प्रमाण पत्र\n` +
      `• _घर बैठे ऑनलाइन लर्निंग टेस्ट की सुविधा उपलब्ध_`,
  },
  schemes: {
    banner: "schemes.png",
    body:
      `👵 *पेंशन, छात्रवृत्ति व आयुष्मान कार्ड*\n` +
      `━━━━━━━━━━━━━━━━━━━━\n` +
      `💰 *1. सामाजिक सुरक्षा / वृद्धावस्था / विधवा पेंशन:*\n` +
      `• आधार कार्ड, जन आधार कार्ड व बैंक पासबुक\n` +
      `• वार्षिक पेंशन सत्यापन (Biometric e-KYC) तुरंत किया जाता है\n\n` +
      `🏥 *2. आयुष्मान भारत / मुख्यमंत्री आयुष्मान कार्ड:*\n` +
      `• जन आधार कार्ड व आधार से लिंक मोबाइल नंबर\n` +
      `• कार्ड बनते ही तुरंत PVC कार्ड पर प्रिंट पाएं\n\n` +
      `🎓 *3. उत्तर मैट्रिक छात्रवृत्ति (Scholarship):*\n` +
      `• जन आधार, आय प्रमाण पत्र, पिछली मार्कशीट व फीस रसीद`,
  },
  banking: {
    banner: "banking.png",
    body:
      `🏦 *बैंकिंग, AEPS व बिल भुगतान सेवा*\n` +
      `━━━━━━━━━━━━━━━━━━━━\n` +
      `💵 *1. आधार से नगद निकासी (AEPS):*\n` +
      `• Bank of Baroda BC व सभी बैंकों से अंगूठा लगाकर पैसे निकालें\n` +
      `• बैलेंस चेक व मिनी स्टेटमेंट की सुविधा\n\n` +
      `📲 *2. मनी ट्रांसफर (DMT):*\n` +
      `• भारत के किसी भी बैंक खाते में तुरंत सुरक्षित पैसे भेजें\n\n` +
      `🧾 *3. बिल व रिचार्ज भुगतान:*\n` +
      `• बिजली बिल, पानी बिल, मोबाइल, DTH व फास्टैग रिचार्ज\n` +
      `• _हर भुगतान की पक्की रसीद तुरंत प्राप्त करें_`,
  },
  csc: {
    banner: "csc.png",
    body:
      `💻 *CSC Academy व कंप्यूटर कोर्स*\n` +
      `━━━━━━━━━━━━━━━━━━━━\n` +
      `🎓 *उपलब्ध प्रमाणित कोर्स:*\n` +
      `• *RS-CIT* (राजस्थान सरकार की भर्तियों के लिए अनिवार्य)\n` +
      `• *Basic Computer & MS Office* (Word, Excel, PowerPoint)\n` +
      `• *Tally Prime with GST* व टाइपिंग कोर्स\n\n` +
      `📋 *एडमिशन के लिए दस्तावेज़:*\n` +
      `• 10वीं की मार्कशीट, आधार कार्ड व 2 पासपोर्ट फोटो\n\n` +
      `📞 *नए बैच व फीस की जानकारी के लिए कॉल करें:* *7849940660*`,
  },
  contact: {
    banner: "contact.png",
    body:
      `📍 *STAR E-MITRA — पता, समय व संपर्क*\n` +
      `━━━━━━━━━━━━━━━━━━━━\n` +
      `🏪 *दुकान का नाम:* STAR E-MITRA & CSC CENTER\n` +
      `🗺️ *पता:* बड़े गणेश मंदिर वाली गली, कृष्णपुरी, मदनगंज, किशनगढ़ (अजमेर)\n\n` +
      `⏰ *खुलने का समय:* सुबह 9:00 बजे से रात 8:00 बजे तक\n` +
      `📞 *सीधी बात / WhatsApp:* *+91 78499-40660*\n` +
      `🌐 *वेबसाइट:* https://shekh-firoz.netlify.app/\n\n` +
      `👇 _नीचे गूगल मैप लोकेशन भी भेजी गई है, उस पर टैप करके सीधे दुकान तक आएं!_`,
  },
};

// ============================================================================
// 4. WhatsApp Cloud API Helper Functions
// ============================================================================
const processedMessages = new Set();

async function sendWhatsAppPayload(payload) {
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

// इमेज बैनर + इंटरैक्टिव बटन वाला रिप्लाई कार्ड भेजना
async function sendVisualCard(to, bannerFile, bodyText, buttons) {
  await sendWhatsAppPayload({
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
      footer: { text: "STAR E-MITRA • किशनगढ़ • 📞 7849940660" },
      action: { buttons },
    },
  });
}

// मुख्य इंटरैक्टिव सर्विस मेनू भेजना
async function sendMainMenu(to, customIntro) {
  const introText =
    customIntro ||
    `🙏 *नमस्ते! STAR E-MITRA (किशनगढ़) में आपका हार्दिक स्वागत है।*\n\n` +
      `आप घर बैठे किसी भी सरकारी योजना, नई नौकरी या प्रमाण पत्र के दस्तावेज़ों की जानकारी ले सकते हैं।\n\n` +
      `👇 *नीचे "📋 सेवाएँ चुनें" बटन दबाकर अपना विषय चुनें:*`;

  await sendWhatsAppPayload({
    messaging_product: "whatsapp",
    to,
    type: "interactive",
    interactive: {
      type: "list",
      header: { type: "text", text: "⭐ STAR E-MITRA • 24×7 हेल्पडेस्क" },
      body: { text: introText.slice(0, 1020) },
      footer: { text: "सीधी बात: 7849940660 • Krishnapuri, Kishangarh" },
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
                id: "birth_marriage",
                title: "📜 जन्म व विवाह प्रमाण",
                description: "जन्म, मृत्यु व विवाह प्रमाण पत्र दस्तावेज़",
              },
              {
                id: "certificates",
                title: "📄 आय / जाति / मूल",
                description: "आय, जाति, मूल निवास व EWS प्रमाण पत्र",
              },
            ],
          },
          {
            title: "डिजिटल कार्ड, योजना व बैंकिंग",
            rows: [
              {
                id: "cards",
                title: "🪪 जन आधार, पैन व PVC",
                description: "नया कार्ड, सुधार व तुरंत HD PVC प्रिंट",
              },
              {
                id: "passport",
                title: "🛂 पासपोर्ट व ड्राइविंग",
                description: "पासपोर्ट आवेदन व RTO लाइसेंस जानकारी",
              },
              {
                id: "schemes",
                title: "👵 पेंशन व आयुष्मान",
                description: "वृद्धावस्था पेंशन, छात्रवृत्ति व आयुष्मान कार्ड",
              },
              {
                id: "banking",
                title: "🏦 बैंकिंग व AEPS सेवा",
                description: "आधार से नगद निकासी, मनी ट्रांसफर व बिल",
              },
              {
                id: "csc",
                title: "💻 RS-CIT कंप्यूटर कोर्स",
                description: "RS-CIT, Tally व कंप्यूटर कोर्स एडमिशन",
              },
              {
                id: "contact",
                title: "📍 दुकान पता व लोकेशन",
                description: "दुकान का समय, मैप लोकेशन व कॉल नंबर",
              },
            ],
          },
        ],
      },
    },
  });
}

// कैटेगरी के हिसाब से सही इमेज कार्ड भेजना
async function handleCategorySelection(to, categoryId) {
  if (categoryId === "menu") {
    return sendMainMenu(to);
  }

  if (categoryId === "jobs") {
    return sendVisualCard(to, "jobs.png", getJobsText(), [
      { type: "reply", reply: { id: "menu", title: "🏠 मुख्य मेनू" } },
      { type: "reply", reply: { id: "certificates", title: "📄 प्रमाण पत्र" } },
      { type: "reply", reply: { id: "contact", title: "📍 दुकान लोकेशन" } },
    ]);
  }

  const card = SERVICE_CARDS[categoryId];
  if (!card) {
    return sendMainMenu(to);
  }

  const buttons =
    categoryId === "contact"
      ? [
          { type: "reply", reply: { id: "menu", title: "🏠 मुख्य मेनू" } },
          { type: "reply", reply: { id: "jobs", title: "🔥 नई नौकरियाँ" } },
          { type: "reply", reply: { id: "cards", title: "🪪 कार्ड सेवाएँ" } },
        ]
      : [
          { type: "reply", reply: { id: "menu", title: "🏠 मुख्य मेनू" } },
          { type: "reply", reply: { id: "jobs", title: "🔥 नई नौकरियाँ" } },
          { type: "reply", reply: { id: "contact", title: "📍 दुकान लोकेशन" } },
        ];

  await sendVisualCard(to, card.banner, card.body, buttons);

  // अगर ग्राहक ने दुकान लोकेशन चुनी है तो असली WhatsApp मैप पिन भी भेजें
  if (categoryId === "contact") {
    await sendWhatsAppPayload({
      messaging_product: "whatsapp",
      to,
      type: "location",
      location: {
        latitude: 26.5867,
        longitude: 74.8565,
        name: "STAR E-MITRA & CSC CENTER",
        address:
          "Bade Ganesh Mandir Wali Gali, Krishnapuri, Madanganj, Kishangarh, Ajmer",
      },
    });
  }
}

// फ्री Gemini AI से कस्टमर के विशेष सवाल का जवाब पाना (यदि GEMINI_API_KEY सेट हो)
async function askGeminiAssistant(userQuestion) {
  if (!GEMINI_API_KEY) return null;
  try {
    const prompt =
      `Tum "STAR E-MITRA & CSC CENTER" (Kishangarh, Ajmer, Rajasthan) ke polite, helpful WhatsApp assistant ho. ` +
      `Shop owner: Shekh Firoz, Direct Call/WhatsApp: 7849940660, Address: Bade Ganesh Mandir Wali Gali, Krishnapuri, Madanganj, Kishangarh. ` +
      `Customer ka sawal: "${userQuestion}". ` +
      `Is sawal ka saral, sammanjanak aur sateek Hindi (ya Hinglish) mein WhatsApp format (*bold* aur bullet points ke saath) chhota jawab do (max 650 characters). ` +
      `Aakhir mein likho ki adhik jankari ke liye STAR E-MITRA Kishangarh par sampark karein.`;

    const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${GEMINI_API_KEY}`;
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
      }),
    });
    const data = await res.json();
    return data?.candidates?.[0]?.content?.parts?.[0]?.text || null;
  } catch (err) {
    console.error("Gemini AI Error:", err.message);
    return null;
  }
}

// कस्टमर के टाइप किए गए मैसेज से विषय पहचानना
function detectKeywordIntent(text) {
  const q = text.toLowerCase();
  if (/^(hi|hii|hello|hey|namaste|ram ram|salam|menu|start|help|हाय|नमस्ते)$/i.test(q.trim())) {
    return "welcome";
  }
  if (/(job|jobs|vacancy|bharti|naukri|form|exam|admit|otr|ssc|police|patwari|reet|नौकरी|भर्ती|वैकेंसी)/.test(q)) {
    return "jobs";
  }
  if (/(birth|death|marriage|janm|mrityu|shadi|vivah|जन्म|मृत्यु|विवाह|शादी)/.test(q)) {
    return "birth_marriage";
  }
  if (/(aay|income|jati|caste|mool|domicile|ews|praman|certificate|आय|जाति|मूल|प्रमाण)/.test(q)) {
    return "certificates";
  }
  if (/(pan|jan aadhaar|janaadhaar|pvc|card|voter|aadhaar|पैन|जन आधार|कार्ड)/.test(q)) {
    return "cards";
  }
  if (/(passport|licence|license|driving|rto|पासपोर्ट|लाइसेंस)/.test(q)) {
    return "passport";
  }
  if (/(pension|scholarship|ayushman|chiranjeevi|yojana|पेंशन|छात्रवृत्ति|आयुष्मान)/.test(q)) {
    return "schemes";
  }
  if (/(bank|aeps|paisa|cash|transfer|bill|bijli|pani|recharge|बैंक|पैसे|बिल)/.test(q)) {
    return "banking";
  }
  if (/(rscit|rs-cit|computer|tally|course|csc|कंप्यूटर|कोर्स)/.test(q)) {
    return "csc";
  }
  if (/(address|location|pata|time|timing|contact|number|kaha|पता|लोकेशन|कहाँ|समय)/.test(q)) {
    return "contact";
  }
  return "ai_or_menu";
}

// ============================================================================
// 5. Routes & Meta Webhook Handler
// ============================================================================
app.get("/", (req, res) => {
  res.send("Star E-Mitra Smart Visual Bot v2.0 is running!");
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

    // डुप्लीकेट मैसेज रोकना
    if (processedMessages.has(msg.id)) return;
    processedMessages.add(msg.id);
    if (processedMessages.size > 500) {
      const firstKey = processedMessages.values().next().value;
      processedMessages.delete(firstKey);
    }

    const from = msg.from;

    // 1. जब ग्राहक लिस्ट या बटन पर टैप करे
    if (msg.type === "interactive") {
      const choice =
        msg.interactive?.list_reply?.id || msg.interactive?.button_reply?.id;
      return await handleCategorySelection(from, choice);
    }

    // 2. जब ग्राहक कोई टेक्स्ट मैसेज लिखे
    if (msg.type === "text") {
      const userText = msg.text?.body || "";
      const intent = detectKeywordIntent(userText);

      if (intent === "welcome") {
        await sendVisualCard(
          from,
          "welcome.png",
          `🙏 *नमस्ते! STAR E-MITRA (किशनगढ़) में आपका स्वागत है।*\n` +
            `━━━━━━━━━━━━━━━━━━━━\n` +
            `यहाँ आपको *सरकारी नौकरी, जन्म/विवाह/जाति प्रमाण पत्र, जन आधार, पैन कार्ड, पासपोर्ट, पेंशन व बैंकिंग* की हर जानकारी घर बैठे मिलेगी।\n\n` +
            `👇 *नीचे दिए बटन दबाएं या नीचे मेनू से अपनी सेवा चुनें:*`,
          [
            { type: "reply", reply: { id: "jobs", title: "🔥 नई नौकरियाँ" } },
            { type: "reply", reply: { id: "certificates", title: "📄 प्रमाण पत्र" } },
            { type: "reply", reply: { id: "contact", title: "📍 दुकान लोकेशन" } },
          ]
        );
        return await sendMainMenu(from, "👇 *सभी सेवाओं की पूरी सूची यहाँ से खोलें:*");
      }

      if (intent !== "ai_or_menu") {
        return await handleCategorySelection(from, intent);
      }

      // अगर कोई विशेष सवाल पूछा गया है तो Gemini AI से जवाब दें
      const aiReply = await askGeminiAssistant(userText);
      if (aiReply) {
        return await sendVisualCard(
          from,
          "welcome.png",
          `🤖 *STAR E-MITRA स्मार्ट सहायक*\n━━━━━━━━━━━━━━━━━━━━\n${aiReply}`,
          [
            { type: "reply", reply: { id: "menu", title: "🏠 मुख्य मेनू" } },
            { type: "reply", reply: { id: "jobs", title: "🔥 नई नौकरियाँ" } },
            { type: "reply", reply: { id: "contact", title: "📍 दुकान लोकेशन" } },
          ]
        );
      }

      // यदि AI की सेट नहीं है तो दोस्ताना संदेश के साथ मेनू दिखाएं
      return await sendMainMenu(
        from,
        `🙏 आपके संदेश के लिए धन्यवाद!\n\nसटीक जानकारी और दस्तावेज़ों की सूची देखने के लिए नीचे *"📋 सेवाएँ चुनें"* पर टैप करें, या सीधी बात के लिए *7849940660* पर कॉल करें:`
      );
    }

    // 3. अगर ग्राहक कोई फोटो या डॉक्यूमेंट भेजे
    await sendVisualCard(
      from,
      "welcome.png",
      `📎 *आपका डॉक्यूमेंट/फोटो प्राप्त हुआ!*\n━━━━━━━━━━━━━━━━━━━━\nयदि आपने किसी फॉर्म या प्रिंट के लिए डॉक्यूमेंट भेजा है, तो कृपया अपना नाम और काम लिखकर भेजें या *7849940660* पर संपर्क करें।`,
      [
        { type: "reply", reply: { id: "menu", title: "🏠 मुख्य मेनू" } },
        { type: "reply", reply: { id: "contact", title: "📍 दुकान लोकेशन" } },
      ]
    );
  } catch (err) {
    console.error("Webhook Error:", err);
  }
});

ensureBannersExist().then(() => {
  app.listen(PORT, () =>
    console.log(`Star E-Mitra Visual Bot v2.0 live on port ${PORT}`)
  );
});