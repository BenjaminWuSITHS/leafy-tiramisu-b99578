// (1.1.10) websing: copied from Cantora src/synth/voices/names.js
// Curated display names of the preinstalled voicebanks in English, Japanese, Chinese and Korean (pure data + lookup,
// no DOM). Many banks only carry the raw name of their character.txt or folder ("重音テト（かさねてと）音声ライブラリー"
// for eleven different TETO banks, "Xia_Voice_Bank_Version3", "Multi-langs yamine-renri Normal hop512" …). Each
// entry gives the singer's name ('character') and, when the same singer has several banks, what this bank is
// ('variant': voice colour, recording style, language, version). The registry shows
//   character[lang] + ' — ' + variant[lang]
// for Preferences ▸ Voice names ('singerNameLanguage'; src/synth/voices/registry.js displayParts / displayName).
//
// Sources: each bank's character.txt / character.yaml (localized_names) / readme, the creators' sites, the Vocal
// Synthesizer and UTAU wikis and Moegirlpedia (Chinese names). Japanese characters without an established Chinese
// name keep their Japanese spelling in 'zh'; Korean names without an official spelling are transliterations; Western
// names stay in Latin script in every language.
//
//   VOICE_NAMES[bankId]            { character: { en, ja, zh, ko }, variant: { en, ja, zh, ko } | null }
//   VOICE_FOLDER_ALIASES[name]     bank id, for a bank found under another id (renamed id scheme, a re-imported
//                                  copy): inner folder names and character.txt names that are unique to one bank
//   NAME_LANGUAGES                 ['en', 'ja', 'zh', 'ko']
//   curatedNamesFor(bank)          the VOICE_NAMES entry of a bank (by id, else by its folder names / own name), or null
//   nameKey(text)                  the normalized form folder names are compared in

/** Languages every curated entry is written in. */
export const NAME_LANGUAGES = Object.freeze(['en', 'ja', 'zh', 'ko']);

/** A name in the four languages (missing ones repeat the previous language: Latin names are the same everywhere). */
const N = (en, ja = en, zh = ja, ko = en) => Object.freeze({ en, ja, zh, ko });
/** The same text in every language. */
const S = (text) => N(text, text, text, text);
const E = (character, variant = null) => Object.freeze({ character, variant });

// ---- singers with several banks
const TETO = N('Kasane Teto', '重音テト', '重音Teto', '카사네 테토');
const RUKO = N('Yokune Ruko', '欲音ルコ', '欲音Ruko', '요쿠네 루코');
const HANAMI = N('Hoshino Hanami', '星野ハナミ', '星花见', '성화견 (호시노 하나미)');
const KIRITAN = N('Tohoku Kiritan', '東北きりたん', '东北切蒲英', '토호쿠 키리탄');
const RITSU = N('Namine Ritsu', '波音リツ', '波音律', '나미네 리츠');
const NANA = N('Haruka Nana', '春歌ナナ', '春歌Nana', '하루카 나나');
const TEI = N('Sukone Tei', '健音テイ', '健音帝', '스코네 테이');
const REI = N('Adachi Rei', '足立レイ', '足立零', '아다치 레이');
const MAI = N('Tetsune Mai', '鉄音まい', '鉄音まい', '테츠네 마이');
const RAIKO = S('Irone Raiko');
const LIEE = S('LIEE');
const MIMOSA = S('Mimosa');
const XIA = N('Xia Yu Yao', '夏語遙', '夏语遥', '샤위야오');
const YURA = N('Yura Sashoune', '詐称音ユラ', '詐称音ユラ', '사쇼네 유라');
const RENRI = N('Yamine Renri', '闇音レンリ', '暗音Renri', '야미네 렌리');
const YOKO = N('Yoko', '謡子', '谣子', '요코');

// ---- recurring variant words
const AI = S('AI (DiffSinger)');
const FEMALE = N('Female', '女声', '女声', '여성');
const MALE = N('Male', '男声', '男声', '남성');
/** 'Female · CVVC' in every language: joins the parts of each language with ' · '. */
const join = (...parts) => {
  const out = {};
  for (const l of NAME_LANGUAGES) out[l] = parts.map((p) => (typeof p === 'string' ? p : p[l])).filter(Boolean).join(' · ');
  return Object.freeze(out);
};

/** Curated names per bank id ('utau:<folder>' from tools/index-voicebanks.mjs, 'ds:<folder>' from tools/index-diffsinger.mjs). */
export const VOICE_NAMES = Object.freeze({
  // ------------------------------------------------------------------------------------------ UTAU
  'utau:Ambre Yuki [GT]': E(S('Ambre Yuki')),
  'utau:Armor [FR TEMPEST V.2]': E(S('Armor'), S('TEMPEST V.2')),
  'utau:BLACK_SWAN_QUEEN_LIEE': E(LIEE, N('BLACK SWAN QUEEN · Japanese VCV', 'BLACK SWAN QUEEN · 日本語連続音', 'BLACK SWAN QUEEN · 日语连续音', 'BLACK SWAN QUEEN · 일본어 연속음')),
  'utau:CARLA_VCCV': E(S('CARLA')),
  'utau:CASSANDRE_VCCV': E(S('CASSANDRE')),
  'utau:CORNELIA_VCCV': E(S('CORNELIA')),
  'utau:ChubuTsurugi': E(N('Chubu Tsurugi', '中部つるぎ', '中部つるぎ', '츄부 츠루기')),
  'utau:ChugokuUsagi': E(N('Chugoku Usagi', '中国うさぎ', '中国うさぎ', '츄고쿠 우사기')),
  'utau:FANNY_VCCV': E(S('FANNY')),
  'utau:FLORALYS_VCCV': E(S('FLORALYS')),
  'utau:Felix interstelar': E(S('FeliX Interstelar')),
  'utau:Hibya_JADE_V2': E(S('Hibya'), S('JADE')),
  'utau:HokkaidoMelon': E(N('Hokkaido Melon', '北海道めろん', '北海道めろん', '홋카이도 메론')),
  'utau:Hoshino.Hanami.-Dancing.Fae-.English.X-SAMPA.CVVC.-FINALE-.B': E(HANAMI, N('Dancing Fae · English X-SAMPA CVVC', 'ダンシング・フェイ · 英語 X-SAMPA CVVC', 'Dancing Fae · 英语 X-SAMPA CVVC', '댄싱 페이 · 영어 X-SAMPA CVVC')),
  'utau:Hoshino.Hanami.-Dancing.Fae.LEGACY-.English.VCCV.-FINALE-.BE': E(HANAMI, N('Dancing Fae LEGACY · English VCCV', 'ダンシング・フェイ LEGACY · 英語 VCCV', 'Dancing Fae LEGACY · 英语 VCCV', '댄싱 페이 LEGACY · 영어 VCCV')),
  'utau:Hoshino.Hanami.-Mariposa-.Spanish.CVVC+VCV.-FINALE-.BETA': E(HANAMI, N('Mariposa · Spanish CVVC+VCV', 'マリポーサ · スペイン語 CVVC＋連続音', 'Mariposa · 西班牙语 CVVC+连续音', '마리포사 · 스페인어 CVVC+연속음')),
  'utau:Hoshino.Hanami.-Ying.Hua-.ZH.CVVC.-FINALE-.BETA': E(HANAMI, N('Ying Hua · Chinese CVVC', 'イン・ファ · 中国語 CVVC', '樱花 · 中文 CVVC', '잉화 · 중국어 CVVC')),
  'utau:Hoshino.Hanami.-Yojeong-.Korean.CVVC+.-FINALE-.BETA': E(HANAMI, N('Yojeong · Korean CVVC+', 'ヨジョン · 韓国語 CVVC+', '妖精 · 韩语 CVVC+', '요정 · 한국어 CVVC+')),
  'utau:Irone Raiko 2.0': E(RAIKO, N('Japanese CVVC 2.0', '日本語 CVVC 2.0', '日语 CVVC 2.0', '일본어 CVVC 2.0')),
  'utau:Joule-EN-CVVC-beta': E(S('Joule')),
  'utau:KAO_VCCV': E(S('KAO')),
  'utau:KIMBERLEY_VCCV': E(S('KIMBERLEY')),
  'utau:KRISTINE_VCCV': E(S('KRISTINE')),
  'utau:KYANN_SPECTRUM_FR_V2': E(S('KYANN'), S('SPECTRUM')),
  'utau:KYLE_VCCV': E(S('KYLE')),
  'utau:KansaiShinobi': E(N('Kansai Shinobi', '関西しのび', '関西しのび', '칸사이 시노비')),
  'utau:Kotobane Ruko -CITRON- RELEASE': E(N('Kotobane Ruko', '言葉音ルコ', '言葉音ルコ', '코토바네 루코'), S('CITRON')),
  'utau:KyushuSora': E(N('Kyushu Sora', '九州そら', '九州そら', '큐슈 소라')),
  'utau:LARA_VCCV': E(S('LARA')),
  'utau:LEVIS_VCCV': E(S('LEVIS')),
  'utau:LIEE.English.li-e': E(LIEE, N('English [li:ɛ] · ARPAsing', '英語 [li:ɛ] · ARPAsing', '英语 [li:ɛ] · ARPAsing', '영어 [li:ɛ] · ARPAsing')),
  'utau:Milk-English': E(S('Milk')),
  'utau:Mimosa-BLOOM-2022': E(MIMOSA, N('BLOOM · French CVVC', 'BLOOM · フランス語 CVVC', 'BLOOM · 法语 CVVC', 'BLOOM · 프랑스어 CVVC')),
  'utau:Mimosa-ENGLISH-VCCV-2023': E(MIMOSA, N('English · VCCV', '英語 · VCCV', '英语 · VCCV', '영어 · VCCV')),
  'utau:Mimosa-KOREAN-CVC-2023': E(MIMOSA, N('Korean · CVC', '韓国語 · CVC', '韩语 · CVC', '한국어 · CVC')),
  'utau:Mimosa-PETAL-IV-VCCV-2023': E(MIMOSA, N('PETAL IV · French VCCV', 'PETAL IV · フランス語 VCCV', 'PETAL IV · 法语 VCCV', 'PETAL IV · 프랑스어 VCCV')),
  'utau:Naneis_VCCV': E(S('NANEIS'), S('Topaz')),
  'utau:OedoChanko': E(N('Oedo Chanko', '大江戸ちゃんこ', '大江户ちゃんこ', '오에도 찬코')),
  'utau:OkinawaAwamo': E(N('Okinawa Awamo', '沖縄あわも', '沖縄あわも', '오키나와 아와모')),
  'utau:Oscar_Inside': E(N('Oscar', 'Oscar', '奥斯卡', 'Oscar'), S('Inside')),
  'utau:Raiko Irone FR CVVC': E(RAIKO, N('French · CVVC', 'フランス語 · CVVC', '法语 · CVVC', '프랑스어 · CVVC')),
  'utau:Sanfu_Jurani_CVVC_ITA_V2': E(S('Sanfu Jurani')),
  'utau:ShikokuMetan': E(N('Shikoku Metan', '四国めたん', '四国玫碳', '시코쿠 메탄')),
  'utau:TETO-English-150401': E(TETO, N('English', '英語音源', '英语', '영어')),
  'utau:TETO-OUset240323': E(TETO, N('Japanese Integrated (OpenUtau)', 'OU用日本語統合', '日语整合版 (OpenUtau)', '일본어 통합 (OpenUtau)')),
  'utau:TETO-edgeongen211010': E(TETO, N('Edge (vocal fry)', 'エッジ音源', '气泡音 (Edge)', '엣지 (보컬 프라이)')),
  'utau:TETO-extra-100619': E(TETO, N('Extra (breaths & effects)', 'エクストラ', '额外音 (呼吸·特殊音)', '엑스트라 (숨소리·효과음)')),
  'utau:TETO-jakuongen210725': E(TETO, N('Weak', '弱音源', '弱音', '약한 음색')),
  'utau:TETO-namerakaongen211125': E(TETO, N('Smooth', '滑らか音源', '顺滑', '매끄러운 음색')),
  'utau:TETO-rikimitan-120930': E(TETO, N('Strained (Power)', '力み音源', '用力', '힘줌 (파워)')),
  'utau:TETO-sakebi-120930': E(TETO, N('Shout', '叫び音源', '呐喊', '외침')),
  'utau:TETO-sasayakitan-100925': E(TETO, N('Whisper · CV', 'ささやき単独音', '耳语 · 单独音', '속삭임 · 단독음')),
  'utau:TETO-sasayakitougou-110917': E(TETO, N('Whisper · CV + VCV', 'ささやき単独音＋連続音', '耳语 · 单独音+连续音', '속삭임 · 단독음+연속음')),
  'utau:TETO-tandoku-100619': E(TETO, N('Normal · CV', '単独音', '单独音', '단독음')),
  'utau:TETO-tougou-110401': E(TETO, N('Normal · CV + VCV', '単独音＋連続音', '单独音+连续音', '단독음+연속음')),
  'utau:TohokuItako_VCV_and_CV_All_ver1.02': E(N('Tohoku Itako', '東北イタコ', '东北伊达子', '토호쿠 이타코')),
  'utau:TohokuKiritan_utau/TohokuKiritan_utau/TohokuKiritan_CV/東北きりたん単独音': E(KIRITAN, N('CV', '単独音', '单独音', '단독음')),
  'utau:TohokuKiritan_utau/TohokuKiritan_utau/TohokuKiritan_CVVC_Strong/東北きりたんCVVC強': E(KIRITAN, N('Strong · CVVC', 'CVVC 強', '强 · CVVC', '강 · CVVC')),
  'utau:TohokuKiritan_utau/TohokuKiritan_utau/TohokuKiritan_CVVC_Weak/東北きりたんCVVC弱': E(KIRITAN, N('Weak · CVVC', 'CVVC 弱', '弱 · CVVC', '약 · CVVC')),
  'utau:TohokuKiritan_utau/TohokuKiritan_utau/TohokuKiritan_Consonant/東北きりたん子音': E(KIRITAN, N('Consonants (add-on)', '子音', '辅音 (附加)', '자음 (추가)')),
  'utau:TohokuKiritan_utau/TohokuKiritan_utau/TohokuKiritan_VCV/東北きりたん連続音': E(KIRITAN, N('VCV', '連続音', '连续音', '연속음')),
  'utau:Vakyn_VCCV': E(S('VAKYN')),
  'utau:Xia_Yu_Yao_JP': E(XIA, N('Japanese · CVVC', '日本語 · CVVC', '日语 · CVVC', '일본어 · CVVC')),
  'utau:Xia_Yu_Yao_Outside_Pinyin': E(XIA, N('Outside · Pinyin', 'Outside · ピンイン', 'Outside · 拼音', 'Outside · 병음')),
  'utau:Xia_Yu_Yao_V3': E(XIA, N('Version 3 · Mandarin', 'Version 3 · 中国語', '第三版 · 普通话', '버전 3 · 중국어')),
  'utau:Yura_Gyrolith-2.1': E(YURA, N('Gyrolith · German VCCV', 'Gyrolith · ドイツ語 VCCV', 'Gyrolith · 德语 VCCV', 'Gyrolith · 독일어 VCCV')),
  'utau:Yura_Gyrophare-main': E(YURA, N('Gyrophare · French CVVC', 'Gyrophare · フランス語 CVVC', 'Gyrophare · 法语 CVVC', 'Gyrophare · 프랑스어 CVVC')),
  'utau:Zundamon': E(N('Zundamon', 'ずんだもん', '俊达萌', '즌다몬')),
  'utau:amarilis-cvc-ptbr-main': E(S('Amarilis'), N('Brazilian Portuguese CVC', 'ブラジルポルトガル語 CVC', '巴西葡萄牙语 CVC', '브라질 포르투갈어 CVC')),
  'utau:defaultvoice': E(N('Utane Uta (Defoko)', '唄音ウタ（デフォ子）', '呗音Uta（Defo子）', '우타네 우타 (데포코)')),
  'utau:hinanogi-maya-renzokuon-v1.10': E(N('Hinanogi Maya', '雛乃木まや', '雛乃木まや', '히나노기 마야')),
  'utau:hokan': E(NANA, N('Complement set (add-on)', '補完用音源', '补完用音源', '보완용 음원 (추가)')),
  'utau:nagonemako_a2': E(N('Nagone Mako', '和音マコ', '和音Mako', '나고네 마코')),
  'utau:oshama_ren': E(NANA, N('Oshama · VCV', 'おしゃまさん · 連続音', 'Oshama · 连续音', '오샤마 · 연속음')),
  'utau:oshama_tan': E(NANA, N('Oshama · CV', 'おしゃまさん · 単独音', 'Oshama · 单独音', '오샤마 · 단독음')),
  'utau:r73_eve': E(RITSU, S('Eve · CVVC')),
  'utau:r73_kire_ren0100': E(RITSU, N('Kire (Sharp) · VCV', 'キレ連続音', 'Kire (犀利) · 连续音', '키레 · 연속음')),
  'utau:r73_mabayu_uruha/r73_mabayu/namineritsu_mabayu': E(RITSU, N('Mabayu · CVVC', '眩 · CVVC', '眩 · CVVC', '마바유 · CVVC')),
  'utau:r73_mabayu_uruha/r73_uruha/namineritsu_uruha': E(RITSU, N('Uruha · CVVC', '麗 · CVVC', '丽 · CVVC', '우루하 · CVVC')),
  'utau:r73_nanika0.1.1': E(RITSU, N('Nanika ga Kire (Snapped) · VCV', '何かがキレ音源', '何かがキレ (暴走) · 连续音', '나니카가 키레 · 연속음')),
  'utau:r73_normal_ren0151': E(RITSU, N('Normal · VCV', '連続音', '普通 · 连续音', '일반 · 연속음')),
  'utau:r73_strong_ren0151': E(RITSU, N('Strong · VCV', '強連続音', '强 · 连续音', '강 · 연속음')),
  'utau:renzokuon_2011': E(NANA, N('VCV (2011)', '連続音 (2011)', '连续音 (2011)', '연속음 (2011)')),
  'utau:renzokuon_2023': E(NANA, N('VCV (2023)', '連続音 (2023)', '连续音 (2023)', '연속음 (2023)')),
  'utau:scottei_v3a2.00': E(TEI, N('Ver3 act2.00 · CV', 'ver3 act2.00 · 単独音', 'ver3 act2.00 · 单独音', 'ver3 act2.00 · 단독음')),
  'utau:scottei_v3a2.10': E(TEI, N('Ver3 act2.10 · CVVC', 'ver3 act2.10 · CVVC')),
  'utau:scottei_ver2.0': E(TEI, N('Ver2.0 · VCV', 'ver2.0 · 連続音', 'ver2.0 · 连续音', 'ver2.0 · 연속음')),
  'utau:scottei_ver3.1.1': E(TEI, N('Ver3.1.1 · VCV', 'ver3.1.1 · 連続音', 'ver3.1.1 · 连续音', 'ver3.1.1 · 연속음')),
  'utau:tandokuon': E(NANA, N('CV (Ver1.3)', '単独音 (Ver1.3)', '单独音 (Ver1.3)', '단독음 (Ver1.3)')),
  'utau:tyc-utau': E(N('Tsukuyomi-chan', 'つくよみちゃん', '月读酱', '츠쿠요미짱')),
  'utau:utau_voice_ekinefumi_v100': E(N('Ekine Fumi', '駅音ふみ', '駅音ふみ', '에키네 후미')),
  'utau:utau_voice_ekineriki_v100': E(N('Ekine Riki', '駅音りき', '駅音りき', '에키네 리키')),
  'utau:utau_voice_miyoshi_v010': E(N('Mitsuishi Miyoshi', '三石みよし', '三石みよし', '미츠이시 미요시')),
  'utau:utau_voice_tetsune_sw_v100': E(MAI, N('Sweet', 'sweet', 'Sweet', '스위트')),
  'utau:utau_voice_tetsunemai_v121': E(MAI, N('Normal', '通常', '普通', '일반')),
  'utau:ver3.5.0': E(REI, N('Standard (CV + vowel links)', '標準 (単独音＋母音連続)', '标准 (单独音+元音连续)', '표준 (단독음+모음 연속)')),
  'utau:ver3.5.0-2': E(REI, N('CV only', '単独音', '单独音', '단독음')),
  'utau:yaminerenri_1.5-1': E(RENRI, N('VCV Ver1.5', '連続音 Ver1.5', '连续音 Ver1.5', '연속음 Ver1.5')),
  'utau:欲音ルコ♀CVVC_Ver.1.01': E(RUKO, join(FEMALE, 'CVVC')),
  'utau:欲音ルコ♀単独音Ver.3.02': E(RUKO, join(FEMALE, N('CV', '単独音', '单独音', '단독음 (CV)'))),
  'utau:欲音ルコ♀歌連続音統合版forOU_Ver.1.00': E(RUKO, join(FEMALE, N('Singing VCV Integrated (OpenUtau)', '歌連続音統合版 (OpenUtau用)', '歌连续音整合版 (OpenUtau)', '노래 연속음 통합판 (OpenUtau)'))),
  'utau:欲音ルコ♀虹色歌連続音Ver.1.00': E(RUKO, join(FEMALE, N('Nijiiro (Rainbow) Singing VCV', '虹色歌連続音', '虹色歌连续音', '무지개빛 노래 연속음'))),
  'utau:欲音ルコ♀連続音Ver.2.00': E(RUKO, join(FEMALE, N('VCV', '連続音', '连续音', '연속음 (VCV)'))),
  'utau:欲音ルコ♂ひそひそ音源(whisper)ver0.90': E(RUKO, join(MALE, N('Whisper', 'ひそひそ音源', '耳语', '속삭임'))),
  'utau:欲音ルコ♂キレ音源(power)ver1.01': E(RUKO, join(MALE, N('Power', 'キレ音源', '力量 (Power)', '파워'))),
  'utau:欲音ルコ♂単独音Ver.2.02': E(RUKO, join(MALE, N('CV', '単独音', '单独音', '단독음 (CV)'))),
  'utau:欲音ルコ♂連続音Ver.1.03': E(RUKO, join(MALE, N('VCV', '連続音', '连续音', '연속음 (VCV)'))),
  'utau:篶鳴ふるEnglish': E(N('Suzunari Furu', '篶鳴ふる', '篶鳴ふる', '스즈나리 후루')),

  // ------------------------------------------------------------------------------------------ DiffSinger (AI)
  'ds:Alemon_CN.EN.JP_v3.5': E(S('Alemon')),
  'ds:Alex_Floarea_DS': E(S('Alex Floarea')),
  'ds:Andromeda_DS': E(S('Andromeda')),
  'ds:Apollo_DS_v110': E(S('Apollo')),
  'ds:Atena_DS_v100': E(S('Atena')),
  'ds:Aurelian_Silva_DS': E(S('Aurelian Silva')),
  'ds:Canary_DS_v106_PACK': E(N('Canary', 'Canary（カナリー）', 'Canary', '카네리')),
  'ds:DiffSinger_Kiritan_Tohoku': E(KIRITAN, AI),
  'ds:DiffSinger_ji': E(N('Ji', '齑', '齑', '지')),
  'ds:DiffSinger_lang': E(N('Lang', '琅', '琅', '랑')),
  'ds:Evelyn_DS_v110': E(S('Evelyn')),
  'ds:Hoshino.Hanami.-LoveSong-.AI.For.DiffSinger.Beta2': E(HANAMI, N('LoveSong · AI (DiffSinger)', 'ラブ・ソング · AI (DiffSinger)', 'Love Song · AI (DiffSinger)', '러브송 · AI (DiffSinger)')),
  'ds:Irone_Aka_DS': E(S('Irone Aka')),
  'ds:Kyoumishii_DS_v120': E(S('Kyoumishii')),
  'ds:LEONA.-Ubasti-.AI.for.DiffSinger.BETA': E(N('LEONA', 'LEONA（レオナ）', 'LEONA', 'LEONA')),
  'ds:LIEE-Immortal-Idol-MM2.8': E(LIEE, S('Immortal Idol · AI (DiffSinger)')),
  'ds:LaBei_Rasubeku_DiffSinger1.1dur': E(N('LaBei Rasubeku', '翋呗ラスベク', '翋呗ラスベク', '라베이 라스베쿠')),
  'ds:Lianhua_DiffSinger_v2.1': E(N('Lianhua', '蓮華', '莲华', '롄화')),
  'ds:NamineRitsu_DiffSinger': E(RITSU, AI),
  'ds:Nishiren.Diffsinger.v2.1.Legacy': E(N('Nishiren Gard', '西蓮ガルド', '西蓮ガルド', '니시렌 가르드')),
  'ds:Pururu_DS_v110': E(S('Pururu')),
  'ds:Qixuan_v2.7.0_DiffSinger_OpenUtau': E(N('Qixuan', '綺萱', '绮萱', '치쉬안')),
  'ds:Reo_DS_v120': E(S('Reo')),
  'ds:Ria-v0.4-lynxnet': E(N('Ria', 'Ria', '狸安', '리아')),
  'ds:SPORE011': E(S('SPORE')),
  'ds:Shisakune-Demo_CN.EN.JP_v4.5.1': E(N('Shisakune Demo', '試作音デモ', '席黛墨', '시사쿠네 데모')),
  'ds:TIGER_DS_v106_PACK': E(S('TIGER')),
  'ds:TRITON_DS_v106': E(N('TRITON', 'トライトン', '炫鱼', 'TRITON')),
  'ds:Umidaji_DS_v120': E(S('Umidaji')),
  'ds:Yamine_Renri_DiffSinger_hop512': E(RENRI, N('AI (DiffSinger) · Multilingual', 'AI (DiffSinger) · 多言語', 'AI (DiffSinger) · 多语种', 'AI (DiffSinger) · 다국어')),
  'ds:Yohji_DS_v110': E(S('Yohji')),
  'ds:Yoko_DS_v100': E(YOKO, N('Team BRAPA · Multilingual', 'Team BRAPA · 多言語', 'Team BRAPA · 多语种', 'Team BRAPA · 다국어')),
  'ds:yoko.0814': E(YOKO, N('BaiShuo · Chinese/Japanese', '白烁 · 中国語/日本語', '白烁 · 中文/日语', 'BaiShuo · 중국어/일본어')),
});

/**
 * Other names of a bank's folder or of the bank itself (inner folders, character.txt names) that belong to exactly
 * one bank: they find the curated names of a bank whose id changed (another folder layout, a copy imported into the
 * browser). The path segments of the ids above count too; names several banks share (the eleven
 * '重音テト音声ライブラリー' folders) are left out.
 */
export const VOICE_FOLDER_ALIASES = Object.freeze({
  'Ambre Yuki CVVC FR [GT]': 'utau:Ambre Yuki [GT]',
  'CARLA (French VCCV)': 'utau:CARLA_VCCV',
  'CASSANDRE (French VCCV)': 'utau:CASSANDRE_VCCV',
  'CORNELIA (French VCCV)': 'utau:CORNELIA_VCCV',
  '中部つるぎ': 'utau:ChubuTsurugi',
  '中国うさぎ': 'utau:ChugokuUsagi',
  'FANNY (French VCCV)': 'utau:FANNY_VCCV',
  'FLORALYS (French VCCV)': 'utau:FLORALYS_VCCV',
  '北海道めろん': 'utau:HokkaidoMelon',
  'Hoshino Hanami -Dancing Fae- English X-SAMPA CVVC -FINALE-': 'utau:Hoshino.Hanami.-Dancing.Fae-.English.X-SAMPA.CVVC.-FINALE-.B',
  'Hoshino Hanami -Dancing Fae- English X-SAMPA CVVC': 'utau:Hoshino.Hanami.-Dancing.Fae-.English.X-SAMPA.CVVC.-FINALE-.B',
  'Hoshino Hanami -Dancing Fae LEGACY- English VCCV -FINALE-': 'utau:Hoshino.Hanami.-Dancing.Fae.LEGACY-.English.VCCV.-FINALE-.BE',
  'Hoshino Hanami -Mariposa- Spanish CVVC+VCV -FINALE-': 'utau:Hoshino.Hanami.-Mariposa-.Spanish.CVVC+VCV.-FINALE-.BETA',
  'Hoshino Hanami -Ying Hua- ZH CVVC -FINALE-': 'utau:Hoshino.Hanami.-Ying.Hua-.ZH.CVVC.-FINALE-.BETA',
  'Hoshino Hanami/Xing Hua Jian -Ying Hua- Chinese CVVC [FINALE]': 'utau:Hoshino.Hanami.-Ying.Hua-.ZH.CVVC.-FINALE-.BETA',
  'Hoshino Hanami -Yojeong- Korean CVVC+ -FINALE-': 'utau:Hoshino.Hanami.-Yojeong-.Korean.CVVC+.-FINALE-.BETA',
  'Hoshino Hanami/Seong Hwa-Gyeon -Yojeong- Korean CVVC+ [FINALE]': 'utau:Hoshino.Hanami.-Yojeong-.Korean.CVVC+.-FINALE-.BETA',
  'Joule EN CVVC β': 'utau:Joule-EN-CVVC-beta',
  'KAO (French VCCV)': 'utau:KAO_VCCV',
  'KIMBERLEY (French VCCV)': 'utau:KIMBERLEY_VCCV',
  'KRISTINE (French VCCV)': 'utau:KRISTINE_VCCV',
  'KYANN_SPECTRUM_FRA_V2': 'utau:KYANN_SPECTRUM_FR_V2',
  'KYANN SPECTRUM (French VCCV)': 'utau:KYANN_SPECTRUM_FR_V2',
  'KYLE (French VCCV)': 'utau:KYLE_VCCV',
  '関西しのび': 'utau:KansaiShinobi',
  'Kotobane Ruko -CITRON-': 'utau:Kotobane Ruko -CITRON- RELEASE',
  '九州そら': 'utau:KyushuSora',
  'LARA (French VCCV)': 'utau:LARA_VCCV',
  'LEVIS (French VCCV)': 'utau:LEVIS_VCCV',
  'LIEE ENGLISH [li:ɛ]': 'utau:LIEE.English.li-e',
  'Mimosa BLOOM': 'utau:Mimosa-BLOOM-2022',
  'Mimosa ENGLISH': 'utau:Mimosa-ENGLISH-VCCV-2023',
  'Mimosa KOREAN': 'utau:Mimosa-KOREAN-CVC-2023',
  'Mimosa PETAL IV': 'utau:Mimosa-PETAL-IV-VCCV-2023',
  'NANEIS -Topaz-': 'utau:Naneis_VCCV',
  '大江戸ちゃんこ(連続音)': 'utau:OedoChanko',
  '沖縄あわも(連続音)': 'utau:OkinawaAwamo',
  'Oscar_Voice_Bank_Inside': 'utau:Oscar_Inside',
  'Irone Raiko CVVC FRENCH': 'utau:Raiko Irone FR CVVC',
  'Sanfu Jurani CVVC ITA': 'utau:Sanfu_Jurani_CVVC_ITA_V2',
  '四国めたん': 'utau:ShikokuMetan',
  '重音テト OU用日本語統合ライブラリー': 'utau:TETO-OUset240323',
  '重音テト（かさねてと）OU用日本語統合ライブラリー': 'utau:TETO-OUset240323',
  '東北イタコ [統合版]ver1.02': 'utau:TohokuItako_VCV_and_CV_All_ver1.02',
  'VAKYN (French VCCV)': 'utau:Vakyn_VCCV',
  'Xia_Voice_Bank_JP': 'utau:Xia_Yu_Yao_JP',
  'Xia_Voice_Bank_Outside_Pinyin': 'utau:Xia_Yu_Yao_Outside_Pinyin',
  'Xia_Voice_Bank_Version3': 'utau:Xia_Yu_Yao_V3',
  'Yura Sashoune_Gyrolith': 'utau:Yura_Gyrolith-2.1',
  '詐称音ユラ_Gyrophare': 'utau:Yura_Gyrophare-main',
  'ずんだもん(連続音)': 'utau:Zundamon',
  'amarilis-cvc-ptbr': 'utau:amarilis-cvc-ptbr-main',
  'デフォルトv1.0': 'utau:defaultvoice',
  '雛乃木まや・連続音Ver1.10': 'utau:hinanogi-maya-renzokuon-v1.10',
  '春歌ナナ補完用音源': 'utau:hokan',
  '和音マコＡ': 'utau:nagonemako_a2',
  '和音マコ(ノイズ除去2)': 'utau:nagonemako_a2',
  '春歌ナナ おしゃまさん連続音': 'utau:oshama_ren',
  '春歌ナナ おしゃまさん単独音': 'utau:oshama_tan',
  '波音リツEve': 'utau:r73_eve',
  '波音リツ・キレ音源Ver1.0': 'utau:r73_kire_ren0100',
  '波音リツ・キレ連続音Ver1.0': 'utau:r73_kire_ren0100',
  '波音リツ 眩': 'utau:r73_mabayu_uruha/r73_mabayu/namineritsu_mabayu',
  '波音リツ 麗': 'utau:r73_mabayu_uruha/r73_uruha/namineritsu_uruha',
  '波音リツ 何かがキレ音源Ver.0.1.1': 'utau:r73_nanika0.1.1',
  '波音リツ連続音Ver1.5.1': 'utau:r73_normal_ren0151',
  '波音リツ強連続音Ver1.5.1': 'utau:r73_strong_ren0151',
  '春歌ナナ連続音': 'utau:renzokuon_2011',
  '春歌ナナ連続音_2023ver': 'utau:renzokuon_2023',
  '春歌ナナ(連続音2023 ver.)': 'utau:renzokuon_2023',
  '健音テイver3 act2.00': 'utau:scottei_v3a2.00',
  '健音テイver3 act2.10': 'utau:scottei_v3a2.10',
  'すこっていver2.0': 'utau:scottei_ver2.0',
  'すこってい/健音テイ ver2.0': 'utau:scottei_ver2.0',
  'すこっていver3.1.1': 'utau:scottei_ver3.1.1',
  'すこってい/健音テイ ver3.1.1': 'utau:scottei_ver3.1.1',
  '春歌ナナVer1.3': 'utau:tandokuon',
  'つくよみちゃんUTAU音源': 'utau:tyc-utau',
  'vcr_ekinefumi': 'utau:utau_voice_ekinefumi_v100',
  '駅音ふみ（えきねふみ）': 'utau:utau_voice_ekinefumi_v100',
  'vcr_ekineriki': 'utau:utau_voice_ekineriki_v100',
  '駅音りき（えきねりき）': 'utau:utau_voice_ekineriki_v100',
  'vcr_miyoshi': 'utau:utau_voice_miyoshi_v010',
  '三石みよし（みついしみよし）': 'utau:utau_voice_miyoshi_v010',
  'vcr_tetsunemai_sweet': 'utau:utau_voice_tetsune_sw_v100',
  '鉄音まい sweet': 'utau:utau_voice_tetsune_sw_v100',
  'vcr_tetsunemai': 'utau:utau_voice_tetsunemai_v121',
  '鉄音まい（てつねまい）': 'utau:utau_voice_tetsunemai_v121',
  '足立レイver3.5.0': 'utau:ver3.5.0',
  '足立レイver3.5.0 (単独音)': 'utau:ver3.5.0-2',
  '闇音レンリ・連続音Ver1.5': 'utau:yaminerenri_1.5-1',
  '欲音ルコ♂ひそひそ音源ver0.90': 'utau:欲音ルコ♂ひそひそ音源(whisper)ver0.90',
  '欲音ルコ♂Ver.2.02': 'utau:欲音ルコ♂単独音Ver.2.02',
  'Alex Floarea -ETERNAL- DS': 'ds:Alex_Floarea_DS',
  'Atena': 'ds:Atena_DS_v100',
  'Canary_DS_v106': 'ds:Canary_DS_v106_PACK',
  '東北切蒲英': 'ds:DiffSinger_Kiritan_Tohoku',
  'Irone Aka [IRIDESCENT] DS': 'ds:Irone_Aka_DS',
  'LEONA -Ubasti- AI for DiffSinger [BETA-β]': 'ds:LEONA.-Ubasti-.AI.for.DiffSinger.BETA',
  'LIEE : Immortal Idol MM 2.8 (JubiLIEE 2025)': 'ds:LIEE-Immortal-Idol-MM2.8',
  'LaBei_Rasubeku_DiffSinger1.1': 'ds:LaBei_Rasubeku_DiffSinger1.1dur',
  '莲华 v2.1': 'ds:Lianhua_DiffSinger_v2.1',
  '波音リツDS': 'ds:NamineRitsu_DiffSinger',
  'Nishiren DS v2.1 Legacy': 'ds:Nishiren.Diffsinger.v2.1.Legacy',
  '绮萱_v2.7.0': 'ds:Qixuan_v2.7.0_DiffSinger_OpenUtau',
  'SPORE': 'ds:SPORE011',
  'TIGER_DS_v106': 'ds:TIGER_DS_v106_PACK',
  'TRITON_DS_v106_PACK': 'ds:TRITON_DS_v106',
  'Multi-langs yamine-renri Normal hop512': 'ds:Yamine_Renri_DiffSinger_hop512',
  'Yohji DS v120': 'ds:Yohji_DS_v110',
});

/** Folder names too general to identify one bank on their own (a user's 'oto' or 'voice' folder). */
const GENERIC_KEYS = new Set(['oto', 'bank', 'voice', 'voices', 'voicebank', 'voicelibrary', 'main', 'cv', 'vcv', 'cvvc', 'vccv', 'e3', 'kiritan', 'tandokuon', 'renzokuon', 'utau', 'diffsinger']);

/** Normalized form folder and bank names are compared in: NFKC, lower case, letters / digits / ♀♂ only. */
export function nameKey(text) {
  return String(text ?? '').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}♀♂]+/gu, '');
}

const usableKey = (k) => k.length >= 3 && !GENERIC_KEYS.has(k);

/** nameKey -> bank id (null when several banks share the key). Built on first use. */
let aliasIndex = null;
function aliases() {
  if (aliasIndex) return aliasIndex;
  aliasIndex = new Map();
  const add = (text, id) => {
    const k = nameKey(text);
    if (!usableKey(k)) return;
    const cur = aliasIndex.get(k);
    if (cur === undefined) aliasIndex.set(k, id);
    else if (cur !== id) aliasIndex.set(k, null);
  };
  for (const id of Object.keys(VOICE_NAMES)) for (const seg of id.replace(/^[a-z]+:/i, '').split('/')) add(seg, id);
  for (const [text, id] of Object.entries(VOICE_FOLDER_ALIASES)) add(text, id);
  return aliasIndex;
}

/** The engine family of an id or bank: 'ds' for DiffSinger, 'utau' for UTAU (preinstalled or imported). */
function family(bankOrId) {
  if (typeof bankOrId === 'string') return /^ds:/i.test(bankOrId) ? 'ds' : /^(utau|user):/i.test(bankOrId) ? 'utau' : '';
  const kind = String(bankOrId?.kind || '').toLowerCase();
  if (kind === 'diffsinger') return 'ds';
  if (kind === 'utau') return 'utau';
  return family(String(bankOrId?.id || ''));
}

/** Folder path segments of a bank, deepest first, then the id's own segments. */
function folderCandidates(bank) {
  const out = [];
  const paths = [bank?.utau?.folder, bank?.ds?.folder, bank?.diffsinger?.folder, bank?.folder, bank?.source, String(bank?.id || '').replace(/^[a-z]+:/i, '')];
  for (const p of paths) {
    if (typeof p !== 'string' || !p) continue;
    const segs = p.split(/[\\/]+/).filter(Boolean);
    for (let i = segs.length - 1; i >= 0; i--) out.push(segs[i]);
    // an imported zip's file name ('TETO-English-150401.zip')
    if (segs.length) out.push(segs[segs.length - 1].replace(/\.(zip|uar|7z|rar)$/i, ''));
  }
  return out;
}

/**
 * The curated names of a bank (VOICE_NAMES entry) or null: by id, else by a folder name or its own name that only
 * one curated bank has (VOICE_FOLDER_ALIASES and the ids' path segments) — of the same engine family, so an
 * imported UTAU copy never takes the name of a DiffSinger bank.
 */
export function curatedNamesFor(bank) {
  if (!bank) return null;
  const id = String(bank.id ?? '');
  if (id && Object.prototype.hasOwnProperty.call(VOICE_NAMES, id)) return VOICE_NAMES[id];
  const fam = family(bank);
  const idx = aliases();
  for (const text of [...folderCandidates(bank), bank.name]) {
    const k = nameKey(text);
    if (!usableKey(k)) continue;
    const hit = idx.get(k);
    if (hit && (!fam || family(hit) === fam)) return VOICE_NAMES[hit];
  }
  return null;
}
