import type { FactKey, FactProvenance } from "@/lib/types/facts";

export type Lang = "en" | "hi" | "mr";

export type TranslationEntry = {
  en: string;
  hi: string;
  mr: string;
};

export const DICTIONARY = {
  // Brand & Header
  "brand.name": {
    en: "Schemio",
    hi: "Schemio",
    mr: "Schemio",
  },
  "copilot.title": {
    en: "Co-Pilot",
    hi: "सह-सलाहकार",
    mr: "सह-सल्लागार",
  },
  "copilot.backToHome": {
    en: "Back to Schemio home",
    hi: "होम पेज पर लौटें",
    mr: "मुख्य पृष्ठावर परत जा",
  },
  "copilot.dashboardLink": {
    en: "Dashboard",
    hi: "डैशबोर्ड",
    mr: "डॅशबोर्ड",
  },
  "copilot.languageLabel": {
    en: "Change language",
    hi: "भाषा बदलें",
    mr: "भाषा बदला",
  },
  "copilot.themeToDark": {
    en: "Switch to night mode",
    hi: "रात्रि मोड चालू करें",
    mr: "रात्र मोड सुरू करा",
  },
  "copilot.themeToLight": {
    en: "Switch to day mode",
    hi: "दिन मोड चालू करें",
    mr: "दिवस मोड सुरू करा",
  },
  "copilot.caregiverLabel": {
    en: "Caregiver mode",
    hi: "देखभालकर्ता मोड",
    mr: "काळजीवाहक मोड",
  },
  "copilot.caregiverShort": {
    en: "Caregiver",
    hi: "देखभालकर्ता",
    mr: "काळजीवाहक",
  },
  "copilot.caregiverHint": {
    en: "Questions phrased for someone helping a family member",
    hi: "परिवार के सदस्य की मदद करने वालों के लिए प्रश्न",
    mr: "कुटुंबातील सदस्यासाठी मदत करणाऱ्यांसाठी प्रश्न",
  },
  "copilot.newChat": {
    en: "New check",
    hi: "नई जाँच",
    mr: "नवीन तपासणी",
  },

  // Mobile Tablist
  "tabs.label": {
    en: "Co-Pilot workspace views",
    hi: "सह-सलाहकार दृश्य",
    mr: "सह-सल्लागार विभाग",
  },
  "tabs.chat": {
    en: "Chat",
    hi: "चैट",
    mr: "चॅट",
  },
  "tabs.results": {
    en: "Results",
    hi: "परिणाम",
    mr: "निकाल",
  },
  "tabs.resultsUpdated": {
    en: "{count} updated",
    hi: "{count} अपडेट",
    mr: "{count} अद्ययावत",
  },

  // Chat Pane
  "chat.logLabel": {
    en: "Eligibility conversation",
    hi: "पात्रता बातचीत",
    mr: "पात्रता संवाद",
  },
  "chat.composerLabel": {
    en: "Describe your situation or answer the question",
    hi: "अपनी स्थिति लिखें या प्रश्न का उत्तर दें",
    mr: "तुमची परिस्थिती लिहा किंवा प्रश्नाचे उत्तर द्या",
  },
  "chat.placeholder1": {
    en: "Type your answer or situation…",
    hi: "अपना उत्तर या स्थिति लिखें…",
    mr: "तुमचे उत्तर किंवा परिस्थिती लिहा…",
  },
  "chat.placeholder2": {
    en: "e.g. 62yo widow in Maharashtra, ₹60k income…",
    hi: "उदा. महाराष्ट्र में 62 वर्ष, ₹60,000 आय…",
    mr: "उदा. महाराष्ट्रातील 62 वर्षे, ₹60,000 उत्पन्न…",
  },
  "chat.placeholder3": {
    en: "e.g. 80% locomotor disability, no four-wheeler…",
    hi: "उदा. 80% लोकोमोटर दिव्यांगता, चार पहिया वाहन नहीं…",
    mr: "उदा. 80% लोकोमोटर दिव्यांगत्व, चारचाकी वाहन नाही…",
  },
  "chat.hint": {
    en: "Press Enter to send",
    hi: "भेजने के लिए Enter दबाएँ",
    mr: "पाठवण्यासाठी Enter दाबा",
  },
  "chat.notedPrefix": {
    en: "Noted: {items}",
    hi: "दर्ज किया: {items}",
    mr: "नोंदवले: {items}",
  },
  "chat.whyAsking": {
    en: "Why I'm asking: {schemes}",
    hi: "मैं यह क्यों पूछ रहा हूँ: {schemes}",
    mr: "मी हे का विचारत आहे: {schemes}",
  },
  "chat.chipsGroupLabel": {
    en: "Quick reply options",
    hi: "त्वरित उत्तर विकल्प",
    mr: "जलद उत्तर पर्याय",
  },
  "chat.notSure": {
    en: "Not sure",
    hi: "पता नहीं",
    mr: "खात्री नाही",
  },
  "chat.skippedNote": {
    en: "Skipped for now",
    hi: "अभी के लिए छोड़ा गया",
    mr: "सध्यासाठी वगळले",
  },
  "chat.readAloud": {
    en: "Read aloud",
    hi: "बोलकर सुनाएँ",
    mr: "वाचून दाखवा",
  },
  "chat.readAloudOn": {
    en: "Read aloud on",
    hi: "बोलकर सुनाना चालू",
    mr: "वाचून दाखवणे सुरू",
  },
  "chat.readAloudOff": {
    en: "Read aloud off",
    hi: "बोलकर सुनाना बंद",
    mr: "वाचून दाखवणे बंद",
  },
  "chat.speakBubble": {
    en: "Play message aloud",
    hi: "संदेश बोलकर सुनें",
    mr: "संदेश ऐका",
  },
  "chat.stopSpeaking": {
    en: "Stop audio playback",
    hi: "ऑडियो रोकें",
    mr: "ऑडिओ थांबवा",
  },
  "chat.retry": {
    en: "Retry",
    hi: "पुनः प्रयास करें",
    mr: "पुन्हा प्रयत्न करा",
  },
  "chat.sending": {
    en: "Checking rules…",
    hi: "नियम जाँच रहे हैं…",
    mr: "नियम तपासत आहोत…",
  },
  "chat.reviewReady": {
    en: "Your eligibility summary is ready. Review and approve your facts on the right to generate your action plan.",
    hi: "आपका पात्रता सारांश तैयार है। कार्ययोजना बनाने के लिए दाईं ओर अपने तथ्यों की समीक्षा और पुष्टि करें।",
    mr: "तुमचा पात्रता सारांश तयार आहे. कृती आराखडा तयार करण्यासाठी उजवीकडील माहिती तपासून पुष्टी करा.",
  },
  "chat.starterPrompt": {
    en: "Tell me a bit about yourself or tap a quick option below — I'll check official rules immediately.",
    hi: "अपने बारे में थोड़ा बताएँ या नीचे दिए विकल्प चुनें — मैं तुरंत आधिकारिक नियमों से जाँच करूँगा।",
    mr: "तुमच्याबद्दल थोडे सांगा किंवा खालील पर्याय निवडा — मी लगेच अधिकृत नियमांनुसार तपासतो.",
  },
  "chat.needsConfirmationPrefix": {
    en: "Please double-check: {items}",
    hi: "कृपया दोबारा जाँचें: {items}",
    mr: "कृपया पुन्हा तपासा: {items}",
  },
  "chat.extractionWarning": {
    en: "Couldn't read details automatically from that message. Try rephrasing or use the quick options below.",
    hi: "इस संदेश से जानकारी स्वतः नहीं पढ़ी जा सकी। कृपया सरल शब्दों में लिखें या नीचे के विकल्प चुनें।",
    mr: "या संदेशातील माहिती आपोआप वाचता आली नाही. कृपया सोप्या शब्दांत लिहा किंवा खालील पर्याय निवडा.",
  },
  "chat.emptyHint": {
    en: "Your facts and official scheme verdicts appear here as soon as you share one detail.",
    hi: "जैसे ही आप एक जानकारी साझा करेंगे, आपके तथ्य और आधिकारिक पात्रता परिणाम यहाँ दिखेंगे।",
    mr: "तुम्ही एक माहिती सांगताच तुमची तथ्ये आणि अधिकृत पात्रता निकाल येथे दिसतील.",
  },
  "chat.starterTitle": {
    en: "Start with one detail",
    hi: "एक जानकारी से शुरुआत करें",
    mr: "एका माहितीतून सुरुवात करा",
  },

  // Voice labels
  "voice.start": {
    en: "Speak in English, Hindi, or Marathi",
    hi: "हिंदी, मराठी या अंग्रेज़ी में बोलें",
    mr: "मराठी, हिंदी किंवा इंग्रजीत बोला",
  },
  "voice.stop": {
    en: "Stop voice recording",
    hi: "वॉइस रिकॉर्डिंग रोकें",
    mr: "व्हॉइस रेकॉर्डिंग थांबवा",
  },
  "voice.processing": {
    en: "Processing voice… click to cancel",
    hi: "आवाज़ प्रोसेस हो रही है… रद्द करने के लिए दबाएँ",
    mr: "आवाज तपासत आहे… रद्द करण्यासाठी दाबा",
  },
  "voice.unavailable": {
    en: "Voice input unavailable — configure SARVAM_API_KEY",
    hi: "वॉइस इनपुट उपलब्ध नहीं है — SARVAM_API_KEY जोड़ें",
    mr: "व्हॉइस इनपुट उपलब्ध नाही — SARVAM_API_KEY जोडा",
  },
  "voice.listening": {
    en: "Listening… tap stop when done",
    hi: "सुन रहा है… बोलने के बाद रोकें",
    mr: "ऐकत आहे… बोलून झाल्यावर थांबवा",
  },
  "voice.processingShort": {
    en: "Processing…",
    hi: "प्रोसेस हो रहा है…",
    mr: "प्रक्रिया सुरू…",
  },
  "voice.captured": {
    en: "Voice captured",
    hi: "आवाज़ दर्ज की गई",
    mr: "आवाज नोंदवला",
  },

  // Errors
  "error.sessionCreate": {
    en: "Could not start a Co-Pilot session. Check your connection and retry.",
    hi: "सह-सलाहकार सत्र शुरू नहीं हो सका। इंटरनेट कनेक्शन जाँचें और पुनः प्रयास करें।",
    mr: "सह-सल्लागार सत्र सुरू झाले नाही. कनेक्शन तपासून पुन्हा प्रयत्न करा.",
  },
  "error.turnFailed": {
    en: "Could not check that message. Check your connection and retry.",
    hi: "यह संदेश जाँचा नहीं जा सका। इंटरनेट कनेक्शन जाँचें और पुनः प्रयास करें।",
    mr: "हा संदेश तपासता आला नाही. कनेक्शन तपासून पुन्हा प्रयत्न करा.",
  },
  "error.rateLimited": {
    en: "Too many messages sent quickly. Wait a few seconds and retry.",
    hi: "बहुत जल्दी कई संदेश भेजे गए। कुछ सेकंड रुकें और पुनः प्रयास करें।",
    mr: "खूप लवकर अनेक संदेश पाठवले गेले. काही सेकंद थांबून पुन्हा प्रयत्न करा.",
  },
  "error.schemesLoad": {
    en: "Could not load official schemes. Check your connection and retry.",
    hi: "आधिकारिक योजनाएँ लोड नहीं हो सकीं। इंटरनेट कनेक्शन जाँचें और पुनः प्रयास करें।",
    mr: "अधिकृत योजना लोड झाल्या नाहीत. कनेक्शन तपासून पुन्हा प्रयत्न करा.",
  },

  // Results Pane — Facts Panel
  "facts.heading": {
    en: "Captured facts",
    hi: "दर्ज की गई जानकारी",
    mr: "नोंदवलेली माहिती",
  },
  "facts.count": {
    en: "{count} saved",
    hi: "{count} दर्ज",
    mr: "{count} नोंदवले",
  },
  "facts.empty": {
    en: "No facts captured yet. Reply in the chat or tap a starter chip to begin.",
    hi: "अभी तक कोई जानकारी दर्ज नहीं है। शुरू करने के लिए चैट में लिखें या विकल्प चुनें।",
    mr: "अजून कोणतीही माहिती नोंदलेली नाही. सुरुवात करण्यासाठी चॅटमध्ये लिहा किंवा पर्याय निवडा.",
  },
  "facts.edit": {
    en: "Edit {label}",
    hi: "{label} बदलें",
    mr: "{label} बदला",
  },
  "facts.remove": {
    en: "Remove {label}",
    hi: "{label} हटाएँ",
    mr: "{label} काढा",
  },
  "facts.save": {
    en: "Save",
    hi: "सहेजें",
    mr: "जतन करा",
  },
  "facts.cancel": {
    en: "Cancel",
    hi: "रद्द करें",
    mr: "रद्द करा",
  },
  "facts.booleanYes": {
    en: "Yes",
    hi: "हाँ",
    mr: "होय",
  },
  "facts.booleanNo": {
    en: "No",
    hi: "नहीं",
    mr: "नाही",
  },
  "provenance.llm_extracted": {
    en: "You said",
    hi: "आपने कहा",
    mr: "तुम्ही सांगितले",
  },
  "provenance.chip_selected": {
    en: "Tapped",
    hi: "चुना गया",
    mr: "निवडले",
  },
  "provenance.user_verified": {
    en: "Verified",
    hi: "सत्यापित",
    mr: "पडताळलेले",
  },

  // Results Pane — Verdicts & Scheme Cards
  "schemes.heading": {
    en: "Scheme verdicts",
    hi: "योजना पात्रता परिणाम",
    mr: "योजना पात्रता निकाल",
  },
  "schemes.liveSummary": {
    en: "{eligible} eligible, {needsInfo} need info, {ineligible} not eligible",
    hi: "{eligible} पात्र, {needsInfo} जानकारी चाहिए, {ineligible} अपात्र",
    mr: "{eligible} पात्र, {needsInfo} माहिती आवश्यक, {ineligible} अपात्र",
  },
  "verdict.eligible": {
    en: "Eligible",
    hi: "पात्र",
    mr: "पात्र",
  },
  "verdict.needsInfo": {
    en: "Needs info",
    hi: "जानकारी चाहिए",
    mr: "माहिती आवश्यक",
  },
  "verdict.ineligible": {
    en: "Not eligible",
    hi: "अपात्र",
    mr: "अपात्र",
  },
  "mode.online": {
    en: "Online",
    hi: "ऑनलाइन",
    mr: "ऑनलाइन",
  },
  "mode.hybrid": {
    en: "Hybrid",
    hi: "हाइब्रिड",
    mr: "हायब्रिड",
  },
  "mode.inPerson": {
    en: "1 Visit",
    hi: "1 बार जाएँ",
    mr: "1 भेट",
  },
  "scheme.levelCentral": {
    en: "Central",
    hi: "केंद्र",
    mr: "केंद्र",
  },
  "scheme.levelState": {
    en: "State",
    hi: "राज्य",
    mr: "राज्य",
  },
  "scheme.whyProof": {
    en: "Why / rule proof",
    hi: "क्यों / नियम प्रमाण",
    mr: "का / नियम पुरावा",
  },
  "scheme.passedRules": {
    en: "Passed rules",
    hi: "सफल नियम",
    mr: "पूर्ण नियम",
  },
  "scheme.failedRules": {
    en: "Blocking rules",
    hi: "बाधक नियम",
    mr: "अडथळा आणणारे नियम",
  },
  "scheme.fixableGaps": {
    en: "Fixable gaps",
    hi: "सुधार योग्य कमियाँ",
    mr: "दुरुस्त करण्याजोग्या त्रुटी",
  },
  "scheme.missingPrefix": {
    en: "Missing: {items}",
    hi: "लापता जानकारी: {items}",
    mr: "अपूर्ण माहिती: {items}",
  },
  "scheme.verifiedOn": {
    en: "Verified {date}",
    hi: "सत्यापित {date}",
    mr: "पडताळणी {date}",
  },
  "scheme.unverifiedNote": {
    en: "Pending final GR check",
    hi: "अंतिम GR जाँच लंबित",
    mr: "अंतिम GR तपासणी बाकी",
  },
  "scheme.officialSource": {
    en: "Official source",
    hi: "आधिकारिक स्रोत",
    mr: "अधिकृत स्रोत",
  },
  "scheme.officialPortal": {
    en: "Open portal",
    hi: "पोर्टल खोलें",
    mr: "पोर्टल उघडा",
  },
  "scheme.deadlineRolling": {
    en: "Rolling",
    hi: "सतत खुला",
    mr: "सतत खुले",
  },
  "scheme.loading": {
    en: "Loading official schemes…",
    hi: "आधिकारिक योजनाएँ लोड हो रही हैं…",
    mr: "अधिकृत योजना लोड होत आहेत…",
  },

  // Pivots
  "pivots.heading": {
    en: "Alternative schemes to consider",
    hi: "वैकल्पिक योजनाएँ देखें",
    mr: "पर्यायी योजना पहा",
  },
  "pivots.message": {
    en: "Not eligible for {from} because of {clause}. You may qualify for {to}.",
    hi: "{clause} के कारण {from} के लिए अपात्र। आप {to} के लिए पात्र हो सकते हैं।",
    mr: "{clause} मुळे {from} साठी अपात्र. तुम्ही {to} साठी पात्र असू शकता.",
  },
  "pivots.viewScheme": {
    en: "View {scheme}",
    hi: "{scheme} देखें",
    mr: "{scheme} पहा",
  },

  // Sticky Footer & Review Stub
  "review.cta": {
    en: "Review & approve facts",
    hi: "तथ्यों की समीक्षा व पुष्टि करें",
    mr: "माहिती तपासा व पुष्टी करा",
  },
  "review.ctaHint": {
    en: "Answer a few questions or find an eligible scheme to continue",
    hi: "आगे बढ़ने के लिए कुछ प्रश्नों के उत्तर दें या एक पात्र योजना खोजें",
    mr: "पुढे जाण्यासाठी काही प्रश्नांची उत्तरे द्या किंवा पात्र योजना शोधा",
  },
  "review.stubTitle": {
    en: "Fact review & approval",
    hi: "तथ्य समीक्षा व स्वीकृति",
    mr: "माहिती तपासणी व मंजुरी",
  },
  "review.stubSubtitle": {
    en: "Coming next — the pre-flight human approval gate and shareable action plan will appear here.",
    hi: "जल्द आ रहा है — अंतिम मानव स्वीकृति चरण और साझा करने योग्य कार्ययोजना यहाँ उपलब्ध होगी।",
    mr: "लवकरच येत आहे — अंतिम पडताळणी टप्पा आणि शेअर करता येणारा कृती आराखडा येथे दिसेल.",
  },
  "review.backToCopilot": {
    en: "Back to Co-Pilot",
    hi: "सह-सलाहकार पर लौटें",
    mr: "सह-सल्लागाराकडे परत जा",
  },
  "review.openDashboard": {
    en: "Open Dashboard",
    hi: "डैशबोर्ड खोलें",
    mr: "डॅशबोर्ड उघडा",
  },
} as const satisfies Record<string, TranslationEntry>;

export type TranslationKey = keyof typeof DICTIONARY;

const FACT_LABELS: Record<FactKey, TranslationEntry> = {
  age: { en: "Age", hi: "आयु", mr: "वय" },
  gender: { en: "Gender", hi: "लिंग", mr: "लिंग" },
  state: { en: "State", hi: "राज्य", mr: "राज्य" },
  residence_area: { en: "Area", hi: "क्षेत्र", mr: "परिसर" },
  category: { en: "Category", hi: "वर्ग", mr: "प्रवर्ग" },
  annual_family_income_inr: {
    en: "Annual income",
    hi: "वार्षिक आय",
    mr: "वार्षिक उत्पन्न",
  },
  income_band: { en: "Income band", hi: "आय सीमा", mr: "उत्पन्न गट" },
  is_bpl: { en: "BPL card holder", hi: "BPL परिवार", mr: "BPL कार्डधारक" },
  occupation: { en: "Occupation", hi: "व्यवसाय", mr: "व्यवसाय" },
  owns_agricultural_land: {
    en: "Agricultural land",
    hi: "खेती की ज़मीन",
    mr: "शेतजमीन",
  },
  land_hectares: {
    en: "Land size (ha)",
    hi: "ज़मीन का आकार (हेक्टेयर)",
    mr: "जमीन क्षेत्रफळ (हेक्टर)",
  },
  has_disability: { en: "Has disability", hi: "दिव्यांगता", mr: "दिव्यांगत्व" },
  disability_percentage: {
    en: "Disability %",
    hi: "दिव्यांगता %",
    mr: "दिव्यांगत्व %",
  },
  disability_type: {
    en: "Disability type",
    hi: "दिव्यांगता प्रकार",
    mr: "दिव्यांगत्व प्रकार",
  },
  owns_four_wheeler: {
    en: "Owns four-wheeler",
    hi: "चार पहिया वाहन",
    mr: "चारचाकी वाहन",
  },
  is_income_tax_payer: {
    en: "Income tax payer",
    hi: "आयकर दाता",
    mr: "आयकर दाता",
  },
  has_govt_employee_in_family: {
    en: "Govt employee in family",
    hi: "परिवार में सरकारी नौकरी",
    mr: "कुटुंबात सरकारी कर्मचारी",
  },
  receiving_other_state_pension: {
    en: "Other state pension",
    hi: "अन्य राज्य पेंशन",
    mr: "इतर राज्य पेन्शन",
  },
  months_since_last_aid_received: {
    en: "Months since last aid",
    hi: "पिछली सहायता से माह",
    mr: "मागील मदतीनंतर महिने",
  },
  has_aadhaar: { en: "Aadhaar card", hi: "आधार कार्ड", mr: "आधार कार्ड" },
  has_aadhaar_bank_seeded: {
    en: "Aadhaar–bank seeded",
    hi: "आधार–बैंक लिंक",
    mr: "आधार–बँक जोडणी",
  },
  has_udid_card: { en: "UDID card", hi: "UDID कार्ड", mr: "UDID कार्ड" },
  has_disability_certificate: {
    en: "Disability certificate",
    hi: "दिव्यांगता प्रमाणपत्र",
    mr: "दिव्यांगत्व प्रमाणपत्र",
  },
  has_income_certificate: {
    en: "Income certificate",
    hi: "आय प्रमाणपत्र",
    mr: "उत्पन्न दाखला",
  },
  has_domicile_certificate: {
    en: "Domicile certificate",
    hi: "निवास प्रमाणपत्र",
    mr: "अधिवास दाखला",
  },
  has_ration_card: { en: "Ration card", hi: "राशन कार्ड", mr: "रेशन कार्ड" },
  has_caste_certificate: {
    en: "Caste certificate",
    hi: "जाति प्रमाणपत्र",
    mr: "जात प्रमाणपत्र",
  },
};

const ENUM_VALUE_LABELS: Record<string, TranslationEntry> = {
  male: { en: "Male", hi: "पुरुष", mr: "पुरुष" },
  female: { en: "Female", hi: "महिला", mr: "महिला" },
  other: { en: "Other", hi: "अन्य", mr: "इतर" },
  rural: { en: "Rural", hi: "ग्रामीण", mr: "ग्रामीण" },
  urban: { en: "Urban", hi: "शहरी", mr: "शहरी" },
  general: { en: "General", hi: "सामान्य", mr: "खुला" },
  sc: { en: "SC", hi: "SC", mr: "SC" },
  st: { en: "ST", hi: "ST", mr: "ST" },
  obc: { en: "OBC", hi: "OBC", mr: "OBC" },
  nt_vjnt: { en: "NT / VJNT", hi: "NT / VJNT", mr: "NT / VJNT" },
  ews: { en: "EWS", hi: "EWS", mr: "EWS" },
  under_1l: { en: "Under ₹1L", hi: "₹1 लाख से कम", mr: "₹1 लाखापेक्षा कमी" },
  "1l_2_5l": { en: "₹1L – ₹2.5L", hi: "₹1L – ₹2.5L", mr: "₹1L – ₹2.5L" },
  "2_5l_5l": { en: "₹2.5L – ₹5L", hi: "₹2.5L – ₹5L", mr: "₹2.5L – ₹5L" },
  "5l_8l": { en: "₹5L – ₹8L", hi: "₹5L – ₹8L", mr: "₹5L – ₹8L" },
  above_8l: { en: "Above ₹8L", hi: "₹8 लाख से अधिक", mr: "₹8 लाखांपेक्षा जास्त" },
  farmer: { en: "Farmer", hi: "किसान", mr: "शेतकरी" },
  student: { en: "Student", hi: "छात्र", mr: "विद्यार्थी" },
  unemployed: { en: "Unemployed", hi: "बेरोज़गार", mr: "बेरोजगार" },
  self_employed: { en: "Self-employed", hi: "स्व-रोज़गार", mr: "स्वयंरोजगार" },
  salaried_private: {
    en: "Salaried (private)",
    hi: "निजी नौकरी",
    mr: "खाजगी नोकरी",
  },
  salaried_govt: { en: "Salaried (govt)", hi: "सरकारी नौकरी", mr: "सरकारी नोकरी" },
  homemaker: { en: "Homemaker", hi: "गृहिणी", mr: "गृहिणी" },
  retired: { en: "Retired", hi: "सेवानिवृत्त", mr: "निवृत्त" },
  locomotor: { en: "Locomotor", hi: "लोकोमोटर", mr: "अस्थिव्यंग" },
  visual: { en: "Visual", hi: "दृष्टि", mr: "दृष्टिदोष" },
  hearing: { en: "Hearing", hi: "श्रवण", mr: "श्रवणदोष" },
  intellectual: { en: "Intellectual", hi: "बौद्धिक", mr: "बौद्धिक" },
  multiple: { en: "Multiple", hi: "बहु-दिव्यांगता", mr: "बहु-दिव्यांगत्व" },
};

function interpolate(
  template: string,
  vars?: Record<string, string | number>
): string {
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (match, name: string) => {
    const val = vars[name];
    return val === undefined ? match : String(val);
  });
}

/**
 * Looks up a localized string for `lang` with strict English fallback.
 * If an unknown key is passed at runtime (e.g., from dynamic data), returns `""`
 * instead of leaking a raw dictionary key into the UI.
 */
export function t(
  lang: Lang,
  key: TranslationKey,
  vars?: Record<string, string | number>
): string {
  const entry = (DICTIONARY as Record<string, TranslationEntry | undefined>)[
    key
  ];
  if (!entry) return "";
  const localized = entry[lang] || entry.en;
  return interpolate(localized, vars);
}

/** Returns a localized human label for a canonical FactKey. */
export function getFactLabel(lang: Lang, factKey: FactKey | string): string {
  const entry = (FACT_LABELS as Record<string, TranslationEntry | undefined>)[
    factKey
  ];
  if (!entry) return factKey.replaceAll("_", " ");
  return entry[lang] || entry.en;
}

/** Returns a localized label for a fact provenance source badge. */
export function getProvenanceLabel(
  lang: Lang,
  source: FactProvenance["source"]
): string {
  return t(lang, `provenance.${source}` as TranslationKey);
}

/** Formats any fact value cleanly for EN/HI/MR chips and system lines. */
export function formatFactValue(
  lang: Lang,
  factKey: FactKey | string,
  value: unknown
): string {
  if (typeof value === "boolean") {
    return value ? t(lang, "facts.booleanYes") : t(lang, "facts.booleanNo");
  }
  if (typeof value === "number") {
    if (factKey === "annual_family_income_inr") {
      return `₹${new Intl.NumberFormat("en-IN").format(value)}`;
    }
    if (factKey === "disability_percentage") {
      return `${value}%`;
    }
    if (factKey === "months_since_last_aid_received") {
      return `${value} mo`;
    }
    if (factKey === "land_hectares") {
      return `${value} ha`;
    }
    return String(value);
  }
  if (typeof value === "string") {
    const mapped = ENUM_VALUE_LABELS[value];
    if (mapped) return mapped[lang] || mapped.en;
    return value;
  }
  return value === null || value === undefined ? "" : String(value);
}

/** BCP-47 locale tag for Sarvam STT/TTS voice endpoints. */
export function langToBcp47(lang: Lang): string {
  switch (lang) {
    case "hi":
      return "hi-IN";
    case "mr":
      return "mr-IN";
    default:
      return "en-IN";
  }
}
