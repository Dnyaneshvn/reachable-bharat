// The browser call offers each supported language in its own script.
export const CALL_LANGUAGES = [
  ["mr", "मराठी", "Marathi"],
  ["hi", "हिंदी", "Hindi"],
  ["en", "English", "English"],
  ["ta", "தமிழ்", "Tamil"],
  ["te", "తెలుగు", "Telugu"],
  ["kn", "ಕನ್ನಡ", "Kannada"],
  ["bn", "বাংলা", "Bengali"],
  ["gu", "ગુજરાતી", "Gujarati"],
  ["ml", "മലയാളം", "Malayalam"],
  ["pa", "ਪੰਜਾਬੀ", "Punjabi"],
  ["od", "ଓଡ଼ିଆ", "Odia"],
] as const;

export type CallLang = (typeof CALL_LANGUAGES)[number][0];
export const isCallLang = (v: unknown): v is CallLang => CALL_LANGUAGES.some(([code]) => code === v);
