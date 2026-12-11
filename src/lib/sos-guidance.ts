import type { Hazard } from "./cascade-risk";

const guidance = {
    en: {
        common: ["Call your local emergency number if anyone is in immediate danger.", "Follow instructions from local emergency officials."],
        general: "Share your location and immediate needs with emergency services.",
        flood: "Avoid walking or driving through floodwater.",
        fire: "Stay clear of smoke and flames.",
        chemical: "Follow official instructions on whether to evacuate or shelter in place.",
    },
    es: {
        common: ["Llama al número local de emergencias si alguien está en peligro inmediato.", "Sigue las instrucciones de las autoridades de emergencia locales."],
        general: "Comunica tu ubicación y tus necesidades urgentes a los servicios de emergencia.",
        flood: "No camines ni conduzcas por zonas inundadas.",
        fire: "Mantente lejos del humo y las llamas.",
        chemical: "Sigue las instrucciones oficiales sobre si debes evacuar o refugiarte en el lugar.",
    },
    ur: {
        common: ["اگر کسی کو فوری خطرہ ہے تو مقامی ایمرجنسی نمبر پر کال کریں۔", "مقامی امدادی حکام کی ہدایات پر عمل کریں۔"],
        general: "امدادی خدمات کو اپنا مقام اور فوری ضرورت بتائیں۔",
        flood: "سیلابی پانی میں پیدل نہ جائیں اور نہ ہی گاڑی چلائیں۔",
        fire: "دھوئیں اور آگ سے دور رہیں۔",
        chemical: "جگہ چھوڑنے یا وہیں پناہ لینے کے بارے میں سرکاری ہدایات پر عمل کریں۔",
    },
    ar: {
        common: ["اتصل برقم الطوارئ المحلي إذا كان أحد في خطر داهم.", "اتبع تعليمات سلطات الطوارئ المحلية."],
        general: "أبلغ خدمات الطوارئ بموقعك واحتياجاتك العاجلة.",
        flood: "تجنب المشي أو القيادة عبر مياه الفيضانات.",
        fire: "ابتعد عن الدخان واللهب.",
        chemical: "اتبع التعليمات الرسمية بشأن الإخلاء أو الاحتماء في مكانك.",
    },
    hi: {
        common: ["अगर किसी को तुरंत खतरा है, तो स्थानीय आपातकालीन नंबर पर कॉल करें।", "स्थानीय आपातकालीन अधिकारियों के निर्देशों का पालन करें।"],
        general: "आपातकालीन सेवाओं को अपना स्थान और तत्काल ज़रूरतें बताएं।",
        flood: "बाढ़ के पानी में पैदल न चलें और वाहन न चलाएँ।",
        fire: "धुएँ और आग से दूर रहें।",
        chemical: "जगह खाली करने या वहीं शरण लेने के बारे में आधिकारिक निर्देशों का पालन करें।",
    },
    pa: {
        common: ["ਜੇ ਕਿਸੇ ਨੂੰ ਤੁਰੰਤ ਖ਼ਤਰਾ ਹੈ ਤਾਂ ਸਥਾਨਕ ਐਮਰਜੈਂਸੀ ਨੰਬਰ ’ਤੇ ਕਾਲ ਕਰੋ।", "ਸਥਾਨਕ ਐਮਰਜੈਂਸੀ ਅਧਿਕਾਰੀਆਂ ਦੀਆਂ ਹਦਾਇਤਾਂ ਦੀ ਪਾਲਣਾ ਕਰੋ।"],
        general: "ਐਮਰਜੈਂਸੀ ਸੇਵਾਵਾਂ ਨੂੰ ਆਪਣੀ ਥਾਂ ਅਤੇ ਤੁਰੰਤ ਲੋੜਾਂ ਦੱਸੋ।",
        flood: "ਹੜ੍ਹ ਦੇ ਪਾਣੀ ਵਿੱਚ ਪੈਦਲ ਜਾਂ ਗੱਡੀ ਲੈ ਕੇ ਨਾ ਜਾਓ।",
        fire: "ਧੂੰਏਂ ਅਤੇ ਅੱਗ ਤੋਂ ਦੂਰ ਰਹੋ।",
        chemical: "ਥਾਂ ਖਾਲੀ ਕਰਨ ਜਾਂ ਉੱਥੇ ਹੀ ਪਨਾਹ ਲੈਣ ਬਾਰੇ ਸਰਕਾਰੀ ਹਦਾਇਤਾਂ ਦੀ ਪਾਲਣਾ ਕਰੋ।",
    },
};
type Language = keyof typeof guidance;
const names: Record<Language, string> = { en: "English", ur: "Urdu", es: "Spanish", ar: "Arabic", hi: "Hindi", pa: "Punjabi" };
const aliases = /^(english|spanish|español|urdu|اردو|arabic|العربية|hindi|हिन्दी|हिंदी|punjabi|ਪੰਜਾਬੀ|en|es|ur|ar|hi|pa)\b/iu;

export function guidanceLanguage(text: string, detected = "") {
    if (/^[\x20-\x7e]*$/.test(text) && /\b(?:simulacro|necesito|están|inundaci[oó]n|fuego|ayuda|atrapad\w*)\b/i.test(text)) return "es";
    if (/[ٹڈڑںےھگچپژ]/u.test(text)) return "ur";
    if (/\p{Script=Gurmukhi}/u.test(text)) return "pa";
    if (/\p{Script=Devanagari}/u.test(text)) return "hi";
    const language = (detected.match(aliases)?.[0] ?? detected.trim()).toLowerCase();
    for (const code of Object.keys(names) as Language[]) {
        if (language === code || language === names[code].toLowerCase()) return code;
    }
    if (/\p{Script=Arabic}/u.test(text)) return "ar";
    return /\b(?:ayuda|inundaci[oó]n|atrapad\w*|incendio|simulacro)\b/iu.test(text) ? "es" : "en";
}

function reviewed(language: Language, hazard: Hazard) {
    const copy = guidance[language];
    return [copy.common[0], copy[hazard], copy.common[1]];
}

export function citizenGuidance(text: string, hazard: Hazard, detected: string, result?: Record<string, unknown>) {
    const language = guidanceLanguage(text, detected);
    const english = reviewed("en", hazard);
    const native = reviewed(language, hazard);
    // Use the model's selections when they match the reviewed copy. Always render reviewed instructions on this public safety screen.
    const matches = (value: unknown, expected: string[]): value is string[] =>
        Array.isArray(value) && value.length === expected.length && expected.every((step, index) => step === value[index]);
    return {
        originalLanguage: detected || names[language],
        survivalSteps: { native: matches(result?.survival_steps_native, native) ? result.survival_steps_native : native,
            english: matches(result?.survival_steps_en, english) ? result.survival_steps_en : english },
    };
}

export function guidanceOptions(text: string) {
    const native = guidanceLanguage(text);
    return JSON.stringify({ English: guidance.en, ...(native === "en" ? {} : { [names[native]]: guidance[native] }) });
}
