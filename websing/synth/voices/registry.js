// (1.1.10) websing: copied from Cantora src/synth/voices/registry.js
// Voicebank registry (app.voices). Providers contribute banks: preinstalled UTAU banks (/voicebanks/index.json),
// user-imported UTAU banks (IndexedDB) and preinstalled DiffSinger AI banks (/voicebanks-diffsinger/index.json).
// There are no built-in voices: with nothing installed the registry is empty, resolve() / defaultBank() return
// null and the app shows an "Install voicebank…" empty state (src/synth/voices/defaults.js).
//
// Shared voice helpers (pure; for every voice picker: Library, Voice panel, arrangement popover, Singers dialog):
//   localizedNamesOf(bank)                  curated names (names.js) + character.yaml localized_names as { lang: name }
//   displayPartsFor(bank, pref, uiLang)     { name: singer, variant: which bank } for the 'singerNameLanguage' preference
//   singerDisplayName(bank, pref, uiLang)   the name to show: 'Singer — variant'
//   displayName(bank, app) / displayParts(bank, app)   the same, reading the preference and interface language from `app`
//   searchNamesOf(bank)                     every name a voice search should match (own, folder, all languages)
//   bankCannotSing(bank, lang)              an explicit language the bank does not list
//   voiceUpdateFor(bank, currentVoice)      the VoiceSettings patch for switching a track / part to `bank`
//   voiceCounts(banks)                      { total, utau, ai, other, user }: installed voices per engine
// Default voicebank (language aware):
//   AUTO_BANK_ID / isAutoBankId(id)         '' = "the default voicebank" (core model DEFAULT_BANK_ID); ids of the
//                                           removed built-in voices ('builtin:*') count as automatic too
//   DEFAULT_BANK_PREFERENCES                preferred installed banks per language (checked by rendering)
//   bankUsableAsDefault(bank)               not damaged, not a UTAU add-on / helper set
//   pickDefaultBank(banks, lang, opts)      the default voicebank for a language among `banks`
//   lyricsLanguageHint(lyrics)              'ja' | 'ko' | 'zh' | null from the writing system of lyrics
import { Emitter } from '../../core/events.js';
import { curatedNamesFor, NAME_LANGUAGES } from './names.js';

export { VOICE_NAMES, curatedNamesFor, NAME_LANGUAGES } from './names.js';

/** VoiceSettings.bankId meaning "the default voicebank" (resolved per language by app.voices.defaultBank()). */
export const AUTO_BANK_ID = '';

/** True for an automatic bank id: empty / missing, or a voice of the removed built-in set ('builtin:<slug>'). */
export function isAutoBankId(id) {
  return id == null || id === '' || (typeof id === 'string' && id.startsWith('builtin:'));
}

/**
 * Preferred default voicebanks per language, best first (ids of the preinstalled banks). Each was rendered with a
 * short test phrase of its language (non-silent, no missing aliases). Banks that are not installed are skipped;
 * a language without an installed preference uses the best other bank that sings it (pickDefaultBank).
 */
export const DEFAULT_BANK_PREFERENCES = Object.freeze({
  en: Object.freeze(['utau:LIEE.English.li-e', 'utau:Mimosa-ENGLISH-VCCV-2023', 'utau:Hoshino.Hanami.-Dancing.Fae-.English.X-SAMPA.CVVC.-FINALE-.B', 'utau:TETO-English-150401']),
  ja: Object.freeze(['utau:TETO-OUset240323', 'utau:TETO-tougou-110401', 'utau:r73_normal_ren0151', 'utau:Zundamon']),
  zh: Object.freeze(['utau:Hoshino.Hanami.-Ying.Hua-.ZH.CVVC.-FINALE-.BETA']),
  ko: Object.freeze(['utau:Hoshino.Hanami.-Yojeong-.Korean.CVVC+.-FINALE-.BETA', 'utau:Mimosa-KOREAN-CVC-2023']),
  es: Object.freeze(['utau:Hoshino.Hanami.-Mariposa-.Spanish.CVVC+VCV.-FINALE-.BETA']),
  fr: Object.freeze(['utau:Mimosa-BLOOM-2022', 'utau:Hibya_JADE_V2', 'utau:KYANN_SPECTRUM_FR_V2']),
  de: Object.freeze(['utau:Yura_Gyrolith-2.1']),
  it: Object.freeze(['utau:Sanfu_Jurani_CVVC_ITA_V2']),
});

/** Base language code of a tag ('ja-JP' -> 'ja'); '' for none / 'auto'. */
export function baseLanguage(lang) {
  const s = String(lang ?? '').trim().toLowerCase();
  if (!s || s === 'auto') return '';
  return s.split(/[-_]/)[0];
}

/**
 * A bank that can be offered as the default singer: not flagged damaged (most samples missing) and not a UTAU
 * add-on / helper set (those need their main bank).
 */
export function bankUsableAsDefault(bank) {
  if (!bank || !bank.id) return false;
  const u = bank.utau || {};
  if (u.broken || u.append || u.helper || bank.ds?.broken) return false;
  const tags = Array.isArray(bank.tags) ? bank.tags : [];
  return !tags.includes('append') && !tags.includes('helper');
}

const KIND_SCORE = { utau: 3, diffsinger: 2 };

/** How well a bank fits language `lang` as a default: 0 = it does not sing it. */
function languageScore(bank, lang) {
  const langs = Array.isArray(bank?.languages) ? bank.languages : [];
  const own = bank?.defaultLanguage || langs[0] || '';
  const native = baseLanguage(own) === lang;
  const sings = native || langs.some((l) => baseLanguage(l) === lang) || langs.includes('multi');
  if (!sings) return 0;
  // a bank made for the language first; UTAU (fast, renders in real time) before DiffSinger (much slower)
  return (native ? 20 : 10) + (KIND_SCORE[bank.kind] || 1);
}

/**
 * The default voicebank for language `lang` among `banks` (registry order): an installed preference of that
 * language (DEFAULT_BANK_PREFERENCES), else the best bank that sings it (made for it before cross-lingual, UTAU before
 * DiffSinger). Without a language (null / 'auto') the interface language `uiLanguage` is used when a bank is made
 * for it, else English. A language nobody sings falls back to the English, then the Japanese default, then any bank.
 * Damaged banks and add-on / helper sets are only used when nothing else is installed. null when `banks` is empty.
 */
export function pickDefaultBank(banks, lang = null, { uiLanguage = null } = {}) {
  const all = (Array.isArray(banks) ? banks : []).filter((b) => b && b.id);
  if (!all.length) return null;
  const usable = all.filter(bankUsableAsDefault);
  const pool = usable.length ? usable : all;
  let want = baseLanguage(lang);
  if (!want) {
    const ui = baseLanguage(uiLanguage);
    want = ui && pool.some((b) => languageScore(b, ui) >= 20) ? ui : 'en';
  }
  const forLang = (l) => {
    for (const id of DEFAULT_BANK_PREFERENCES[l] || []) {
      const b = pool.find((x) => x.id === id);
      if (b) return b;
    }
    let best = null;
    let bestScore = 0;
    for (const b of pool) {
      const s = languageScore(b, l);
      if (s > bestScore) {
        best = b;
        bestScore = s;
      }
    }
    return best;
  };
  return forLang(want) || (want !== 'en' && forLang('en')) || (want !== 'ja' && forLang('ja'))
    || pool.slice().sort((a, b) => (KIND_SCORE[b.kind] || 1) - (KIND_SCORE[a.kind] || 1))[0] || null;
}

/**
 * Language suggested by the writing system of lyrics (strings or notes with .lyric): kana -> 'ja', hangul -> 'ko',
 * Han characters without kana -> 'zh'; null for Latin or other text (the caller's default applies).
 */
export function lyricsLanguageHint(lyrics) {
  let kana = 0;
  let hangul = 0;
  let han = 0;
  for (const x of lyrics || []) {
    const s = typeof x === 'string' ? x : String(x?.lyric ?? '');
    for (const ch of s) {
      const c = ch.codePointAt(0);
      if ((c >= 0x3040 && c <= 0x30ff) || (c >= 0x31f0 && c <= 0x31ff) || (c >= 0xff66 && c <= 0xff9f)) kana++;
      else if ((c >= 0xac00 && c <= 0xd7af) || (c >= 0x1100 && c <= 0x11ff) || (c >= 0x3130 && c <= 0x318f)) hangul++;
      else if ((c >= 0x4e00 && c <= 0x9fff) || (c >= 0x3400 && c <= 0x4dbf)) han++;
    }
  }
  if (kana) return 'ja';
  if (hangul) return 'ko';
  if (han) return 'zh';
  return null;
}

/** The bank's own localized names (character.yaml localized_names, e.g. { 'ja-JP': '重音テト' }), strings only. */
function ownLocalizedNames(bank) {
  const src = [bank?.localizedNames, bank?.utau?.localizedNames, bank?.utau?.characterYaml?.localized_names, bank?.ds?.localizedNames]
    .find((v) => v && typeof v === 'object' && !Array.isArray(v));
  const out = {};
  if (!src) return out;
  for (const [k, v] of Object.entries(src)) if (typeof v === 'string' && v.trim()) out[k] = v.trim();
  return out;
}

/** 'Character — variant' (the variant only when there is one). */
export const joinDisplayParts = ({ name = '', variant = '' } = {}) => (variant ? `${name} — ${variant}` : String(name || ''));

/**
 * Localized names of a bank as { language: name }: the curated names of the preinstalled banks (names.js, keys
 * 'en' / 'ja' / 'zh' / 'ko', each 'Character — variant') together with the bank's own character.yaml localized_names
 * (bank.localizedNames, bank.utau.localizedNames or bank.utau.characterYaml.localized_names; keys as written there,
 * e.g. 'ja-JP'); strings only. Voice searches match all of them.
 */
export function localizedNamesOf(bank) {
  const out = ownLocalizedNames(bank);
  const cur = curatedNamesFor(bank);
  if (cur) {
    for (const l of NAME_LANGUAGES) {
      const name = cur.character?.[l] || cur.character?.en;
      if (name) out[l] = joinDisplayParts({ name, variant: cur.variant?.[l] || cur.variant?.en || '' });
    }
  }
  return out;
}

/** The language a 'singerNameLanguage' preference asks for ('auto' = the interface language), as a base code. */
export function singerNameLanguageOf(pref = 'auto', uiLanguage = 'en') {
  const p = String(pref ?? '').trim();
  return baseLanguage(!p || p === 'auto' ? uiLanguage || 'en' : p) || 'en';
}

/**
 * The two parts of a bank's display name for the 'singerNameLanguage' preference `pref` (OpenUtau "Singer name
 * display language"): { name, variant }. name = the singer ('Kasane Teto'), variant = which of the singer's banks this
 * is ('Edge (vocal fry)'), '' when there is no need to say. Curated names (names.js) in the preferred language, else
 * English, else the bank's own name; pref 'original' = the bank's own name; 'auto' = the interface language
 * `uiLanguage`. Banks without curated names use their character.yaml localized name of that language (exact tag
 * first, then the same base language), else their own name, with no variant.
 */
export function displayPartsFor(bank, pref = 'auto', uiLanguage = 'en') {
  if (!bank) return { name: '', variant: '' };
  const own = String(bank?.name ?? bank?.id ?? '');
  if (pref === 'original') return { name: own, variant: '' };
  const lang = singerNameLanguageOf(pref, uiLanguage);
  const cur = curatedNamesFor(bank);
  const name = cur && (cur.character?.[lang] || cur.character?.en);
  if (name) return { name, variant: (cur.variant && (cur.variant[lang] || cur.variant.en)) || '' };
  const entries = Object.entries(ownLocalizedNames(bank));
  if (!entries.length) return { name: own, variant: '' };
  const want = String(pref === 'auto' || !pref ? uiLanguage || 'en' : pref).toLowerCase();
  const exact = entries.find(([k]) => k.toLowerCase() === want);
  if (exact) return { name: exact[1], variant: '' };
  const near = entries.find(([k]) => baseLanguage(k) === lang);
  return { name: near ? near[1] : own, variant: '' };
}

/**
 * Display name of a voicebank (OpenUtau "Singer name display language"): displayPartsFor joined as
 * 'Character — variant'. pref 'original' = the bank's own name; 'auto' = the interface language `uiLanguage`; else a
 * language code ('ja', 'zh-CN' …).
 */
export function singerDisplayName(bank, pref = 'auto', uiLanguage = 'en') {
  if (!bank) return '';
  return joinDisplayParts(displayPartsFor(bank, pref, uiLanguage));
}

/** settings 'singerNameLanguage' and the interface language (app.i18n.lang) of `app` ('auto' / 'en' without one). */
function namePrefs(app) {
  let pref = 'auto';
  try {
    pref = app?.settings?.get?.('singerNameLanguage') ?? 'auto';
  } catch {
    /* no settings */
  }
  return [pref, app?.i18n?.lang || 'en'];
}

/** Display name of a bank for this app: settings 'singerNameLanguage' and the interface language (app.i18n.lang). */
export function displayName(bank, app = null) {
  return singerDisplayName(bank, ...namePrefs(app));
}

/** displayPartsFor for this app ({ name, variant }), for UIs that show the singer and the variant on two lines. */
export function displayParts(bank, app = null) {
  return displayPartsFor(bank, ...namePrefs(app));
}

/**
 * Every name a bank can be found by (for searches): its own name, its folder and the localized names of every
 * language (localizedNamesOf), the singer's name on its own included.
 */
export function searchNamesOf(bank) {
  if (!bank) return [];
  const out = new Set([bank.name, bank.utau?.folder, ...Object.values(localizedNamesOf(bank))].filter((x) => typeof x === 'string' && x));
  const cur = curatedNamesFor(bank);
  if (cur) for (const l of NAME_LANGUAGES) for (const m of [cur.character, cur.variant]) if (m?.[l]) out.add(m[l]);
  return [...out];
}

/**
 * True when `bank` (a loaded UTAU / DiffSinger voicebank) cannot sing the explicit language `lang`: the bank lists
 * its languages and neither `lang` nor 'multi' is among them. A bank that lists no languages, 'auto' / no language
 * and no bank never count.
 */
export function bankCannotSing(bank, lang) {
  const langs = Array.isArray(bank?.languages) ? bank.languages : [];
  return !!bank && !!lang && lang !== 'auto' && langs.length > 0 && !langs.includes(lang) && !langs.includes('multi');
}

/**
 * VoiceSettings patch for switching a track (or a part's voice override) to `bank`: the phonemizer goes back to
 * automatic so the bank's own default is used, vocal-mode weights and details are bank specific and are cleared,
 * and an explicit language the bank cannot sing (bankCannotSing) goes back to 'auto'.
 */
export function voiceUpdateFor(bank, currentVoice = {}) {
  const v = { bankId: bank?.id, phonemizer: 'auto', modes: {} };
  if (currentVoice?.modeParams !== undefined) v.modeParams = undefined;
  if (bankCannotSing(bank, currentVoice?.language)) v.language = 'auto';
  return v;
}

/**
 * How many voices of each engine are installed (for "106 UTAU voicebanks and 33 AI voices" in Help, the tour and the
 * Welcome screen; never hard-coded): { total, utau, ai (DiffSinger), other, user (UTAU banks installed by the user) }.
 */
export function voiceCounts(banks) {
  const out = { total: 0, utau: 0, ai: 0, other: 0, user: 0 };
  for (const b of Array.isArray(banks) ? banks : []) {
    if (!b) continue;
    out.total++;
    if (b.kind === 'utau') {
      out.utau++;
      if (String(b.id ?? '').startsWith('user:')) out.user++;
    } else if (b.kind === 'diffsinger') out.ai++;
    else out.other++;
  }
  return out;
}

export class VoiceRegistry extends Emitter {
  constructor(app) {
    super();
    this.app = app;
    /** @type {Map<string, any>} */
    this.banks = new Map();
    this.providers = [];
    this.ready = Promise.resolve();
    /** defaultBank() results per language (cleared whenever the banks or the preference change) */
    this._defaults = new Map();
    // The shown names follow the 'singerNameLanguage' preference and the interface language.
    const onSetting = (k) => {
      if (k === 'defaultBankId' || k === 'language' || k === '*') this._defaults.clear();
      if (k === 'singerNameLanguage' || k === 'language' || k === '*') this.emit('names');
    };
    app?.settings?.on?.('change', onSetting);
    app?.on?.('locale', () => {
      this._defaults.clear();
      this.emit('names');
    });
  }

  /** Register a provider: async () => VoiceBank[]. It is invoked immediately and on refresh(). */
  addProvider(fn, name = 'provider') {
    this.providers.push({ fn, name });
    this.ready = Promise.all([this.ready, this._runProvider({ fn, name })]).then(() => undefined);
    return this.ready;
  }

  async _runProvider(p) {
    try {
      const list = (await p.fn()) || [];
      for (const bank of list) this.add(bank, true);
      this.emit('change');
    } catch (err) {
      console.error(`[cantora] voice provider "${p.name}" failed`, err);
    }
  }

  async refresh() {
    await Promise.all(this.providers.map((p) => this._runProvider(p)));
  }

  add(bank, silent = false) {
    if (!bank || !bank.id) return;
    this.banks.set(bank.id, bank);
    this._defaults.clear();
    if (!silent) this.emit('change');
  }

  remove(bankId) {
    if (this.banks.delete(bankId)) {
      this._defaults.clear();
      this.emit('change');
    }
  }

  get(bankId) {
    return this.banks.get(bankId) || null;
  }

  /** Number of installed voicebanks (0 = show the "Install voicebank…" empty state). */
  get size() {
    return this.banks.size;
  }

  /**
   * The default voicebank for language `lang` (null / 'auto' = the interface language, else English): the user's
   * choice (settings 'defaultBankId', Preferences ▸ Default voice) when it is installed, else pickDefaultBank over
   * the installed banks. null when no voicebank is installed.
   */
  defaultBank(lang = null) {
    const chosen = this.app?.settings?.get?.('defaultBankId');
    if (chosen && !isAutoBankId(chosen)) {
      const b = this.get(chosen);
      if (b) return b;
    }
    return this.automaticBank(lang);
  }

  /** The automatic default for language `lang` (pickDefaultBank over the installed banks), ignoring the preference. */
  automaticBank(lang = null) {
    const want = baseLanguage(lang);
    const ui = this.app?.i18n?.lang || '';
    const key = `${want}|${ui}`;
    if (this._defaults.has(key)) return this._defaults.get(key);
    const bank = pickDefaultBank(this.list(), want || null, { uiLanguage: ui });
    this._defaults.set(key, bank);
    return bank;
  }

  /**
   * Bank for a bank id; an automatic id ('') or a bank that is not installed falls back to the default bank for
   * `lang` (defaultBank). null when no voicebank is installed.
   */
  resolve(bankId, lang = null) {
    return (bankId && this.get(bankId)) || this.defaultBank(lang);
  }

  /**
   * Language a voice sings in, as a hint for choosing a default voicebank next to it: its explicit language, else
   * its voicebank's default language; null when unknown.
   */
  languageOf(voice) {
    const l = baseLanguage(voice?.language);
    if (l) return l;
    const bank = voice?.bankId ? this.get(voice.bankId) : null;
    return baseLanguage(bank?.defaultLanguage || bank?.languages?.[0]) || null;
  }

  list() {
    return [...this.banks.values()];
  }

  /**
   * Name to show for a bank (or bank id) in pickers and headers: its localized name for the 'singerNameLanguage'
   * preference (OpenUtau "Singer name display language"), else its own name. Listen to 'names' to re-render when
   * the preference or the interface language changes.
   */
  displayName(bankOrId) {
    const bank = typeof bankOrId === 'string' ? this.get(bankOrId) : bankOrId;
    if (!bank) return typeof bankOrId === 'string' ? bankOrId : '';
    return displayName(bank, this.app);
  }

  /**
   * The display name in two parts for UIs that show them on two lines: { name: the singer ('Kasane Teto'),
   * variant: which of the singer's banks this is ('Edge (vocal fry)'), '' when there is nothing to tell apart }.
   * displayName(bank) === variant ? `${name} — ${variant}` : name.
   */
  displayParts(bankOrId) {
    const bank = typeof bankOrId === 'string' ? this.get(bankOrId) : bankOrId;
    if (!bank) return { name: typeof bankOrId === 'string' ? bankOrId : '', variant: '' };
    return displayParts(bank, this.app);
  }
}
