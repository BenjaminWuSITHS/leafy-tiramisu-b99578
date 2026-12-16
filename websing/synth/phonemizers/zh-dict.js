// (1.1.10) websing: copied from Cantora src/synth/phonemizers/zh-dict.js
// Embedded hanzi -> pinyin table for the Mandarin phonemizer (zh.js).
//
// Coverage: every character of GB2312 level 1 (3,755 most common simplified characters, which contains
// the Table of General Standard Chinese Characters level 1 core), extra modern / lyric characters, and
// the frequent traditional forms where they differ from the simplified ones.
// Readings are toneless pinyin with "v" for ü (lv, nv, lve, nve). Tones do not change the phonemes.
//
// Encoding (compact, parsed lazily on first lookup):
//   BASE / EXTRA : "syllable:chars" groups separated by whitespace; the first group a character appears in wins
//   TRAD         : "simplified + traditional form(s)" tokens; a traditional form takes the simplified reading
//   PHRASES      : "word=reading reading …" — context readings for polyphonic characters ("*" = default reading)
//
// Polyphonic defaults are chosen for song lyrics: 了 le, 着 zhe, 还 hai, 曾 ceng, 弹 tan, 什 shen, 谁 shei,
// 长 chang, 行 xing, 重 zhong, 都 dou, 地 di, 的 de, 得 de, 乐 le, 觉 jue, 朝 chao, 传 chuan, 调 diao …
// Neighbouring characters (in the same lyric or the previous / next note) select other readings via PHRASES.

const BASE = `
a:啊阿 ai:埃挨哎唉哀皑癌蔼矮艾碍爱隘 an:鞍氨安俺按暗岸胺案 ang:肮昂盎 ao:凹敖熬翱袄傲奥懊澳
ba:芭捌扒叭吧笆八疤巴拔跋靶把耙坝霸罢爸 bai:白柏百摆佰败拜稗 ban:斑班搬扳般颁板版扮拌伴瓣半办绊
bang:邦帮梆榜膀绑棒磅蚌镑傍谤 bao:苞胞包褒薄雹保堡饱宝抱报暴豹鲍爆 bei:杯碑悲卑北辈背贝钡倍狈备惫焙被
ben:奔苯本笨 beng:崩绷甭泵蹦迸 bi:逼鼻比鄙笔彼碧蓖蔽毕毙毖币庇痹闭敝弊必壁臂避陛
bian:鞭边编贬扁便变卞辨辩辫遍 biao:标彪膘表 bie:鳖憋别瘪 bin:彬斌濒滨宾摈 bing:兵冰柄丙秉饼炳病并
bo:剥玻菠播拨钵波博勃搏铂箔伯帛舶脖膊渤泊驳 bu:捕卜哺补埠不布步簿部怖
ca:擦 cai:猜裁材才财睬踩采彩菜蔡 can:餐参蚕残惭惨灿 cang:苍舱仓沧藏 cao:操糙槽曹草 ce:厕策侧册测
ceng:曾层蹭 cha:插叉茬茶查碴搽察岔差诧 chai:拆柴豺 chan:搀掺蝉馋谗缠铲产阐颤
chang:昌猖场尝常长偿肠厂敞畅唱倡 chao:超抄钞朝嘲潮巢吵炒 che:车扯撤掣彻澈 chen:郴臣辰尘晨忱沉陈趁衬
cheng:撑称城橙成呈乘程惩澄诚承逞骋秤 chi:吃痴持匙池迟弛驰耻齿侈尺赤翅斥炽 chong:充冲虫崇宠
chou:抽酬畴踌稠愁筹仇绸瞅丑臭 chu:畜初出橱厨躇锄雏滁除楚础储矗搐触处 chuai:揣 chuan:川穿椽传船喘串
chuang:疮窗幢床闯创 chui:吹炊捶锤垂 chun:春椿醇唇淳纯蠢 chuo:戳绰 ci:疵茨磁雌辞慈瓷词此刺赐次
cong:聪葱囱匆从丛 cou:凑 cu:粗醋簇促 cuan:蹿篡窜 cui:摧崔催脆瘁粹淬翠 cun:村存寸 cuo:磋撮搓措挫错
da:搭达答瘩打大 dai:呆歹傣戴带殆代贷袋待逮怠 dan:耽担丹单郸掸胆旦氮但惮淡诞蛋 dang:当挡党荡档
dao:刀捣蹈倒岛祷导到稻悼道盗 de:德得的 deng:蹬灯登等瞪凳邓 di:堤低滴迪敌笛狄涤翟嫡抵底地蒂第帝弟递缔
dian:颠掂滇碘点典靛垫电佃甸店惦奠淀殿 diao:碉叼雕凋刁掉吊钓调 die:跌爹碟蝶迭谍叠 ding:丁盯叮钉顶鼎锭定订
diu:丢 dong:东冬董懂动栋侗恫冻洞 dou:兜抖斗陡豆逗痘都 du:督毒犊独读堵睹赌杜镀肚度渡妒
duan:端短锻段断缎 dui:堆兑队对 dun:墩吨蹲敦顿囤钝盾遁 duo:掇哆多夺垛躲朵跺舵剁惰堕
e:蛾峨鹅俄额讹娥恶厄扼遏鄂饿 en:恩 er:而儿耳尔饵洱二贰 fa:发罚筏伐乏阀法珐
fan:藩帆番翻樊矾钒繁凡烦反返范贩犯饭泛 fang:坊芳方肪房防妨仿访纺放 fei:菲非啡飞肥匪诽吠肺废沸费
fen:芬酚吩氛分纷坟焚汾粉奋份忿愤粪 feng:丰封枫蜂峰锋风疯烽逢冯缝讽奉凤 fo:佛 fou:否
fu:夫敷肤孵扶拂辐幅氟符伏俘服浮涪福袱弗甫抚辅俯釜斧脯腑府腐赴副覆赋复傅付阜父腹负富讣附妇缚咐
ga:噶嘎 gai:该改概钙盖溉 gan:乾干甘杆柑竿肝赶感秆敢赣 gang:冈刚钢缸肛纲岗港杠 gao:篙皋高膏羔糕搞镐稿告
ge:哥歌搁戈鸽胳疙割革葛格蛤阁隔铬个各 gei:给 gen:根跟 geng:耕更庚羹埂耿梗 gong:工攻功恭龚供躬公宫弓巩汞拱贡共
gou:钩勾沟苟狗垢构购够 gu:辜菇咕箍估沽孤姑鼓古蛊骨谷股故顾固雇 gua:刮瓜剐寡挂褂 guai:乖拐怪
guan:棺关官冠观管馆罐惯灌贯 guang:光广逛 gui:瑰规圭硅归龟闺轨鬼诡癸桂柜跪贵刽 gun:辊滚棍 guo:锅郭国果裹过
ha:哈 hai:还骸孩海氦亥害骇 han:酣憨邯韩含涵寒函喊罕翰撼捍旱憾悍焊汗汉 hang:夯杭航 hao:壕嚎豪毫郝好耗号浩
he:呵喝荷菏核禾和何合盒貉阂河涸赫褐鹤贺 hei:嘿黑 hen:痕很狠恨 heng:哼亨横衡恒 hong:轰哄烘虹鸿洪宏弘红
hou:喉侯猴吼厚候后 hu:呼乎忽瑚壶葫胡蝴狐糊湖弧虎唬护互沪户 hua:花哗华猾滑画划化话 huai:槐徊怀淮坏
huan:欢环桓缓换患唤痪豢焕涣宦幻 huang:荒慌黄磺蝗簧皇凰惶煌晃幌恍谎
hui:灰挥辉徽恢蛔回毁悔慧卉惠晦贿秽会烩汇讳诲绘 hun:荤昏婚魂浑混 huo:豁活伙火获或惑霍货祸
ji:击圾基机畸稽积箕肌饥迹激讥鸡姬绩缉吉极棘辑籍集及急疾汲即嫉级挤几脊己蓟技冀季伎祭剂悸济寄寂计记既忌际妓继纪
jia:嘉枷夹佳家加荚颊贾甲钾假稼价架驾嫁
jian:歼监坚尖笺间煎兼肩艰奸缄茧检柬碱硷拣捡简俭剪减荐鉴践贱见键箭件健舰剑饯渐溅涧建
jiang:僵姜将浆江疆蒋桨奖讲匠酱降 jiao:蕉椒礁焦胶交郊浇骄娇嚼搅铰矫侥脚狡角饺缴绞剿教酵轿较叫窖
jie:揭接皆秸街阶截劫节桔杰捷睫竭洁结解姐戒藉芥界借介疥诫届 jin:巾筋斤金今津襟紧锦仅谨进靳晋禁近烬浸尽劲
jing:荆兢茎睛晶鲸京惊精粳经井警景颈静境敬镜径痉靖竟竞净 jiong:炯窘 jiu:揪究纠玖韭久灸九酒厩救旧臼舅咎就疚
ju:鞠拘狙疽居驹菊局咀矩举沮聚拒据巨具距踞锯俱句惧炬剧 juan:捐鹃娟倦眷卷绢 jue:撅攫抉掘倔爵觉决诀绝
jun:均菌钧军君峻俊竣浚郡骏 ka:喀咖卡 lo:咯 kai:开揩楷凯慨 kan:槛刊堪勘坎砍看 kang:康慷糠扛抗亢炕 kao:考拷烤靠
ke:坷苛柯棵磕颗科壳咳可渴克刻客课 ken:肯啃垦恳 keng:坑吭 kong:空恐孔控 kou:抠口扣寇 ku:枯哭窟苦酷库裤
kua:夸垮挎跨胯 kuai:块筷侩快 kuan:宽款 kuang:匡筐狂框矿眶旷况 kui:亏盔岿窥葵奎魁傀馈愧溃 kun:坤昆捆困
kuo:括扩廓阔 la:垃拉喇蜡腊辣啦 lai:莱来赖 lan:蓝婪栏拦篮阑兰澜谰揽览懒缆烂滥 lang:琅榔狼廊郎朗浪
lao:捞劳牢老佬姥酪烙涝 le:了勒乐 lei:雷镭蕾磊累儡垒擂肋类泪 leng:棱楞冷
li:厘梨犁黎篱狸离漓理李里鲤礼莉荔吏栗丽厉励砾历利傈例俐痢立粒沥隶力璃哩 lia:俩
lian:联莲连镰廉怜涟帘敛脸链恋炼练 liang:粮凉梁粱良两辆量晾亮谅 liao:撩聊僚疗燎寥辽潦撂镣廖料
lie:列裂烈劣猎 lin:琳林磷霖临邻鳞淋凛赁吝拎 ling:玲菱零龄铃伶羚凌灵陵岭领另令 liu:溜琉榴硫馏留刘瘤流柳六
long:龙聋咙笼窿隆垄拢陇 lou:楼娄搂篓漏陋 lu:芦卢颅庐炉掳卤虏鲁麓碌露路赂鹿潞禄录陆戮 lv:驴吕铝侣旅履屡缕虑氯律滤绿
luan:峦挛孪滦卵乱 lve:掠略 lun:抡轮伦仑沦纶论 luo:萝螺罗逻锣箩骡裸落洛骆络
ma:妈麻玛码蚂马骂嘛吗 mai:埋买麦卖迈脉 man:瞒馒蛮满蔓曼慢漫谩 mang:芒茫盲氓忙莽 mao:猫茅锚毛矛铆卯茂冒帽貌贸
me:么 mei:玫枚梅酶霉煤没眉媒镁每美昧寐妹媚 men:门闷们 meng:萌蒙檬盟锰猛梦孟 mi:眯醚靡糜迷谜弥米秘觅泌蜜密幂
mian:棉眠绵冕免勉娩缅面 miao:苗描瞄藐秒渺庙妙 mie:蔑灭 min:民抿皿敏悯闽 ming:明螟鸣铭名命 miu:谬
mo:摸摹蘑模膜磨摩魔抹末莫墨默沫漠寞陌 mou:谋牟某 mu:拇牡亩姆母墓暮幕募慕木目睦牧穆
na:拿哪呐钠那娜纳 nai:氖乃奶耐奈 nan:南男难 nang:囊 nao:挠脑恼闹淖 ne:呢 nei:馁内 nen:嫩 neng:能
ni:妮霓倪泥尼拟你匿腻逆溺 nian:蔫拈年碾撵捻念 niang:娘酿 niao:鸟尿 nie:捏聂孽啮镊镍涅 nin:您 ning:柠狞凝宁拧泞
niu:牛扭钮纽 nong:脓浓农弄 nu:奴努怒 nv:女 nuan:暖 nve:虐疟 nuo:挪懦糯诺 o:哦 ou:欧鸥殴藕呕偶沤
pa:啪趴爬帕怕琶 pai:拍排牌徘湃派 pan:攀潘盘磐盼畔判叛 pang:乓庞旁耪胖 pao:抛咆刨炮袍跑泡 pei:呸胚培裴赔陪配佩沛
pen:喷盆 peng:砰抨烹澎彭蓬棚硼篷膨朋鹏捧碰 pi:辟坯砒霹批披劈琵毗啤脾疲皮匹痞僻屁譬 pian:篇偏片骗 piao:飘漂瓢票
pie:撇瞥 pin:拼频贫品聘 ping:乒坪苹萍平凭瓶评屏 po:坡泼颇婆破魄迫粕 pou:剖 pu:扑铺仆莆葡菩蒲埔朴圃普浦谱曝瀑
qi:期欺栖戚妻七凄漆柒沏其棋奇歧畦崎脐齐旗祈祁骑起岂乞企启契砌器气迄弃汽泣讫 qia:掐洽
qian:牵扦钎铅千迁签仟谦黔钱钳前潜遣浅谴堑嵌欠歉 qiang:枪呛腔羌墙蔷强抢 qiao:橇锹敲悄桥瞧乔侨巧鞘撬翘峭俏窍
qie:切茄且怯窃 qin:钦侵亲秦琴勤芹擒禽寝沁 qing:青轻氢倾卿清擎晴氰情顷请庆 qiong:琼穷 qiu:秋丘邱球求囚酋泅
qu:趋区蛆曲躯屈驱渠取娶龋趣去 quan:圈颧权醛泉全痊拳犬券劝 que:缺炔瘸却鹊榷确雀 qun:裙群
ran:然燃冉染 rang:瓤壤攘嚷让 rao:饶扰绕 re:惹热 ren:壬仁人忍韧任认刃妊纫 reng:扔仍 ri:日
rong:戎茸蓉荣融熔溶容绒冗 rou:揉柔肉 ru:茹蠕儒孺如辱乳汝入褥 ruan:软阮 rui:蕊瑞锐 run:闰润 ruo:若弱
sa:撒洒萨 sai:腮鳃塞赛 san:三叁伞散 sang:桑嗓丧 sao:搔骚扫嫂 se:瑟色涩 sen:森 seng:僧 sha:厦莎砂杀刹沙纱傻啥煞
shai:筛晒 shan:珊苫杉山删煽衫闪陕擅赡膳善汕扇缮 shang:墒伤商赏晌上尚裳 shao:梢捎稍烧芍勺韶少哨邵绍
she:奢赊蛇舌舍赦摄射慑涉社设 shei:谁 shen:什砷申呻伸身深娠绅神沈审婶甚肾慎渗 sheng:声生甥牲升绳省盛剩胜圣
shi:师失狮施湿诗尸虱十石拾时食蚀实识史矢使屎驶始式示士世柿事拭誓逝势是嗜噬适仕侍释饰氏市恃室视试
shou:收手首守寿授售受瘦兽 shu:蔬枢梳殊抒输叔舒淑疏书赎孰熟薯暑曙署蜀黍鼠属术述树束戍竖墅庶数漱恕
shua:刷耍 shuai:率摔衰甩帅 shuan:栓拴 shuang:霜双爽 shui:水睡税 shun:吮瞬顺舜 shuo:说硕朔烁
si:斯撕嘶思私司丝死肆寺嗣四伺似饲巳 song:松耸怂颂送宋讼诵 sou:搜艘擞嗽 su:苏酥俗素速粟僳塑溯宿诉肃
suan:酸蒜算 sui:虽隋随绥髓碎岁穗遂隧祟 sun:孙损笋 suo:蓑梭唆缩琐索锁所
ta:塌他它她塔獭挞蹋踏 tai:胎苔抬台泰酞太态汰 tan:弹坍摊贪瘫滩坛檀痰潭谭谈坦毯袒碳探叹炭
tang:汤塘搪堂棠膛唐糖倘躺淌趟烫 tao:掏涛滔绦萄桃逃淘陶讨套 te:特 teng:藤腾疼誊 ti:梯剔踢锑提题蹄啼体替嚏惕涕剃屉
tian:天添填田甜恬舔腆 tiao:挑条迢眺跳 tie:贴铁帖 ting:厅听烃汀廷停亭庭挺艇 tong:通桐酮瞳同铜彤童桶捅筒统痛
tou:偷投头透 tu:凸秃突图徒途涂屠土吐兔 tuan:湍团 tui:推颓腿蜕褪退 tun:吞屯臀 tuo:拖托脱鸵陀驮驼椭妥拓唾
wa:挖哇蛙洼娃瓦袜 wai:歪外 wan:豌弯湾玩顽丸烷完碗挽晚皖惋宛婉万腕 wang:汪王亡枉网往旺望忘妄
wei:威巍微危韦违桅围唯惟为潍维苇萎委伟伪尾纬未蔚味畏胃喂魏位渭谓尉慰卫 wen:瘟温蚊文闻纹吻稳紊问 weng:嗡翁瓮
wo:挝蜗涡窝我斡卧握沃 wu:巫呜钨乌污诬屋无芜梧吾吴毋武五捂午舞伍侮坞戊雾晤物勿务悟误
xi:昔熙析西硒矽晰嘻吸锡牺稀息希悉膝夕惜熄烯溪汐犀檄袭席习媳喜铣洗系隙戏细 xia:瞎虾匣霞辖暇峡侠狭下夏吓
xian:掀锨先仙鲜纤咸贤衔舷闲涎弦嫌显险现献县腺馅羡宪陷限线 xiang:相厢镶香箱襄湘乡翔祥详想响享项巷橡像向象
xiao:萧硝霄削哮嚣销消宵淆晓小孝校肖啸笑效 xie:楔些歇蝎鞋协挟携邪斜胁谐写械卸蟹懈泄泻谢屑
xin:薪芯锌欣辛新忻心信衅 xing:星腥猩惺兴刑型形邢行醒幸杏性姓 xiong:兄凶胸匈汹雄熊 xiu:休修羞朽嗅锈秀袖绣
xu:墟戌需虚嘘须徐许蓄酗叙旭序恤絮婿绪续 xuan:轩喧宣悬旋玄选癣眩绚 xue:噱靴薛学穴雪血
xun:勋熏循旬询寻驯巡殉汛训讯逊迅 ya:轧压押鸦鸭呀丫芽牙蚜崖衙涯雅哑亚讶
yan:焉咽阉烟淹盐严研蜒岩延言颜阎炎沿奄掩眼衍演艳堰燕厌砚雁唁彦焰宴谚验 yang:殃央鸯秧杨扬佯疡羊洋阳氧仰痒养样漾
yao:钥邀腰妖瑶摇尧遥窑谣姚咬舀药要耀 ye:椰噎耶爷野冶也页掖业叶曳腋夜液
yi:一壹医揖铱依伊衣颐夷遗移仪胰疑沂宜姨彝椅蚁倚已乙矣以艺抑易邑屹亿役臆逸肄疫亦裔意毅忆义益溢诣议谊译异翼翌绎
yin:茵荫因殷音阴姻吟银淫寅饮尹引隐印 ying:英樱婴鹰应缨莹萤营荧蝇迎赢盈影颖硬映 yo:哟
yong:拥佣臃痈庸雍踊蛹咏泳涌永恿勇用 you:幽优悠忧尤由邮铀犹油游酉有友右佑釉诱又幼
yu:迂淤于盂榆虞愚舆余俞逾鱼愉渝渔隅予娱雨与屿禹宇语羽玉域芋郁吁遇喻峪御愈欲狱育誉浴寓裕预豫驭
yuan:鸳渊冤元垣袁原援辕园员圆猿源缘远苑愿怨院 yue:曰约越跃岳粤月悦阅 yun:筠耘云郧匀陨允运蕴酝晕韵孕
za:咋匝砸杂 zai:栽哉灾宰载再在 zan:咱攒暂赞 zang:赃脏葬 zao:遭糟凿藻枣早澡蚤躁噪造皂灶燥 ze:责择则泽 zei:贼
zen:怎 zeng:增憎赠 zha:扎喳渣札铡闸眨栅榨乍炸诈 zhai:摘斋宅窄债寨
zhan:瞻毡詹粘沾盏斩辗崭展蘸栈占战站湛绽 zhang:樟章彰漳张掌涨杖丈帐账仗胀瘴障 zhao:招昭找沼赵照罩兆肇召
zhe:着著遮折哲蛰辙者锗蔗这浙 zhen:帧珍斟真甄砧臻贞针侦枕疹诊震振镇阵 zheng:蒸挣睁征狰争怔整拯正政症郑证
zhi:芝枝支吱蜘知肢脂汁之织职直植殖执值侄址指止趾只旨纸志挚掷至致置帜峙制智秩稚质炙痔滞治窒
zhong:中盅忠钟衷终种肿重仲众 zhou:舟周州洲诌粥轴肘帚咒皱宙昼骤 zhu:珠株蛛朱猪诸诛逐竹烛煮拄瞩嘱主柱助蛀贮铸筑住注祝驻
zhua:抓爪 zhuai:拽 zhuan:专砖转撰赚篆 zhuang:桩庄装妆撞壮状 zhui:椎锥追赘坠缀 zhun:谆准 zhuo:捉拙卓桌琢茁酌啄灼浊
zi:兹咨资姿滋淄孜紫仔籽滓子自渍字 zong:鬃棕踪宗综总纵 zou:邹走奏揍 zu:租足卒族祖诅阻组 zuan:钻纂 zui:嘴醉最罪
zun:尊遵 zuo:昨左佐柞做作坐座
`;

// Modern, lyric, poetic and name characters outside GB2312 level 1.
const EXTRA = `
a:吖锕 ai:嗳霭嫒瑷 an:庵谙黯桉铵 ao:嗷坳拗遨鳌獒骜媪岙 ba:粑岜灞钯 bai:掰 ban:坂阪钣 bang:浜 bao:煲褓葆鸨龅孢
bei:呗蓓碚孛悖 ben:畚贲锛 beng:嘣 bi:匕吡哔荜弼璧婢裨跸篦秕俾妣滗 bian:砭煸蝙汴弁忭鳊 biao:飙镖骠飚镳
bie:蹩 bin:槟缤鬓殡膑傧 bing:摒禀 bo:蔔啵饽礴簸跛亳钹鹁擘 bu:卟钚逋 can:璨粲 cao:嘈漕 ce:恻 cen:岑涔 ceng:噌
cha:汊镲嚓衩槎猹姹 chai:钗侪 chan:孱婵潺禅蟾忏谄廛 chang:怅徜娼嫦惝昶苌氅 chao:焯晁 chen:宸谌琛嗔抻
cheng:铖枨埕蛏 chi:嗤蚩笞魑踟墀哧啻叱豉鸱螭 chong:憧忡艟 chou:惆俦 chu:憷杵楮刍黜怵褚 chuai:踹 chuan:舛钏
chuang:怆 chui:陲槌 chun:莼鹑 chuo:啜辍龊 cong:璁骢淙琮 cu:蹙猝蹴 cuan:撺汆 cui:璀萃啐悴 cun:忖皴
cuo:蹉痤矬嵯锉 da:哒嗒沓耷妲靼鞑 dai:黛玳岱迨 dan:眈箪殚 dang:铛宕砀 dao:叨忉 deng:噔磴镫 di:嘀镝谛睇柢骶羝荻砥棣
dian:踮癫玷钿 diao:貂 die:喋堞耋牒 ding:酊腚碇仃疔 dong:咚岽氡胨鸫 dou:蔸窦 du:嘟渎椟牍黩蠹笃
dui:怼碓 dun:盹趸沌炖 duo:咄铎踱 e:婀噩锷颚鳄腭愕屙轭呃 ei:诶欸 en:嗯摁 er:迩珥 fan:梵蕃燔 fang:舫枋
fei:绯霏扉翡斐痱狒悱 fu:芙孚苻凫绂祓蚨桴蝠驸馥 ga:尬尕 gai:丐垓 gan:尴坩苷擀绀 gang:罡 gao:睾诰郜锆
ge:鬲嗝圪骼 gen:艮亘 geng:哽绠 gong:蚣觥 gou:篝佝媾诟 gu:呱菰蛄毂牯罟钴汩 guan:莞鹳倌掼 guang:咣犷胱
gui:皈鲑晷簋 gun:衮 guai:掴 guo:埚帼蝈虢 hai:嗨嗐 han:晗邗焓颔菡 hang:沆颃 hao:昊皓灏蚝嗥濠蒿薅
he:阖劾曷盍颌翮诃 heng:珩桁蘅 hong:薨闳泓荭讧 hou:篌 hu:鹄斛囫唿槲浒琥笏怙 hua:骅桦铧 huan:鬟寰浣
huang:遑徨湟隍篁 hui:蕙晖珲麾喙恚虺 hun:馄诨 huo:钬镬藿嚯 ji:叽唧犄屐戟嵇跻笈岌蒺楫殛亟佶麂偈稷霁鲫觊骥暨髻畿玑矶
jia:伽珈迦痂葭戛铗胛郏岬 jian:犍搛谏翦睑锏蹇枧毽 jiang:豇缰犟 jiao:皎跤鲛姣茭佼醮 jie:嗟疖讦婕拮桀碣
jin:衿堇瑾槿馑觐噤 jing:腈婧憬璟胫 jiong:迥 jiu:啾鸠阄赳柩 ju:掬雎苴琚锔橘莒榉龃踽 juan:涓隽狷
jue:珏蕨崛厥獗谲橛孓 jun: ka:佧咔 kai:锴铠恺剀 kan:侃龛 kang:伉 kao:尻栲犒铐 ke:珂轲恪嗑窠岢瞌蝌疴
keng:铿 kong:倥崆箜 kou:叩蔻 ku:骷 kuai:蒯哙脍 kuan:髋 kuang:诓哐邝 kui:匮喟逵夔睽揆聩篑 kun:琨锟鲲
kuo:蛞 la:邋旯 lai:徕涞赉睐癞籁 lan:斓岚镧 lang:啷阆锒 lao:唠崂痨醪 le:叻 lei:嘞羸诔
li:俪逦骊鹂罹蠡澧醴栎篥笠藜黧呖疠蛎 lian:琏濂潋蔹楝殓鲢 liang:踉魉靓 liao:嘹獠缭瞭寮鹩尥 lie:冽趔捩洌
lin:嶙遴粼麟啉蔺 ling:苓瓴翎棂聆绫囹泠 liu:浏遛镏骝绺 long:胧珑茏砻 lou:喽偻蒌髅嵝镂瘘 lu:噜撸辘璐鹭渌逯
lv:闾榈膂 luan:鸾銮栾脔 lun:囵 luo:啰猡摞珞漯荦 ma:蟆 man:鳗幔缦 mang:邙硭蟒 mao:髦牦耄旄 mei:嵋湄楣魅浼
men:扪焖懑 meng:朦艨甍蜢 mi:咪弭宓谧嘧麋汨 mian:沔腼 miao:喵淼缈邈 mie:咩篾 min:岷珉 ming:茗冥溟暝瞑酩
mo:嬷茉蓦殁貘嫫 mou:眸哞 mu:沐苜钼 nan:喃楠腩赧 nao:呶猱铙 ni:旎昵睨祢 nian:黏鲇 niao:袅嬲 nie:蹑嗫
ning:甯 niu:妞忸 nong:侬哝 nu:弩驽 nuo:傩 o:噢喔 ou:讴瓯 pa:葩杷 pai:俳 pan:蹒襻 pang:滂彷 pao:狍疱 pei:霈
peng:怦嘭 pi:噼鼙罴貔睥 pian:翩骈胼 piao:缥嫖 pin:嫔 ping:娉 po:珀钋叵 pu:噗璞
qi:琪琦祺麒绮淇骐萋嘁蹊碛憩杞 qia:恰髂 qian:縴倩茜芊阡钤骞搴 qiang:锵跄戕嫱樯 qiao:憔樵谯 qie:惬箧锲 qin:衾噙
qing:箐蜻罄磬 qiong:穹茕 qiu:虬遒裘 qu:蛐觑黢阒 quan:诠荃 que:阕 qun:逡 ran:苒髯 rao:娆荛 nuo:喏 rong:嵘
rou:糅蹂 rui:睿芮蕤 ruo:偌 sa:飒卅 sai:噻 sao:臊 se:啬铯 sha:霎唼歃 shan:姗舢跚潸钐 shang:熵 shao:劭苕
she:猞畲 shen:珅莘 sheng:晟笙 shi:莳谥弑 shu:姝 shuang:孀 shuo:妁 si:咝厮祀驷 song:淞嵩 sou:叟嗖飕馊
su:夙簌 sui:睢 suo:娑唢 tan:忐 tao:饕 te:忒 ting:町婷 wan:绾菀琬 wen:雯 wo:倭 wu:妩唔 xi:曦晞熹羲 xiao:潇
xin:馨 xu:栩 xuan:暄萱漩 xun:荀 yan:嫣 yi:旖漪咿 yu:毓 yuan:媛 yue:玥 tie:餮 tang:镗 tun:饨 xie:邂 hou:逅
ti:醍 hu:醐 yan:湮 ying:嘤 yo:唷 xu:旭 gu:蛊 hao:嚎 yao:曜 hao:浩 xun:熏 tuo:沱 yun:昀  lv:旅
`;

// simplified + traditional form(s)
const TRAD = `
爱愛 碍礙 袄襖 罢罷 摆擺 败敗 板闆 办辦 帮幫 绑綁 宝寶 饱飽 报報 鲍鮑 贝貝 备備 惫憊 笔筆 毕畢 毙斃 币幣 闭閉 边邊
编編 贬貶 变變 辩辯 辫辮 标標 表錶 别彆 宾賓 滨濱 濒瀕 摈擯 饼餅 并並併 拨撥 钵缽 驳駁 卜蔔 补補 财財 参參
蚕蠶 残殘 惭慚 惨慘 灿燦 苍蒼 舱艙 仓倉 沧滄 层層 搀攙 掺摻 蝉蟬 馋饞 谗讒 缠纏 铲鏟 产產 阐闡 颤顫 场場 尝嘗嚐
长長 偿償 肠腸 厂廠 畅暢 钞鈔 车車 彻徹 尘塵 陈陳 衬襯 称稱 惩懲 诚誠 骋騁 痴癡 迟遲 驰馳 耻恥 齿齒 炽熾 冲沖衝
虫蟲 宠寵 畴疇 踌躊 筹籌 绸綢 丑醜 橱櫥 厨廚 锄鋤 雏雛 础礎 储儲 触觸 处處 传傳 疮瘡 闯闖 创創 锤錘 纯純 绰綽
辞辭 词詞 赐賜 聪聰 葱蔥 从從 丛叢 窜竄 错錯 达達 带帶 贷貸 担擔 单單 胆膽 惮憚 诞誕 弹彈 当當噹 挡擋 党黨
荡蕩盪 档檔 捣搗 岛島 祷禱 导導 盗盜 灯燈 邓鄧 敌敵 涤滌 递遞 缔締 颠顛 点點 垫墊 电電 淀澱 钓釣 调調 谍諜
叠疊 钉釘 顶頂 锭錠 订訂 东東 动動 栋棟 冻凍 斗鬥 犊犢 独獨 读讀 赌賭 镀鍍 锻鍛 断斷 缎緞 兑兌 队隊 对對 吨噸
顿頓 钝鈍 夺奪 堕墮 鹅鵝 额額 讹訛 恶惡噁 饿餓 儿兒 尔爾 饵餌 贰貳 发發髮 罚罰 阀閥 矾礬 钒釩 烦煩 范範 贩販
饭飯 访訪 纺紡 飞飛 诽誹 废廢 费費 纷紛 坟墳 奋奮 愤憤 粪糞 丰豐 枫楓 锋鋒 风風 疯瘋 冯馮 缝縫 讽諷 凤鳳 肤膚
辐輻 抚撫 辅輔 赋賦 复復複 负負 讣訃 妇婦 缚縛 该該 钙鈣 盖蓋 干乾幹 赶趕 秆稈 赣贛 冈岡 刚剛 钢鋼 纲綱 岗崗
镐鎬 搁擱 鸽鴿 阁閣 铬鉻 个個 给給 龚龔 宫宮 巩鞏 贡貢 钩鉤 沟溝 构構 购購 够夠 蛊蠱 顾顧 刮颳 剐剮 挂掛 关關
观觀 馆館 惯慣 贯貫 广廣 规規 归歸 龟龜 闺閨 轨軌 诡詭 柜櫃 贵貴 刽劊 辊輥 滚滾 锅鍋 国國 过過 骇駭 韩韓 汉漢
号號 贺賀 横橫 轰轟 鸿鴻 红紅 后後 壶壺 护護 沪滬 户戶 哗嘩 华華 画畫 划劃 话話 怀懷 坏壞 欢歡 环環 还還 缓緩
换換 唤喚 痪瘓 焕煥 涣渙 黄黃 谎謊 挥揮 辉輝 毁毀 贿賄 秽穢 会會 烩燴 汇匯彙 讳諱 诲誨 绘繪 荤葷 浑渾 伙夥
获獲穫 货貨 祸禍 击擊 机機 积積 饥飢饑 讥譏 鸡雞 绩績 缉緝 极極 辑輯 级級 挤擠 几幾 蓟薊 剂劑 济濟 计計 记記
际際 继繼 纪紀 夹夾 荚莢 颊頰 贾賈 钾鉀 价價 驾駕 歼殲 监監 坚堅 笺箋 间間 艰艱 缄緘 茧繭 检檢 碱鹼 硷鹼 拣揀
捡撿 简簡 俭儉 减減 荐薦 槛檻 鉴鑒鑑 践踐 贱賤 见見 键鍵 舰艦 剑劍 饯餞 渐漸 溅濺 涧澗 将將 浆漿 蒋蔣 桨槳
奖獎 讲講 酱醬 胶膠 浇澆 骄驕 娇嬌 搅攪 铰鉸 矫矯 侥僥 脚腳 饺餃 缴繳 绞絞 轿轎 较較 阶階 节節 杰傑 洁潔 结結
诫誡 届屆 紧緊 锦錦 仅僅 谨謹 进進 晋晉 烬燼 尽盡儘 劲勁 茎莖 惊驚 鲸鯨 经經 颈頸 静靜 镜鏡 径徑 痉痙 竞競
净淨 纠糾 厩廄 旧舊 驹駒 举舉 据據 锯鋸 惧懼 剧劇 鹃鵑 绢絹 卷捲 觉覺 决決 诀訣 绝絕 钧鈞 军軍 骏駿 开開
凯凱 颗顆 壳殼 课課 垦墾 恳懇 抠摳 库庫 裤褲 夸誇 块塊 侩儈 宽寬 矿礦 旷曠 况況 亏虧 岿巋 窥窺 馈饋 溃潰 扩擴
阔闊 蜡蠟 腊臘 莱萊 来來 赖賴 蓝藍 栏欄 拦攔 篮籃 阑闌 兰蘭 澜瀾 谰讕 揽攬 览覽 懒懶 缆纜 烂爛 滥濫 捞撈 劳勞
涝澇 乐樂 镭鐳 垒壘 类類 泪淚 篱籬 离離 里裡裏 鲤鯉 礼禮 丽麗 厉厲 励勵 砾礫 历歷曆 沥瀝 隶隸 俩倆 联聯 莲蓮
连連 镰鐮 怜憐 涟漣 帘簾 敛斂 脸臉 链鏈 恋戀 炼煉 练練 粮糧 凉涼 两兩 辆輛 谅諒 疗療 辽遼 镣鐐 猎獵 临臨 邻鄰
鳞鱗 凛凜 赁賃 龄齡 铃鈴 灵靈 岭嶺 领領 馏餾 刘劉 龙龍 聋聾 咙嚨 笼籠 垄壟 拢攏 陇隴 楼樓 娄婁 搂摟 篓簍 芦蘆
卢盧 颅顱 庐廬 炉爐 掳擄 卤滷鹵 虏虜 鲁魯 赂賂 禄祿 录錄 陆陸 驴驢 吕呂 铝鋁 侣侶 屡屢 缕縷 虑慮 滤濾 绿綠
峦巒 挛攣 孪孿 滦灤 乱亂 抡掄 轮輪 伦倫 仑侖 沦淪 纶綸 论論 萝蘿 罗羅 逻邏 锣鑼 箩籮 骡騾 骆駱 络絡 妈媽 玛瑪
码碼 蚂螞 马馬 骂罵 吗嗎 买買 麦麥 卖賣 迈邁 脉脈 瞒瞞 馒饅 蛮蠻 满滿 谩謾 猫貓 锚錨 铆鉚 贸貿 么麼 霉黴 没沒
镁鎂 门門 闷悶 们們 蒙矇濛懞 锰錳 梦夢 谜謎 弥彌瀰 觅覓 幂冪 绵綿 缅緬 面麵 庙廟 灭滅 悯憫 闽閩 鸣鳴 铭銘
谬謬 谋謀 亩畝 钠鈉 纳納 难難 挠撓 脑腦 恼惱 闹鬧 馁餒 内內 拟擬 腻膩 撵攆 捻撚 酿釀 鸟鳥 聂聶 啮齧 镊鑷 镍鎳
柠檸 狞獰 宁寧 拧擰 泞濘 钮鈕 纽紐 脓膿 浓濃 农農 疟瘧 诺諾 欧歐 鸥鷗 殴毆 呕嘔 沤漚 盘盤 庞龐 赔賠 喷噴 鹏鵬
骗騙 飘飄 频頻 贫貧 苹蘋 凭憑 评評 泼潑 颇頗 扑撲 铺鋪 仆僕 朴樸 谱譜 栖棲 凄淒 脐臍 齐齊 骑騎 岂豈 启啟 气氣
弃棄 讫訖 牵牽 钎釺 铅鉛 迁遷 签簽籤 谦謙 钱錢 钳鉗 潜潛 浅淺 谴譴 堑塹 枪槍 呛嗆 墙牆 蔷薔 强強 抢搶 锹鍬
桥橋 乔喬 侨僑 翘翹 窍竅 窃竊 钦欽 亲親 寝寢 轻輕 氢氫 倾傾 顷頃 请請 庆慶 琼瓊 穷窮 秋鞦 丘坵 邱邱 区區 躯軀
驱驅 龋齲 颧顴 权權 劝勸 鹊鵲 确確 让讓 饶饒 扰擾 绕繞 热熱 韧韌 认認 纫紉 荣榮 绒絨 软軟 锐銳 闰閏 润潤 洒灑
萨薩 鳃鰓 赛賽 伞傘 丧喪 骚騷 扫掃 涩澀 杀殺 纱紗 筛篩 晒曬 闪閃 陕陝 赡贍 缮繕 伤傷 赏賞 烧燒 绍紹 赊賒 摄攝
慑懾 设設 绅紳 审審 婶嬸 肾腎 渗滲 声聲 绳繩 胜勝 圣聖 师師 狮獅 湿濕 诗詩 尸屍 时時 蚀蝕 实實 识識 驶駛
势勢 适適 释釋 饰飾 视視 试試 寿壽 兽獸 枢樞 输輸 书書 赎贖 属屬 术術 树樹 竖豎 数數 帅帥 双雙 谁誰 税稅 顺順
说說 硕碩 烁爍 丝絲 饲飼 松鬆 耸聳 怂慫 颂頌 讼訟 诵誦 擞擻 苏蘇 诉訴 肃肅 虽雖 随隨 绥綏 岁歲 孙孫 损損 笋筍
缩縮 琐瑣 锁鎖 獭獺 挞撻 抬擡 台臺颱檯 态態 摊攤 贪貪 瘫癱 滩灘 坛壇罈 谭譚 谈談 叹嘆歎 汤湯 烫燙 涛濤 绦絛
讨討 腾騰 誊謄 锑銻 题題 体體 屉屜 条條 贴貼 铁鐵 厅廳 听聽 烃烴 铜銅 统統 头頭 秃禿 图圖 涂塗 团團糰 颓頹
蜕蛻 鸵鴕 驮馱 驼駝 椭橢 洼窪 袜襪 弯彎 湾灣 顽頑 万萬 网網 韦韋 违違 围圍 为為 潍濰 维維 苇葦 伟偉 伪偽
纬緯 谓謂 卫衛 温溫 闻聞 纹紋 稳穩 问問 瓮甕 挝撾 蜗蝸 涡渦 窝窩 卧臥 呜嗚 钨鎢 乌烏 污汙 诬誣 无無 芜蕪 吴吳
坞塢 雾霧 务務 误誤 锡錫 牺犧 袭襲 习習 铣銑 戏戲 细細 虾蝦 辖轄 峡峽 侠俠 狭狹 厦廈 吓嚇 锨鍁 鲜鮮 纤纖
咸鹹 贤賢 衔銜 闲閒 显顯 险險 现現 献獻 县縣 馅餡 羡羨 宪憲 线線 厢廂 镶鑲 乡鄉 详詳 响響 项項 萧蕭 销銷
晓曉 啸嘯 蝎蠍 协協 挟挾 携攜 胁脅 谐諧 写寫 泻瀉 谢謝 锌鋅 衅釁 兴興 汹洶 锈鏽 绣繡 须須鬚 虚虛 嘘噓 许許
叙敘 绪緒 续續 轩軒 悬懸 选選 癣癬 绚絢 学學 勋勳 询詢 寻尋 驯馴 训訓 讯訊 逊遜 压壓 鸦鴉 鸭鴨 哑啞 亚亞 讶訝
阉閹 烟煙 盐鹽 严嚴 颜顏 阎閻 艳艷豔 厌厭 砚硯 雁鴈 验驗 鸯鴦 杨楊 扬揚 疡瘍 阳陽 痒癢 养養 样樣 尧堯 遥遙
窑窯 谣謠 药藥 爷爺 页頁 业業 叶葉 医醫 铱銥 颐頤 遗遺 仪儀 蚁蟻 艺藝 亿億 忆憶 义義 诣詣 议議 谊誼 译譯 异異
绎繹 荫蔭 阴陰 银銀 饮飲 隐隱 樱櫻 婴嬰 鹰鷹 应應 缨纓 莹瑩 萤螢 营營 荧熒 蝇蠅 赢贏 颖穎 哟喲 拥擁 佣傭 痈癰
踊踴 咏詠 涌湧 优優 忧憂 邮郵 铀鈾 犹猶 游遊 诱誘 于於 舆輿 余餘 鱼魚 渔漁 与與 屿嶼 语語 吁籲 御禦 狱獄 誉譽
预預 驭馭 鸳鴛 渊淵 辕轅 园園 员員 圆圓 缘緣 远遠 愿願 约約 跃躍 钥鑰 岳嶽 粤粵 悦悅 阅閱 云雲 郧鄖 陨隕 运運
蕴蘊 酝醞 晕暈 韵韻 杂雜 灾災 载載 攒攢 暂暫 赞贊讚 赃贓 脏髒臟 凿鑿 枣棗 灶竈 责責 择擇 则則 泽澤 贼賊 赠贈
扎紮 轧軋 铡鍘 闸閘 诈詐 斋齋 债債 毡氈 盏盞 斩斬 辗輾 崭嶄 栈棧 战戰 绽綻 张張 涨漲 帐帳 账賬 胀脹 赵趙
蛰蟄 辙轍 锗鍺 这這 浙浙 贞貞 针針 侦偵 诊診 镇鎮 阵陣 挣掙 睁睜 狰猙 争爭 帧幀 症癥 郑鄭 证證 织織 职職 执執
侄姪 只隻祇 纸紙 挚摯 掷擲 帜幟 制製 质質 滞滯 钟鐘鍾 终終 种種 肿腫 众眾 诌謅 轴軸 皱皺 昼晝 骤驟 猪豬 诸諸
诛誅 烛燭 瞩矚 嘱囑 贮貯 铸鑄 筑築 驻駐 专專 砖磚 转轉 赚賺 桩樁 庄莊 装裝 妆妝 壮壯 状狀 锥錐 赘贅 坠墜 缀綴
谆諄 准準 着著 浊濁 兹茲 资資 渍漬 踪蹤 综綜 总總 纵縱 邹鄒 诅詛 组組 钻鑽 罪辠 尊尊 卤滷 赞讚 碍礙 面麵
霭靄 蔼藹 嗳噯 谙諳 鳌鰲 骜驁 坝壩 钯鈀 颁頒 镑鎊 谤謗 狈狽 钡鋇 绷繃 镖鏢 飙飆 鳖鱉 瘪癟 缤繽 鬓鬢 殡殯 槟檳
铂鉑 馎餺 钚鈽 搀攙 阐闡 谄諂 忏懺 怅悵 伥倀 谌諶 碜磣 铖鋮 枨棖 驰馳 鸱鴟 冲衝 踌躊 俦儔 刍芻 怆愴 辍輟 龊齪
骢驄 蹿躥 镩鑹 鞑韃 哒噠 绐紿 殚殫 铛鐺 谠讜 砀碭 叨叨 镫鐙 镝鏑 谛諦 钿鈿 铞銱 碟碟 谍諜 鸫鶇 渎瀆 椟櫝 牍牘
黩黷 笃篤 趸躉 铎鐸 锷鍔 颚顎 鳄鱷 迩邇 珐琺 钒釩 鲂魴 绯緋 诽誹 狒狒 痱痱 驸駙 赙賻 馥馥 尴尷 绀紺 诰誥 锆鋯
鬲鬲 绠綆 觥觥 诟詬 鸪鴣 毂轂 鹄鵠 鹳鸛 犷獷 匮匱 刿劌 鲑鮭 衮袞 埚堝 帼幗 掴摑 蝈蟈 颌頜 闳閎 荭葒 讧訌 浒滸
骅驊 桦樺 铧鏵 鬟鬟 浣浣 鳇鰉 晖暉 珲琿 诨諢 馄餛 钬鈥 镬鑊 叽嘰 跻躋 齑齏 鲫鯽 觊覬 骥驥 玑璣 矶磯 铗鋏 郏郟
谏諫 睑瞼 锏鐧 枧梘 缰韁 鲛鮫 讦訐 疖癤 碣碣 馑饉 觐覲 赆贐 胫脛 鸠鳩 阄鬮 锔鋦 榉櫸 龃齟 隽雋 谲譎 锴鍇 铠鎧
恺愷 剀剴 龛龕 铐銬 轲軻 缂緙 铿鏗 诓誆 邝鄺 聩聵 篑簣 锟錕 鲲鯤 涞淶 赉賚 睐睞 癞癩 籁籟 岚嵐 斓斕 镧鑭 阆閬
锒鋃 唠嘮 崂嶗 痨癆 诔誄 俪儷 逦邐 骊驪 鹂鸝 栎櫟 疠癘 蛎蠣 琏璉 蔹蘞 殓殮 鲢鰱 魉魎 靓靚 缭繚 鹩鷯 粼粼 蔺藺
棂欞 绫綾 浏瀏 镏鎦 骝騮 绺綹 胧朧 珑瓏 茏蘢 砻礱 喽嘍 偻僂 蒌蔞 髅髏 嵝嶁 镂鏤 瘘瘻 噜嚕 辘轆 鹭鷺 渌淥 闾閭
榈櫚 鸾鸞 銮鑾 栾欒 脔臠 囵圇 啰囉 猡玀 荦犖 嬷嬤 鳗鰻 缦縵 硭硭 牦犛 浼浼 扪捫 焖燜 懑懣 谧謐 缈緲 珉珉 缗緡
蓦驀 殁歿 铙鐃 呐吶 昵暱 鲇鯰 袅裊 蹑躡 嗫囁 侬儂 哝噥 驽駑 傩儺 讴謳 瓯甌 蹒蹣 霈霈 骈駢 缥縹 嫔嬪 钋釙 绮綺
骐騏 碛磧 骞騫 钤鈐 锵鏘 跄蹌 嫱嬙 樯檣 谯譙 惬愜 箧篋 锲鍥 衾衾 罄罄 茕煢 虬虯 觑覷 阒闃 诠詮 阕闋 娆嬈 荛蕘
蕤蕤 飒颯 啬嗇 铯銫 钐釤 跚跚 劭劭 猞猞 谥謚 莳蒔 厮廝 驷駟 淞淞 飕颼 馊餿 唢嗩 饕饕 绾綰 雯雯 倭倭 妩嫵 晞晞
馨馨 栩栩 萱萱 嫣嫣 旖旖 漪漪 毓毓 媛媛 玥玥 睿睿 赵趙 帏幃 讶訝 胆膽 啭囀 罗囉 笼籠 叙敘 后後 愿願 谁誰 纤縴
系係繫 历曆 冬鼕 范範 丑醜 出齣 舍捨 沈瀋 适適 胡鬍 回迴 奸姦 姜薑 借藉 克剋 困睏 了瞭 霉黴 蔑衊 辟闢 千韆
曲麴 涂塗 向嚮 郁鬱 征徵 致緻 周週 朱硃 采採 彩綵 恒恆 卷捲 线綫 粽糉 吃喫 他她牠 你妳 叹歎 污汙 闲閑 秘祕
巨鉅 烟菸 唇脣 痹痺 绣繡 泄洩 雕鵰 布佈 托託 才纔 表錶 证証 着著 群羣 峰峯 床牀 够夠 晒曬 凄悽 跺跥 喂餵 呆獃
`;

// Context readings for polyphonic characters: word=reading per character ("*" = keep the default reading).
const PHRASES = `
长大=zhang,* 成长=*,zhang 生长=*,zhang 增长=*,zhang 校长=*,zhang 家长=*,zhang 长辈=zhang,* 兄长=*,zhang
部长=*,zhang 市长=*,zhang 队长=*,zhang 船长=*,zhang 首长=*,zhang 班长=*,zhang 长老=zhang,* 长相=zhang,*
长得=zhang,* 长出=zhang,* 疯长=*,zhang 滋长=*,zhang 助长=*,zhang 长成=zhang,* 年长=*,zhang 学长=*,zhang
师长=*,zhang 酋长=*,zhang 尊长=*,zhang 长官=zhang,* 长子=zhang,* 长女=zhang,* 族长=*,zhang 院长=*,zhang
社长=*,zhang 组长=*,zhang 省长=*,zhang 县长=*,zhang 村长=*,zhang 局长=*,zhang 厂长=*,zhang 董事长=*,*,zhang
银行=*,hang 行业=hang,* 一行=*,hang 两行=*,hang 几行=*,hang 行行=hang,hang 行列=hang,* 排行=*,hang
内行=*,hang 外行=*,hang 行情=hang,* 字行=*,hang 行间=hang,* 同行=*,hang 改行=*,hang 本行=*,hang 行家=hang,*
道行=*,heng 行当=hang,* 行距=hang,* 数行=*,hang 千行=*,hang 万行=*,hang
重新=chong,* 重复=chong,* 重来=chong,* 重逢=chong,* 重叠=chong,* 重温=chong,* 重演=chong,* 重生=chong,*
重回=chong,* 重返=chong,* 重现=chong,* 重聚=chong,* 重建=chong,* 重重=chong,chong 双重=*,chong 重阳=chong,*
九重=*,chong 重燃=chong,* 重拾=chong,* 重启=chong,* 重写=chong,* 重播=chong,* 重申=chong,* 重游=chong,*
重修=chong,* 重组=chong,* 重整=chong,* 重唱=chong,* 万重=*,chong 千重=*,chong 几重=*,chong 重围=chong,*
重峦=chong,* 重山=chong,* 重见=chong,* 重归=chong,* 重提=chong,* 重做=chong,* 重新=chong,* 重孙=chong,*
了解=liao,* 了却=liao,* 了结=liao,* 了然=liao,* 不了=*,liao 了了=liao,liao 明了=*,liao 末了=*,liao
了断=liao,* 了无=liao,* 了得=liao,* 了不起=liao,*,* 了不得=liao,*,* 了如指掌=liao,*,*,* 了若指掌=liao,*,*,*
着急=zhao,* 睡着=*,zhao 着火=zhao,* 着迷=zhao,* 着凉=zhao,* 着魔=zhao,* 不着=*,zhao 着落=zhuo,* 着陆=zhuo,*
着想=zhuo,* 着手=zhuo,* 着重=zhuo,* 执着=*,zhuo 沉着=*,zhuo 衣着=*,zhuo 着眼=zhuo,* 着装=zhuo,* 着实=zhuo,*
着墨=zhuo,* 着力=zhuo,* 着笔=zhuo,* 附着=*,zhuo 着色=zhuo,* 穿着打扮=*,zhuo,*,* 着数=zhao,*
著名=zhu,* 著作=zhu,* 显著=*,zhu 名著=*,zhu 著称=zhu,* 土著=*,zhu 卓著=*,zhu 著述=zhu,* 编著=*,zhu
原著=*,zhu 专著=*,zhu 巨著=*,zhu 论著=*,zhu 遗著=*,zhu 新著=*,zhu 著书=zhu,* 昭著=*,zhu
还给=huan,* 归还=*,huan 还钱=huan,* 偿还=*,huan 还原=huan,* 还乡=huan,* 还债=huan,* 生还=*,huan
还魂=huan,* 奉还=*,huan 退还=*,huan 还击=huan,* 还手=huan,* 还清=huan,* 还礼=huan,* 返还=*,huan
送还=*,huan 交还=*,huan 还愿=huan,* 还俗=huan,* 还嘴=huan,* 价还=*,huan 还我=huan,*
曾孙=zeng,* 曾祖=zeng,* 曾国藩=zeng,*,*
子弹=*,dan 炸弹=*,dan 弹药=dan,* 导弹=*,dan 飞弹=*,dan 弹弓=dan,* 枪弹=*,dan 炮弹=*,dan 弹丸=dan,*
弹头=dan,* 弹夹=dan,* 弹壳=dan,* 中弹=*,dan 弹孔=dan,* 弹道=dan,* 弹片=dan,* 弹雨=dan,* 流弹=*,dan
都市=du,* 首都=*,du 都城=du,* 古都=*,du 京都=*,du 成都=*,du 帝都=*,du 魔都=*,du 国都=*,du 建都=*,du
迁都=*,du 定都=*,du 都督=du,* 大都市=*,du,*
睡觉=*,jiao 午觉=*,jiao 一觉=*,jiao 觉觉=jiao,jiao
音乐=*,yue 乐器=yue,* 乐曲=yue,* 乐队=yue,* 乐章=yue,* 乐团=yue,* 声乐=*,yue 器乐=*,yue 乐谱=yue,*
乐府=yue,* 礼乐=*,yue 弦乐=*,yue 管乐=*,yue 奏乐=*,yue 乐坛=yue,* 乐手=yue,* 乐声=yue,* 滚乐=*,yue
士乐=*,yue 民乐=*,yue 配乐=*,yue 乐理=yue,* 乐音=yue,* 古乐=*,yue 雅乐=*,yue 舞乐=*,yue 乐师=yue,*
乐迷=yue,* 乐感=yue,* 乐评=yue,* 仙乐=*,yue 丝竹乐=*,*,yue
朝阳=zhao,* 朝霞=zhao,* 朝夕=zhao,* 今朝=*,zhao 朝气=zhao,* 朝朝=zhao,zhao 朝露=zhao,* 朝思=zhao,*
一朝=*,zhao 朝暮=zhao,* 朝晖=zhao,* 朝发=zhao,* 朝三暮四=zhao,*,*,*
传记=zhuan,* 自传=*,zhuan 列传=*,zhuan 外传=*,zhuan 正传=*,zhuan 前传=*,zhuan 经传=*,zhuan 评传=*,zhuan
浒传=*,zhuan
调皮=tiao,* 调整=tiao,* 调节=tiao,* 调和=tiao,* 调情=tiao,* 协调=*,tiao 空调=*,tiao 调戏=tiao,* 调料=tiao,*
调教=tiao,* 调侃=tiao,* 调剂=tiao,* 调理=tiao,* 调解=tiao,* 调养=tiao,* 调味=tiao,* 调笑=tiao,* 失调=*,tiao
调适=tiao,* 调控=tiao,* 调停=tiao,* 调唆=tiao,* 调制=tiao,* 调色=tiao,* 调试=tiao,* 调音=tiao,*
薄情=bo,* 单薄=*,bo 淡薄=*,bo 微薄=*,bo 稀薄=*,bo 薄弱=bo,* 刻薄=*,bo 浅薄=*,bo 轻薄=*,bo 厚薄=*,bo
薄雾=bo,* 薄暮=bo,* 薄命=bo,* 鄙薄=*,bo 菲薄=*,bo 薄荷=bo,he 薄幸=bo,* 绵薄=*,bo 薄酒=bo,* 日薄=*,bo
西藏=*,zang 宝藏=*,zang 藏族=zang,* 藏青=zang,* 藏文=zang,* 藏语=zang,* 藏戏=zang,* 藏獒=zang,* 藏羚=zang,*
出差=*,chai 差事=chai,* 差遣=chai,* 差使=chai,* 参差=cen,ci 公差=*,chai 钦差=*,chai 美差=*,chai
当差=*,chai 邮差=*,chai 信差=*,chai
人参=*,shen 海参=*,shen 党参=*,shen
投降=*,xiang 降服=xiang,* 降龙=xiang,* 归降=*,xiang 降伏=xiang,* 招降=*,xiang 劝降=*,xiang 受降=*,xiang
角色=jue,* 主角=*,jue 配角=*,jue 角逐=jue,* 丑角=*,jue 名角=*,jue 旦角=*,jue 角斗=jue,* 口角=*,jue
给予=ji,* 供给=*,ji 补给=*,ji 自给=*,ji 给养=ji,* 配给=*,ji
似的=shi,* 反省=*,xing 省悟=xing,* 自省=*,xing 内省=*,xing 省亲=xing,* 深省=*,xing 省察=xing,*
便宜=pian,* 露出=lou,* 露面=lou,* 露馅=lou,* 露脸=lou,* 露怯=lou,* 露头=lou,*
模样=mu,* 模板=mu,* 模具=mu,* 模子=mu,* 一模=*,mu
淹没=*,mo 沉没=*,mo 埋没=*,mo 出没=*,mo 没落=mo,* 隐没=*,mo 吞没=*,mo 覆没=*,mo 湮没=*,mo 没收=mo,*
泯没=*,mo 没顶=mo,* 没齿=mo,*
厌恶=*,wu 可恶=*,wu 憎恶=*,wu 好恶=hao,wu 嫌恶=*,wu 深恶=*,wu 交恶=*,wu
屏住=bing,* 屏息=bing,* 屏气=bing,* 屏除=bing,* 屏弃=bing,* 屏退=bing,*
倔强=*,jiang 强嘴=jiang,* 大夫=dai,* 脉脉=mo,mo 牛仔=*,zai 公仔=*,zai 工仔=*,zai 肥仔=*,zai 靓仔=*,zai
恐吓=*,he 恫吓=*,he 厦门=xia,* 呢喃=ni,* 哽咽=*,ye 呜咽=*,ye 殷红=yan,* 削弱=xue,* 剥削=bo,xue 削减=xue,*
柏林=bo,* 效率=*,lv 频率=*,lv 概率=*,lv 比率=*,lv 速率=*,lv 功率=*,lv 汇率=*,lv 利率=*,lv 税率=*,lv
胜率=*,lv 曝光=bao,* 盛饭=cheng,* 盛满=cheng,* 盛水=cheng,* 称心=chen,* 对称=*,chen 相称=*,chen 匀称=*,chen
称职=chen,* 会计=kuai,* 劲敌=jing,* 刚劲=*,jing 强劲=*,jing 苍劲=*,jing 劲松=jing,* 劲旅=jing,*
伎俩=*,liang 亲家=qing,* 什锦=shi,* 什物=shi,* 的确=di,* 目的=*,di 的士=di,* 暖和=*,huo 搀和=*,huo 掺和=*,huo
和面=huo,* 软和=*,huo 乾坤=qian,* 乾隆=qian,* 乾元=qian,* 萝卜=*,bo 剥夺=bo,* 剥落=bo,* 剥离=bo,*
仿佛=*,fu 湖泊=*,po 血泊=*,po 钥匙=*,shi 琢磨=zuo,* 吁吁=xu,xu 长吁=*,xu 大厦=*,sha 高楼大厦=*,*,*,sha 谁知=shei,* 一会儿=*,hui,* 会儿=hui,* 似乎=si,* 好似=*,si
`;

// Context rule: these characters before 地 make it the adverbial particle "de" (慢慢地, 静静地, 疯狂地 …).
const DE_BEFORE_DI = '慢静轻默悄深狠紧远淡偷渐傻痴呆暗柔快声停断力情意然由命狂暖真样么般心勇猛乖劲细缓直死狂悠痛热冷甜苦拼尽';

let charMap = null; // char -> pinyin
let t2s = null; // traditional -> simplified
let phraseIndex = null; // char -> [{ word, pos, reading }]
let baseList = null; // [char, pinyin][] from BASE (sorted dictionary order), used by the collator fallback

function addGroups(text, into, list) {
  for (const tok of text.split(/\s+/)) {
    if (!tok) continue;
    const i = tok.indexOf(':');
    if (i <= 0) continue;
    const syl = tok.slice(0, i);
    for (const ch of tok.slice(i + 1)) {
      if (!into.has(ch)) {
        into.set(ch, syl);
        if (list) list.push([ch, syl]);
      }
    }
  }
}

function build() {
  charMap = new Map();
  baseList = [];
  addGroups(BASE, charMap, baseList);
  addGroups(EXTRA, charMap, null);
  t2s = new Map();
  for (const tok of TRAD.split(/\s+/)) {
    if (!tok) continue;
    const chars = Array.from(tok);
    const simp = chars[0];
    const py = charMap.get(simp);
    for (let i = 1; i < chars.length; i++) {
      const tr = chars[i];
      if (tr === simp) continue;
      if (!t2s.has(tr)) t2s.set(tr, simp);
      if (py && !charMap.has(tr)) charMap.set(tr, py);
    }
  }
  phraseIndex = new Map();
  for (const tok of PHRASES.split(/\s+/)) {
    if (!tok) continue;
    const eq = tok.indexOf('=');
    if (eq <= 0) continue;
    const word = Array.from(tok.slice(0, eq));
    const readings = tok.slice(eq + 1).split(',');
    if (readings.length !== word.length) continue;
    readings.forEach((r, pos) => {
      if (r === '*' || !r) return;
      const ch = word[pos];
      if (!phraseIndex.has(ch)) phraseIndex.set(ch, []);
      phraseIndex.get(ch).push({ word, pos, reading: r });
    });
  }
  for (const list of phraseIndex.values()) list.sort((a, b) => b.word.length - a.word.length);
}

function ensure() {
  if (!charMap) build();
}

/** Default toneless pinyin of one character ('v' = ü), or undefined when the character is not in the table. */
export function pinyinOf(ch) {
  ensure();
  return charMap.get(ch);
}

/** Simplified form of a traditional character (the character itself when unknown or already simplified). */
export function toSimplified(ch) {
  ensure();
  return t2s.get(ch) || ch;
}

/** Is this character's reading context dependent (listed in the phrase table)? */
export function isPolyphonic(ch) {
  ensure();
  return phraseIndex.has(ch) || phraseIndex.has(t2s.get(ch)) || ch === '地';
}

function matchAt(chars, start, word) {
  if (start < 0 || start + word.length > chars.length) return false;
  for (let k = 0; k < word.length; k++) if (chars[start + k] !== word[k]) return false;
  return true;
}

/**
 * Context-dependent reading of chars[i] (an array of single characters, e.g. previous note + lyric + next
 * note), or undefined when no phrase rule applies. Traditional characters are matched in simplified form.
 */
export function phraseReading(chars, i) {
  ensure();
  const ch = chars[i];
  if (ch === undefined) return undefined;
  const simp = chars.map((c) => t2s.get(c) || c);
  for (const seq of simp === chars ? [chars] : [chars, simp]) {
    const list = phraseIndex.get(seq[i]);
    if (!list) continue;
    for (const { word, pos, reading } of list) if (matchAt(seq, i - pos, word)) return reading;
  }
  if ((ch === '地') && i > 0 && DE_BEFORE_DI.includes(simp[i - 1])) return 'de';
  return undefined;
}

/** Number of characters with a known reading (simplified + traditional). */
export function dictSize() {
  ensure();
  return charMap.size;
}

/** [char, pinyin] pairs of the core (GB2312 level 1, pinyin ordered) table — for collation-based fallbacks. */
export function coreEntries() {
  ensure();
  return baseList;
}

/** Iterate every [char, pinyin] entry. */
export function* entries() {
  ensure();
  yield* charMap.entries();
}
