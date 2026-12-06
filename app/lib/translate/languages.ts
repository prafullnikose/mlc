export type Language = {
  code: string;
  name: string;
};

/** Languages listed on the Hy-MT2 model card. */
export const LANGUAGES: Language[] = [
  { code: "zh", name: "Chinese" },
  { code: "en", name: "English" },
  { code: "fr", name: "French" },
  { code: "pt", name: "Portuguese" },
  { code: "es", name: "Spanish" },
  { code: "ja", name: "Japanese" },
  { code: "tr", name: "Turkish" },
  { code: "ru", name: "Russian" },
  { code: "ar", name: "Arabic" },
  { code: "ko", name: "Korean" },
  { code: "th", name: "Thai" },
  { code: "it", name: "Italian" },
  { code: "de", name: "German" },
  { code: "vi", name: "Vietnamese" },
  { code: "ms", name: "Malay" },
  { code: "id", name: "Indonesian" },
  { code: "tl", name: "Filipino" },
  { code: "hi", name: "Hindi" },
  { code: "zh-Hant", name: "Traditional Chinese" },
  { code: "pl", name: "Polish" },
  { code: "cs", name: "Czech" },
  { code: "nl", name: "Dutch" },
  { code: "km", name: "Khmer" },
  { code: "my", name: "Burmese" },
  { code: "fa", name: "Persian" },
  { code: "gu", name: "Gujarati" },
  { code: "ur", name: "Urdu" },
  { code: "te", name: "Telugu" },
  { code: "mr", name: "Marathi" },
  { code: "he", name: "Hebrew" },
  { code: "bn", name: "Bengali" },
  { code: "ta", name: "Tamil" },
  { code: "uk", name: "Ukrainian" },
  { code: "bo", name: "Tibetan" },
  { code: "kk", name: "Kazakh" },
  { code: "mn", name: "Mongolian" },
  { code: "ug", name: "Uyghur" },
  { code: "yue", name: "Cantonese" },
];

export const LANGUAGE_CODES = LANGUAGES.map((language) => language.code);

export const DEFAULT_LANG = "en";

const BY_CODE = new Map(LANGUAGES.map((language) => [language.code, language]));

export function isSupportedLang(code: string): boolean {
  return BY_CODE.has(code);
}

export function languageName(code: string): string {
  return BY_CODE.get(code)?.name ?? code;
}
