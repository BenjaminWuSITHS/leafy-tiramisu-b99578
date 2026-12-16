// (1.1.10) websing: copied from Cantora src/synth/phonemizers/yue.js
// Cantonese phonemizer (G2P): Chinese characters (traditional or simplified), Jyutping and Arabic numbers ->
// unified phoneme symbols (src/synth/phonemes.js).
//
// Accepted input (one or more syllables per note)
//   * Chinese characters, one syllable per character, read with the embedded table below (about 3,500
//     characters: the common traditional characters, the simplified forms of GB2312 level 1, written-Cantonese
//     characters such as 佢 嘅 咗 喺 冇 嘢 啲 嚟 睇, and frequent variants). Simplified input is also read through
//     the traditional -> simplified table of zh-dict.js. Polyphonic characters are resolved with the
//     neighbouring characters of the same lyric AND of the previous / next note (ctx.prev / ctx.next):
//     銀 + 行 -> hong4, 成 + 長 -> zoeng2, 音 + 樂 -> ngok6, 重 + 新 -> cung4, 機 + 會 -> wui6.
//     A character missing from the table gets a rough reading derived from its Mandarin pinyin
//     (result.guessed); 々 repeats the previous character.
//   * Jyutping with tone numbers 1-6 (nei5 hou2, sik6 faan6) or without tones (nei hou); syllables separated
//     by spaces, apostrophes or hyphens, or run together (neihou, ngoideoi). The entering-tone numbers 7 8 9
//     (= 1 3 6) are accepted. Common Yale / Hong Kong spellings are understood when a syllable is not valid
//     Jyutping: y- = j- (yau, yat, yu), ch- = c-, eung = oeng, euk = oek, eui = eoi, eun = eon, eut = eot,
//     oo = u, ee = i. Syllabic nasals: m (唔), ng (五), hm, hng.
//   * Arabic numbers are read in Cantonese: 2 -> ji6, 15 -> sap6 ng5, 2000 -> loeng5 cin1, 3.5 -> saam1 dim2 ng5
//   * punctuation is ignored; an unreadable lyric returns { phonemes: [] } (index.js then falls back)
//
// Mapping (Jyutping -> unified)
//   initials: b p, p p_h, m m, f f, d t, t t_h, n n, l l, g k, k k_h, ng ng, h h, gw k w, kw k_h w, w w,
//             z ts, c ts_h, s s, j y   (j before i / yu and w before u are silent: ji = i, jyu = ue, wu = u)
//   nuclei:   aa a, a ah, e eh, i i (ih before ng / k), o ao, u u (uh before ng / k), oe / eo oe, yu ue
//   glides:   aai ay, aau aw, ei ey, oi oy, ou ow, ai ah y, au ah w, eu eh w, iu i w, ui u y, eoi oe y
//   codas:    m n ng, and the unreleased stops p t k
// Tones (1-6) are reported in result.tones (typed, or from the character table; 0 = unknown) but do not
// change the phonemes.
//
// Exports: meta, phonemize, splitLyrics, score (the language-module contract of index.js) plus
// toJyutping(text, ctx) -> 'nei5 hou2', jyutpingOf(char), jyutpingToPhonemes(syllable), isJyutpingSyllable(s)
// for other modules (DiffSinger Cantonese dictionaries are keyed by toneless Jyutping).
//
// Extra result fields: jyutping (toneless syllables), tones, unknown (some characters or syllables could not
// be read), guessed (a reading came from the Mandarin fallback).

import { toSimplified, pinyinOf } from './zh-dict.js';
import { isPinyinSyllable } from './zh.js';

export const meta = { id: 'yue', name: 'Cantonese', native: '粵語' };

// ---------------------------------------------------------------------------------------------------------
// Syllable inventory and phoneme mapping

/** Every Jyutping syllable (toneless) that occurs in standard Cantonese. */
const VALID = new Set(`
aa aai aak aam aan aang aap aat aau ai ak am ang ap au e ei m n o oi ok on ong ou uk ung
baa baai baak baan baang baat baau bai bak bam ban bang bat bau be bei bek beng bi bik bin bing bit biu bo bok
bong bou bui buk bun bung but
caa caai caam caan caang caak caap caat caau cai cak cam can cang cap cat cau ce cek ceng ceoi ceon ceot ci
cik cim cin cing cip cit ciu co coek coeng coi cok cong cou cuk cun cung cyu cyun cyut
daa daai daak daam daan daap daat dai dak dang dap dat dau de dei dek deng deoi deon deot deu di dik dim din
ding dip dit diu do doe doek doi dok dong dou duk dung dyun dyut
faa faai faak faan faat fai fan fang fat fau fe fei fiu fo fok fong fu fui fuk fun fung fut
gaa gaai gaak gaam gaan gaang gaap gaat gaau gai gam gan gang gap gat gau ge gei geng geoi gep gik gim gin
ging gip git giu go goe goek goeng goi gok gon gong got gou gu gui guk gun gung gyun gyut
gwaa gwaai gwaak gwaan gwaang gwaat gwai gwan gwang gwat gwik gwing gwo gwok gwong
haa haai haak haam haan haang haap haau hai hak ham han hang hap hat hau hei hek heng heoi hik him hin hing
hip hit hiu ho hoe hoeng hoi hok hon hong hot hou huk hung hyun hyut hm hng
jaa jaai jaak jai jam jan jap jat jau je jeng jeoi jeon ji jik jim jin jing jip jit jiu jo joek joeng jou juk
jung jyu jyun jyut
kaa kaai kaat kaau kai kam kan kang kap kat kau ke kei kek keoi kik kim kin king kit kiu ko koe koek koeng koi
kok kong ku kui kuk kung kut kyun kyut
kwaa kwaai kwaang kwai kwan kwik kwok kwong
laa laai laak laam laan laang laap laat laau lai lak lam lang lap lat lau le lei lek lem leng leoi leon leot
li lik lim lin ling lip lit liu lo loek loeng loi lok long lou luk lung lyun lyut
maa maai maak maan maang maat maau mai mak mam man mang mat mau me mei meng mi mik min ming mit miu mo mok
mong mou mui muk mun mung mut
naa naai naam naan naap naat naau nai nak nam nan nang nap nat nau ne nei neoi neot ng ni nik nim nin ning nip
niu no noeng noi nok nong nou nuk nung nyun
ngaa ngaai ngaak ngaam ngaan ngaang ngaap ngaat ngaau ngai ngak ngam ngan ngang ngap ngat ngau ngit ngo ngoi
ngok ngon ngong ngou nguk ngung
paa paai paak paan paang paat paau pai pan pang pat pau pei pek peng pik pin ping pit piu po poi pok pong pou
pui puk pun pung put
saa saai saak saam saan saang saap saat saau sai sak sam san sang sap sat sau se sei sek seng seoi seon seot
si sik sim sin sing sip sit siu so soek soeng soi sok song sou suk sung syu syun syut
taa taai taam taan taap taat tai tam tan tang tau tek teng teoi teon tik tim tin ting tip tit tiu to toe toi
tok tong tou tuk tung tyun tyut
waa waai waak waan waang waat wai wan wang wat wik wing wo wou wok wong wu wui wun wut
zaa zaai zaak zaam zaan zaang zaap zaat zaau zai zak zam zan zang zap zat zau ze zek zeng zeoi zeon zeot zi
zik zim zin zing zip zit ziu zo zoek zoeng zoi zok zong zou zuk zung zyu zyun zyut
`.split(/\s+/).filter(Boolean));

/** Initials, longest first. */
const INITIALS = ['gw', 'kw', 'ng', 'b', 'p', 'm', 'f', 'd', 't', 'n', 'l', 'g', 'k', 'h', 'w', 'z', 'c', 's', 'j'];

const INITIAL_PH = {
  b: ['p'], p: ['p_h'], m: ['m'], f: ['f'], d: ['t'], t: ['t_h'], n: ['n'], l: ['l'], g: ['k'], k: ['k_h'],
  ng: ['ng'], h: ['h'], gw: ['k', 'w'], kw: ['k_h', 'w'], w: ['w'], z: ['ts'], c: ['ts_h'], s: ['s'], j: ['y'],
};

const FINAL_PH = {
  aa: ['a'], aai: ['ay'], aau: ['aw'], aam: ['a', 'm'], aan: ['a', 'n'], aang: ['a', 'ng'], aap: ['a', 'p'],
  aat: ['a', 't'], aak: ['a', 'k'],
  ai: ['ah', 'y'], au: ['ah', 'w'], am: ['ah', 'm'], an: ['ah', 'n'], ang: ['ah', 'ng'], ap: ['ah', 'p'],
  at: ['ah', 't'], ak: ['ah', 'k'],
  e: ['eh'], ei: ['ey'], eu: ['eh', 'w'], em: ['eh', 'm'], en: ['eh', 'n'], eng: ['eh', 'ng'], ep: ['eh', 'p'],
  et: ['eh', 't'], ek: ['eh', 'k'],
  i: ['i'], iu: ['i', 'w'], im: ['i', 'm'], in: ['i', 'n'], ing: ['ih', 'ng'], ip: ['i', 'p'], it: ['i', 't'],
  ik: ['ih', 'k'],
  o: ['ao'], oi: ['oy'], ou: ['ow'], om: ['ao', 'm'], on: ['ao', 'n'], ong: ['ao', 'ng'], ot: ['ao', 't'],
  ok: ['ao', 'k'],
  u: ['u'], ui: ['u', 'y'], un: ['u', 'n'], ung: ['uh', 'ng'], ut: ['u', 't'], uk: ['uh', 'k'],
  oe: ['oe'], oeng: ['oe', 'ng'], oek: ['oe', 'k'], eoi: ['oe', 'y'], eon: ['oe', 'n'], eot: ['oe', 't'],
  yu: ['ue'], yun: ['ue', 'n'], yut: ['ue', 't'],
  m: ['m'], ng: ['ng'], n: ['n'],
};

/** { ini, fin } of a valid toneless syllable. */
function splitSyllable(syl) {
  if (syl === 'm' || syl === 'ng' || syl === 'n') return { ini: '', fin: syl };
  if (syl === 'hm' || syl === 'hng') return { ini: 'h', fin: syl.slice(1) };
  for (const i of INITIALS) if (syl.length > i.length && syl.startsWith(i) && FINAL_PH[syl.slice(i.length)]) return { ini: i, fin: syl.slice(i.length) };
  return { ini: '', fin: syl };
}

const PH_CACHE = new Map();

/** Unified phonemes of a valid toneless Jyutping syllable, or null. */
function syllablePhonemes(syl) {
  const hit = PH_CACHE.get(syl);
  if (hit) return hit.slice();
  if (!VALID.has(syl)) return null;
  const { ini, fin } = splitSyllable(syl);
  const f = FINAL_PH[fin];
  if (!f) return null;
  let init = ini ? INITIAL_PH[ini] || [] : [];
  if (ini === 'j' && (fin[0] === 'i' || fin.startsWith('yu'))) init = []; // ji = i, jyu = ue
  if (ini === 'w' && fin[0] === 'u') init = []; // wu = u, wui = u y
  const ph = [...init, ...f];
  PH_CACHE.set(syl, ph);
  return ph.slice();
}

/** Valid spelling of a toneless syllable (Jyutping, or a common Yale / Hong Kong spelling), or null. */
function canonical(s) {
  if (VALID.has(s)) return s;
  let t = s.replace(/eung$/, 'oeng').replace(/euk$/, 'oek').replace(/eui$/, 'eoi').replace(/eun$/, 'eon')
    .replace(/eut$/, 'eot').replace(/oo/, 'u').replace(/ee/, 'i');
  if (t.startsWith('ch')) t = 'c' + t.slice(2);
  if (t[0] === 'y') t = t[1] === 'u' ? 'jy' + t.slice(1) : 'j' + t.slice(1);
  return t !== s && VALID.has(t) ? t : null;
}

/** Is this (toneless, or with a trailing tone number) a Jyutping syllable? */
export function isJyutpingSyllable(s) {
  const m = /^([a-z]+)([1-9])?$/.exec(String(s ?? '').trim().toLowerCase());
  return !!m && VALID.has(m[1]);
}

/**
 * Unified phonemes of one Jyutping syllable as typed ('nei5', 'hou', 'cheung'), or null.
 * @param {string} syllable @returns {string[]|null}
 */
export function jyutpingToPhonemes(syllable) {
  try {
    const r = parseLatinRun(norm(syllable).trim().toLowerCase());
    if (!r.ok || r.syls.length !== 1) return null;
    return r.syls[0].ph.slice();
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------------------------------------
// Character table: "jyutping:characters" groups (toned). Readings were chosen for sung lyrics (literary
// readings where the colloquial one is not the usual sung form). Context readings are in PHRASES.

const TABLE = `
aa1:吖鸦丫 aa2:哑啞 aa3:亞阿啊呀 aai1:埃挨唉哎 aai3:嗌隘 aan3:晏 aap3:鴨 aat3:壓押遏 aau1:凹 ai2:矮 ak1:握呃厄扼 am3:暗 ap1:噏
au1:歐鸥 au2:殴呕
baa1:巴爸疤芭叭笆 baa2:把靶 baa3:霸坝 baa6:吧罷 baai2:擺 baai3:拜 baai6:敗 baak3:百伯佰 baak6:白帛 baan1:班斑扳颁 baan2:版板闆
baan6:辦扮 baat3:八捌 baau1:包胞鮑苞 baau2:飽 baau3:爆 bai3:閉蔽 bai6:幣毙弊陛 bak1:北 bam1:泵 ban1:奔賓彬斌滨 ban2:品 ban3:鬢
ban6:笨 bang1:崩绷 bat1:不筆畢 bat6:拔跋 be1:啤 bei1:悲卑碑 bei2:比彼俾畀 bei3:秘祕臂 bei6:被備避鼻惫 beng2:餅 beng3:柄 beng6:病
bik1:迫壁逼碧 bin1:邊鞭辫 bin2:扁贬 bin3:變 bin6:便辯辨 bing1:兵冰 bing2:丙秉炳 bing6:並 bit1:必 bit6:別别 biu1:標錶彪 biu2:表
bo1:波坡玻菠 bo3:播噃 bok3:博駁縛搏膊 bok6:薄泊雹 bong1:幫邦 bong2:膀榜绑 bong6:镑磅傍 bou1:煲褒 bou2:保寶補堡 bou3:報布佈怖 bou6:部步暴捕哺簿
bui1:杯 bui3:背貝輩辈 buk1:卜 buk6:僕瀑 bun1:般搬 bun2:本 bun3:半 bun6:伴叛胖拌绊畔 but6:勃撥脖
caa1:差叉 caa3:岔诧 caa4:查茶 caai1:猜 caai2:踩 caai4:柴 caak1:測测 caak3:策冊拆册 caak6:賊 caam1:參掺 caam2:慘 caam4:慚蚕馋
caan1:餐 caan2:產铲 caan3:燦璨 caan4:殘 caang1:撐撑 caang2:橙 caap3:插 caat3:察擦刷 caau1:抄钞 caau2:吵炒 caau4:巢
cai1:妻栖凄 cai3:砌 cai4:齊 cam1:侵 cam2:寝 cam4:沉尋沈噚 can1:親 can2:診疹 can3:趁衬 can4:陳塵 cang4:曾層 cap1:輯 cat1:七漆
cau1:秋抽 cau2:醜丑瞅 cau3:臭湊嗅凑 cau4:籌酬畴踌稠绸囚 ce1:車奢 ce2:且扯 ce4:邪斜 cek3:尺赤 ceoi1:吹趨催摧璀趋炊崔 ceoi2:取娶 ceoi3:趣脆翠
ceoi4:除隨徐錘捶 ceon1:春椿 ceon2:蠢 ceon4:秦巡循旬 ceot1:出 ci1:癡痴疵雌 ci2:此始齒恥侈矢 ci3:次刺翅賜厕炽帜 ci4:持詞遲辭慈池磁茨馳匙瓷脐
ci5:似柿恃峙 cik1:斥戚 cim1:簽殲纖 cim4:潛 cin1:千遷 cin2:淺闡 cin4:前錢纏 cin5:踐 cing1:清稱青 cing2:請逞拯 cing3:秤
cing4:情程呈懲晴澄 cit3:設切徹撤澈辙 ciu1:超昭 ciu2:悄 ciu3:肖峭俏 ciu4:潮瞧 co1:初搓 co2:楚礎 co3:錯挫 co4:锄 co5:坐 coek3:桌卓戳绰
coeng1:槍窗昌猖 coeng2:搶 coeng3:唱暢倡 coeng4:長場牆墻詳祥腸翔薔墙 coi2:採采彩睬 coi3:賽菜蔡 coi4:才財材裁 cong1:蒼艙倉沧疮 cong2:廠闖敞
cong3:創 cong4:藏床牀 cou1:操粗 cou2:草 cou3:措澡醋糙躁噪燥 cou4:曹嘈槽 cuk1:速束促蓄畜矗簇 cung1:充衝沖匆聰衷葱 cung2:寵 cung4:從松蟲叢
cyu3:處 cyu4:廚橱躇 cyu5:署儲柱曙贮 cyun1:村穿川 cyun2:喘揣 cyun3:串寸窜 cyun4:全傳存泉痊
daa2:打 daai1:呆 daai2:歹 daai3:帶戴 daai6:大 daam1:擔耽 daam2:膽 daam6:淡啖 daan1:單丹 daan2:蛋 daan3:旦誕 daan6:但
daap3:答搭 daap6:踏 daat6:達噠 dai1:低 dai2:底抵 dai3:帝蒂缔 dai6:第弟遞隸逮 dak1:得德 dak6:特 dang1:登燈蹬 dang2:等 dang3:凳
dang6:鄧瞪 dat6:突凸 dau1:兜 dau2:斗抖陡 dau3:鬥 dau6:豆逗痘 de1:爹 de2:嗲 dei6:地哋 dek6:笛 deng1:盯钉 deng6:訂 deoi1:堆
deoi3:對 deoi6:隊兑 deon1:噸敦墩蹲 deon6:頓钝遁 di1:啲 dik1:的 dik6:敵迪滴涤 dim2:點 dim3:店掂惦 din1:顛 din2:典 din6:電殿奠淀
ding1:丁叮 ding2:頂鼎 ding6:定 dip6:蝶碟谍叠 dit3:跌 dit6:秩迭 diu1:丟雕凋丢叼刁 diu3:吊钓 diu6:調掉 do1:多哆 do2:朵躲 do6:惰堕
doek3:琢啄 doi6:代待袋 dong1:當 dong2:黨擋 dong3:檔 dong6:蕩盪 dou1:都刀 dou2:倒島賭捣堵睹 dou3:到妒 dou6:道度導杜渡盜蹈稻悼镀 duk1:督
duk6:獨讀毒 dung1:東冬 dung2:懂董 dung3:凍 dung6:動洞棟 dyun1:端 dyun2:短 dyun3:锻 dyun6:段缎 dyut6:奪
faa1:花 faa3:化 faai3:快塊筷 faan1:翻番 faan2:反返 faan3:泛販 faan4:凡煩繁帆樊 faan6:範范犯飯瓣 faat3:發法髮发 fai1:揮輝徽 fai3:費廢肺沸
fai6:吠 fan1:分婚紛昏芬氛吩荤勋熏 fan2:粉 fan3:訓瞓粪 fan4:坟焚 fan5:奮憤忿 fan6:份 fat1:忽弗彿拂窟 fat6:佛罰乏伐閥 fau2:否剖 fau4:浮
fau6:埠 fe1:啡 fei1:非飛菲妃 fei2:匪翡诽 fei4:肥 fo1:科 fo2:火伙夥顆棵 fo3:貨課 fok3:霍 fong1:方荒芳慌謊坊肪 fong2:訪仿晃彷纺恍 fong3:放況
fong4:房防妨 fu1:夫呼膚俘枯敷孵 fu2:府苦虎撫甫琥俯斧腑 fu3:富副庫賦褲 fu4:乎符扶 fu5:婦 fu6:父負付附腐赴傅輔咐 fui1:灰恢魁 fui3:悔晦 fuk1:複福幅腹覆辐
fuk6:服復伏复 fun1:歡寬 fun2:款 fung1:風封豐峰瘋鋒蜂楓烽峯 fung3:讽 fung4:馮縫逢 fung6:奉鳳 fut3:闊
gaa1:家加嘉 gaa2:假架賈 gaa3:價駕嫁㗎咖稼价 gaai1:階街皆佳 gaai2:解 gaai3:界介屆戒 gaak3:格革隔 gaam1:監 gaam2:減 gaam3:鑑 gaan1:間艱奸
gaan2:簡揀茧 gaang1:耕 gaap3:甲夾頰鴿 gaau1:交膠郊 gaau2:搞搅狡饺绞 gaau3:教較 gai1:雞鷄 gai2:偈 gai3:計繼 gam1:金今甘柑 gam2:感敢錦噉
gam3:禁咁 gam6:撳 gan1:根跟斤巾筋 gan2:僅緊謹 gan6:近 gang1:庚羹 gang2:耿梗 gang3:更 gap1:急 gat1:吉 gau2:九久狗糾苟韭
gau3:究夠救垢灸咎疚 gau6:舊嚿 ge3:嘅 gei1:機基肌飢饑讥姬 gei2:己幾紀几 gei3:記既寄 gei6:技忌妓 geng2:頸 geng3:鏡 geoi1:居 geoi2:舉矩
geoi3:據句锯 geoi6:具巨懼炬 gik1:擊激棘 gik6:極 gim1:兼 gim2:檢撿 gim3:劍 gin1:堅肩 gin3:見建 gin6:件健鍵 ging1:經京驚荆兢
ging2:境警竟景 ging3:敬徑茎 ging6:競勁 gip3:劫 git3:結潔 git6:傑 giu1:嬌浇骄 giu2:繳矫 giu3:叫 go1:哥歌 go2:嗰 go3:個 goek3:腳
goeng1:疆僵姜 goi1:該 goi2:改 gok3:各覺角閣搁 gon1:乾干肝桿杆竿 gon2:趕 gon3:幹 gong1:江剛崗綱岡扛缸 gong2:講港 gong3:降鋼 got3:割葛
gou1:高糕膏羔 gou2:稿 gou3:告 gu1:姑孤辜菇咕沽 gu2:古股鼓估 gu3:故顧固僱雇 gui6:攰 guk1:谷穀菊鞠 guk6:局 gun1:觀官冠棺 gun2:管館 gun3:貫灌罐
gung1:公工功供攻宮恭弓躬 gung2:巩拱 gung3:貢槓杠 gung6:共
gwaa1:瓜 gwaa2:寡 gwaa3:掛啩褂 gwaai1:乖 gwaai2:拐 gwaai3:怪 gwaan1:關 gwaan3:慣 gwaang6:逛 gwaat3:刮 gwai1:歸龜闺
gwai2:鬼軌诡 gwai3:貴季桂瑰悸 gwai6:櫃跪馈 gwan1:軍均君钧 gwan2:滾 gwan3:棍 gwang1:轟 gwat1:骨 gwat6:掘倔 gwik1:隙 gwo1:戈
gwo2:果裹菓 gwo3:過 gwok3:國郭 gwong1:光 gwong2:廣
gyun1:捐鹃娟 gyun2:卷捲 gyun3:眷绢 gyun6:倦
haa1:哈蝦 haa4:霞 haa6:下夏厦暇 haai1:嗨 haai4:孩鞋骸谐嚡 haai5:蟹骇 haai6:械懈 haak3:客嚇 haam3:喊 haam4:函涵咸衔 haam6:陷馅
haan4:閒閑 haan6:限 haang1:坑 haap6:峽狹匣 haau1:敲吼酵烤哮 haau2:考巧 haau3:孝 haau6:效校 hai2:喺 hai6:系係繫 hak1:克黑刻赫
ham1:堪 ham2:砍坎 ham3:勘嵌 ham4:含 ham6:冚憾撼 han2:很狠垦恳 han4:痕 han6:恨 hang1:哼亨 hang2:肯啃 hang4:行衡恆 hang6:幸杏
hap1:恰洽 hap6:合俠盒 hat1:乞 hat6:核轄瞎 hau2:口 hau4:侯喉猴 hau5:厚 hau6:後候后 hei1:希欺稀犧禧唏曦嘻嘿嬉熙 hei2:起喜豈 hei3:氣器戲棄汽
hek3:吃 heoi1:虛吁噓墟 heoi2:許 heoi3:去 him1:谦 him2:險 him3:欠 hin1:牽掀轩 hin2:顯遣谴 hin3:獻憲 hing1:輕興兄卿 hing3:慶
hip3:協脅歉愜怯 hit3:歇 hiu2:曉 hiu3:窍 ho1:呵苛 ho2:可 ho4:何河荷 ho6:賀 hoe1:靴 hoeng1:香鄉 hoeng2:響享晌 hoeng3:向 hoi1:開
hoi2:海凱 hoi6:害 hok3:殼 hok6:學鶴鹤 hon1:刊 hon2:罕 hon3:看漢 hon4:韓寒 hon5:悍旱 hon6:汗翰捍焊 hong1:康腔糠筐眶 hong2:慷
hong4:航杭 hong6:項巷 hot3:喝渴褐 hou2:好 hou3:耗 hou4:毫豪壕嚎 hou6:號浩 huk1:哭 huk6:酷 hung1:空胸兇凶匈汹 hung2:恐孔 hung3:控哄烘
hung4:紅雄洪熊鴻虹 hyun1:圈喧 hyun2:犬 hyun3:券勸绚 hyut3:血
jaa5:也 jaa6:廿 jam1:音陰欽 jam2:飲 jam3:荫 jam4:吟淫 jam6:任 jan1:因恩欣姻殷茵甄 jan2:隱忍 jan3:印 jan4:人仁寅 jan5:引癮瘾
jan6:孕韧刃 jap1:泣 jap6:入 jat1:一壹 jat6:日逸溢 jau1:優休憂幽丘 jau3:幼 jau4:由遊游油尤猶柔郵悠酋揉 jau5:有友誘 jau6:又右佑 je1:吔
je4:爺耶椰 je5:野惹嘢冶 je6:夜 jeng4:贏 jeoi5:蕊 jeoi6:銳 jeon6:潤闰 ji1:醫依衣伊漪咿 ji2:椅咦倚 ji3:意 ji4:而兒疑移儀宜誼姨夷
ji5:以已爾議耳擬矣 ji6:二義易異贰 jik1:益億憶抑臆 jik6:亦譯役翼液疫逆腋翌 jim1:淹 jim2:掩 jim3:厭俺 jim4:嚴炎嫌鹽 jim5:染冉 jim6:驗豔艷焰
jin1:煙咽焉 jin2:演衍 jin3:燕宴 jin4:然言研延燃賢弦蜒 jin6:現砚彦 jing1:應英扔鷹嬰櫻缨 jing2:影映 jing4:形營型仍迎刑凝盈莹萤荧蝇 jing6:認
jip6:業葉頁孽 jit6:熱 jiu1:腰邀妖 jiu3:要 jiu4:搖遙饒摇瑶窑谣姚尧 jiu5:擾繞 jiu6:耀 jo1:哟 joek3:約躍 joek6:若藥弱虐钥 joeng1:央殃鸯秧
joeng4:陽洋楊揚羊 joeng5:養仰氧癢 joeng6:樣讓漾酿壤嚷 juk1:沃郁旭 juk6:育玉肉欲慾獄辱浴 jung1:翁雍 jung2:擁湧冗踊蛹 jung4:容融庸溶戎茸蓉熔绒佣
jung5:勇 jung6:用 jyu1:於迂淤 jyu4:如餘余魚漁愚愉儒茹蠕孺榆虞舆俞逾渝隅娱屿 jyu5:與語予雨宇乳羽汝禹 jyu6:預遇愈御譽豫裕寓喻 jyun1:淵鸳冤 jyun2:院丸婉宛苑
jyun3:怨 jyun4:原員完元源園圓沿緣玄袁懸铅猿 jyun5:遠軟阮 jyun6:願縣眩 jyut3:乙 jyut6:月越閱曰穴悅粤
kaa1:卡 kaai2:楷 kaau3:靠 kai1:溪稽 kai2:啟啓 kai3:契 kam1:襟 kam4:琴擒禽 kan4:勤芹 kap1:給級吸汲 kap6:及 kat1:咳 kau1:溝
kau3:構購扣寇 kau4:求球 kau5:舅 ke2:茄 ke4:騎 kei1:畸 kei3:冀 kei4:其期奇旗歧棋崎祈 kei5:企 kek6:劇 keoi1:區驅俱拘軀驹 keoi4:渠
keoi5:距拒佢 kim4:钳 king1:傾 king2:顷 king4:瓊鯨擎 kit3:揭竭 kiu2:轿 kiu4:橋喬侨翘 koek3:卻却 koeng4:強 koi3:概蓋慨钙溉 kok3:確
kong3:抗 kui2:繪潰贿 kuk1:曲 kung4:窮 kut3:括
kwaa1:跨誇垮 kwaang1:框 kwai1:規虧盔窥 kwai4:攜葵 kwai5:愧 kwan1:昆坤 kwan2:菌捆 kwan3:困睏窘 kwan4:群裙羣 kwok3:廓 kwong3:擴礦旷
kwong4:狂
kyun4:權拳 kyut3:決缺诀
laa1:啦 laa3:喇 laai1:拉 laai6:賴 laak3:嘞 laam4:藍婪篮 laam5:覽攬 laam6:艦缆滥 laan4:蘭攔欄澜 laan5:懶 laan6:爛 laang1:唥
laang5:冷 laap6:立臘蠟垃 laat6:辣 laau4:撈 lai4:黎嚟犁 lai5:禮 lai6:例麗厲勵荔 lak6:勒肋 lam4:林臨淋琳霖 lam5:凛凜 lap1:粒 lat1:甩
lau4:流留劉樓瘤琉榴硫 lau5:柳搂 lau6:溜漏陋 le5:咧 lei4:離璃梨厘篱狸漓 lei5:理李履鲤 lei6:利莉吏俐 lek1:叻 leng3:靚 leng5:嶺 leoi4:雷擂
leoi5:裡裏旅呂縷蕾磊垒铝侣屡里 leoi6:類慮淚累滤 leon4:倫輪鄰磷鳞沦 leon5:卵 leon6:論吝 leot6:律栗 li1:哩 lik6:力歷曆沥 lim4:廉簾镰 lim5:臉
lim6:敛 lin4:連憐蓮鏈漣 lin6:練煉 ling1:拎 ling4:靈零齡凌玲陵鈴棱菱伶羚 ling5:領 ling6:令另 lip6:獵 lit6:列烈裂 liu4:療聊遼撩僚燎寥
liu5:了潦 liu6:料廖 lo1:囉 lo2:裸攞 lo3:咯 lo4:羅邏萝螺锣箩 loek6:略掠 loeng4:良糧梁涼粱 loeng5:兩倆 loeng6:量亮輛諒 loi4:來萊
lok3:洛絡酪烙骆 lok6:落樂 long4:郎狼廊琅榔 long5:朗 long6:浪晾 lou1:嚕 lou2:佬 lou4:勞牢盧爐芦颅庐驴 lou5:老魯姥卤虏 lou6:路露鷺赂 luk1:麓碌
luk6:六陸錄綠鹿禄戮 lung1:窿 lung4:龍隆籠朧聋咙 lung5:垄拢 lung6:弄 lyun2:戀 lyun4:聯峦 lyun6:亂 lyut3:劣
m4:唔呣 maa1:媽 maa3:嗎嘛 maa4:麻嫲 maa5:馬瑪碼蚂 maa6:罵 maai4:埋 maai5:買 maai6:賣邁 maan4:蠻 maan5:晚 maan6:萬慢曼漫馒蔓
maang4:盲 maang5:猛 maang6:孟 maau1:貓 maau4:矛茅 maau5:牡 maau6:貌 mai1:眯 mai4:迷谜 mai5:米 mai6:咪 mak6:默麥墨脈陌
man1:蚊 man4:民文聞紋氓 man5:敏吻悯 man6:問紊 mang4:盟萌 mat1:乜 mat6:物密蜜襪勿 mau4:謀眸牟 mau5:某亩 mau6:貿茂谬 me1:咩 mei4:微眉彌薇
mei5:美尾靡 mei6:未味媚寐 mik6:覓 min4:棉眠綿 min5:免勉冕缅 min6:面麵麪 ming4:明名鳴冥 ming5:銘皿 ming6:命 mit6:滅蔑 miu4:描苗瞄
miu5:秒渺藐 miu6:妙廟 mo1:麼么摩魔 mo2:摸 mo4:磨蘑 mok1:剝剥 mok6:莫幕漠膜寞 mong4:忙亡忘茫芒 mong5:網妄莽 mong6:望 mou4:無毛模巫摹诬芜毋
mou5:武母姆舞冇嫵拇侮 mou6:務冒霧帽墓慕暮募戊 mui4:梅媒煤枚玫莓霉 mui5:每 mui6:妹昧 muk6:目木牧穆睦 mun4:們門瞒 mun5:滿 mun6:悶 mung4:蒙朦檬
mung6:夢 mut3:抹 mut6:沒末沫
naa2:乸 naa4:拿娜嗱 naa5:那哪 naai5:乃奶 naam4:南男喃 naan4:難 naap6:納 naau4:锚挠 naau6:鬧 nai4:泥 nam2:諗 nang4:能 nau1:嬲
nau2:紐扭钮朽 ne1:呢 nei4:尼妮 nei5:你您妳祢 nei6:饵腻 neoi2:囡 neoi5:女
ng4:吳吾梧 ng5:五午伍 ng6:誤悟嗯晤 ngaa4:牙芽 ngaa5:雅瓦 ngaa6:訝 ngaai4:涯崖 ngaai6:艾 ngaak6:額 ngaam1:啱 ngaam4:岩癌
ngaan4:顏 ngaan5:眼 ngaan6:雁 ngaang6:硬 ngaau5:咬 ngai4:危霓倪巍 ngai5:蚁 ngai6:藝偽魏毅 ngan4:銀 ngau1:勾钩鈎 ngau4:牛
ngau5:偶藕 ngo4:俄鵝蛾峨娥 ngo5:我 ngo6:餓臥 ngoi6:外礙 ngok6:岳 ngon6:岸 ngong4:昂 ngou4:敖熬翱 ngou6:傲
nik1:匿 nik6:溺 nim1:粘 nim6:念 nin4:年 ning4:寧柠狞 ning6:擰 nip6:捏聂 niu5:鳥 niu6:尿 no4:挪 no6:懦糯 noeng4:娘
noi6:內耐奈 nok6:諾 nong4:囊 nou4:奴 nou5:腦努惱 nou6:怒 nung4:農濃脓 nyun5:暖 nyun6:嫩
o1:柯喔 o4:哦 oi1:哀 oi2:蔼 oi3:愛 ok3:惡 on1:安鞍 on3:案按 ong1:肮 ou1:噢 ou2:袄 ou3:奧澳奥懊
paa1:趴 paa3:怕帕 paa4:爬扒耙琶 paai3:派湃 paai4:排牌 paak1:啪 paak3:拍柏魄珀 paan1:攀 paan3:盼 paang1:烹 paang4:彭鵬澎棚膨
paang5:棒 paau1:拋泡抛 paau2:跑 paau3:炮豹 paau4:咆 pai1:批 pan3:噴 pan4:貧頻 pang4:朋憑 pat1:匹 pei1:披 pei2:鄙 pei3:屁譬
pei4:皮疲琵脾 pek3:劈 pik1:闢霹僻 pin1:編篇偏翩 pin3:片遍騙 ping1:砰 ping3:拼聘 ping4:平評瓶屏萍蘋坪 pit3:撇瞥 piu1:飄漂 piu3:票
piu4:瓢 po2:頗 po3:破 po4:婆 pok3:撲樸 pong4:旁龐 pong5:蚌 pou1:鋪 pou2:普浦谱 pou3:舖 pou4:葡菩袍蒲 pou5:抱 pui1:胚
pui3:配佩沛 pui4:培陪賠徘裴 pui5:倍 pun1:潘 pun3:判 pun4:盤盆磐 pung2:捧 pung3:碰 pung4:蓬篷 put3:泼
saa1:沙莎卅砂纱 saa2:啥灑耍洒 saai1:嘥 saai3:晒曬 saam1:三衫 saan1:山珊删 saan3:散傘 saang1:甥 saang2:省 saap3:圾涩
saat3:殺薩撒剎刹煞 saau1:梢 saau2:稍 saau3:哨 sai1:西筛嘶犀 sai2:洗駛 sai3:世勢細婿 sai6:誓逝噬 sak1:塞 sam1:心深森芯 sam2:審婶
sam3:滲 sam6:甚 san1:新身申伸辛薪呻绅 san4:神臣晨辰 san6:慎肾 sang1:生牲 sap1:濕 sap6:十什拾 sat1:失室瑟膝 sat6:實 sau1:收修艘羞
sau2:手首守搜 sau3:秀獸瘦嗽漱锈绣銹 sau4:仇愁 sau6:受授售壽 se1:些 se2:寫捨 se3:舍赦卸泻 se4:蛇 se5:社 se6:射 sei2:死 sei3:四肆 sek3:錫
sek6:石硕 seng1:腥 seoi1:需須雖衰须 seoi2:水 seoi3:歲稅碎帥 seoi4:誰垂 seoi5:緒墅髓絮 seoi6:睡瑞粹遂穗隧 seon1:詢 seon2:笋
seon3:信迅訊遜瞬舜 seon4:純唇醇淳驯 seon6:順 seot1:率摔恤 seot6:術述 si1:斯司思師施詩私絲屍獅撕 si2:使史屎 si3:試嗜 si4:時 si5:市
si6:是事士示視氏侍仕 sik1:式色識息適釋析悉惜飾熄拭昔晰媳适 sik6:食蚀 sim2:閃陝 sim4:禪禅蝉 sin1:先鮮仙 sin3:線扇煽腺綫 sin6:善羨擅膳 sing1:聲星升猩惺
sing2:醒 sing3:性勝聖姓 sing4:成城承誠乘繩 sing6:盛 sip3:涉攝 sit3:薛洩泄竊屑 sit6:舌 siu1:消銷燒蕭宵霄 siu2:小少 siu3:笑啸 siu6:紹兆肇
so1:疏蔬梳梭唆嗦 so2:所鎖琐 so4:傻 soek3:削爍 soeng1:相商雙傷箱霜厢镶湘 soeng2:想賞 soeng4:常償嘗嚐裳 soeng6:上尚 soi1:腮 sok3:索
song1:桑 song2:嗓爽 song3:喪 sou1:鬚蘇搔骚酥甦 sou2:嫂 sou3:數訴素掃塑溯 suk1:縮叔肅宿 suk6:屬熟淑赎 sung1:鬆 sung2:聳 sung3:送宋餸
sung4:崇 syu1:書輸舒枢抒 syu2:鼠暑 syu3:恕 syu4:殊薯 syu6:樹竖 syun1:宣孫酸 syun2:選損 syun3:算蒜 syun4:船旋 syut3:說雪
taa1:他她它 taai3:太態泰貸汰 taai5:舵 taam1:貪 taam3:探 taam4:談譚痰潭 taan1:灘攤瘫 taan2:坦忐毯 taan3:嘆歎碳炭 taan4:彈壇檀
taap3:塔塌 tai1:梯 tai2:體睇 tai3:替涕剃屉 tai4:提題啼堤蹄 tam5:氹 tan1:吞 tan3:褪 tang4:騰藤 tau1:偷 tau3:透 tau4:頭投 tek3:踢
teng1:聽廳 teng5:艇 teoi1:推 teoi2:腿 teoi3:退 teoi4:颓 teon5:盾 tik1:惕忑剔 tim1:添 tim2:舔 tim4:甜恬 tin1:天 tin4:田填
ting1:汀 ting4:停庭廷亭 ting5:挺 tip3:貼帖 tit3:鐵 tiu1:挑 tiu3:跳眺 tiu4:條迢 to1:拖 to3:唾 to4:陀驼 to5:妥椭 toi1:胎
toi4:台臺颱抬苔 toi5:怠 tok3:托託拓 tong1:湯 tong2:躺倘淌 tong3:趟烫 tong4:唐堂糖塘棠膛 tou1:滔 tou2:土討祷 tou3:套吐兔
tou4:圖逃徒途陶塗桃濤屠萄淘掏 tou5:肚 tuk1:禿 tung1:通 tung2:統桶捅 tung3:痛疼 tung4:同童銅筒桐瞳彤 tyun4:團屯臀 tyun5:斷 tyut3:脫脱
uk1:屋
waa1:娃蛙嘩哇洼 waa4:華 waa6:話畫 waai1:歪 waai4:懷槐淮 waai6:壞 waak6:或劃惑 waan1:灣彎 waan2:玩 waan4:還環頑 waan5:挽
waan6:患幻宦 waang4:橫 waat3:挖 waat6:滑猾 wai1:威萎 wai2:委毀卉 wai3:慰餵畏尉喂蔚 wai4:維圍遺唯違韋惟 wai5:偉讳苇纬 wai6:為位衛謂慧惠胃爲
wan1:溫瘟 wan2:穩搵揾 wan4:雲云魂渾暈匀 wan5:允蘊尹陨韵 wan6:運混 wang4:宏弘 wat1:屈鬱 wik6:域 wing4:榮 wing5:永 wing6:颖咏泳詠
wo1:窩鍋蜗涡 wo3:喎 wo4:和禾 wo6:禍 wok6:獲穫 wong1:汪 wong2:枉 wong4:王黃皇煌徨蝗簧凰惶 wong5:往 wong6:旺 wu1:烏污呜
wu4:胡鬍湖糊蝴狐瑚壶葫弧 wu6:護戶互沪芋 wui4:回徊迴 wui5:會 wui6:匯彙 wun2:碗腕惋 wun4:援垣 wun6:換緩喚痪焕 wut6:活
zaa1:抓咱揸渣 zaa3:炸咋榨乍诈 zaai1:斋 zaai3:債 zaai6:寨 zaak3:責窄 zaak6:澤擇宅摘掷 zaam2:斬眨崭 zaam3:湛 zaam6:站暫 zaan2:盏
zaan3:讚贊 zaan6:賺綻栈撰 zaang1:掙 zaap3:砸 zaap6:集習雜襲闸 zaat3:扎札 zaau1:嘲 zaau2:找爪 zaau3:罩 zaau6:驟 zai1:劑擠
zai2:仔 zai3:制製濟際祭 zai6:滞 zak1:則側侧 zam1:針斟 zam2:怎枕 zam3:浸 zan1:真珍眞 zan3:鎮震振圳 zan6:陣 zang1:爭增睜僧憎 zang6:贈
zap1:執汁 zat1:質 zat6:疾嫉侄窒 zau1:周週洲州舟揪邹 zau2:走酒肘帚 zau3:奏皺晝咒揍 zau6:就宙袖 ze1:遮啫 ze2:者姐 ze3:借蔗 ze5:這 ze6:謝
zek3:隻脊 zeng2:井 zeng6:鄭 zeoi1:追锥 zeoi2:嘴咀沮 zeoi3:最醉缀 zeoi6:罪序聚敘赘坠 zeon1:津遵臻 zeon2:準准儘 zeon3:進晉俊峻竣骏
zeon6:盡烬尽 zeot1:卒 zi1:之知資支枝茲姿滋芝脂蜘肢咨 zi2:子只指止紙紫旨址姊趾籽 zi3:至致緻志誌置智挚 zi6:自治字寺飼伺稚 zik1:即織職積跡蹟績迹
zik6:直值席植殖籍寂夕汐藉 zim1:尖瞻詹沾 zim3:佔占 zim6:漸 zin1:煎 zin2:展剪 zin3:戰箭顫荐溅 zin6:贱 zing1:精徵征睛偵晶怔贞蒸 zing2:整
zing3:正政證症 zing6:靜淨剩靖 zip3:接 zit1:唧 zit3:節哲折浙睫 zit6:截捷 ziu1:朝招焦蕉椒礁 ziu2:沼 ziu3:照 ziu6:趙召 zo2:左阻咗诅 zo3:佐
zo6:助座 zoek3:爵雀鹊勺酌灼 zoek6:著着嚼 zoeng1:將張章漿樟彰 zoeng2:掌蔣獎槳 zoeng3:障帳漲脹賬酱 zoeng6:像象丈仗匠橡杖 zoi1:災栽哉 zoi2:宰
zoi3:再載 zoi6:在 zok3:作 zok6:昨凿 zong1:裝莊髒赃桩妆 zong3:壯葬 zong6:狀撞 zou1:遭租糟 zou2:組早祖藻枣 zou3:灶 zou6:做造皂
zuk1:足築觸竹祝捉囑燭粥瞩 zuk6:族續逐俗轴浊 zung1:中終宗鐘鍾忠綜蹤鬃棕 zung2:種總腫 zung3:眾縱衆 zung6:重仲訟颂诵 zyu1:諸朱珠豬株蛛诛 zyu2:主煮
zyu3:注註駐鑄蛀 zyu6:住 zyun1:專尊磚 zyun2:轉 zyun3:鑽 zyut3:拙 zyut6:絕
`;

/**
 * Context readings of polyphonic characters: "word=reading,reading" ('*' = the character's default).
 * Each word is also matched in its simplified form, which is how merged simplified characters get their
 * reading (里 in 千里, 斗 in 奮斗, 干 in 能干, 松 in 放松, 只 in 一只, 舍 in 舍不得, 复 in 重复).
 */
const PHRASES = `
成為=*,wai4 以為=*,wai4 認為=*,wai4 作為=*,wai4 行為=*,wai4 為難=wai4,* 人為=*,wai4 化為=*,wai4 稱為=*,wai4
視為=*,wai4 淪為=*,wai4 變為=*,wai4 身為=*,wai4 為止=wai4,* 為人=wai4,* 有為=*,wai4 無為=*,wai4 成為了=*,wai4,*
機會=*,wui6 社會=*,wui6 約會=*,wui6 聚會=*,wui6 開會=*,wui6 會議=wui6,* 晚會=*,wui6 舞會=*,wui6 誤會=*,wui6
體會=*,wui6 領會=*,wui6 會面=wui6,* 相會=*,wui6 幽會=*,wui6 宴會=*,wui6 大會=*,wui6 協會=*,wui6 盛會=*,wui6
集會=*,wui6 茶會=*,wui6 會合=wui6,* 會長=wui6,zoeng2 唱會=*,wui2 會員=wui2,*
長大=zoeng2,* 成長=*,zoeng2 生長=*,zoeng2 增長=*,zoeng2 校長=*,zoeng2 家長=*,zoeng2 部長=*,zoeng2 市長=*,zoeng2
班長=*,zoeng2 隊長=*,zoeng2 院長=*,zoeng2 局長=*,zoeng2 社長=*,zoeng2 船長=*,zoeng2 長老=zoeng2,* 首長=*,zoeng2
師長=*,zoeng2 兄長=*,zoeng2 族長=*,zoeng2 組長=*,zoeng2 年長=*,zoeng2 長輩=zoeng2,* 長進=zoeng2,* 滋長=*,zoeng2
助長=*,zoeng2 學長=*,zoeng2 店長=*,zoeng2 團長=*,zoeng2 長相=zoeng2,soeng3
銀行=*,hong4 行業=hong4,* 排行=*,hong4 行列=hong4,* 行家=hong4,* 內行=*,hong4 外行=*,hong4 改行=*,hong4
行情=hong4,* 洋行=*,hong4 商行=*,hong4 車行=*,hong4 琴行=*,hong4
行街=haang4,* 行路=haang4,* 行開=haang4,* 行近=haang4,* 行埋=haang4,* 行出=haang4,* 行入=haang4,*
行返=haang4,* 行去=haang4,* 行咗=haang4,* 行過=haang4,* 行吓=haang4,*
音樂=*,ngok6 樂器=ngok6,* 樂團=ngok6,* 樂隊=ngok6,* 樂曲=ngok6,* 樂章=ngok6,* 樂譜=ngok6,* 聲樂=*,ngok6
器樂=*,ngok6 樂壇=ngok6,* 樂手=ngok6,* 樂迷=ngok6,* 配樂=*,ngok6 弦樂=*,ngok6 響樂=*,ngok6 士樂=*,ngok6
樂理=ngok6,* 奏樂=*,ngok6 滾樂=*,ngok6
重新=cung4,* 重複=cung4,fuk1 重來=cung4,* 重逢=cung4,* 重溫=cung4,* 重返=cung4,* 重遇=cung4,*
重頭=cung4,* 重疊=cung4,* 重演=cung4,* 重生=cung4,* 重聚=cung4,* 重拾=cung4,* 重現=cung4,* 重燃=cung4,*
重見=cung4,* 重回=cung4,* 重整=cung4,* 重建=cung4,* 重修=cung4,* 重組=cung4,* 重申=cung4,* 重播=cung4,*
重唱=cung4,* 重重=cung4,cung4 重做=cung4,* 重寫=cung4,* 重看=cung4,* 重走=cung4,* 重遊=cung4,* 重圓=cung4,*
重歸=cung4,* 重啟=cung4,* 雙重=*,cung4 多重=*,cung4
複雜=fuk1,* 複製=fuk1,* 複習=fuk1,* 繁複=*,fuk1 複合=fuk1,*
喜好=*,hou3 愛好=*,hou3 好奇=hou3,* 好學=hou3,* 好客=hou3,* 好色=hou3,* 嗜好=*,hou3 好動=hou3,* 好勝=hou3,*
偏好=*,hou3 好惡=hou3,wu3 厭惡=*,wu3 可惡=*,wu3 憎惡=*,wu3
睡覺=*,gaau3 瞓覺=*,gaau3 午覺=*,gaau3 一覺=*,gaau3
便宜=pin4,*
什麼=sam6,* 甚麼=sam6,* 為什麼=wai6,sam6,* 為甚麼=wai6,sam6,*
調整=tiu4,* 調皮=tiu4,* 協調=*,tiu4 調和=tiu4,* 空調=*,tiu4 調節=tiu4,* 調理=tiu4,* 調劑=tiu4,* 調解=tiu4,*
調戲=tiu4,* 調味=tiu4,* 調教=tiu4,* 失調=*,tiu4 調情=tiu4,*
自傳=*,zyun6 傳記=zyun6,* 經傳=*,zyun6 外傳=*,zyun6 列傳=*,zyun6
回應=*,jing3 反應=*,jing3 答應=*,jing3 適應=*,jing3 感應=*,jing3 響應=*,jing3 報應=*,jing3 照應=*,jing3
供應=*,jing3 應用=jing3,* 應付=jing3,* 應酬=jing3,* 應變=jing3,* 呼應=*,jing3 對應=*,jing3 效應=*,jing3
相應=*,jing3 應聘=jing3,* 應對=jing3,* 應驗=jing3,* 應徵=jing3,* 順應=*,jing3
相片=soeng3,* 照相=*,soeng3 真相=*,soeng3 首相=*,soeng3 面相=*,soeng3 相貌=soeng3,* 外相=*,soeng3
宰相=*,soeng3 丞相=*,soeng3 相機=soeng3,* 色相=*,soeng3 扮相=*,soeng3 相聲=soeng3,* 賣相=*,soeng3
間中=gaan3,* 間斷=gaan3,* 離間=*,gaan3 間隔=gaan3,* 間隙=gaan3,* 間接=gaan3,*
數一=sou2,* 一數=*,sou2 數不=sou2,* 數著=sou2,* 數着=sou2,* 倒數=dou3,sou2 細數=*,sou2 數算=sou2,*
默數=*,sou2 數星=sou2,* 數清=sou2,* 數數=sou2,sou3 數落=sou2,* 可數=*,sou2
少年=siu3,* 少女=siu3,* 少爺=siu3,* 少婦=siu3,* 年少=*,siu3 老少=*,siu3 少壯=siu3,* 青少=*,siu3
正月=zing1,*
中毒=zung3,* 中獎=zung3,* 命中=*,zung3 擊中=*,zung3 打中=*,zung3 看中=*,zung3 射中=*,zung3 猜中=*,zung3
中招=zung3,* 中彈=zung3,daan2 說中=*,zung3 中暑=zung3,* 中箭=zung3,* 中計=zung3,* 選中=*,zung3
種植=zung3,* 種花=zung3,* 種樹=zung3,* 種田=zung3,* 耕種=*,zung3 種下=zung3,* 栽種=*,zung3 種菜=zung3,*
商量=*,loeng4 思量=*,loeng4 量度=loeng4,dok6 打量=*,loeng4 測量=*,loeng4 衡量=*,loeng4 丈量=*,loeng4
量身=loeng4,* 估量=*,loeng4
空閒=hung3,* 空位=hung3,wai2 空隙=hung3,* 有空=*,hung3 填空=*,hung3 空檔=hung3,* 空缺=hung3,* 抽空=*,hung3
得空=*,hung3 冇空=*,hung3 沒空=*,hung3
散文=saan2,* 鬆散=sung1,saan2 散漫=saan2,* 零散=*,saan2 散裝=saan2,*
投降=*,hong4 降服=hong4,* 降伏=hong4,*
朝代=ciu4,* 王朝=*,ciu4 朝向=ciu4,* 朝廷=ciu4,* 朝著=ciu4,* 朝着=ciu4,* 唐朝=*,ciu4 清朝=*,ciu4 宋朝=*,ciu4
漢朝=*,ciu4 朝拜=ciu4,* 朝聖=ciu4,* 朝鮮=ciu4,sin1
高興=*,hing3 興趣=hing3,* 興致=hing3,* 盡興=*,hing3 掃興=*,hing3 即興=*,hing3 雅興=*,hing3
災難=*,naan6 苦難=*,naan6 患難=*,naan6 遇難=*,naan6 難民=naan6,* 落難=*,naan6 磨難=*,naan6 劫難=*,naan6
避難=*,naan6 逃難=*,naan6 責難=*,naan6 危難=*,naan6 罹難=*,naan6
背負=bui6,* 背誦=bui6,* 背書=bui6,* 背棄=bui6,* 違背=*,bui6 背叛=bui6,* 背信=bui6,*
身分=*,fan6 成分=*,fan6 緣分=*,fan6 本分=*,fan6 過分=*,fan6 天分=*,fan6 名分=*,fan6 情分=*,fan6
安分=*,fan6 部分=*,fan6 分子=fan6,* 水分=*,fan6 養分=*,fan6 輩分=*,fan6 充分=*,fan6 福分=*,fan6
處理=cyu5,* 相處=*,cyu5 處境=cyu5,* 處於=cyu5,* 身處=*,cyu5 處事=cyu5,* 處置=cyu5,* 處罰=cyu5,*
處分=cyu5,fan6 共處=*,cyu5 獨處=*,cyu5 處世=cyu5,* 處女=cyu5,*
出差=*,caai1 差事=caai1,* 差遣=caai1,* 差使=caai1,* 郵差=*,caai1 參差=caam1,ci1
更改=gang1,* 變更=*,gang1 更新=gang1,* 更換=gang1,* 更衣=gang1,* 更正=gang1,* 更替=gang1,* 更迭=gang1,*
更生=gang1,* 三更=*,gaang1 五更=*,gaang1 打更=*,gaang1 更深=gaang1,*
西藏=*,zong6 寶藏=*,zong6 藏經=zong6,* 藏族=zong6,* 藏青=zong6,*
盛飯=sing4,* 盛載=sing4,* 盛滿=sing4,*
擔子=daam3,* 重擔=zung6,daam3
當作=dong3,* 上當=*,dong3 適當=*,dong3 恰當=*,dong3 典當=*,dong3 當鋪=dong3,pou2 妥當=*,dong3 穩當=*,dong3
勾當=*,dong3 當真=dong3,* 當成=dong3,* 當做=dong3,* 不當=*,dong3
人參=*,sam1 海參=*,sam1
著名=zyu3,* 著作=zyu3,* 名著=*,zyu3 顯著=*,zyu3 著稱=zyu3,* 土著=*,zyu3 巨著=*,zyu3 原著=*,zyu3
著述=zyu3,* 論著=*,zyu3 專著=*,zyu3 遺著=*,zyu3 編著=*,zyu3 著者=zyu3,* 衣著=*,zoek3 衣着=*,zoek3
判斷=*,dyun3 斷定=dyun3,* 決斷=*,dyun3 診斷=*,dyun3 推斷=*,dyun3 斷言=dyun3,* 武斷=*,dyun3 果斷=*,dyun3
獨斷=*,dyun3 壟斷=*,dyun6
倒影=dou3,* 倒轉=dou3,zyun3 倒退=dou3,* 倒水=dou3,* 倒映=dou3,* 倒流=dou3,* 倒掛=dou3,* 倒車=dou3,*
假期=gaa3,* 放假=*,gaa3 請假=*,gaa3 度假=*,gaa3 暑假=*,gaa3 寒假=*,gaa3 休假=*,gaa3 假日=gaa3,* 年假=*,gaa3
病假=*,gaa3
挑戰=tiu5,* 挑釁=tiu5,* 挑逗=tiu5,* 挑撥=tiu5,*
漂亮=piu3,* 漂白=piu3,*
轉身=zyun3,* 轉彎=zyun3,* 轉圈=zyun3,* 打轉=*,zyun3
模特=mo4,* 模樣=*,joeng2
爸爸=baa4,baa1 媽媽=maa4,maa1 哥哥=go4,go1 姐姐=ze4,ze1 弟弟=dai4,dai2 妹妹=mui4,mui2 爺爺=je4,je2
奶奶=naai4,naai2 婆婆=po4,po2
生日=saang1,* 先生=*,saang1 學生=*,saang1 醫生=*,saang1 陌生=*,saang1 生疏=saang1,* 生硬=saang1,*
後生=*,saang1 生果=saang1,*
名字=meng2,* 聽日=ting1,* 眼鏡=*,geng2 要求=jiu1,* 要脅=jiu1,*
反省=*,sing2 自省=*,sing2 省悟=sing2,* 不省=*,sing2 省察=sing2,* 內省=*,sing2
供奉=gung3,* 供品=gung3,*
效率=*,leot2 比率=*,leot2 機率=*,leot2 頻率=*,leot2 概率=*,leot2 匯率=*,leot2 稅率=*,leot2 利率=*,leot2
要塞=*,coi3 邊塞=*,coi3 塞外=coi3,*
累積=leoi5,* 積累=*,leoi5 累計=leoi5,*
冠軍=gun3,* 奪冠=*,gun3
子彈=*,daan2 炸彈=*,daan2 飛彈=*,daan2 導彈=*,daan2 槍彈=*,daan2 彈藥=daan6,*
縫隙=fung6,* 裂縫=*,fung6
呢個=ni1,* 呢次=ni1,* 呢度=ni1,* 呢啲=ni1,* 呢種=ni1,* 呢段=ni1,* 呢份=ni1,* 呢一=ni1,* 呢刻=ni1,*
呢晚=ni1,* 呢條=ni1,* 呢邊=ni1,* 呢位=ni1,* 呢首=ni1,* 呢世=ni1,* 呢生=ni1,* 呢場=ni1,* 呢句=ni1,*
呢間=ni1,* 呢排=ni1,* 呢陣=ni1,* 呢樣=ni1,* 呢對=ni1,* 呢隻=ni1,zek3 呢張=ni1,* 呢件=ni1,* 呢班=ni1,*
呢日=ni1,* 呢年=ni1,* 呢喃=nei4,*
酒吧=*,baa1 乾坤=kin4,* 占卜=zim1,* 校對=gaau3,* 校正=gaau3,*
幹嘛=gon3,* 幹什麼=gon3,*,* 能幹=*,gon3 幹活=gon3,* 幹部=gon3,* 才幹=*,gon3 苦幹=*,gon3 實幹=*,gon3
幹勁=gon3,* 樹幹=*,gon3 主幹=*,gon3
戰鬥=*,dau3 奮鬥=*,dau3 鬥爭=dau3,* 爭鬥=*,dau3 打鬥=*,dau3 決鬥=*,dau3 搏鬥=*,dau3 鬥志=dau3,* 格鬥=*,dau3
輕鬆=*,sung1 放鬆=*,sung1 鬆開=sung1,* 鬆手=sung1,* 鬆弛=sung1,* 寬鬆=*,sung1 蓬鬆=*,sung1 鬆軟=sung1,*
一隻=*,zek3 兩隻=*,zek3 隻身=zek3,* 隻影=zek3,* 幾隻=*,zek3 那隻=*,zek3 這隻=*,zek3
捨不得=se2,*,* 捨得=se2,* 不捨=*,se2 割捨=*,se2 捨棄=se2,* 施捨=*,se2 難捨=*,se2 取捨=*,se2 捨身=se2,*
憂鬱=*,wat1 抑鬱=*,wat1 鬱悶=wat1,* 鬱鬱=wat1,wat1 陰鬱=*,wat1 沉鬱=*,wat1 鬱結=wat1,*
公里=*,lei5 千里=*,lei5 萬里=*,lei5 鄰里=*,lei5 故里=*,lei5 里程=lei5,* 鄉里=*,lei5 百里=*,lei5
鬍鬚=*,sou1 儘管=zeon2,* 儘量=zeon2,* 儘早=zeon2,* 儘快=zeon2,*
`;

let charMap = null; // char -> toned jyutping
let phraseIndex = null; // char -> [{ word: string[], pos, jp }]

const simp = (ch) => {
  try {
    return toSimplified(ch) || ch;
  } catch {
    return ch;
  }
};

function build() {
  charMap = new Map();
  for (const grp of TABLE.split(/\s+/)) {
    const k = grp.indexOf(':');
    if (k <= 0) continue;
    const jp = grp.slice(0, k);
    for (const ch of Array.from(grp.slice(k + 1))) if (!charMap.has(ch)) charMap.set(ch, jp);
  }
  // simplified forms of the traditional entries (an explicit simplified entry above wins)
  const extra = [];
  for (const [ch, jp] of charMap) {
    const s = simp(ch);
    if (s !== ch && !charMap.has(s)) extra.push([s, jp]);
  }
  for (const [s, jp] of extra) if (!charMap.has(s)) charMap.set(s, jp);

  phraseIndex = new Map();
  const add = (word, readings) => {
    readings.forEach((r, pos) => {
      if (!r || r === '*') return;
      const ch = word[pos];
      if (!phraseIndex.has(ch)) phraseIndex.set(ch, []);
      const list = phraseIndex.get(ch);
      if (!list.some((e) => e.pos === pos && e.word.join('') === word.join(''))) list.push({ word, pos, jp: r });
    });
  };
  for (const tok of PHRASES.split(/\s+/)) {
    const eq = tok.indexOf('=');
    if (eq <= 0) continue;
    const word = Array.from(tok.slice(0, eq));
    const readings = tok.slice(eq + 1).split(',');
    if (readings.length !== word.length) continue;
    add(word, readings);
    const sw = word.map(simp);
    if (sw.join('') !== word.join('')) add(sw, readings);
  }
  for (const list of phraseIndex.values()) list.sort((a, b) => b.word.length - a.word.length);
}

function ensure() {
  if (!charMap) build();
}

/** Default toned Jyutping of one character ('ngo5'), or undefined when it is not in the table. */
export function jyutpingOf(ch) {
  ensure();
  if (typeof ch !== 'string' || !ch) return undefined;
  return charMap.get(ch) ?? charMap.get(simp(ch));
}

/** Number of characters with a known reading (traditional + simplified). */
export function dictSize() {
  ensure();
  return charMap.size;
}

function matchAt(seq, start, word) {
  if (start < 0 || start + word.length > seq.length) return false;
  for (let k = 0; k < word.length; k++) if (seq[start + k] !== word[k]) return false;
  return true;
}

/** Context reading of seq[i] (single characters, '\u0000' = break), or undefined. */
function phraseReading(seq, i) {
  ensure();
  const list = phraseIndex.get(seq[i]);
  if (!list) return undefined;
  for (const { word, pos, jp } of list) if (matchAt(seq, i - pos, word)) return jp;
  return undefined;
}

// ---------------------------------------------------------------------------------------------------------
// Mandarin-based guess for characters missing from the table (rough, flagged result.guessed)

const G_FIN = {
  a: 'aa', o: 'o', e: 'o', ai: 'oi', ei: 'ei', ao: 'ou', ou: 'au', an: 'aan', en: 'an', ang: 'ong', eng: 'ang',
  ong: 'ung', er: 'ji', i: 'ei', ia: 'aa', ie: 'e', iao: 'iu', iu: 'au', ian: 'in', in: 'an', iang: 'oeng',
  ing: 'ing', iong: 'ung', u: 'ou', ua: 'aa', uo: 'o', uai: 'aai', ui: 'eoi', uan: 'yun', un: 'eon',
  uang: 'ong', ueng: 'ung', v: 'eoi', ve: 'yut', van: 'yun', vn: 'wan',
};
const G_INI = {
  b: 'b', p: 'p', m: 'm', f: 'f', d: 'd', t: 't', n: 'n', l: 'l', g: 'g', k: 'h', h: 'h', j: 'g', q: 'c', x: 's',
  zh: 'z', ch: 'c', sh: 's', r: 'j', z: 'z', c: 'c', s: 's',
};
const Y_FIN = { i: 'i', a: 'ia', o: 'io', e: 'ie', ao: 'iao', ou: 'iu', an: 'ian', ang: 'iang', ong: 'iong', in: 'in', ing: 'ing', u: 'v', ue: 've', uan: 'van', un: 'vn' };
const W_FIN = { a: 'waa', o: 'wo', ai: 'waai', ei: 'wai', an: 'waan', en: 'wan', ang: 'wong', eng: 'jung', u: 'wu' };

/** Approximate Cantonese reading from toneless pinyin ('v' = ü), or null. */
function guessFromPinyin(py) {
  if (!py || !/^[a-z]+$/.test(py)) return null;
  if (py[0] === 'w') return canonicalOrNull(W_FIN[py.slice(1)]);
  let ini = /^[zcs]h/.test(py) ? py.slice(0, 2) : /^[bpmfdtnlgkhjqxrzcsy]/.test(py) ? py[0] : '';
  let fin = py.slice(ini.length);
  if (ini === 'y') {
    fin = Y_FIN[fin] || fin;
    ini = 'j';
    if (fin === 'i') return 'ji';
    const f = G_FIN[fin];
    if (!f) return null;
    return f[0] === 'w' ? canonicalOrNull(f) : canonicalOrNull('j' + f);
  }
  if ((ini === 'j' || ini === 'q' || ini === 'x') && fin[0] === 'u') fin = 'v' + fin.slice(1);
  let f = G_FIN[fin];
  if (!f) return null;
  let i2 = G_INI[ini] ?? '';
  if (fin === 'i' && /^(?:z|c|s|zh|ch|sh|r)$/.test(ini)) f = 'i';
  if (fin === 'e' && /^(?:zh|ch|sh|r)$/.test(ini)) f = 'e';
  if ((ini === 'k' || ini === 'h') && fin[0] === 'u') {
    i2 = fin === 'ui' || fin === 'un' || fin === 'uang' ? 'w' : 'f';
    f = { u: 'u', ua: 'aa', uo: 'o', uai: 'aai', uan: 'un', ui: 'ui', un: 'an', uang: 'ong' }[fin] || f;
  } else if (ini === 'g' && fin[0] === 'u' && fin !== 'u') {
    i2 = 'gw';
    f = { ua: 'aa', uo: 'o', uai: 'aai', uan: 'aan', uang: 'ong', ui: 'ai', un: 'an' }[fin] || f;
  } else if (/^(?:zh|ch|sh|r)$/.test(ini) && fin[0] === 'u') {
    f = { u: 'yu', uan: 'yun', un: 'eon', uo: 'oek', ui: 'eoi', ua: 'aa', uang: 'oeng' }[fin] || f;
  }
  if (fin === 'u' && /^(?:b|p|m|f|d|t|n|l|z|c|s)$/.test(ini)) f = ini === 'f' ? 'u' : 'ou';
  return canonicalOrNull(i2 + f) || canonicalOrNull(f);
}

function canonicalOrNull(s) {
  return s && VALID.has(s) ? s : null;
}

function guessReading(ch) {
  try {
    const py = pinyinOf(ch) || pinyinOf(simp(ch));
    return guessFromPinyin(py);
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------------------------------------
// Jyutping parsing

const MAX_SYLLABLE = 7;

/**
 * Split run-together toneless letters into syllables (fewest syllables; a vowel-initial syllable inside a word
 * and a syllabic nasal next to other syllables cost extra).
 * @param {string} letters @returns {string[]|null}
 */
function segmentLetters(letters) {
  const n = letters.length;
  if (!n) return null;
  const whole = canonical(letters);
  if (whole) return [whole];
  const best = new Array(n + 1).fill(Infinity);
  const pick = new Array(n + 1);
  best[n] = 0;
  for (let i = n - 1; i >= 0; i--) {
    for (let len = Math.min(MAX_SYLLABLE, n - i); len >= 1; len--) {
      const c = canonical(letters.slice(i, i + len));
      if (!c || best[i + len] === Infinity) continue;
      const cost = 1 + (i > 0 && /^[aeiou]/.test(c) ? 0.6 : 0) + (/^(?:m|ng|n|hm|hng)$/.test(c) ? 2 : 0) + best[i + len];
      if (cost < best[i]) { best[i] = cost; pick[i] = { c, end: i + len }; }
    }
  }
  if (best[0] === Infinity) return null;
  const out = [];
  for (let i = 0; i < n; i = pick[i].end) out.push(pick[i].c);
  return out;
}

const TONE_DIGIT = { 1: 1, 2: 2, 3: 3, 4: 4, 5: 5, 6: 6, 7: 1, 8: 3, 9: 6 };

/**
 * Parse one Latin run (letters and digits, no separators) as Jyutping.
 * @param {string} run lower-case
 * @returns {{ syls: { jp: string, ph: string[], tone: number }[], ok: boolean, toned: number, distinctive: boolean }}
 */
function parseLatinRun(run) {
  const syls = [];
  let ok = true;
  let toned = 0;
  let distinctive = false;
  let afterLetters = false;
  const re = /([a-z]+)|([0-9]+)|([^a-z0-9]+)/g;
  let m;
  while ((m = re.exec(run))) {
    if (m[1] != null) {
      afterLetters = true;
      const seg = segmentLetters(m[1]);
      if (!seg) { ok = false; continue; }
      for (const jp of seg) {
        const ph = syllablePhonemes(jp);
        if (!ph) { ok = false; continue; }
        if (!isPinyinSyllable(jp)) distinctive = true;
        syls.push({ jp, ph, tone: 0 });
      }
    } else if (m[2] != null) {
      const d = m[2];
      if (afterLetters && d.length === 1 && TONE_DIGIT[d]) {
        if (syls.length && ok) {
          syls[syls.length - 1].tone = TONE_DIGIT[d];
          toned++;
          if (d >= '6') distinctive = true;
        }
      } else if (!(afterLetters && d === '0')) {
        for (const jp of numberSyllables(d)) syls.push(tonedSyllable(jp));
      }
      afterLetters = false;
    } else {
      ok = false;
    }
  }
  return { syls, ok, toned, distinctive };
}

/** { jp, ph, tone } of a toned table reading such as 'ngo5'. */
function tonedSyllable(reading) {
  const m = /^([a-z]+)([1-6])?$/.exec(reading);
  const jp = m ? m[1] : reading;
  return { jp, ph: syllablePhonemes(jp) || [], tone: m && m[2] ? +m[2] : 0 };
}

// ---------------------------------------------------------------------------------------------------------
// Numbers

const DIGITS = ['ling4', 'jat1', 'ji6', 'saam1', 'sei3', 'ng5', 'luk6', 'cat1', 'baat3', 'gau2'];

/** "2024" -> loeng5 cin1 ling4 ji6 sap6 sei3, "3.5" -> saam1 dim2 ng5; long numbers digit by digit. */
function numberSyllables(str) {
  const [intPart, frac] = String(str).split('.');
  const out = intSyllables(intPart || '');
  if (frac) {
    if (!out.length) out.push('ling4');
    out.push('dim2');
    for (const c of frac) out.push(DIGITS[+c]);
  }
  return out;
}

function intSyllables(d) {
  if (!d) return [];
  if (d.length > 12 || (d.length > 1 && d[0] === '0')) return Array.from(d, (c) => DIGITS[+c]);
  const n = Number(d);
  if (n === 0) return ['ling4'];
  const yik = Math.floor(n / 1e8);
  const maan = Math.floor(n / 1e4) % 1e4;
  const lo = n % 1e4;
  const out = [];
  if (yik) out.push(...under10k(yik, true, true), 'jik1');
  if (maan) {
    if (yik && maan < 1000) out.push('ling4');
    out.push(...under10k(maan, !yik, true), 'maan6');
  }
  if (lo) {
    if ((yik || maan) && (lo < 1000 || !maan)) out.push('ling4');
    out.push(...under10k(lo, !(yik || maan), false));
  }
  return out;
}

function under10k(n, top, beforeUnit) {
  const out = [];
  const ds = [Math.floor(n / 1000), Math.floor(n / 100) % 10, Math.floor(n / 10) % 10, n % 10];
  const units = ['cin1', 'baak3', 'sap6', ''];
  let zero = false;
  for (let k = 0; k < 4; k++) {
    const dg = ds[k];
    if (!dg) { if (out.length) zero = true; continue; }
    if (zero) { out.push('ling4'); zero = false; }
    if (k === 2 && dg === 1 && !out.length && top) { out.push('sap6'); continue; } // 十, 十五 (not 一十)
    const two = dg === 2 && (k === 0 || (k === 3 && beforeUnit && n === 2));
    out.push(two ? 'loeng5' : DIGITS[dg]);
    if (units[k]) out.push(units[k]);
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------
// Tokenizer

const HAN_RE = /\p{Script=Han}/u;
const isHan = (ch) => HAN_RE.test(ch);
const ITERATION = new Set(['々', '〻']);
const SPECIAL_READING = { '〇': 'ling4' };
/** Context characters on each side handed to phraseReading (the longest phrase has 3). */
const PHRASE_WINDOW = 4;
const LATIN_RE = /[A-Za-z]/;
const DIGIT_RE = /[0-9]/;
const APOS_RE = /['’‘`ʼ′]/;
const KANA_RE = /[ぁ-ゖゝ-ゟァ-ヺヽ-ヿㇰ-ㇿｦ-ﾝ]/;
const HANGUL_RE = /[가-힯ᄀ-ᇿ㄰-㆏]/;
const CYRILLIC_RE = /[Ѐ-ԯ]/;
const LANG_TAG_RE = /^(?:yue|zh-yue|can|jyut):(?=\S)/i;

/** Characters of written Cantonese that standard Mandarin text does not use (language detection). */
const CANTONESE_ONLY = new Set(Array.from('佢嘅咗喺冇嘢啲嚟睇瞓攰嗰畀搵揾諗㗎啩哋嘥揸攞冚嚿餸啱噃乸噏氹噚嗌撳嚡咩啫'));

/** NFC plus width folding (full-width ASCII, ideographic space, compatibility ideographs). */
function norm(s) {
  return String(s ?? '')
    .replace(/[！-～　豈-﫿⼀-⿟⺀-⻿]/g, (c) => c.normalize('NFKC'))
    .normalize('NFC');
}

/** @param {string} s @returns {({ type: 'han', ch: string } | { type: 'latin', text: string } | { type: 'num', text: string } | { type: 'sep' })[]} */
function tokenize(s) {
  const chars = Array.from(s);
  const units = [];
  const sep = () => { if (units.length && units[units.length - 1].type !== 'sep') units.push({ type: 'sep' }); };
  let lastHan = null;
  let i = 0;
  while (i < chars.length) {
    const ch = chars[i];
    if (isHan(ch)) {
      if (ITERATION.has(ch)) {
        if (lastHan) units.push({ type: 'han', ch: lastHan });
      } else {
        units.push({ type: 'han', ch });
        lastHan = ch;
      }
      i++;
      continue;
    }
    lastHan = null;
    if (LATIN_RE.test(ch)) {
      let j = i + 1;
      while (j < chars.length && (LATIN_RE.test(chars[j]) || DIGIT_RE.test(chars[j]))) j++;
      units.push({ type: 'latin', text: chars.slice(i, j).join('').toLowerCase() });
      i = j;
      continue;
    }
    if (DIGIT_RE.test(ch)) {
      let j = i + 1;
      let dot = false;
      while (j < chars.length) {
        if (DIGIT_RE.test(chars[j])) j++;
        else if (chars[j] === '.' && !dot && DIGIT_RE.test(chars[j + 1] || '')) { dot = true; j++; } else break;
      }
      units.push({ type: 'num', text: chars.slice(i, j).join('') });
      i = j;
      continue;
    }
    sep(); // spaces, apostrophes, hyphens, punctuation, symbols, other scripts
    i++;
  }
  return units;
}

/** Leading (fromEnd = false) or trailing hanzi of a neighbouring note's lyric, at most PHRASE_WINDOW. */
function neighbourHan(lyric, fromEnd) {
  if (lyric == null || typeof lyric === 'object') return [];
  const s = norm(lyric).trim().replace(LANG_TAG_RE, '').replace(/\[[^\]]*\]\s*$/, '');
  const chars = Array.from(s).filter((c) => !ITERATION.has(c));
  const out = [];
  if (fromEnd) {
    for (let i = chars.length - 1; i >= 0 && out.length < PHRASE_WINDOW && isHan(chars[i]); i--) out.unshift(chars[i]);
  } else {
    for (let i = 0; i < chars.length && out.length < PHRASE_WINDOW && isHan(chars[i]); i++) out.push(chars[i]);
  }
  return out;
}

function prepare(lyric) {
  return norm(lyric).trim().replace(LANG_TAG_RE, '').replace(/\[[^\]]*\]\s*$/, '').trim();
}

/** Reading of seq[i] with phrase context: { jp: 'hong4', guessed? } or null. */
function readingAt(seq, i) {
  const ch = seq[i];
  const lo = Math.max(0, i - PHRASE_WINDOW);
  const jp = phraseReading(seq.slice(lo, i + PHRASE_WINDOW + 1), i - lo) || jyutpingOf(ch) || SPECIAL_READING[ch];
  if (jp) return { jp };
  const g = guessReading(ch);
  return g ? { jp: g, guessed: true } : null;
}

/**
 * @param {string} s prepared lyric
 * @param {{ prev?: any, next?: any }} ctx
 */
function analyze(s, ctx) {
  const units = tokenize(s);
  const res = { syls: [], unknown: false, guessed: false, latinOk: 0, latinBad: 0, toned: 0, distinctive: false, han: 0 };
  if (!units.length) return res;
  const seq = [];
  if (units[0].type === 'han') seq.push(...neighbourHan(ctx.prev, true));
  const pos = new Map();
  units.forEach((u, k) => {
    if (u.type === 'han') { pos.set(k, seq.length); seq.push(u.ch); } else if (seq.length && seq[seq.length - 1] !== '\u0000') seq.push('\u0000');
  });
  if (units[units.length - 1].type === 'han') seq.push(...neighbourHan(ctx.next, false));

  for (let k = 0; k < units.length; k++) {
    const u = units[k];
    if (u.type === 'han') {
      res.han++;
      const r = readingAt(seq, pos.get(k));
      const t = r && tonedSyllable(r.jp);
      if (!t || !t.ph.length) { res.unknown = true; continue; }
      if (r.guessed) res.guessed = true;
      res.syls.push(t);
    } else if (u.type === 'latin') {
      const r = parseLatinRun(u.text);
      if (!r.ok || !r.syls.length) { res.latinBad++; res.unknown = true; continue; }
      res.latinOk++;
      res.toned += r.toned;
      res.distinctive = res.distinctive || r.distinctive;
      res.syls.push(...r.syls);
    } else if (u.type === 'num') {
      for (const jp of numberSyllables(u.text)) res.syls.push(tonedSyllable(jp));
    }
  }
  res.syls = res.syls.filter((x) => x.ph.length);
  return res;
}

/** Rest / breath / melisma lyrics (normally handled by index.js; handled here too for direct callers). */
function specialLyric(raw) {
  if (/^(?:-+|\+[~*]?|\+\d+|[~～〜ー]+)$/.test(raw)) return { phonemes: [], extension: true };
  const low = raw.toLowerCase();
  if (raw === 'AP' || low === 'br' || low === 'breath') return { phonemes: ['br'] };
  if (raw === 'SP' || raw === 'R' || raw === 'r' || low === 'sil' || low === 'pau' || low === 'rest') return { phonemes: ['sil'] };
  return null;
}

/**
 * Convert one note lyric to unified phonemes.
 * @param {string} lyric
 * @param {{ prev?: string|null, next?: string|null, tone?: number, extensions?: number }} [ctx]
 * @returns {{ phonemes: string[], syllables?: string[][], jyutping?: string[], tones?: number[],
 *             unknown?: true, guessed?: true, extension?: true }}
 */
export function phonemize(lyric, ctx = {}) {
  try {
    const c = ctx && typeof ctx === 'object' ? ctx : {};
    const raw = norm(lyric).trim();
    if (!raw) return { phonemes: [] };
    const special = specialLyric(raw);
    if (special) return special;
    const r = analyze(prepare(raw), c);
    if (!r.syls.length) return r.unknown ? { phonemes: [], unknown: true } : { phonemes: [] };
    const out = { phonemes: r.syls.flatMap((x) => x.ph), jyutping: r.syls.map((x) => x.jp) };
    if (r.syls.length > 1) out.syllables = r.syls.map((x) => x.ph.slice());
    if (r.syls.some((x) => x.tone)) out.tones = r.syls.map((x) => x.tone || 0);
    if (r.unknown) out.unknown = true;
    if (r.guessed) out.guessed = true;
    return out;
  } catch {
    return { phonemes: [] };
  }
}

/**
 * Jyutping of a text (characters with phrase context, Jyutping, numbers), syllables joined with spaces and
 * toned where the tone is known ('nei5 hou2'); null when nothing could be read.
 * @param {string} text @param {{ prev?: string, next?: string, tones?: boolean }} [ctx] tones: false drops tones
 * @returns {string|null}
 */
export function toJyutping(text, ctx = {}) {
  try {
    const c = ctx && typeof ctx === 'object' ? ctx : {};
    const r = analyze(prepare(text), c);
    if (!r.syls.length) return null;
    return r.syls.map((x) => (x.tone && c.tones !== false ? x.jp + x.tone : x.jp)).join(' ');
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------------------------------------
// Lyric splitting

const KEEP_TOKEN_RE = /^(?:\+\S*|R|r|sil|pau|SP|AP|br|breath)$/;
const KNOWN_PREFIX_RE = /^(?:en|ja|zh|yue|ko|es|it|fr|de|pt|ru|pl|tr|vi|tl|th|vie|fil|tgl|pol|tur|tha|raw):\S/i;
const EXT_MARK_RE = /^[-~～〜ー−–]$/;

function isJyutpingWord(w) {
  const r = parseLatinRun(w.toLowerCase());
  return r.ok && r.syls.length > 0;
}

function pushLatinWord(word, out, ext) {
  const parts = word.split(APOS_RE).filter(Boolean);
  const pieces = parts.length > 1 && parts.every((p) => p.split('-').filter(Boolean).every(isJyutpingWord)) ? parts : [parts.join("'")];
  for (const piece of pieces) {
    const hy = piece.split('-').filter(Boolean);
    if (!hy.length) continue;
    out.push(hy.join(''));
    for (let k = 1; k < hy.length; k++) out.push(ext); // "nei-hou" -> "neihou", "-" (Synthesizer V style)
  }
}

function splitToken(tok, out, ext) {
  const chars = Array.from(tok);
  let had = false;
  let lastHan = null;
  let i = 0;
  while (i < chars.length) {
    const ch = chars[i];
    if (isHan(ch)) {
      const c = ITERATION.has(ch) ? lastHan : ch;
      if (c) { out.push(c); had = true; lastHan = c; }
      i++;
      continue;
    }
    lastHan = null;
    if (LATIN_RE.test(ch)) {
      let j = i + 1;
      while (j < chars.length) {
        const c = chars[j];
        if (LATIN_RE.test(c) || DIGIT_RE.test(c)) { j++; continue; }
        if ((APOS_RE.test(c) || c === '-') && j + 1 < chars.length && LATIN_RE.test(chars[j + 1])) { j++; continue; }
        break;
      }
      pushLatinWord(chars.slice(i, j).join(''), out, ext);
      had = true;
      i = j;
      continue;
    }
    if (DIGIT_RE.test(ch)) {
      let j = i + 1;
      while (j < chars.length && (DIGIT_RE.test(chars[j]) || (chars[j] === '.' && DIGIT_RE.test(chars[j + 1] || '')))) j++;
      out.push(chars.slice(i, j).join(''));
      had = true;
      i = j;
      continue;
    }
    if (EXT_MARK_RE.test(ch)) {
      if (had) out.push(ext); // "愛~" / "愛-": the mark is a melisma note
      i++;
      continue;
    }
    if (/[\p{P}\p{S}\p{Z}\p{C}]/u.test(ch)) { i++; continue; }
    // other scripts (kana, Hangul, Cyrillic …): keep the run together
    let j = i + 1;
    while (j < chars.length) {
      const c = chars[j];
      if (isHan(c) || LATIN_RE.test(c) || DIGIT_RE.test(c) || EXT_MARK_RE.test(c) || /[\p{P}\p{S}\p{Z}\p{C}]/u.test(c)) break;
      j++;
    }
    out.push(chars.slice(i, j).join(''));
    had = true;
    i = j;
  }
}

/**
 * Split pasted Cantonese text into per-note lyrics: one character per note, Jyutping syllables separated by
 * spaces or apostrophes (run-together Jyutping such as "neihou" stays one note), hyphenated words become the
 * word plus extension notes (nei-hou -> neihou, -), punctuation dropped, "-" / "~" after a character becomes
 * a melisma note. [phoneme hints], ".raw" lyrics, R / br / AP / SP and language-prefixed tokens are kept whole.
 * @param {string} text @param {{ extension?: '-'|'+' }} [opts] @returns {string[]}
 */
export function splitLyrics(text, opts = {}) {
  const out = [];
  const ext = opts && typeof opts === 'object' && opts.extension === '+' ? '+' : '-';
  try {
    if (text == null) return out;
    const s = norm(text);
    const re = /\S*\[[^\]]*\]\S*|\S+/g;
    let m;
    while ((m = re.exec(s))) {
      const tok = m[0];
      if (tok.includes('[')) { out.push(tok); continue; }
      if (/^[-~～〜ー−–]+$/.test(tok)) { out.push(ext); continue; }
      if (KEEP_TOKEN_RE.test(tok) || /^\.[A-Za-z]/.test(tok) || KNOWN_PREFIX_RE.test(tok)) { out.push(tok); continue; }
      splitToken(tok, out, ext);
    }
  } catch {
    /* never throw: return what was split so far */
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------
// Language detection

/**
 * Likelihood (0..1) that a lyric is Cantonese: characters 0.85 (0.95 with written-Cantonese characters such as
 * 佢 嘅 咗; 0 with kana or Hangul); Jyutping with tone numbers 0.85, or 0.95 when a syllable or tone is not
 * possible in pinyin (ngo5, sik6); toneless Jyutping 0.55-0.75 (higher for several syllables and spellings that
 * are not pinyin); anything else 0.
 * @param {string} lyric @returns {number}
 */
export function score(lyric) {
  try {
    const s = norm(lyric).trim().replace(LANG_TAG_RE, '');
    if (!s) return 0;
    if (KANA_RE.test(s) || HANGUL_RE.test(s)) return 0;
    if (HAN_RE.test(s)) return Array.from(s).some((c) => CANTONESE_ONLY.has(c)) ? 0.95 : 0.85;
    if (CYRILLIC_RE.test(s) || !LATIN_RE.test(s)) return 0;
    const words = s.split(/\s+/).map((w) => w.replace(/^[\p{P}\p{S}]+|[\p{P}\p{S}]+$/gu, '')).filter((w) => LATIN_RE.test(w));
    if (!words.length) return 0;
    let valid = 0;
    let syllables = 0;
    let toned = 0;
    let distinctive = false;
    for (const w of words) {
      const parts = w.split(/['’‘`ʼ′-]+/).filter(Boolean);
      let ok = parts.length > 0;
      let n = 0;
      let t = 0;
      let d = false;
      for (const p of parts) {
        if (/[^A-Za-z0-9]/.test(p)) { ok = false; break; }
        const r = parseLatinRun(p.toLowerCase());
        if (!r.ok || !r.syls.length) { ok = false; break; }
        n += r.syls.length;
        t += r.toned;
        d = d || r.distinctive;
      }
      if (!ok) continue;
      valid++;
      syllables += n;
      toned += t;
      distinctive = distinctive || d;
    }
    if (!valid) return 0;
    if (valid < words.length) {
      const frac = valid / words.length;
      return distinctive && frac >= 0.5 ? Math.round(30 * frac) / 100 : 0;
    }
    if (toned && toned >= syllables) return distinctive ? 0.95 : 0.85;
    if (toned) return distinctive ? 0.8 : 0.6;
    let v = syllables >= 2 ? 0.65 : 0.55;
    if (distinctive) v = syllables >= 2 ? 0.75 : 0.7;
    return v;
  } catch {
    return 0;
  }
}
