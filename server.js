const express = require("express");
const app = express();
app.use(express.json());

const PORT = process.env.PORT || 3000;
const WHATSAPP_TOKEN = process.env.WHATSAPP_TOKEN;
const PHONE_NUMBER_ID = process.env.PHONE_NUMBER_ID;
const VERIFY_TOKEN = process.env.VERIFY_TOKEN || "staremitra2026";

// WhatsApp Cloud API par message bhejne ka function
async function sendWhatsAppMessage(payload) {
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

// Main Interactive Menu bhejne ka function (100% Free Service Reply)
async function sendMainMenu(to) {
  await sendWhatsAppMessage({
    messaging_product: "whatsapp",
    to,
    type: "interactive",
    interactive: {
      type: "list",
      header: { type: "text", text: "STAR E-MITRA, Kishangarh" },
      body: {
        text: "🙏 Namaste! STAR E-MITRA mein aapka swagat hai.\n\nNeeche diye gaye button par tap karke apni service chunein:",
      },
      footer: { text: "24×7 Auto Helpdesk • Call: 7849940660" },
      action: {
        button: "Services Dekhein",
        sections: [
          {
            title: "Hamari Pramukh Sevayein",
            rows: [
              {
                id: "cert",
                title: "Aay / Jati / Mool Niwas",
                description: "Sarkari praman patra ke zaroori documents",
              },
              {
                id: "cards",
                title: "PAN / Passport / PVC",
                description: "Naya card, correction aur PVC print",
              },
              {
                id: "bank",
                title: "Banking & AEPS",
                description: "Aadhaar withdrawal, money transfer, bill pay",
              },
              {
                id: "csc",
                title: "CSC & Computer Courses",
                description: "RS-CIT aur CSC Academy admission jankari",
              },
              {
                id: "contact",
                title: "Shop Address & Contact",
                description: "Dukan ka pata, samay aur direct call",
              },
            ],
          },
        ],
      },
    },
  });
}

// Har menu option ka detail reply
const REPLIES = {
  cert:
    "📄 *Aay / Jati / Mool Niwas Praman Patra*\n\nZaroori Documents:\n• Aadhaar Card & Jan Aadhaar Card\n• 2 Passport Size Photo\n• Ration Card / Voter ID\n• School Marksheet (Jati/Mool ke liye)\n• 2 Gazetted Officer ke sign wala form\n\n👉 Main Menu ke liye *Hi* bhejein.",
  cards:
    "🪪 *PAN Card / Passport / PVC Card*\n\n• *Naya PAN / Correction:* Aadhaar Card + 2 Photo\n• *Passport Apply:* Aadhaar + PAN + 10th Marksheet\n• *HD PVC Card Print:* Aadhaar, PAN, Voter, RC, Ayushman turant print uplabdh.\n\n👉 Main Menu ke liye *Hi* bhejein.",
  bank:
    "🏦 *Banking & Money Transfer Services*\n\n• Bank of Baroda BC & sabhi bankon ka Aadhaar (AEPS) cash withdrawal\n• Domestic Money Transfer (DMT)\n• Bijli, Pani, Mobile & DTH Bill Payment\n\n👉 Main Menu ke liye *Hi* bhejein.",
  csc:
    "💻 *CSC Academy & Computer Courses*\n\n• RS-CIT, Basic Computer, Tally aur skill courses\n• Admission Documents: 10th Marksheet, Aadhaar Card, 2 Photo\n\nFees aur naye batch ke liye call/WhatsApp karein: *7849940660*\n\n👉 Main Menu ke liye *Hi* bhejein.",
  contact:
    "📍 *STAR E-MITRA — Address & Timing*\n\nBade Ganesh Mandir Wali Gali, Krishnapuri, Madanganj, Kishangarh (Ajmer)\n\n⏰ Samay: Subah 9:00 baje se Shaam 8:00 baje tak\n📞 Direct Call / WhatsApp: *+91 78499-40660*\n🌐 Website: https://shekh-firoz.netlify.app/",
};

// 1. Health check (Render par live check karne ke liye)
app.get("/", (req, res) => {
  res.send("Star E-Mitra WhatsApp Bot is running!");
});

// 2. Meta Webhook Verification
app.get("/webhook", (req, res) => {
  const mode = req.query["hub.mode"];
  const token = req.query["hub.verify_token"];
  const challenge = req.query["hub.challenge"];

  if (mode === "subscribe" && token === VERIFY_TOKEN) {
    return res.status(200).send(challenge);
  }
  return res.sendStatus(403);
});

// 3. Incoming Customer Messages handle karna
app.post("/webhook", async (req, res) => {
  res.sendStatus(200); // Meta ko turant OK bhejein

  try {
    const value = req.body?.entry?.[0]?.changes?.[0]?.value;
    const msg = value?.messages?.[0];
    if (!msg) return; // Delivery/Read receipts ko ignore karein

    const from = msg.from;

    if (msg.type === "interactive") {
      const choice =
        msg.interactive?.list_reply?.id || msg.interactive?.button_reply?.id;
      const replyText = REPLIES[choice];
      if (replyText) {
        await sendWhatsAppMessage({
          messaging_product: "whatsapp",
          to: from,
          type: "text",
          text: { body: replyText },
        });
      }
    } else if (msg.type === "text") {
      await sendMainMenu(from);
    }
  } catch (err) {
    console.error("Webhook Error:", err);
  }
});

app.listen(PORT, () => console.log(`Bot server live on port ${PORT}`));