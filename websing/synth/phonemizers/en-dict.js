// (1.1.10) websing: copied from Cantora src/synth/phonemizers/en-dict.js
// English pronunciation dictionary for the Cantora English phonemizer (General American, CMUdict-style).
//
// Format: entries separated by commas or new lines, each "word ph ph ph". Phones are lower-case ARPAbet
// without stress digits: aa ae ah ax ao aw ay eh er ey ih iy ow oy uh uw b ch d dh f g hh jh k l m n ng p r s
// sh t th v w y z zh. "ax" marks the reduced schwa (CMUdict AH0) and "ah" the stressed strut vowel
// (AH1/AH2); "er" covers both ER0 and ER1. Digits are tolerated (AH0 -> ax) if an entry carries them.
// Regular inflections (-s, -ed, -ing, -er, -ly, ...) are derived from these stems by en.js, so the list
// focuses on base forms, irregular forms and words common in song lyrics. Parsed lazily on first use.
// The text is split into several template literals only to keep editing manageable.

const D = [];

D.push(`
a ax, a's ey z, aah aa, aaron eh r ax n, abandon ax b ae n d ax n, abandoned ax b ae n d ax n d, abbey ae b iy
abc ey b iy s iy, abide ax b ay d, ability ax b ih l ax t iy, able ey b ax l, aboard ax b ao r d, abode ax b ow d
abort ax b ao r t, abound ax b aw n d, about ax b aw t, above ax b ah v, abraham ey b r ax hh ae m, abroad ax b r ao d
abs ae b z, absence ae b s ax n s, absent ae b s ax n t, absolute ae b s ax l uw t, absolutely ae b s ax l uw t l iy
absorb ax b z ao r b, abstract ae b s t r ae k t, absurd ax b s er d, abundance ax b ah n d ax n s, abundant ax b ah n d ax n t
abuse ax b y uw s, abyss ax b ih s, academy ax k ae d ax m iy, accent ae k s eh n t, accept ae k s eh p t
acceptance ae k s eh p t ax n s, access ae k s eh s, accident ae k s ax d ax n t, accidentally ae k s ax d eh n t ax l iy
accompany ax k ah m p ax n iy, accomplish ax k aa m p l ih sh, according ax k ao r d ih ng, account ax k aw n t
accuse ax k y uw z, ace ey s, ache ey k, aching ey k ih ng, achieve ax ch iy v, acid ae s ax d, acoustic ax k uw s t ih k
acquire ax k w ay er, acre ey k er, across ax k r ao s, act ae k t, action ae k sh ax n, active ae k t ih v
actor ae k t er, actress ae k t r ax s, actual ae k ch uw ax l, actually ae k ch uw ax l iy, adam ae d ax m
adapt ax d ae p t, add ae d, addict ae d ih k t, addicted ax d ih k t ih d, addiction ax d ih k sh ax n
addition ax d ih sh ax n, address ae d r eh s, adios aa d iy ow s, adjust ax jh ah s t, admiration ae d m er ey sh ax n
admire ae d m ay er, admit ax d m ih t, adolescence ae d ax l eh s ax n s, adore ax d ao r, adorable ax d ao r ax b ax l
adrenaline ax d r eh n ax l ax n, adrift ax d r ih f t, adult ax d ah l t, advance ax d v ae n s, advantage ae d v ae n t ih jh
adventure ae d v eh n ch er, advice ae d v ay s, advise ae d v ay z, affair ax f eh r, affect ax f eh k t
affection ax f eh k sh ax n, affirm ax f er m, afford ax f ao r d, afire ax f ay er, afloat ax f l ow t
afraid ax f r ey d, africa ae f r ih k ax, after ae f t er, afterglow ae f t er g l ow, afterlife ae f t er l ay f
aftermath ae f t er m ae th, afternoon ae f t er n uw n, afterward ae f t er w er d, afterwards ae f t er w er d z
again ax g eh n, against ax g eh n s t, age ey jh, agent ey jh ax n t, ages ey jh ih z, aggressive ax g r eh s ih v
agile ae jh ax l, aglow ax g l ow, ago ax g ow, agony ae g ax n iy, agree ax g r iy, agreement ax g r iy m ax n t
ah aa, aha aa hh aa, ahead ax hh eh d, ahh aa, ai ay, aid ey d, aim ey m, aimless ey m l ax s, ain't ey n t
air eh r, airplane eh r p l ey n, airport eh r p ao r t, airwaves eh r w ey v z, aisle ay l, aka ey k ey ey
alabama ae l ax b ae m ax, aladdin ax l ae d ih n, alarm ax l aa r m, alas ax l ae s, alaska ax l ae s k ax
album ae l b ax m, alcohol ae l k ax hh ao l, alert ax l er t, alex ae l ax k s, alibi ae l ax b ay, alice ae l ax s
alien ey l iy ax n, alight ax l ay t, alike ax l ay k, alive ax l ay v, all ao l, alley ae l iy, alleyway ae l iy w ey
alleluia ae l ax l uw y ax, alliance ax l ay ax n s, allow ax l aw, allowed ax l aw d, allure ax l uh r, ally ae l ay
almighty ao l m ay t iy, almost ao l m ow s t, aloha ax l ow hh aa, alone ax l ow n, along ax l ao ng
alongside ax l ao ng s ay d, aloof ax l uw f, aloud ax l aw d, alpha ae l f ax, alphabet ae l f ax b eh t
alps ae l p s, already ao l r eh d iy, alright ao l r ay t, also ao l s ow, altar ao l t er, alter ao l t er
although ao l dh ow, altitude ae l t ax t uw d, altogether ao l t ax g eh dh er, always ao l w ey z, am ae m
amateur ae m ax t er, amaze ax m ey z, amazed ax m ey z d, amazing ax m ey z ih ng, amazingly ax m ey z ih ng l iy
amazon ae m ax z aa n, amber ae m b er, ambient ae m b iy ax n t, ambition ae m b ih sh ax n, ambulance ae m b y ax l ax n s
ambush ae m b uh sh, amen aa m eh n, amends ax m eh n d z, america ax m eh r ax k ax, american ax m eh r ax k ax n
amid ax m ih d, amigo ax m iy g ow, ammunition ae m y ax n ih sh ax n, amnesia ae m n iy zh ax, among ax m ah ng
amongst ax m ah ng s t, amount ax m aw n t, amour ax m uh r, amp ae m p, amplifier ae m p l ax f ay er
amuse ax m y uw z, amy ey m iy, an ae n, analog ae n ax l ao g, analysis ax n ae l ax s ax s, anchor ae ng k er
ancient ey n sh ax n t, and ae n d, andrew ae n d r uw, android ae n d r oy d, anew ax n uw, angel ey n jh ax l
angela ae n jh ax l ax, angelic ae n jh eh l ih k, anger ae ng g er, angle ae ng g ax l, angry ae ng g r iy
anguish ae ng g w ih sh, animal ae n ax m ax l, anime ae n ax m ey, ankle ae ng k ax l, ann ae n, anna ae n ax
anniversary ae n ax v er s er iy, announce ax n aw n s, annoy ax n oy, annual ae n y uw ax l, anointed ax n oy n t ih d
anonymous ax n aa n ax m ax s, another ax n ah dh er, answer ae n s er, ant ae n t, antarctica ae n t aa r k t ih k ax
antenna ae n t eh n ax, anthem ae n th ax m, anticipate ae n t ih s ax p ey t, antique ae n t iy k, anxiety ae ng z ay ax t iy
anxious ae ng k sh ax s, any eh n iy, anybody eh n iy b aa d iy, anyhow eh n iy hh aw, anymore eh n iy m ao r
anyone eh n iy w ah n, anything eh n iy th ih ng, anytime eh n iy t ay m, anyway eh n iy w ey, anyways eh n iy w ey z
anywhere eh n iy w eh r, apart ax p aa r t, apartment ax p aa r t m ax n t, apathy ae p ax th iy, ape ey p
apex ey p eh k s, apocalypse ax p aa k ax l ih p s, apollo ax p aa l ow, apologize ax p aa l ax jh ay z
apology ax p aa l ax jh iy, apostle ax p aa s ax l, app ae p, apparently ax p eh r ax n t l iy, appeal ax p iy l
appear ax p ih r, appearance ax p ih r ax n s, appetite ae p ax t ay t, applaud ax p l ao d, applause ax p l ao z
apple ae p ax l, apply ax p l ay, appointment ax p oy n t m ax n t, appreciate ax p r iy sh iy ey t, approach ax p r ow ch
april ey p r ax l, apron ey p r ax n, aqua aa k w ax, arcade aa r k ey d, arch aa r ch, archer aa r ch er
architect aa r k ax t eh k t, arctic aa r k t ih k, are aa r, area eh r iy ax, arena er iy n ax, aren't aa r ax n t
argue aa r g y uw, argument aa r g y ax m ax n t, aria aa r iy ax, arise ax r ay z, arizona eh r ax z ow n ax
ark aa r k, arkansas aa r k ax n s ao, arm aa r m, armageddon aa r m ax g eh d ax n, armchair aa r m ch eh r
armor aa r m er, arms aa r m z, army aa r m iy, aroma er ow m ax, arose er ow z, around ax r aw n d
arrange ax r ey n jh, arrest ax r eh s t, arrival ax r ay v ax l, arrive ax r ay v, arrogant eh r ax g ax n t
arrow ae r ow, arsenal aa r s ax n ax l, art aa r t, artery aa r t er iy, arthur aa r th er, article aa r t ih k ax l
artificial aa r t ax f ih sh ax l, artist aa r t ax s t, as ae z, ascend ax s eh n d, ash ae sh, ashamed ax sh ey m d
ashes ae sh ax z, ashore ax sh ao r, ashtray ae sh t r ey, asia ey zh ax, aside ax s ay d, ask ae s k
asleep ax s l iy p, aspect ae s p eh k t, aspire ax s p ay er, aspirin ae s p er ax n, assassin ax s ae s ax n
assault ax s ao l t, assembly ax s eh m b l iy, asset ae s eh t, assist ax s ih s t, assume ax s uw m
astonish ax s t aa n ih sh, astray ax s t r ey, astronaut ae s t r ax n ao t, asylum ax s ay l ax m, at ae t
ate ey t, athlete ae th l iy t, atlantic ax t l ae n t ih k, atlas ae t l ax s, atmosphere ae t m ax s f ih r
atom ae t ax m, attach ax t ae ch, attack ax t ae k, attempt ax t eh m p t, attend ax t eh n d
attention ax t eh n sh ax n, attic ae t ih k, attire ax t ay er, attitude ae t ax t uw d, attract ax t r ae k t
attraction ax t r ae k sh ax n, auburn ao b er n, auction aa k sh ax n, audience aa d iy ax n s, audio aa d iy ow
august aa g ax s t, aunt ae n t, aura ao r ax, aurora er ao r ax, austin ao s t ax n, authentic ax th eh n t ih k
author ao th er, authority ax th ao r ax t iy, auto ao t ow, autograph ao t ax g r ae f, autopilot ao t ow p ay l ax t
autumn ao t ax m, available ax v ey l ax b ax l, avalanche ae v ax l ae n ch, avenge ax v eh n jh, avenger ax v eh n jh er
avenue ae v ax n uw, average ae v er ih jh, aviator ey v iy ey t er, avoid ax v oy d, await ax w ey t
awake ax w ey k, awaken ax w ey k ax n, awakening ax w ey k ax n ih ng, award ax w ao r d, aware ax w eh r
away ax w ey, awe ao, awesome ao s ax m, awful aa f ax l, awhile ax w ay l, awkward ao k w er d, awoke ax w ow k
axe ae k s, axis ae k s ax s, aye ay, ayy ey
`);
D.push(`
babe b ey b, babel b ey b ax l, baby b ey b iy, babies b ey b iy z, babylon b ae b ax l aa n, bach b aa k
bachelor b ae ch ax l er, back b ae k, backbone b ae k b ow n, background b ae k g r aw n d, backpack b ae k p ae k
backseat b ae k s iy t, backstage b ae k s t ey jh, backup b ae k ah p, backward b ae k w er d, backwards b ae k w er d z
backyard b ae k y aa r d, bacon b ey k ax n, bad b ae d, badge b ae jh, badly b ae d l iy, bag b ae g
baggage b ae g ih jh, bail b ey l, bait b ey t, bake b ey k, baker b ey k er, balance b ae l ax n s
balcony b ae l k ax n iy, bald b ao l d, ball b ao l, ballad b ae l ax d, ballerina b ae l er iy n ax, ballet b ae l ey
balloon b ax l uw n, ballroom b ao l r uw m, bam b ae m, bamboo b ae m b uw, banana b ax n ae n ax, band b ae n d
bandage b ae n d ih jh, bandit b ae n d ih t, bang b ae ng, banjo b ae n jh ow, bank b ae ng k, banner b ae n er
baptize b ae p t ay z, bar b aa r, barbie b aa r b iy, bare b eh r, barefoot b eh r f uh t, barely b eh r l iy
bargain b aa r g ax n, bark b aa r k, barn b aa r n, barrel b ae r ax l, barrier b ae r iy er, base b ey s
baseball b ey s b ao l, basement b ey s m ax n t, bash b ae sh, basic b ey s ih k, basically b ey s ih k l iy
basket b ae s k ax t, basketball b ae s k ax t b ao l, bass b ey s, bat b ae t, batch b ae ch, bath b ae th
bathe b ey dh, bathroom b ae th r uw m, batman b ae t m ae n, battery b ae t er iy, battle b ae t ax l
battlefield b ae t ax l f iy l d, bay b ey, bazooka b ax z uw k ax, be b iy, beach b iy ch, beacon b iy k ax n
bead b iy d, beam b iy m, bean b iy n, bear b eh r, beard b ih r d, beast b iy s t, beat b iy t, beaten b iy t ax n
beating b iy t ih ng, beats b iy t s, beau b ow, beautiful b y uw t ax f ax l, beautifully b y uw t ax f l iy
beauty b y uw t iy, became b ih k ey m, because b ih k ah z, 'cause k ah z, cause k aa z, become b ih k ah m
becoming b ih k ah m ih ng, bed b eh d, bedroom b eh d r uw m, bedside b eh d s ay d, bedtime b eh d t ay m
bee b iy, beef b iy f, been b ih n, beep b iy p, beer b ih r, beethoven b ey t ow v ax n, beetle b iy t ax l
before b ih f ao r, beg b eh g, began b ih g ae n, beggar b eh g er, begin b ih g ih n, beginner b ih g ih n er
beginning b ih g ih n ih ng, begins b ih g ih n z, begun b ih g ah n, behalf b ih hh ae f, behave b ih hh ey v
behavior b ih hh ey v y er, behind b ih hh ay n d, behold b ih hh ow l d, being b iy ih ng, beings b iy ih ng z
belief b ih l iy f, believe b ih l iy v, believer b ih l iy v er, bell b eh l, belly b eh l iy, belong b ih l ao ng
belonging b ih l ao ng ih ng, beloved b ih l ah v ih d, below b ih l ow, belt b eh l t, ben b eh n, bench b eh n ch
bend b eh n d, beneath b ih n iy th, benefit b eh n ax f ih t, bent b eh n t, berlin b er l ih n, berry b eh r iy
beside b ih s ay d, besides b ih s ay d z, best b eh s t, bestie b eh s t iy, bet b eh t, betray b ih t r ey
betrayal b ih t r ey ax l, better b eh t er, betty b eh t iy, between b ih t w iy n, beware b ih w eh r
bewildered b ih w ih l d er d, beyond b ih y aa n d, bible b ay b ax l, bicycle b ay s ih k ax l, bid b ih d
big b ih g, bigger b ih g er, biggest b ih g ax s t, bike b ay k, bikini b ax k iy n iy, bill b ih l, billboard b ih l b ao r d
billion b ih l y ax n, billy b ih l iy, bin b ih n, bind b ay n d, bingo b ih ng g ow, biology b ay aa l ax jh iy
bird b er d, birdie b er d iy, birth b er th, birthday b er th d ey, biscuit b ih s k ax t, bit b ih t, bitch b ih ch
bite b ay t, bitten b ih t ax n, bitter b ih t er, bittersweet b ih t er s w iy t, bizarre b ax z aa r, black b l ae k
blackbird b l ae k b er d, blackout b l ae k aw t, blade b l ey d, blame b l ey m, blank b l ae ng k
blanket b l ae ng k ax t, blast b l ae s t, blaze b l ey z, bleach b l iy ch, bleed b l iy d, bleeding b l iy d ih ng
blend b l eh n d, bless b l eh s, blessed b l eh s t, blessing b l eh s ih ng, blew b l uw, blind b l ay n d
blindfold b l ay n d f ow l d, blindly b l ay n d l iy, blink b l ih ng k, bliss b l ih s, blissful b l ih s f ax l
block b l aa k, blonde b l aa n d, blond b l aa n d, blood b l ah d, bloodline b l ah d l ay n, bloody b l ah d iy
bloom b l uw m, blossom b l aa s ax m, blow b l ow, blowing b l ow ih ng, blown b l ow n, blue b l uw
blueberry b l uw b eh r iy, blues b l uw z, blueprint b l uw p r ih n t, bluff b l ah f, blur b l er, blurry b l er iy
blush b l ah sh, board b ao r d, boast b ow s t, boat b ow t, bob b aa b, bobby b aa b iy, body b aa d iy
bodies b aa d iy z, bodyguard b aa d iy g aa r d, boil b oy l, bold b ow l d, bolt b ow l t, bomb b aa m
bombshell b aa m sh eh l, bon b aa n, bond b aa n d, bone b ow n, bones b ow n z, bonfire b aa n f ay er
bonnie b aa n iy, bonus b ow n ax s, boo b uw, boogie b uh g iy, book b uh k, bookshelf b uh k sh eh l f
boom b uw m, boomerang b uw m er ae ng, boost b uw s t, boot b uw t, booth b uw th, booty b uw t iy
booze b uw z, bop b aa p, border b ao r d er, bore b ao r, bored b ao r d, boredom b ao r d ax m
boring b ao r ih ng, born b ao r n, borne b ao r n, borrow b aa r ow, borrowed b aa r ow d, boss b ao s
boston b ao s t ax n, both b ow th, bother b aa dh er, bottle b aa t ax l, bottom b aa t ax m, bought b ao t
boulevard b uh l ax v aa r d, bounce b aw n s, bound b aw n d, boundary b aw n d er iy, boundaries b aw n d er iy z
bounty b aw n t iy, bouquet b uw k ey, bourbon b er b ax n, bow b aw, bowl b ow l, box b aa k s, boxer b aa k s er
boy b oy, boyfriend b oy f r eh n d, boys b oy z, bra b r aa, brace b r ey s, bracelet b r ey s l ax t
brag b r ae g, braid b r ey d, brain b r ey n, brains b r ey n z, brake b r ey k, branch b r ae n ch
brand b r ae n d, brandy b r ae n d iy, brass b r ae s, brave b r ey v, bravely b r ey v l iy, bravery b r ey v er iy
bravo b r aa v ow, brazil b r ax z ih l, bread b r eh d, break b r ey k, breakdown b r ey k d aw n
breakfast b r eh k f ax s t, breaking b r ey k ih ng, breakthrough b r ey k th r uw, breakup b r ey k ah p
breast b r eh s t, breath b r eh th, breathe b r iy dh, breathing b r iy dh ih ng, breathless b r eh th l ax s
breathtaking b r eh th t ey k ih ng, bred b r eh d, breed b r iy d, breeze b r iy z, brew b r uw, brian b r ay ax n
bribe b r ay b, brick b r ih k, bride b r ay d, bridge b r ih jh, brief b r iy f, briefly b r iy f l iy
bright b r ay t, brighter b r ay t er, brightest b r ay t ax s t, brightly b r ay t l iy, brilliant b r ih l y ax n t
brim b r ih m, bring b r ih ng, bringing b r ih ng ih ng, brink b r ih ng k, britain b r ih t ax n, british b r ih t ih sh
broad b r ao d, broadcast b r ao d k ae s t, broadway b r ao d w ey, broke b r ow k, broken b r ow k ax n
brokenhearted b r ow k ax n hh aa r t ih d, bronze b r aa n z, brook b r uh k, brooklyn b r uh k l ax n, broom b r uw m
bro b r ow, brother b r ah dh er, brotherhood b r ah dh er hh uh d, brothers b r ah dh er z, brought b r ao t
brow b r aw, brown b r aw n, bruise b r uw z, brush b r ah sh, brutal b r uw t ax l, bubble b ah b ax l
bubblegum b ah b ax l g ah m, buck b ah k, bucket b ah k ax t, buckle b ah k ax l, bud b ah d, buddy b ah d iy
budget b ah jh ih t, buffalo b ah f ax l ow, bug b ah g, build b ih l d, building b ih l d ih ng, built b ih l t
bulb b ah l b, bull b uh l, bullet b uh l ax t, bulletproof b uh l ax t p r uw f, bully b uh l iy, bum b ah m
bump b ah m p, bun b ah n, bunch b ah n ch, bundle b ah n d ax l, bunny b ah n iy, burden b er d ax n
burger b er g er, burial b eh r iy ax l, buried b eh r iy d, burn b er n, burning b er n ih ng, burnt b er n t
burst b er s t, bury b eh r iy, bus b ah s, bush b uh sh, business b ih z n ax s, bust b ah s t, busy b ih z iy
but b ah t, butcher b uh ch er, butter b ah t er, butterflies b ah t er f l ay z, butterfly b ah t er f l ay
button b ah t ax n, buy b ay, buzz b ah z, by b ay, bye b ay, bygone b ay g ao n, bypass b ay p ae s
`);
D.push(`
cab k ae b, cabaret k ae b er ey, cabin k ae b ax n, cabinet k ae b ax n ax t, cable k ey b ax l, cactus k ae k t ax s
cadillac k ae d ax l ae k, cafe k ax f ey, cafeteria k ae f ax t ih r iy ax, cage k ey jh, cake k ey k
calendar k ae l ax n d er, california k ae l ax f ao r n y ax, call k ao l, called k ao l d, calling k ao l ih ng
calm k aa m, calmly k aa m l iy, came k ey m, camera k ae m er ax, camp k ae m p, campaign k ae m p ey n
campfire k ae m p f ay er, campus k ae m p ax s, can k ae n, can't k ae n t, canada k ae n ax d ax, canal k ax n ae l
canary k ax n eh r iy, cancel k ae n s ax l, cancer k ae n s er, candle k ae n d ax l, candlelight k ae n d ax l l ay t
candy k ae n d iy, cane k ey n, cannon k ae n ax n, cannot k ae n aa t, canoe k ax n uw, canvas k ae n v ax s
canyon k ae n y ax n, cap k ae p, capable k ey p ax b ax l, capacity k ax p ae s ax t iy, cape k ey p, capital k ae p ax t ax l
captain k ae p t ax n, captive k ae p t ih v, capture k ae p ch er, car k aa r, caramel k aa r m ax l, caravan k eh r ax v ae n
card k aa r d, cardboard k aa r d b ao r d, care k eh r, career k er ih r, carefree k eh r f r iy, careful k eh r f ax l
carefully k eh r f ax l iy, careless k eh r l ax s, caress k er eh s, cargo k aa r g ow, carnival k aa r n ax v ax l
carol k ae r ax l, carolina k eh r ax l ay n ax, carousel k eh r ax s eh l, carpet k aa r p ax t, carriage k ae r ih jh
carried k ae r iy d, carrot k ae r ax t, carry k ae r iy, cart k aa r t, cartoon k aa r t uw n, carve k aa r v
case k ey s, cash k ae sh, casino k ax s iy n ow, cast k ae s t, castle k ae s ax l, casual k ae zh ax w ax l
cat k ae t, catch k ae ch, catching k ae ch ih ng, category k ae t ax g ao r iy, caterpillar k ae t er p ih l er
cathedral k ax th iy d r ax l, catholic k ae th l ih k, caught k aa t, cave k ey v, ceiling s iy l ih ng
celebrate s eh l ax b r ey t, celebration s eh l ax b r ey sh ax n, celebrity s ax l eh b r ax t iy, cell s eh l
cellar s eh l er, cello ch eh l ow, cement s ax m eh n t, cemetery s eh m ax t eh r iy, cent s eh n t
center s eh n t er, central s eh n t r ax l, century s eh n ch er iy, cereal s ih r iy ax l, ceremony s eh r ax m ow n iy
certain s er t ax n, certainly s er t ax n l iy, chain ch ey n, chains ch ey n z, chair ch eh r
chalk ch ao k, challenge ch ae l ax n jh, champagne sh ae m p ey n, champion ch ae m p iy ax n, chance ch ae n s
change ch ey n jh, changes ch ey n jh ih z, changing ch ey n jh ih ng, channel ch ae n ax l, chant ch ae n t
chaos k ey aa s, chapel ch ae p ax l, chapter ch ae p t er, character k eh r ih k t er, charge ch aa r jh
charity ch eh r ax t iy, charlie ch aa r l iy, charm ch aa r m, charming ch aa r m ih ng, chart ch aa r t
chase ch ey s, chasing ch ey s ih ng, chat ch ae t, cheap ch iy p, cheat ch iy t, cheater ch iy t er, check ch eh k
cheek ch iy k, cheeks ch iy k s, cheer ch ih r, cheerful ch ih r f ax l, cheers ch ih r z, cheese ch iy z
chef sh eh f, chemical k eh m ih k ax l, chemistry k eh m ax s t r iy, cherish ch eh r ih sh, cherry ch eh r iy
chess ch eh s, chest ch eh s t, chew ch uw, chic sh iy k, chicago sh ax k aa g ow, chick ch ih k, chicken ch ih k ax n
chief ch iy f, child ch ay l d, childhood ch ay l d hh uh d, childish ch ay l d ih sh, children ch ih l d r ax n
chill ch ih l, chills ch ih l z, chilly ch ih l iy, chime ch ay m, chimney ch ih m n iy, chin ch ih n, china ch ay n ax
chip ch ih p, chocolate ch ao k l ax t, choice ch oy s, choir k w ay er, choke ch ow k, choose ch uw z
choosing ch uw z ih ng, chop ch aa p, chord k ao r d, chorus k ao r ax s, chose ch ow z, chosen ch ow z ax n
chris k r ih s, christ k r ay s t, christian k r ih s ch ax n, christmas k r ih s m ax s, chrome k r ow m
chronic k r aa n ih k, church ch er ch, cigarette s ih g er eh t, cinderella s ih n d er eh l ax, cinema s ih n ax m ax
circle s er k ax l, circus s er k ax s, citizen s ih t ax z ax n, city s ih t iy, cities s ih t iy z, civil s ih v ax l
claim k l ey m, clap k l ae p, clarity k l eh r ax t iy, clash k l ae sh, class k l ae s, classic k l ae s ih k
classical k l ae s ih k ax l, classroom k l ae s r uw m, claw k l ao, clay k l ey, clean k l iy n, clear k l ih r
clearly k l ih r l iy, clever k l eh v er, click k l ih k, cliff k l ih f, climate k l ay m ax t, climb k l ay m
climbing k l ay m ih ng, cling k l ih ng, clinic k l ih n ih k, clip k l ih p, cloak k l ow k, clock k l aa k
clockwork k l aa k w er k, close k l ow s, closed k l ow z d, closely k l ow s l iy, closer k l ow s er, closest k l ow s ax s t
closet k l aa z ax t, closing k l ow z ih ng, closure k l ow zh er, cloth k l ao th, clothes k l ow dh z, clothing k l ow dh ih ng
cloud k l aw d, clouds k l aw d z, cloudy k l aw d iy, clover k l ow v er, clown k l aw n, club k l ah b, clue k l uw
clueless k l uw l ax s, clumsy k l ah m z iy, clutch k l ah ch, coach k ow ch, coal k ow l, coast k ow s t
coat k ow t, cobra k ow b r ax, cocaine k ow k ey n, cocktail k aa k t ey l, coconut k ow k ax n ah t, code k ow d
coffee k aa f iy, coffin k ao f ax n, coin k oy n, coincidence k ow ih n s ax d ax n s, cold k ow l d, colder k ow l d er
collapse k ax l ae p s, collar k aa l er, collect k ax l eh k t, collection k ax l eh k sh ax n, college k aa l ih jh
collide k ax l ay d, collision k ax l ih zh ax n, colony k aa l ax n iy, color k ah l er, colorful k ah l er f ax l
colors k ah l er z, colour k ah l er, colours k ah l er z, column k aa l ax m, coma k ow m ax, comb k ow m
combat k aa m b ae t, combination k aa m b ax n ey sh ax n, combine k ax m b ay n, come k ah m, comedy k aa m ax d iy
comes k ah m z, comet k aa m ax t, comfort k ah m f er t, comfortable k ah m f er t ax b ax l, comic k aa m ih k
coming k ah m ih ng, command k ax m ae n d, comment k aa m eh n t, commercial k ax m er sh ax l, commit k ax m ih t
commitment k ax m ih t m ax n t, common k aa m ax n, communicate k ax m y uw n ax k ey t, community k ax m y uw n ax t iy
companion k ax m p ae n y ax n, company k ah m p ax n iy, compare k ax m p eh r, compass k ah m p ax s
compassion k ax m p ae sh ax n, compete k ax m p iy t, competition k aa m p ax t ih sh ax n, complain k ax m p l ey n
complete k ax m p l iy t, completely k ax m p l iy t l iy, complex k aa m p l eh k s, complicated k aa m p l ax k ey t ih d
compliment k aa m p l ax m ax n t, compose k ax m p ow z, computer k ax m p y uw t er, con k aa n, conceal k ax n s iy l
concept k aa n s eh p t, concern k ax n s er n, concert k aa n s er t, conclusion k ax n k l uw zh ax n
concrete k aa n k r iy t, condition k ax n d ih sh ax n, confess k ax n f eh s, confession k ax n f eh sh ax n
confetti k ax n f eh t iy, confidence k aa n f ax d ax n s, confident k aa n f ax d ax n t, confirm k ax n f er m
conflict k aa n f l ih k t, confuse k ax n f y uw z, confused k ax n f y uw z d, confusion k ax n f y uw zh ax n
congratulations k ax n g r ae ch ax l ey sh ax n z, connect k ax n eh k t, connected k ax n eh k t ih d
connection k ax n eh k sh ax n, conquer k aa ng k er, conscience k aa n sh ax n s, conscious k aa n sh ax s
consequence k aa n s ax k w ax n s, consider k ax n s ih d er, constant k aa n s t ax n t, constantly k aa n s t ax n t l iy
contact k aa n t ae k t, contain k ax n t ey n, content k aa n t eh n t, contest k aa n t eh s t, continue k ax n t ih n y uw
contract k aa n t r ae k t, contrary k aa n t r eh r iy, control k ax n t r ow l, conversation k aa n v er s ey sh ax n
convince k ax n v ih n s, cook k uh k, cookie k uh k iy, cool k uw l, cop k aa p, cope k ow p, copy k aa p iy
coral k ao r ax l, cord k ao r d, core k ao r, corn k ao r n, corner k ao r n er, corny k ao r n iy
corporate k ao r p er ax t, corpse k ao r p s, correct k er eh k t, corridor k ao r ax d er, corrupt k er ah p t
cosmic k aa z m ih k, cost k aa s t, costume k aa s t uw m, cottage k aa t ih jh, cotton k aa t ax n, couch k aw ch
cough k ao f, could k uh d, couldn't k uh d ax n t, could've k uh d ax v, count k aw n t, counter k aw n t er
countless k aw n t l ax s, country k ah n t r iy, countryside k ah n t r iy s ay d, county k aw n t iy, couple k ah p ax l
courage k er ih jh, course k ao r s, court k ao r t, cousin k ah z ax n, cover k ah v er, covered k ah v er d
cow k aw, coward k aw er d, cowboy k aw b oy, cozy k ow z iy, crack k r ae k, cracked k r ae k t, cradle k r ey d ax l
craft k r ae f t, crane k r ey n, crash k r ae sh, crashing k r ae sh ih ng, crave k r ey v, craving k r ey v ih ng
crawl k r ao l, crayon k r ey aa n, crazy k r ey z iy, crazier k r ey z iy er, cream k r iy m, create k r iy ey t
creation k r iy ey sh ax n, creative k r iy ey t ih v, creature k r iy ch er, credit k r eh d ax t, creed k r iy d
creek k r iy k, creep k r iy p, creepy k r iy p iy, crew k r uw, cried k r ay d, cries k r ay z, crime k r ay m
criminal k r ih m ax n ax l, crimson k r ih m z ax n, cripple k r ih p ax l, crisis k r ay s ax s, crisp k r ih s p
critic k r ih t ih k, crooked k r uh k ax d, crop k r aa p, cross k r ao s, crossroads k r ao s r ow d z, crow k r ow
crowd k r aw d, crowded k r aw d ih d, crown k r aw n, crucial k r uw sh ax l, crucify k r uw s ax f ay, cruel k r uw ax l
cruelty k r uw ax l t iy, cruise k r uw z, crumble k r ah m b ax l, crush k r ah sh, crust k r ah s t, crutch k r ah ch
cry k r ay, crying k r ay ih ng, crystal k r ih s t ax l, cub k ah b, cuddle k ah d ax l, cue k y uw, cuff k ah f
culture k ah l ch er, cup k ah p, cupboard k ah b er d, cupid k y uw p ax d, cure k y uh r, curfew k er f y uw
curiosity k y uh r iy aa s ax t iy, curious k y uh r iy ax s, curl k er l, current k er ax n t, curse k er s
curtain k er t ax n, curve k er v, cushion k uh sh ax n, custom k ah s t ax m, customer k ah s t ax m er, cut k ah t
cute k y uw t, cutie k y uw t iy, cutting k ah t ih ng, cycle s ay k ax l, cyclone s ay k l ow n, cynical s ih n ih k ax l
`);
D.push(`
da d aa, dad d ae d, daddy d ae d iy, daffodil d ae f ax d ih l, daily d ey l iy, dairy d eh r iy, daisy d ey z iy
dam d ae m, damage d ae m ax jh, damn d ae m, damned d ae m d, damp d ae m p, dan d ae n, dance d ae n s
dancer d ae n s er, dancing d ae n s ih ng, dandelion d ae n d ax l ay ax n, danger d ey n jh er, dangerous d ey n jh er ax s
daniel d ae n y ax l, dare d eh r, daring d eh r ih ng, dark d aa r k, darken d aa r k ax n, darker d aa r k er
darkest d aa r k ax s t, darkness d aa r k n ax s, darling d aa r l ih ng, dart d aa r t, dash d ae sh, data d ey t ax
date d ey t, daughter d ao t er, david d ey v ih d, dawn d ao n, day d ey, daybreak d ey b r ey k, daydream d ey d r iy m
daylight d ey l ay t, days d ey z, daytime d ey t ay m, daze d ey z, dazzle d ae z ax l, dead d eh d, deadline d eh d l ay n
deadly d eh d l iy, deaf d eh f, deal d iy l, dealer d iy l er, dear d ih r, dearest d ih r ax s t, death d eh th
debate d ax b ey t, debt d eh t, debut d ey b y uw, decade d eh k ey d, decay d ih k ey, deceive d ih s iy v
december d ih s eh m b er, decent d iy s ax n t, decide d ih s ay d, decision d ih s ih zh ax n, deck d eh k
declare d ih k l eh r, decline d ih k l ay n, decorate d eh k er ey t, dedicate d eh d ax k ey t, deed d iy d
deep d iy p, deeper d iy p er, deepest d iy p ax s t, deeply d iy p l iy, deer d ih r, defeat d ih f iy t
defend d ih f eh n d, defense d ih f eh n s, defiance d ih f ay ax n s, define d ih f ay n, definitely d eh f ax n ax t l iy
degree d ih g r iy, delay d ih l ey, delete d ih l iy t, delicate d eh l ax k ax t, delicious d ih l ih sh ax s
delight d ih l ay t, delirious d ih l ih r iy ax s, deliver d ih l ih v er, delivery d ih l ih v er iy, delusion d ih l uw zh ax n
demand d ih m ae n d, demon d iy m ax n, demons d iy m ax n z, den d eh n, denial d ih n ay ax l, denim d eh n ax m
deny d ih n ay, depart d ih p aa r t, department d ih p aa r t m ax n t, departure d ih p aa r ch er, depend d ih p eh n d
depression d ih p r eh sh ax n, depth d eh p th, depths d eh p th s, describe d ih s k r ay b, desert d eh z er t
deserve d ih z er v, design d ih z ay n, desire d ih z ay er, desires d ih z ay er z, desk d eh s k
desolate d eh s ax l ax t, despair d ih s p eh r, desperate d eh s p er ax t, desperately d eh s p er ax t l iy
despite d ih s p ay t, dessert d ih z er t, destination d eh s t ax n ey sh ax n, destiny d eh s t ax n iy
destroy d ih s t r oy, destroyed d ih s t r oy d, destruction d ih s t r ah k sh ax n, detail d ih t ey l, detective d ih t eh k t ih v
determined d ih t er m ax n d, detroit d ih t r oy t, devastate d eh v ax s t ey t, develop d ih v eh l ax p, devil d eh v ax l
devotion d ih v ow sh ax n, devour d ih v aw er, dew d uw, diamond d ay m ax n d, diamonds d ay m ax n d z, diary d ay er iy
dice d ay s, dick d ih k, did d ih d, didn't d ih d ax n t, die d ay, died d ay d, dies d ay z, diet d ay ax t
difference d ih f er ax n s, different d ih f er ax n t, difficult d ih f ax k ax l t, dig d ih g, digital d ih jh ax t ax l
dignity d ih g n ax t iy, dim d ih m, dime d ay m, dimension d ih m eh n sh ax n, dine d ay n, diner d ay n er
dinner d ih n er, dinosaur d ay n ax s ao r, dip d ih p, direct d er eh k t, direction d er eh k sh ax n, directly d er eh k t l iy
dirt d er t, dirty d er t iy, disappear d ih s ax p ih r, disappoint d ih s ax p oy n t, disaster d ih z ae s t er
disco d ih s k ow, discover d ih s k ah v er, discovery d ih s k ah v er iy, disease d ih z iy z, disguise d ih s g ay z
dish d ih sh, dishes d ih sh ax z, disney d ih z n iy, distance d ih s t ax n s, distant d ih s t ax n t, distract d ih s t r ae k t
distraction d ih s t r ae k sh ax n, district d ih s t r ih k t, disturb d ih s t er b, dive d ay v, diva d iy v ax
divide d ih v ay d, divine d ih v ay n, division d ih v ih zh ax n, divorce d ih v ao r s, dizzy d ih z iy, dj d iy jh ey
do d uw, doctor d aa k t er, does d ah z, doesn't d ah z ax n t, dog d ao g, dogs d ao g z, doing d uw ih ng
doll d aa l, dollar d aa l er, dollars d aa l er z, dolphin d aa l f ax n, dome d ow m, domino d aa m ax n ow
don d aa n, don't d ow n t, done d ah n, donkey d aa ng k iy, doom d uw m, doomed d uw m d, door d ao r
doors d ao r z, doorstep d ao r s t eh p, doorway d ao r w ey, dope d ow p, dorothy d ao r ax th iy, dose d ow s
dot d aa t, double d ah b ax l, doubt d aw t, dough d ow, dove d ah v, down d aw n, downstairs d aw n s t eh r z
downtown d aw n t aw n, downward d aw n w er d, doze d ow z, dozen d ah z ax n, dr d aa k t er, draft d r ae f t
drag d r ae g, dragon d r ae g ax n, dragonfly d r ae g ax n f l ay, drain d r ey n, drama d r aa m ax, dramatic d r ax m ae t ih k
drank d r ae ng k, draw d r ao, drawer d r ao r, drawing d r ao ih ng, drawn d r ao n, dread d r eh d, dream d r iy m
dreamed d r iy m d, dreamer d r iy m er, dreaming d r iy m ih ng, dreamland d r iy m l ae n d, dreams d r iy m z
dreamt d r eh m t, dreamy d r iy m iy, dreary d r ih r iy, dress d r eh s, dressed d r eh s t, drew d r uw
drift d r ih f t, drifting d r ih f t ih ng, drill d r ih l, drink d r ih ng k, drinking d r ih ng k ih ng, drip d r ih p
drive d r ay v, driven d r ih v ax n, driver d r ay v er, driving d r ay v ih ng, drizzle d r ih z ax l, drop d r aa p
dropped d r aa p t, drove d r ow v, drown d r aw n, drowning d r aw n ih ng, drug d r ah g, drugs d r ah g z
drum d r ah m, drummer d r ah m er, drums d r ah m z, drunk d r ah ng k, dry d r ay, duck d ah k, dude d uw d
due d uw, duet d uw eh t, dug d ah g, duke d uw k, dull d ah l, dumb d ah m, dump d ah m p, dune d uw n
dungeon d ah n jh ax n, during d uh r ih ng, dusk d ah s k, dust d ah s t, dusty d ah s t iy, duty d uw t iy
dwell d w eh l, dying d ay ih ng, dynamite d ay n ax m ay t, dynasty d ay n ax s t iy
e iy, each iy ch, eager iy g er, eagle iy g ax l, ear ih r, early er l iy, earn er n, ears ih r z, earth er th
earthquake er th k w ey k, ease iy z, easily iy z ax l iy, east iy s t, easter iy s t er, eastern iy s t er n
easy iy z iy, eat iy t, eaten iy t ax n, eating iy t ih ng, ebony eh b ax n iy, echo eh k ow, echoes eh k ow z
eclipse ih k l ih p s, ecstasy eh k s t ax s iy, eden iy d ax n, edge eh jh, edition ax d ih sh ax n, education eh jh ax k ey sh ax n
eerie ih r iy, effect ih f eh k t, effort eh f er t, egg eh g, ego iy g ow, eight ey t, eighteen ey t iy n
eighteenth ey t iy n th, eighth ey t th, eighty ey t iy, either iy dh er, elastic ih l ae s t ih k, elbow eh l b ow
elder eh l d er, electric ih l eh k t r ih k, electricity ih l eh k t r ih s ax t iy, elegant eh l ax g ax n t, element eh l ax m ax n t
elephant eh l ax f ax n t, elevator eh l ax v ey t er, eleven ih l eh v ax n, eleventh ih l eh v ax n th, elf eh l f
elizabeth ih l ih z ax b ax th, ella eh l ax, else eh l s, elsewhere eh l s w eh r, elvis eh l v ih s, em ax m
'em ax m, email iy m ey l, embarrass ih m b eh r ax s, embers eh m b er z, embrace eh m b r ey s, emerald eh m er ax l d
emerge ih m er jh, emergency ih m er jh ax n s iy, emily eh m ax l iy, emotion ih m ow sh ax n, emotional ih m ow sh ax n ax l
emperor eh m p er er, empire eh m p ay er, empty eh m p t iy, emptiness eh m p t iy n ax s, enchanted eh n ch ae n t ih d
encore aa n k ao r, encounter ih n k aw n t er, encourage eh n k er ih jh, end eh n d, endeavor ih n d eh v er
ending eh n d ih ng, endless eh n d l ax s, endlessly eh n d l ax s l iy, endure eh n d y uh r, enemy eh n ax m iy
enemies eh n ax m iy z, energy eh n er jh iy, engage eh n g ey jh, engine eh n jh ax n, england ih ng g l ax n d
english ih ng g l ih sh, enjoy eh n jh oy, enormous ih n ao r m ax s, enough ih n ah f, enter eh n t er
entertain eh n t er t ey n, entire ih n t ay er, entirely ih n t ay er l iy, entrance eh n t r ax n s, envelope eh n v ax l ow p
envy eh n v iy, epic eh p ih k, episode eh p ax s ow d, equal iy k w ax l, equator ih k w ey t er, era eh r ax
erase ih r ey s, eric eh r ih k, error eh r er, eruption ih r ah p sh ax n, escalator eh s k ax l ey t er
escape ih s k ey p, especially ax s p eh sh l iy, essence eh s ax n s, essential ih s eh n sh ax l, estate ih s t ey t
eternal ih t er n ax l, eternally ih t er n ax l iy, eternity ih t er n ax t iy, euphoria y uw f ao r iy ax, europe y uh r ax p
eve iy v, even iy v ax n, evening iy v n ih ng, event ih v eh n t, eventually ih v eh n ch uw ax l iy, ever eh v er
everglow eh v er g l ow, evergreen eh v er g r iy n, everlasting eh v er l ae s t ih ng, evermore eh v er m ao r
every eh v r iy, everybody eh v r iy b aa d iy, everyday eh v r iy d ey, everyone eh v r iy w ah n
everything eh v r iy th ih ng, everytime eh v r iy t ay m, everywhere eh v r iy w eh r, evidence eh v ax d ax n s
evil iy v ax l, exact ih g z ae k t, exactly ih g z ae k t l iy, exam ih g z ae m, example ih g z ae m p ax l
excellent eh k s ax l ax n t, except ih k s eh p t, exchange ih k s ch ey n jh, excite ih k s ay t, excited ih k s ay t ih d
excitement ih k s ay t m ax n t, exciting ih k s ay t ih ng, excuse ih k s k y uw z, exhale eh k s hh ey l, exhausted ih g z ao s t ih d
exile eh g z ay l, exist ih g z ih s t, existence ih g z ih s t ax n s, exit eh g z ih t, exotic ih g z aa t ih k
expect ih k s p eh k t, expectation eh k s p eh k t ey sh ax n, expensive ih k s p eh n s ih v, experience ih k s p ih r iy ax n s
experiment ih k s p eh r ax m ax n t, expert eh k s p er t, explain ih k s p l ey n, explode ih k s p l ow d
explore ih k s p l ao r, explosion ih k s p l ow zh ax n, expose ih k s p ow z, express ih k s p r eh s
expression ih k s p r eh sh ax n, extra eh k s t r ax, extraordinary ih k s t r ao r d ax n eh r iy, extreme ih k s t r iy m
eye ay, eyes ay z, eyelashes ay l ae sh ax z, eyelid ay l ih d, eyeliner ay l ay n er
`);
D.push(`
fable f ey b ax l, fabric f ae b r ih k, fabulous f ae b y ax l ax s, face f ey s, faces f ey s ih z, fact f ae k t
factory f ae k t er iy, fade f ey d, faded f ey d ih d, fading f ey d ih ng, fail f ey l, failure f ey l y er
faint f ey n t, fair f eh r, fairy f eh r iy, fairytale f eh r iy t ey l, faith f ey th, faithful f ey th f ax l
fake f ey k, fall f ao l, fallen f aa l ax n, falling f aa l ih ng, falls f ao l z, false f ao l s, fame f ey m
familiar f ax m ih l y er, family f ae m ax l iy, famous f ey m ax s, fan f ae n, fancy f ae n s iy, fang f ae ng
fantasy f ae n t ax s iy, fantastic f ae n t ae s t ih k, far f aa r, faraway f aa r ax w ey, fare f eh r
farewell f eh r w eh l, farm f aa r m, farmer f aa r m er, farther f aa r dh er, fascinate f ae s ax n ey t
fashion f ae sh ax n, fast f ae s t, faster f ae s t er, fat f ae t, fatal f ey t ax l, fate f ey t, father f aa dh er
fault f ao l t, favor f ey v er, favorite f ey v er ih t, favourite f ey v er ih t, fear f ih r, fearless f ih r l ax s
feast f iy s t, feather f eh dh er, feathers f eh dh er z, feature f iy ch er, february f eh b y uw eh r iy, fed f eh d
fee f iy, feed f iy d, feel f iy l, feeling f iy l ih ng, feelings f iy l ih ng z, feels f iy l z, feet f iy t
fell f eh l, fellow f eh l ow, felt f eh l t, female f iy m ey l, fence f eh n s, fern f er n, ferris f eh r ih s
festival f eh s t ax v ax l, fever f iy v er, few f y uw, fiction f ih k sh ax n, fiddle f ih d ax l, field f iy l d
fields f iy l d z, fierce f ih r s, fiery f ay er iy, fifteen f ih f t iy n, fifth f ih f th, fifty f ih f t iy
fight f ay t, fighter f ay t er, fighting f ay t ih ng, figure f ih g y er, file f ay l, fill f ih l, film f ih l m
filter f ih l t er, filthy f ih l th iy, final f ay n ax l, finally f ay n ax l iy, find f ay n d, finding f ay n d ih ng
fine f ay n, finger f ih ng g er, fingers f ih ng g er z, fingertips f ih ng g er t ih p s, finish f ih n ih sh
fire f ay er, firefly f ay er f l ay, fireflies f ay er f l ay z, fireplace f ay er p l ey s, fireworks f ay er w er k s
firm f er m, first f er s t, fish f ih sh, fist f ih s t, fit f ih t, five f ay v, fix f ih k s, flag f l ae g
flame f l ey m, flames f l ey m z, flash f l ae sh, flashback f l ae sh b ae k, flashlight f l ae sh l ay t
flat f l ae t, flavor f l ey v er, flaw f l ao, flawless f l ao l ax s, flaws f l ao z, fled f l eh d, flee f l iy
flesh f l eh sh, flew f l uw, flicker f l ih k er, flies f l ay z, flight f l ay t, fling f l ih ng, flip f l ih p
flirt f l er t, float f l ow t, floating f l ow t ih ng, flock f l aa k, flood f l ah d, floor f l ao r, flop f l aa p
florida f l ao r ax d ax, flow f l ow, flower f l aw er, flowers f l aw er z, flowing f l ow ih ng, flown f l ow n
flu f l uw, fluffy f l ah f iy, flush f l ah sh, flute f l uw t, flutter f l ah t er, fly f l ay, flying f l ay ih ng
foam f ow m, focus f ow k ax s, fog f aa g, foggy f aa g iy, fold f ow l d, folk f ow k, folks f ow k s, follow f aa l ow
following f aa l ow ih ng, fond f aa n d, food f uw d, fool f uw l, foolish f uw l ih sh, fools f uw l z, foot f uh t
football f uh t b ao l, footprints f uh t p r ih n t s, footsteps f uh t s t eh p s, for f ao r, forbidden f er b ih d ax n
force f ao r s, forehead f ao r hh eh d, foreign f ao r ax n, forest f ao r ax s t, forever f er eh v er, forevermore f er eh v er m ao r
forget f er g eh t, forgetting f er g eh t ih ng, forgive f er g ih v, forgiven f er g ih v ax n, forgiveness f er g ih v n ax s
forgot f er g aa t, forgotten f er g aa t ax n, fork f ao r k, form f ao r m, former f ao r m er, fort f ao r t
fortress f ao r t r ax s, fortune f ao r ch ax n, forty f ao r t iy, forward f ao r w er d, fought f ao t, foul f aw l
found f aw n d, foundation f aw n d ey sh ax n, fountain f aw n t ax n, four f ao r, fourteen f ao r t iy n, fourth f ao r th
fox f aa k s, fractured f r ae k ch er d, fragile f r ae jh ax l, fragment f r ae g m ax n t, fragrance f r ey g r ax n s
frame f r ey m, france f r ae n s, frank f r ae ng k, frankly f r ae ng k l iy, freak f r iy k, freaking f r iy k ih ng
freckles f r eh k ax l z, fred f r eh d, free f r iy, freedom f r iy d ax m, freely f r iy l iy, freeze f r iy z
freezing f r iy z ih ng, french f r eh n ch, frequency f r iy k w ax n s iy, fresh f r eh sh, friday f r ay d ey
fridge f r ih jh, fried f r ay d, friend f r eh n d, friendly f r eh n d l iy, friends f r eh n d z, friendship f r eh n d sh ih p
fright f r ay t, frighten f r ay t ax n, frightened f r ay t ax n d, frog f r aa g, from f r ah m, front f r ah n t
frontier f r ah n t ih r, frost f r ao s t, frown f r aw n, froze f r ow z, frozen f r ow z ax n, fruit f r uw t
frustrate f r ah s t r ey t, fuck f ah k, fucking f ah k ih ng, fuel f y uw ax l, fulfill f uh l f ih l, full f uh l
fully f uh l iy, fun f ah n, function f ah ng k sh ax n, funeral f y uw n er ax l, funk f ah ng k, funky f ah ng k iy
funny f ah n iy, fur f er, furious f y uh r iy ax s, furniture f er n ih ch er, further f er dh er, fury f y uh r iy
fuse f y uw z, fuss f ah s, future f y uw ch er, fuzzy f ah z iy
gain g ey n, galaxy g ae l ax k s iy, gale g ey l, gallery g ae l er iy, gamble g ae m b ax l, gambler g ae m b l er
game g ey m, games g ey m z, gang g ae ng, gangster g ae ng s t er, gap g ae p, garage g er aa zh, garbage g aa r b ih jh
garden g aa r d ax n, gas g ae s, gasoline g ae s ax l iy n, gasp g ae s p, gate g ey t, gates g ey t s, gather g ae dh er
gave g ey v, gay g ey, gaze g ey z, gear g ih r, gem g eh m, gene jh iy n, general jh eh n er ax l, generation jh eh n er ey sh ax n
generous jh eh n er ax s, genius jh iy n y ax s, gentle jh eh n t ax l, gentleman jh eh n t ax l m ax n, gently jh eh n t l iy
genuine jh eh n y ax w ax n, george jh ao r jh, georgia jh ao r jh ax, germany jh er m ax n iy, gesture jh eh s ch er
get g eh t, gets g eh t s, getting g eh t ih ng, ghetto g eh t ow, ghost g ow s t, ghosts g ow s t s, giant jh ay ax n t
gift g ih f t, gifts g ih f t s, giggle g ih g ax l, gin jh ih n, ginger jh ih n jh er, giraffe jh er ae f, girl g er l
girlfriend g er l f r eh n d, girls g er l z, give g ih v, given g ih v ax n, gives g ih v z, giving g ih v ih ng
glad g l ae d, glamour g l ae m er, glance g l ae n s, glare g l eh r, glass g l ae s, glasses g l ae s ax z
gleam g l iy m, glide g l ay d, glimmer g l ih m er, glimpse g l ih m p s, glisten g l ih s ax n, glitter g l ih t er
global g l ow b ax l, globe g l ow b, gloom g l uw m, gloomy g l uw m iy, gloria g l ao r iy ax, glorious g l ao r iy ax s
glory g l ao r iy, gloss g l ao s, glove g l ah v, gloves g l ah v z, glow g l ow, glowing g l ow ih ng, glue g l uw
go g ow, goal g ow l, goat g ow t, god g aa d, goddess g aa d ax s, gods g aa d z, goes g ow z, going g ow ih ng
gold g ow l d, golden g ow l d ax n, golf g aa l f, gone g ao n, gonna g aa n ax, good g uh d, goodbye g uh d b ay
goodbyes g uh d b ay z, goodnight g uh d n ay t, goodness g uh d n ax s, goose g uw s, gorgeous g ao r jh ax s
gospel g aa s p ax l, gossip g aa s ax p, got g aa t, gotta g aa t ax, gotten g aa t ax n, govern g ah v er n
government g ah v er m ax n t, gown g aw n, grab g r ae b, grace g r ey s, graceful g r ey s f ax l, grade g r ey d
graduate g r ae jh ax w ax t, grain g r ey n, grammar g r ae m er, grand g r ae n d, grandma g r ae m aa, grandpa g r ae m p aa
grandfather g r ae n d f aa dh er, grandmother g r ae n d m ah dh er, grant g r ae n t, grape g r ey p, grass g r ae s
grateful g r ey t f ax l, gratitude g r ae t ax t uw d, grave g r ey v, gravity g r ae v ax t iy, gray g r ey, grease g r iy s
great g r ey t, greater g r ey t er, greatest g r ey t ax s t, greece g r iy s, greed g r iy d, greedy g r iy d iy
green g r iy n, greet g r iy t, grew g r uw, grey g r ey, grief g r iy f, grieve g r iy v, grill g r ih l, grim g r ih m
grin g r ih n, grind g r ay n d, grip g r ih p, groan g r ow n, groove g r uw v, gross g r ow s, ground g r aw n d
group g r uw p, grow g r ow, growing g r ow ih ng, grown g r ow n, growth g r ow th, guarantee g eh r ax n t iy
guard g aa r d, guardian g aa r d iy ax n, guess g eh s, guest g eh s t, guidance g ay d ax n s, guide g ay d
guilt g ih l t, guilty g ih l t iy, guitar g ih t aa r, gum g ah m, gun g ah n, guns g ah n z, gut g ah t, guts g ah t s
guy g ay, guys g ay z, gypsy jh ih p s iy
`);
D.push(`
ha hh aa, habit hh ae b ax t, had hh ae d, hadn't hh ae d ax n t, hail hh ey l, hair hh eh r, haircut hh eh r k ah t
half hh ae f, halfway hh ae f w ey, hall hh ao l, hallelujah hh ae l ax l uw y ax, halloween hh ae l ax w iy n
hallway hh ao l w ey, halo hh ey l ow, halt hh ao l t, ham hh ae m, hammer hh ae m er, hand hh ae n d, handful hh ae n d f uh l
handle hh ae n d ax l, hands hh ae n d z, handsome hh ae n s ax m, handwriting hh ae n d r ay t ih ng, hang hh ae ng
hanging hh ae ng ih ng, hangover hh ae ng ow v er, happen hh ae p ax n, happened hh ae p ax n d, happening hh ae p ax n ih ng
happens hh ae p ax n z, happily hh ae p ax l iy, happiness hh ae p iy n ax s, happy hh ae p iy, happier hh ae p iy er
harbor hh aa r b er, hard hh aa r d, harder hh aa r d er, hardest hh aa r d ax s t, hardly hh aa r d l iy
hardware hh aa r d w eh r, harm hh aa r m, harmony hh aa r m ax n iy, harp hh aa r p, harry hh eh r iy, harsh hh aa r sh
harvest hh aa r v ax s t, has hh ae z, hasn't hh ae z ax n t, haste hh ey s t, hat hh ae t, hate hh ey t, hated hh ey t ih d
hater hh ey t er, hatred hh ey t r ax d, haunt hh ao n t, haunted hh ao n t ih d, have hh ae v, haven hh ey v ax n
haven't hh ae v ax n t, having hh ae v ih ng, hawaii hh ax w ay iy, hawk hh ao k, hay hh ey, haze hh ey z, hazy hh ey z iy
he hh iy, he'd hh iy d, he'll hh iy l, he's hh iy z, head hh eh d, headache hh eh d ey k, heading hh eh d ih ng
headlights hh eh d l ay t s, headline hh eh d l ay n, heads hh eh d z, heal hh iy l, healing hh iy l ih ng, health hh eh l th
healthy hh eh l th iy, heap hh iy p, hear hh ih r, heard hh er d, hearing hh ih r ih ng, hears hh ih r z, heart hh aa r t
heartache hh aa r t ey k, heartbeat hh aa r t b iy t, heartbreak hh aa r t b r ey k, heartbreaker hh aa r t b r ey k er
heartbroken hh aa r t b r ow k ax n, hearts hh aa r t s, heat hh iy t, heater hh iy t er, heaven hh eh v ax n
heavenly hh eh v ax n l iy, heavens hh eh v ax n z, heavy hh eh v iy, hectic hh eh k t ih k, hedge hh eh jh, heel hh iy l
heels hh iy l z, height hh ay t, heights hh ay t s, heir eh r, held hh eh l d, helen hh eh l ax n, helicopter hh eh l ax k aa p t er
hell hh eh l, hello hh ax l ow, helmet hh eh l m ax t, help hh eh l p, helpless hh eh l p l ax s, hen hh eh n
hence hh eh n s, her hh er, herb er b, herd hh er d, here hh ih r, here's hh ih r z, hero hh ih r ow, heroes hh ih r ow z
heroine hh eh r ow ax n, herself hh er s eh l f, hesitate hh eh z ax t ey t, hey hh ey, hi hh ay, hid hh ih d
hidden hh ih d ax n, hide hh ay d, hideaway hh ay d ax w ey, hiding hh ay d ih ng, high hh ay, higher hh ay er
highest hh ay ax s t, highlight hh ay l ay t, highway hh ay w ey, hike hh ay k, hill hh ih l, hills hh ih l z
him hh ih m, himself hh ih m s eh l f, hint hh ih n t, hip hh ih p, hippie hh ih p iy, hips hh ih p s, hire hh ay er
his hh ih z, history hh ih s t er iy, hit hh ih t, hitchhike hh ih ch hh ay k, hits hh ih t s, hmm hh m, hm hh m
hobby hh aa b iy, hockey hh aa k iy, hold hh ow l d, holding hh ow l d ih ng, holds hh ow l d z, hole hh ow l
holes hh ow l z, holiday hh aa l ax d ey, holidays hh aa l ax d ey z, hollow hh aa l ow, holly hh aa l iy
hollywood hh aa l iy w uh d, holy hh ow l iy, home hh ow m, homeless hh ow m l ax s, hometown hh ow m t aw n
homework hh ow m w er k, honest aa n ax s t, honestly aa n ax s t l iy, honesty aa n ax s t iy, honey hh ah n iy
honeymoon hh ah n iy m uw n, honor aa n er, honour aa n er, hood hh uh d, hook hh uh k, hooked hh uh k t, hoop hh uw p
hop hh aa p, hope hh ow p, hoped hh ow p t, hopeful hh ow p f ax l, hopeless hh ow p l ax s, hopes hh ow p s
hoping hh ow p ih ng, horizon hh er ay z ax n, horn hh ao r n, horrible hh ao r ax b ax l, horror hh ao r er
horse hh ao r s, horses hh ao r s ax z, hospital hh aa s p ih t ax l, host hh ow s t, hostage hh aa s t ih jh, hot hh aa t
hotel hh ow t eh l, hotter hh aa t er, hound hh aw n d, hour aw er, hours aw er z, house hh aw s, houses hh aw s ax z
how hh aw, how's hh aw z, however hh aw eh v er, howl hh aw l, hug hh ah g, huge hh y uw jh, hugs hh ah g z
huh hh ah, hum hh ah m, human hh y uw m ax n, humanity hh y uw m ae n ax t iy, humble hh ah m b ax l, humid hh y uw m ax d
humor hh y uw m er, hundred hh ah n d r ax d, hundreds hh ah n d r ax d z, hung hh ah ng, hunger hh ah ng g er
hungry hh ah ng g r iy, hunt hh ah n t, hunter hh ah n t er, hunting hh ah n t ih ng, hurricane hh er ax k ey n
hurry hh er iy, hurt hh er t, hurting hh er t ih ng, hurts hh er t s, husband hh ah z b ax n d, hush hh ah sh
hustle hh ah s ax l, hymn hh ih m, hype hh ay p, hypnotize hh ih p n ax t ay z
i ay, i'd ay d, i'll ay l, i'm ay m, i've ay v, ice ay s, icy ay s iy, idea ay d iy ax, ideas ay d iy ax z
ideal ay d iy l, identity ay d eh n t ax t iy, idiot ih d iy ax t, idle ay d ax l, idol ay d ax l, if ih f
ignite ih g n ay t, ignorance ih g n er ax n s, ignore ih g n ao r, ill ih l, illegal ih l iy g ax l, illusion ih l uw zh ax n
image ih m ax jh, imagination ih m ae jh ax n ey sh ax n, imagine ih m ae jh ax n, immortal ih m ao r t ax l, impact ih m p ae k t
impatient ih m p ey sh ax n t, imperfect ih m p er f ih k t, important ih m p ao r t ax n t, impossible ih m p aa s ax b ax l
impress ih m p r eh s, impression ih m p r eh sh ax n, improve ih m p r uw v, impulse ih m p ah l s, in ih n
inch ih n ch, inches ih n ch ax z, incident ih n s ax d ax n t, include ih n k l uw d, income ih n k ah m
incredible ih n k r eh d ax b ax l, indeed ih n d iy d, independence ih n d ih p eh n d ax n s, independent ih n d ih p eh n d ax n t
india ih n d iy ax, indian ih n d iy ax n, indigo ih n d ax g ow, industry ih n d ax s t r iy, inevitable ih n eh v ax t ax b ax l
infinite ih n f ax n ax t, infinity ih n f ih n ax t iy, influence ih n f l uw ax n s, information ih n f er m ey sh ax n
ink ih ng k, inner ih n er, innocence ih n ax s ax n s, innocent ih n ax s ax n t, insane ih n s ey n, insanity ih n s ae n ax t iy
insect ih n s eh k t, inside ih n s ay d, insides ih n s ay d z, insist ih n s ih s t, inspire ih n s p ay er
instant ih n s t ax n t, instantly ih n s t ax n t l iy, instead ih n s t eh d, instinct ih n s t ih ng k t
instrument ih n s t r ax m ax n t, insult ih n s ah l t, intense ih n t eh n s, intention ih n t eh n sh ax n
interest ih n t r ax s t, interesting ih n t r ax s t ih ng, internet ih n t er n eh t, interview ih n t er v y uw
into ih n t uw, intro ih n t r ow, introduce ih n t r ax d uw s, intuition ih n t uw ih sh ax n, invade ih n v ey d
invent ih n v eh n t, invisible ih n v ih z ax b ax l, invitation ih n v ax t ey sh ax n, invite ih n v ay t, ireland ay er l ax n d
iron ay er n, irony ay r ax n iy, is ih z, island ay l ax n d, islands ay l ax n d z, isle ay l, isn't ih z ax n t
isolation ay s ax l ey sh ax n, issue ih sh uw, it ih t, it'd ih t ax d, it'll ih t ax l, it's ih t s, italy ih t ax l iy
itch ih ch, item ay t ax m, its ih t s, itself ih t s eh l f, ivory ay v er iy, ivy ay v iy
jack jh ae k, jacket jh ae k ax t, jackpot jh ae k p aa t, jade jh ey d, jail jh ey l, jam jh ae m, james jh ey m z
jane jh ey n, january jh ae n y uw eh r iy, japan jh ax p ae n, jar jh aa r, jaw jh ao, jazz jh ae z, jealous jh eh l ax s
jealousy jh eh l ax s iy, jean jh iy n, jeans jh iy n z, jeep jh iy p, jelly jh eh l iy, jenny jh eh n iy, jerk jh er k
jersey jh er z iy, jerusalem jh er uw s ax l ax m, jesus jh iy z ax s, jet jh eh t, jewel jh uw ax l, jewelry jh uw ax l r iy
jill jh ih l, jim jh ih m, jimmy jh ih m iy, jingle jh ih ng g ax l, job jh aa b, jobs jh aa b z, joe jh ow
john jh aa n, johnny jh aa n iy, join jh oy n, joint jh oy n t, joke jh ow k, joker jh ow k er, jolly jh aa l iy
jordan jh ao r d ax n, joseph jh ow s ax f, journey jh er n iy, joy jh oy, joyful jh oy f ax l, judge jh ah jh
judgment jh ah jh m ax n t, juice jh uw s, july jh uw l ay, jump jh ah m p, jumping jh ah m p ih ng, june jh uw n
jungle jh ah ng g ax l, junior jh uw n y er, junk jh ah ng k, jupiter jh uw p ax t er, just jh ah s t
justice jh ah s t ax s, justify jh ah s t ax f ay
kale k ey l, kaleidoscope k ax l ay d ax s k ow p, kangaroo k ae ng g er uw, karaoke k eh r iy ow k iy, karate k er aa t iy
karma k aa r m ax, kate k ey t, katie k ey t iy, keen k iy n, keep k iy p, keeper k iy p er, keeping k iy p ih ng
keeps k iy p s, kelly k eh l iy, kept k eh p t, kettle k eh t ax l, kevin k eh v ih n, key k iy, keyboard k iy b ao r d
keys k iy z, kick k ih k, kicks k ih k s, kid k ih d, kidding k ih d ih ng, kidnap k ih d n ae p, kids k ih d z
kill k ih l, killer k ih l er, killing k ih l ih ng, kind k ay n d, kindly k ay n d l iy, kindness k ay n d n ax s
king k ih ng, kingdom k ih ng d ax m, kings k ih ng z, kiss k ih s, kissed k ih s t, kisses k ih s ax z, kissing k ih s ih ng
kit k ih t, kitchen k ih ch ax n, kite k ay t, kitten k ih t ax n, kitty k ih t iy, knee n iy, kneel n iy l, knees n iy z
knelt n eh l t, knew n uw, knife n ay f, knight n ay t, knives n ay v z, knock n aa k, knocking n aa k ih ng
knot n aa t, know n ow, knowing n ow ih ng, knowledge n aa l ih jh, known n ow n, knows n ow z, knuckles n ah k ax l z
kong k aa ng, korea k ao r iy ax
`);
D.push(`
la l aa, lab l ae b, label l ey b ax l, labor l ey b er, labyrinth l ae b er ih n th, lace l ey s, lack l ae k
lad l ae d, ladder l ae d er, ladies l ey d iy z, lady l ey d iy, laid l ey d, lain l ey n, lake l ey k, lamb l ae m
lame l ey m, lamp l ae m p, land l ae n d, landing l ae n d ih ng, landscape l ae n d s k ey p, lane l ey n
language l ae ng g w ax jh, lantern l ae n t er n, lap l ae p, laptop l ae p t aa p, large l aa r jh, larger l aa r jh er
las l aa s, laser l ey z er, lash l ae sh, last l ae s t, lasting l ae s t ih ng, lastly l ae s t l iy, late l ey t
lately l ey t l iy, later l ey t er, latest l ey t ax s t, latin l ae t ax n, laugh l ae f, laughed l ae f t
laughing l ae f ih ng, laughs l ae f s, laughter l ae f t er, launch l ao n ch, laundry l ao n d r iy, laura l ao r ax
lava l aa v ax, lavender l ae v ax n d er, law l ao, lawn l ao n, laws l ao z, lawyer l ao y er, lay l ey, layer l ey er
laying l ey ih ng, lazy l ey z iy, lead l iy d, leader l iy d er, leaf l iy f, league l iy g, leak l iy k, lean l iy n
leap l iy p, learn l er n, learned l er n d, learning l er n ih ng, learnt l er n t, lease l iy s, least l iy s t
leather l eh dh er, leave l iy v, leaves l iy v z, leaving l iy v ih ng, led l eh d, left l eh f t, leg l eh g
legacy l eh g ax s iy, legal l iy g ax l, legend l eh jh ax n d, legendary l eh jh ax n d eh r iy, legs l eh g z
lemon l eh m ax n, lemonade l eh m ax n ey d, lend l eh n d, length l eh ng k th, lens l eh n z, lent l eh n t
leo l iy ow, leopard l eh p er d, less l eh s, lesson l eh s ax n, lessons l eh s ax n z, lest l eh s t, let l eh t
let's l eh t s, lets l eh t s, letter l eh t er, letters l eh t er z, letting l eh t ih ng, level l eh v ax l
liar l ay er, liberty l ih b er t iy, library l ay b r eh r iy, license l ay s ax n s, lick l ih k, lid l ih d
lie l ay, lied l ay d, lies l ay z, life l ay f, lifeless l ay f l ax s, lifeline l ay f l ay n, lifestyle l ay f s t ay l
lifetime l ay f t ay m, lift l ih f t, light l ay t, lighter l ay t er, lighthouse l ay t hh aw s, lighting l ay t ih ng
lightly l ay t l iy, lightning l ay t n ih ng, lights l ay t s, like l ay k, liked l ay k t, likely l ay k l iy
likes l ay k s, lily l ih l iy, limb l ih m, lime l ay m, limit l ih m ax t, limits l ih m ax t s, limousine l ih m ax z iy n
line l ay n, lines l ay n z, linger l ih ng g er, lingering l ih ng g er ih ng, link l ih ng k, lion l ay ax n
lions l ay ax n z, lip l ih p, lips l ih p s, lipstick l ih p s t ih k, liquid l ih k w ax d, liquor l ih k er
lisa l iy s ax, list l ih s t, listen l ih s ax n, listening l ih s ax n ih ng, lit l ih t, literally l ih t er ax l iy
little l ih t ax l, live l ih v, lived l ih v d, lively l ay v l iy, liver l ih v er, lives l ay v z, living l ih v ih ng
lizard l ih z er d, load l ow d, loaded l ow d ih d, loan l ow n, lobby l aa b iy, local l ow k ax l, lock l aa k
locked l aa k t, locket l aa k ax t, lodge l aa jh, loft l ao f t, log l ao g, logic l aa jh ih k, lol l aa l
lollipop l aa l iy p aa p, london l ah n d ax n, lone l ow n, loneliness l ow n l iy n ax s, lonely l ow n l iy
loner l ow n er, lonesome l ow n s ax m, long l ao ng, longer l ao ng g er, longest l ao ng g ax s t, longing l ao ng ih ng
look l uh k, looked l uh k t, looking l uh k ih ng, looks l uh k s, loop l uw p, loose l uw s, lord l ao r d
lose l uw z, loser l uw z er, losing l uw z ih ng, loss l ao s, lost l ao s t, lot l aa t, lots l aa t s, lottery l aa t er iy
lotus l ow t ax s, loud l aw d, louder l aw d er, loudly l aw d l iy, louis l uw ih s, lounge l aw n jh, love l ah v
loved l ah v d, lovely l ah v l iy, lover l ah v er, lovers l ah v er z, loves l ah v z, lovesick l ah v s ih k
loving l ah v ih ng, low l ow, lower l ow er, loyal l oy ax l, loyalty l oy ax l t iy, luck l ah k, luckily l ah k ax l iy
lucky l ah k iy, lucy l uw s iy, luggage l ah g ih jh, lullaby l ah l ax b ay, lump l ah m p, lunar l uw n er
lunch l ah n ch, lung l ah ng, lungs l ah ng z, lure l uh r, lust l ah s t, luxury l ah g zh er iy, lying l ay ih ng
lyric l ih r ih k, lyrics l ih r ih k s
ma m aa, ma'am m ae m, machine m ax sh iy n, machines m ax sh iy n z, mad m ae d, madam m ae d ax m, made m ey d
madly m ae d l iy, madness m ae d n ax s, magazine m ae g ax z iy n, maggie m ae g iy, magic m ae jh ih k
magical m ae jh ih k ax l, magician m ax jh ih sh ax n, magnet m ae g n ax t, magnetic m ae g n eh t ih k
magnificent m ae g n ih f ax s ax n t, maid m ey d, mail m ey l, main m ey n, maine m ey n, major m ey jh er
majesty m ae jh ax s t iy, make m ey k, makes m ey k s, makeup m ey k ah p, making m ey k ih ng, male m ey l
mall m ao l, mama m aa m ax, mamma m aa m ax, man m ae n, manage m ae n ax jh, mango m ae ng g ow, manhattan m ae n hh ae t ax n
mankind m ae n k ay n d, manner m ae n er, mansion m ae n sh ax n, many m eh n iy, map m ae p, maple m ey p ax l
marathon m eh r ax th aa n, marble m aa r b ax l, march m aa r ch, margarita m aa r g er iy t ax, maria m er iy ax
marie m er iy, marilyn m eh r ax l ax n, marine m er iy n, mark m aa r k, market m aa r k ax t, marriage m eh r ih jh
married m eh r iy d, marry m eh r iy, mars m aa r z, marshmallow m aa r sh m eh l ow, mary m eh r iy, mask m ae s k
masks m ae s k s, mass m ae s, massive m ae s ih v, master m ae s t er, masterpiece m ae s t er p iy s, match m ae ch
mate m ey t, material m ax t ih r iy ax l, math m ae th, matter m ae t er, matters m ae t er z, mattress m ae t r ax s
mature m ax ch uh r, max m ae k s, maximum m ae k s ax m ax m, may m ey, maybe m ey b iy, mayday m ey d ey, maze m ey z
me m iy, meadow m eh d ow, meadows m eh d ow z, meal m iy l, mean m iy n, meaning m iy n ih ng, meaningless m iy n ih ng l ax s
means m iy n z, meant m eh n t, meantime m iy n t ay m, meanwhile m iy n w ay l, measure m eh zh er, meat m iy t
mechanic m ax k ae n ih k, medal m eh d ax l, medicine m eh d ax s ax n, meditation m eh d ax t ey sh ax n, medium m iy d iy ax m
meet m iy t, meeting m iy t ih ng, megaphone m eh g ax f ow n, melancholy m eh l ax n k aa l iy, mellow m eh l ow
melody m eh l ax d iy, melodies m eh l ax d iy z, melt m eh l t, melting m eh l t ih ng, member m eh m b er
memorial m ax m ao r iy ax l, memories m eh m er iy z, memory m eh m er iy, men m eh n, mend m eh n d, mental m eh n t ax l
mention m eh n sh ax n, menu m eh n y uw, mercy m er s iy, mere m ih r, merely m ih r l iy, mermaid m er m ey d
merry m eh r iy, mess m eh s, message m eh s ax jh, messages m eh s ax jh ax z, messed m eh s t, messenger m eh s ax n jh er
messy m eh s iy, met m eh t, metal m eh t ax l, meteor m iy t iy er, method m eh th ax d, mexico m eh k s ih k ow
mic m ay k, michael m ay k ax l, microphone m ay k r ax f ow n, midday m ih d d ey, middle m ih d ax l, midnight m ih d n ay t
midst m ih d s t, might m ay t, mighty m ay t iy, mike m ay k, mild m ay l d, mile m ay l, miles m ay l z, milk m ih l k
milky m ih l k iy, mill m ih l, million m ih l y ax n, millions m ih l y ax n z, mind m ay n d, minds m ay n d z
mine m ay n, mines m ay n z, minor m ay n er, mint m ih n t, minute m ih n ax t, minutes m ih n ax t s, miracle m ih r ax k ax l
miracles m ih r ax k ax l z, mirror m ih r er, mirrors m ih r er z, misery m ih z er iy, miss m ih s, missed m ih s t
misses m ih s ax z, missing m ih s ih ng, mission m ih sh ax n, mist m ih s t, mistake m ih s t ey k, mistakes m ih s t ey k s
mister m ih s t er, misty m ih s t iy, misunderstood m ih s ax n d er s t uh d, mix m ih k s, mixed m ih k s t, mm m
mmm m, moan m ow n, mob m aa b, mode m ow d, model m aa d ax l, modern m aa d er n, mojo m ow jh ow, mold m ow l d
mom m aa m, moment m ow m ax n t, moments m ow m ax n t s, mommy m aa m iy, mona m ow n ax, monday m ah n d ey
money m ah n iy, monkey m ah ng k iy, monster m aa n s t er, monsters m aa n s t er z, month m ah n th, months m ah n th s
mood m uw d, moon m uw n, moonlight m uw n l ay t, moonlit m uw n l ih t, moonshine m uw n sh ay n, moral m ao r ax l
more m ao r, morning m ao r n ih ng, mornings m ao r n ih ng z, mortal m ao r t ax l, moscow m aa s k aw, moss m ao s
most m ow s t, mostly m ow s t l iy, motel m ow t eh l, moth m ao th, mother m ah dh er, motion m ow sh ax n
motivation m ow t ax v ey sh ax n, motor m ow t er, motorcycle m ow t er s ay k ax l, mount m aw n t, mountain m aw n t ax n
mountains m aw n t ax n z, mourn m ao r n, mouse m aw s, mouth m aw th, move m uw v, moved m uw v d, movement m uw v m ax n t
moves m uw v z, movie m uw v iy, movies m uw v iy z, moving m uw v ih ng, mr m ih s t er, mrs m ih s ih z, ms m ih z
much m ah ch, mud m ah d, mug m ah g, mum m ah m, murder m er d er, murmur m er m er, muscle m ah s ax l
museum m y uw z iy ax m, mushroom m ah sh r uw m, music m y uw z ih k, musical m y uw z ih k ax l, musician m y uw z ih sh ax n
must m ah s t, mustn't m ah s ax n t, mute m y uw t, my m ay, myself m ay s eh l f, mysterious m ih s t ih r iy ax s
mystery m ih s t er iy, myth m ih th
`);
D.push(`
n'  ax n, 'n' ax n, na n aa, nah n aa, nail n ey l, nails n ey l z, naive n ay iy v, naked n ey k ax d, name n ey m
named n ey m d, names n ey m z, nancy n ae n s iy, nap n ae p, narrow n eh r ow, nasty n ae s t iy, nation n ey sh ax n
national n ae sh ax n ax l, native n ey t ih v, natural n ae ch er ax l, naturally n ae ch er ax l iy, nature n ey ch er
naughty n ao t iy, navy n ey v iy, nay n ey, near n ih r, nearby n ih r b ay, nearer n ih r er, nearly n ih r l iy
neat n iy t, necessary n eh s ax s eh r iy, neck n eh k, necklace n eh k l ax s, need n iy d, needed n iy d ih d
needle n iy d ax l, needs n iy d z, negative n eh g ax t ih v, neighbor n ey b er, neighborhood n ey b er hh uh d
neighbors n ey b er z, neither n iy dh er, neon n iy aa n, nerve n er v, nerves n er v z, nervous n er v ax s, nest n eh s t
net n eh t, network n eh t w er k, neutral n uw t r ax l, nevada n ax v ae d ax, never n eh v er, neverland n eh v er l ae n d
nevermind n eh v er m ay n d, new n uw, newborn n uw b ao r n, news n uw z, newspaper n uw z p ey p er, next n eh k s t
nice n ay s, nicely n ay s l iy, nick n ih k, nickel n ih k ax l, nickname n ih k n ey m, niece n iy s, night n ay t
nightfall n ay t f ao l, nightingale n ay t ih ng g ey l, nightlife n ay t l ay f, nightmare n ay t m eh r
nightmares n ay t m eh r z, nights n ay t s, nighttime n ay t t ay m, nina n iy n ax, nine n ay n, nineteen n ay n t iy n
ninety n ay n t iy, ninja n ih n jh ax, ninth n ay n th, no n ow, nobody n ow b aa d iy, noble n ow b ax l, nod n aa d
noise n oy z, noisy n oy z iy, none n ah n, nonsense n aa n s eh n s, noon n uw n, nope n ow p, nor n ao r
normal n ao r m ax l, north n ao r th, northern n ao r dh er n, nose n ow z, not n aa t, note n ow t, notes n ow t s
nothing n ah th ih ng, nothin' n ah th ih n, notice n ow t ax s, notion n ow sh ax n, novel n aa v ax l, november n ow v eh m b er
now n aw, nowadays n aw ax d ey z, nowhere n ow w eh r, nuclear n uw k l iy er, nude n uw d, number n ah m b er
numb n ah m, numbers n ah m b er z, nurse n er s, nut n ah t, nuts n ah t s, nylon n ay l aa n
o ow, o'clock ax k l aa k, o'er ao r, oak ow k, oasis ow ey s ax s, oath ow th, obey ow b ey, object aa b jh eh k t
oblivion ax b l ih v iy ax n, obsession ax b s eh sh ax n, obvious aa b v iy ax s, obviously aa b v iy ax s l iy
occasion ax k ey zh ax n, occur ax k er, ocean ow sh ax n, oceans ow sh ax n z, october aa k t ow b er, odd aa d
odds aa d z, of ah v, off ao f, offer ao f er, office ao f ax s, officer ao f ax s er, often ao f ax n, oh ow
ohh ow, ohio ow hh ay ow, oil oy l, ok ow k ey, okay ow k ey, old ow l d, older ow l d er, oldest ow l d ax s t
olive aa l ax v, olympic ow l ih m p ih k, omen ow m ax n, on aa n, once w ah n s, one w ah n, ones w ah n z
oneself w ah n s eh l f, onion ah n y ax n, online aa n l ay n, only ow n l iy, onto aa n t uw, ooh uw, oops uw p s
open ow p ax n, opened ow p ax n d, opening ow p ax n ih ng, opens ow p ax n z, opera aa p er ax, operation aa p er ey sh ax n
opinion ax p ih n y ax n, opportunity aa p er t uw n ax t iy, opposite aa p ax z ax t, option aa p sh ax n, or ao r
orange ao r ax n jh, orbit ao r b ax t, orchestra ao r k ax s t r ax, order ao r d er, ordinary ao r d ax n eh r iy
organ ao r g ax n, origin ao r ax jh ax n, original er ih jh ax n ax l, orphan ao r f ax n, other ah dh er
others ah dh er z, otherwise ah dh er w ay z, ought ao t, ounce aw n s, our aw er, ours aw er z, ourselves aw er s eh l v z
out aw t, outer aw t er, outfit aw t f ih t, outlaw aw t l ao, outrageous aw t r ey jh ax s, outside aw t s ay d
outta aw t ax, oven ah v ax n, over ow v er, overcome ow v er k ah m, overdose ow v er d ow s, overflow ow v er f l ow
overnight ow v er n ay t, overrated ow v er r ey t ih d, overthinking ow v er th ih ng k ih ng, owe ow, owl aw l, own ow n
owned ow n d, owner ow n er, oxygen aa k s ax jh ax n, oyster oy s t er, oz aa z
pace p ey s, pacific p ax s ih f ih k, pack p ae k, package p ae k ih jh, pad p ae d, page p ey jh, pages p ey jh ih z
paid p ey d, pain p ey n, painful p ey n f ax l, painkiller p ey n k ih l er, pains p ey n z, paint p ey n t
painted p ey n t ih d, painter p ey n t er, painting p ey n t ih ng, pair p eh r, pajamas p ax jh aa m ax z, palace p ae l ax s
pale p ey l, palm p aa m, palms p aa m z, pan p ae n, pancake p ae n k ey k, panda p ae n d ax, panic p ae n ih k
pants p ae n t s, papa p aa p ax, paper p ey p er, papers p ey p er z, parachute p eh r ax sh uw t, parade p er ey d
paradise p eh r ax d ay s, paralyzed p eh r ax l ay z d, parent p eh r ax n t, parents p eh r ax n t s, paris p eh r ih s
park p aa r k, parking p aa r k ih ng, part p aa r t, partner p aa r t n er, parts p aa r t s, party p aa r t iy
parties p aa r t iy z, pass p ae s, passed p ae s t, passenger p ae s ax n jh er, passing p ae s ih ng, passion p ae sh ax n
passionate p ae sh ax n ax t, passport p ae s p ao r t, past p ae s t, pastel p ae s t eh l, pat p ae t, patch p ae ch
path p ae th, paths p ae dh z, patience p ey sh ax n s, patient p ey sh ax n t, pattern p ae t er n, paul p ao l
pause p ao z, pavement p ey v m ax n t, paw p ao, pay p ey, payback p ey b ae k, paycheck p ey ch eh k, peace p iy s
peaceful p iy s f ax l, peach p iy ch, peak p iy k, pearl p er l, pearls p er l z, pen p eh n, pencil p eh n s ax l
penny p eh n iy, people p iy p ax l, pepper p eh p er, per p er, percent p er s eh n t, perfect p er f ax k t
perfection p er f eh k sh ax n, perfectly p er f ax k t l iy, perform p er f ao r m, perfume p er f y uw m, perhaps p er hh ae p s
period p ih r iy ax d, permanent p er m ax n ax n t, person p er s ax n, personal p er s ax n ax l, pet p eh t, peter p iy t er
petal p eh t ax l, petals p eh t ax l z, phantom f ae n t ax m, phase f ey z, phone f ow n, phones f ow n z, photo f ow t ow
photograph f ow t ax g r ae f, photos f ow t ow z, phrase f r ey z, physical f ih z ih k ax l, piano p iy ae n ow, pick p ih k
picked p ih k t, picture p ih k ch er, pictures p ih k ch er z, pie p ay, piece p iy s, pieces p iy s ax z, pier p ih r
pig p ih g, pigeon p ih jh ax n, pile p ay l, pill p ih l, pillow p ih l ow, pills p ih l z, pilot p ay l ax t
pin p ih n, pine p ay n, pink p ih ng k, pint p ay n t, pioneer p ay ax n ih r, pipe p ay p, pirate p ay r ax t
pistol p ih s t ax l, pit p ih t, pitch p ih ch, pity p ih t iy, pizza p iy t s ax, place p l ey s, places p l ey s ax z
plain p l ey n, plan p l ae n, plane p l ey n, planet p l ae n ax t, planets p l ae n ax t s, plans p l ae n z, plant p l ae n t
plastic p l ae s t ih k, plate p l ey t, play p l ey, played p l ey d, player p l ey er, playground p l ey g r aw n d
playing p l ey ih ng, plays p l ey z, plea p l iy, plead p l iy d, pleasant p l eh z ax n t, please p l iy z
pleasure p l eh zh er, pledge p l eh jh, plenty p l eh n t iy, plot p l aa t, plug p l ah g, plus p l ah s, pocket p aa k ax t
pockets p aa k ax t s, poem p ow ax m, poet p ow ax t, poetry p ow ax t r iy, point p oy n t, pointless p oy n t l ax s
poison p oy z ax n, poke p ow k, pole p ow l, police p ax l iy s, polish p aa l ih sh, polite p ax l ay t, politics p aa l ax t ih k s
pond p aa n d, pony p ow n iy, pool p uw l, poor p uh r, pop p aa p, popcorn p aa p k ao r n, popular p aa p y ax l er
porch p ao r ch, portrait p ao r t r ax t, pose p ow z, position p ax z ih sh ax n, positive p aa z ax t ih v, possess p ax z eh s
possible p aa s ax b ax l, post p ow s t, poster p ow s t er, pot p aa t, potato p ax t ey t ow, potion p ow sh ax n
pound p aw n d, pour p ao r, pouring p ao r ih ng, poverty p aa v er t iy, powder p aw d er, power p aw er, powerful p aw er f ax l
powerless p aw er l ax s, practice p r ae k t ax s, praise p r ey z, pray p r ey, prayer p r eh r, prayers p r eh r z
praying p r ey ih ng, preach p r iy ch, precious p r eh sh ax s, prefer p r ih f er, pregnant p r eh g n ax n t
prepare p r iy p eh r, presence p r eh z ax n s, present p r eh z ax n t, president p r eh z ax d ax n t, press p r eh s
pressure p r eh sh er, pretend p r iy t eh n d, pretending p r iy t eh n d ih ng, pretty p r ih t iy, prey p r ey
price p r ay s, pride p r ay d, priest p r iy s t, prince p r ih n s, princess p r ih n s eh s, print p r ih n t
prison p r ih z ax n, prisoner p r ih z ax n er, private p r ay v ax t, prize p r ay z, probably p r aa b ax b l iy
problem p r aa b l ax m, problems p r aa b l ax m z, process p r aa s eh s, produce p r ax d uw s, profit p r aa f ax t
program p r ow g r ae m, progress p r aa g r eh s, project p r aa jh eh k t, promise p r aa m ax s, promised p r aa m ax s t
promises p r aa m ax s ax z, proof p r uw f, proper p r aa p er, prophet p r aa f ax t, protect p r ax t eh k t
protection p r ax t eh k sh ax n, proud p r aw d, prove p r uw v, proved p r uw v d, proven p r uw v ax n, psycho s ay k ow
public p ah b l ih k, puddle p ah d ax l, pull p uh l, pulled p uh l d, pulling p uh l ih ng, pulse p ah l s, pump p ah m p
pumpkin p ah m p k ih n, punch p ah n ch, punish p ah n ih sh, punk p ah ng k, pupil p y uw p ax l, puppet p ah p ax t
puppy p ah p iy, pure p y uh r, purple p er p ax l, purpose p er p ax s, purse p er s, pursue p er s uw, push p uh sh
pushed p uh sh t, pushing p uh sh ih ng, put p uh t, puts p uh t s, putting p uh t ih ng, puzzle p ah z ax l
`);
D.push(`
quake k w ey k, qualify k w aa l ax f ay, quality k w aa l ax t iy, quarrel k w ao r ax l, quarter k w ao r t er
queen k w iy n, queens k w iy n z, quest k w eh s t, question k w eh s ch ax n, questions k w eh s ch ax n z
quick k w ih k, quicker k w ih k er, quickly k w ih k l iy, quicksand k w ih k s ae n d, quiet k w ay ax t
quietly k w ay ax t l iy, quilt k w ih l t, quit k w ih t, quite k w ay t, quiver k w ih v er, quote k w ow t
rabbit r ae b ax t, race r ey s, racing r ey s ih ng, rachel r ey ch ax l, radar r ey d aa r, radiate r ey d iy ey t
radio r ey d iy ow, rage r ey jh, rags r ae g z, raid r ey d, rail r ey l, railroad r ey l r ow d, rain r ey n
rainbow r ey n b ow, rainbows r ey n b ow z, raindrops r ey n d r aa p s, rainfall r ey n f ao l, raining r ey n ih ng
rains r ey n z, rainy r ey n iy, raise r ey z, raised r ey z d, rally r ae l iy, ran r ae n, ranch r ae n ch
random r ae n d ax m, rang r ae ng, range r ey n jh, rank r ae ng k, rap r ae p, rapper r ae p er, rare r eh r
rarely r eh r l iy, rat r ae t, rate r ey t, rather r ae dh er, rattle r ae t ax l, rave r ey v, raven r ey v ax n
raw r ao, ray r ey, rays r ey z, razor r ey z er, reach r iy ch, reaching r iy ch ih ng, react r iy ae k t
reaction r iy ae k sh ax n, read r iy d, reader r iy d er, reading r iy d ih ng, ready r eh d iy, real r iy l
realize r iy ax l ay z, realized r iy ax l ay z d, reality r iy ae l ax t iy, really r ih l iy, realm r eh l m
reap r iy p, rear r ih r, reason r iy z ax n, reasons r iy z ax n z, rebel r eh b ax l, rebirth r iy b er th
recall r ih k ao l, receive r ax s iy v, recent r iy s ax n t, recipe r eh s ax p iy, reckless r eh k l ax s
recognize r eh k ax g n ay z, record r eh k er d, recover r ih k ah v er, red r eh d, redemption r ih d eh m p sh ax n
reef r iy f, reflect r ih f l eh k t, reflection r ih f l eh k sh ax n, refuse r ih f y uw z, regret r ih g r eh t
regrets r ih g r eh t s, reign r ey n, reject r ih jh eh k t, relate r ih l ey t, relationship r iy l ey sh ax n sh ih p
relax r ih l ae k s, release r iy l iy s, relief r ih l iy f, religion r ih l ih jh ax n, remain r ih m ey n
remains r ih m ey n z, remedy r eh m ax d iy, remember r ih m eh m b er, remembered r ih m eh m b er d
remembering r ih m eh m b er ih ng, remind r iy m ay n d, reminder r iy m ay n d er, remote r ih m ow t, remove r iy m uw v
rent r eh n t, repair r ih p eh r, repeat r ih p iy t, replace r iy p l ey s, reply r ih p l ay, report r iy p ao r t
rescue r eh s k y uw, resist r ih z ih s t, respect r ih s p eh k t, rest r eh s t, restless r eh s t l ax s, result r ih z ah l t
retire r iy t ay er, return r ih t er n, reunion r iy y uw n y ax n, reveal r ih v iy l, revenge r iy v eh n jh
revolution r eh v ax l uw sh ax n, reward r ih w ao r d, rhyme r ay m, rhymes r ay m z, rhythm r ih dh ax m, rib r ih b
ribbon r ih b ax n, rice r ay s, rich r ih ch, rid r ih d, ridden r ih d ax n, riddle r ih d ax l, ride r ay d
rider r ay d er, ridiculous r ih d ih k y ax l ax s, riding r ay d ih ng, rifle r ay f ax l, right r ay t, rights r ay t s
ring r ih ng, ringing r ih ng ih ng, rings r ih ng z, rio r iy ow, riot r ay ax t, rip r ih p, ripple r ih p ax l
rise r ay z, risen r ih z ax n, rises r ay z ih z, rising r ay z ih ng, risk r ih s k, ritual r ih ch uw ax l, rival r ay v ax l
river r ih v er, rivers r ih v er z, road r ow d, roads r ow d z, roam r ow m, roar r ao r, rob r aa b, robe r ow b
robert r aa b er t, robin r aa b ax n, robot r ow b aa t, rock r aa k, rocket r aa k ax t, rocking r aa k ih ng, rocks r aa k s
rocky r aa k iy, rode r ow d, rogue r ow g, role r ow l, roll r ow l, rolled r ow l d, rolling r ow l ih ng, rome r ow m
romance r ow m ae n s, romantic r ow m ae n t ih k, romeo r ow m iy ow, roof r uw f, rooftop r uw f t aa p, room r uw m
rooms r uw m z, root r uw t, roots r uw t s, rope r ow p, rosary r ow z er iy, rose r ow z, roses r ow z ax z
rosie r ow z iy, rotten r aa t ax n, rough r ah f, round r aw n d, 'round r aw n d, route r uw t, routine r uw t iy n
row r ow, royal r oy ax l, rub r ah b, ruby r uw b iy, rude r uw d, rug r ah g, ruin r uw ax n, ruined r uw ax n d
rule r uw l, rules r uw l z, rum r ah m, rumor r uw m er, rumors r uw m er z, run r ah n, runaway r ah n ax w ey
running r ah n ih ng, runs r ah n z, runway r ah n w ey, rush r ah sh, russia r ah sh ax, rust r ah s t, rusty r ah s t iy
ruthless r uw th l ax s
sacred s ey k r ax d, sacrifice s ae k r ax f ay s, sad s ae d, sadder s ae d er, saddest s ae d ax s t, saddle s ae d ax l
sadly s ae d l iy, sadness s ae d n ax s, safe s ey f, safely s ey f l iy, safety s ey f t iy, said s eh d, sail s ey l
sailing s ey l ih ng, sailor s ey l er, saint s ey n t, saints s ey n t s, sake s ey k, salad s ae l ax d, salary s ae l er iy
sale s ey l, salt s ao l t, salty s ao l t iy, salute s ax l uw t, salvation s ae l v ey sh ax n, sam s ae m, same s ey m
sammy s ae m iy, sanctuary s ae ng k ch uw eh r iy, sand s ae n d, sands s ae n d z, sandy s ae n d iy, sang s ae ng
sanity s ae n ax t iy, sank s ae ng k, santa s ae n t ax, sara s eh r ax, sarah s eh r ax, sat s ae t, satan s ey t ax n
satellite s ae t ax l ay t, satin s ae t ax n, satisfaction s ae t ax s f ae k sh ax n, satisfied s ae t ax s f ay d
satisfy s ae t ax s f ay, saturday s ae t er d ey, sauce s ao s, savage s ae v ax jh, save s ey v, saved s ey v d
saving s ey v ih ng, savior s ey v y er, saw s ao, say s ey, saying s ey ih ng, says s eh z, scale s k ey l, scar s k aa r
scare s k eh r, scared s k eh r d, scarf s k aa r f, scars s k aa r z, scary s k eh r iy, scatter s k ae t er
scattered s k ae t er d, scene s iy n, scenery s iy n er iy, scent s eh n t, schedule s k eh jh uh l, scheme s k iy m
school s k uw l, science s ay ax n s, scissors s ih z er z, scoop s k uw p, score s k ao r, scorpion s k ao r p iy ax n
scotland s k aa t l ax n d, scratch s k r ae ch, scream s k r iy m, screaming s k r iy m ih ng, screen s k r iy n
screw s k r uw, script s k r ih p t, scroll s k r ow l, sea s iy, seal s iy l, seams s iy m z, search s er ch
searching s er ch ih ng, seas s iy z, seashore s iy sh ao r, season s iy z ax n, seasons s iy z ax n z, seat s iy t
seattle s iy ae t ax l, second s eh k ax n d, seconds s eh k ax n d z, secret s iy k r ax t, secretly s iy k r ax t l iy
secrets s iy k r ax t s, security s ih k y uh r ax t iy, seduce s ih d uw s, see s iy, seed s iy d, seeds s iy d z
seeing s iy ih ng, seek s iy k, seeking s iy k ih ng, seem s iy m, seemed s iy m d, seems s iy m z, seen s iy n
sees s iy z, seize s iy z, seldom s eh l d ax m, select s ax l eh k t, self s eh l f, selfish s eh l f ih sh
sell s eh l, send s eh n d, sending s eh n d ih ng, sends s eh n d z, senior s iy n y er, sensation s eh n s ey sh ax n
sense s eh n s, senses s eh n s ax z, sensitive s eh n s ax t ih v, sent s eh n t, sentence s eh n t ax n s
sentimental s eh n t ax m eh n t ax l, separate s eh p er ey t, september s eh p t eh m b er, serenade s eh r ax n ey d
serenity s er eh n ax t iy, series s ih r iy z, serious s ih r iy ax s, seriously s ih r iy ax s l iy, serpent s er p ax n t
servant s er v ax n t, serve s er v, service s er v ax s, session s eh sh ax n, set s eh t, sets s eh t s, setting s eh t ih ng
settle s eh t ax l, seven s eh v ax n, seventeen s eh v ax n t iy n, seventh s eh v ax n th, seventy s eh v ax n t iy
several s eh v r ax l, severe s ax v ih r, sew s ow, sex s eh k s, sexy s eh k s iy, shade sh ey d, shades sh ey d z
shadow sh ae d ow, shadows sh ae d ow z, shady sh ey d iy, shake sh ey k, shaking sh ey k ih ng, shaky sh ey k iy
shall sh ae l, shallow sh ae l ow, shame sh ey m, shameless sh ey m l ax s, shape sh ey p, share sh eh r, shark sh aa r k
sharp sh aa r p, shatter sh ae t er, shattered sh ae t er d, shave sh ey v, she sh iy, she'd sh iy d, she'll sh iy l
she's sh iy z, shed sh eh d, sheep sh iy p, sheet sh iy t, sheets sh iy t s, shelf sh eh l f, shell sh eh l, shelter sh eh l t er
shepherd sh eh p er d, sheriff sh eh r ax f, shield sh iy l d, shift sh ih f t, shimmer sh ih m er, shine sh ay n
shines sh ay n z, shining sh ay n ih ng, shiny sh ay n iy, ship sh ih p, ships sh ih p s, shirt sh er t, shit sh ih t
shiver sh ih v er, shock sh aa k, shocked sh aa k t, shoe sh uw, shoes sh uw z, shone sh ow n, shook sh uh k, shoot sh uw t
shooting sh uw t ih ng, shop sh aa p, shopping sh aa p ih ng, shore sh ao r, short sh ao r t, shot sh aa t, shots sh aa t s
should sh uh d, should've sh uh d ax v, shoulder sh ow l d er, shoulders sh ow l d er z, shouldn't sh uh d ax n t
shout sh aw t, shouting sh aw t ih ng, shove sh ah v, show sh ow, showed sh ow d, shower sh aw er, showing sh ow ih ng
shown sh ow n, shows sh ow z, shut sh ah t, shy sh ay, sick s ih k, side s ay d, sides s ay d z, sidewalk s ay d w ao k
sigh s ay, sighs s ay z, sight s ay t, sign s ay n, signal s ih g n ax l, signs s ay n z, silence s ay l ax n s
silent s ay l ax n t, silently s ay l ax n t l iy, silhouette s ih l uw eh t, silk s ih l k, silly s ih l iy
silver s ih l v er, similar s ih m ax l er, simple s ih m p ax l, simply s ih m p l iy, sin s ih n, since s ih n s
sincere s ih n s ih r, sincerely s ih n s ih r l iy, sing s ih ng, singer s ih ng er, singing s ih ng ih ng, single s ih ng g ax l
sings s ih ng z, sink s ih ng k, sinking s ih ng k ih ng, sinner s ih n er, sins s ih n z, sip s ih p, sir s er
siren s ay r ax n, sister s ih s t er, sisters s ih s t er z, sit s ih t, site s ay t, sits s ih t s, sitting s ih t ih ng
situation s ih ch uw ey sh ax n, six s ih k s, sixteen s ih k s t iy n, sixth s ih k s th, sixty s ih k s t iy, size s ay z
skate s k ey t, skeleton s k eh l ax t ax n, sketch s k eh ch, ski s k iy, skies s k ay z, skill s k ih l, skin s k ih n
skinny s k ih n iy, skip s k ih p, skirt s k er t, skull s k ah l, sky s k ay, skyline s k ay l ay n, skyscraper s k ay s k r ey p er
slam s l ae m, slap s l ae p, slave s l ey v, slay s l ey, sled s l eh d, sleep s l iy p, sleeping s l iy p ih ng
sleepless s l iy p l ax s, sleeps s l iy p s, sleepy s l iy p iy, sleeve s l iy v, slept s l eh p t, slice s l ay s
slid s l ih d, slide s l ay d, slight s l ay t, slightly s l ay t l iy, slim s l ih m, slip s l ih p, slipped s l ih p t
slippery s l ih p er iy, slipping s l ih p ih ng, slow s l ow, slowly s l ow l iy, slumber s l ah m b er, sly s l ay
small s m ao l, smart s m aa r t, smash s m ae sh, smell s m eh l, smells s m eh l z, smile s m ay l, smiled s m ay l d
smiles s m ay l z, smiling s m ay l ih ng, smoke s m ow k, smoking s m ow k ih ng, smooth s m uw dh, snake s n ey k
snap s n ae p, sneak s n iy k, sneakers s n iy k er z, snow s n ow, snowflake s n ow f l ey k, snowflakes s n ow f l ey k s
snowman s n ow m ae n, so s ow, soak s ow k, soaked s ow k t, soap s ow p, soar s ao r, sob s aa b, sober s ow b er
soccer s aa k er, social s ow sh ax l, society s ax s ay ax t iy, socks s aa k s, soda s ow d ax, sofa s ow f ax
soft s ao f t, softer s ao f t er, softly s ao f t l iy, soil s oy l, sold s ow l d, soldier s ow l jh er, soldiers s ow l jh er z
sole s ow l, solid s aa l ax d, solitude s aa l ax t uw d, solo s ow l ow, solution s ax l uw sh ax n, solve s aa l v
some s ah m, somebody s ah m b aa d iy, someday s ah m d ey, somehow s ah m hh aw, someone s ah m w ah n
someplace s ah m p l ey s, something s ah m th ih ng, sometime s ah m t ay m, sometimes s ah m t ay m z
somewhat s ah m w ah t, somewhere s ah m w eh r, son s ah n, song s ao ng, songs s ao ng z, sons s ah n z, soon s uw n
sooner s uw n er, soothe s uw dh, sorrow s aa r ow, sorrows s aa r ow z, sorry s aa r iy, sort s ao r t, soul s ow l
soulmate s ow l m ey t, souls s ow l z, sound s aw n d, sounds s aw n d z, soundtrack s aw n d t r ae k, soup s uw p
sour s aw er, source s ao r s, south s aw th, southern s ah dh er n, space s p ey s, spaceship s p ey s sh ih p
spaces s p ey s ax z, spain s p ey n, spare s p eh r, spark s p aa r k, sparkle s p aa r k ax l, sparkling s p aa r k l ih ng
sparks s p aa r k s, sparrow s p eh r ow, speak s p iy k, speaker s p iy k er, speaking s p iy k ih ng, speaks s p iy k s
special s p eh sh ax l, speech s p iy ch, speechless s p iy ch l ax s, speed s p iy d, spell s p eh l, spend s p eh n d
spent s p eh n t, spice s p ay s, spider s p ay d er, spill s p ih l, spin s p ih n, spine s p ay n, spinning s p ih n ih ng
spiral s p ay r ax l, spirit s p ih r ax t, spirits s p ih r ax t s, spiritual s p ih r ih ch uw ax l, spit s p ih t
spite s p ay t, splash s p l ae sh, splendid s p l eh n d ax d, split s p l ih t, spoke s p ow k, spoken s p ow k ax n
sponge s p ah n jh, spoon s p uw n, sport s p ao r t, sports s p ao r t s, spot s p aa t, spotlight s p aa t l ay t
spread s p r eh d, spring s p r ih ng, sprinkle s p r ih ng k ax l, spy s p ay, square s k w eh r, squeeze s k w iy z
stab s t ae b, stable s t ey b ax l, stack s t ae k, stadium s t ey d iy ax m, staff s t ae f, stage s t ey jh
stain s t ey n, stair s t eh r, stairs s t eh r z, stairway s t eh r w ey, stake s t ey k, stand s t ae n d
standing s t ae n d ih ng, stands s t ae n d z, star s t aa r, stardust s t aa r d ah s t, stare s t eh r, staring s t eh r ih ng
starlight s t aa r l ay t, starry s t aa r iy, stars s t aa r z, start s t aa r t, started s t aa r t ih d, starting s t aa r t ih ng
starts s t aa r t s, starve s t aa r v, state s t ey t, states s t ey t s, station s t ey sh ax n, statue s t ae ch uw
stay s t ey, stayed s t ey d, staying s t ey ih ng, stays s t ey z, steady s t eh d iy, steal s t iy l, stealing s t iy l ih ng
steam s t iy m, steel s t iy l, steep s t iy p, steer s t ih r, stem s t eh m, step s t eh p, steps s t eh p s
stereo s t eh r iy ow, steve s t iy v, stick s t ih k, sticky s t ih k iy, stiff s t ih f, still s t ih l, sting s t ih ng
stir s t er, stitch s t ih ch, stock s t aa k, stole s t ow l, stolen s t ow l ax n, stomach s t ah m ax k, stone s t ow n
stones s t ow n z, stood s t uh d, stop s t aa p, stopped s t aa p t, stopping s t aa p ih ng, stops s t aa p s
store s t ao r, stories s t ao r iy z, storm s t ao r m, storms s t ao r m z, stormy s t ao r m iy, story s t ao r iy
straight s t r ey t, strain s t r ey n, strange s t r ey n jh, stranger s t r ey n jh er, strangers s t r ey n jh er z
strawberry s t r ao b eh r iy, stray s t r ey, stream s t r iy m, street s t r iy t, streets s t r iy t s, strength s t r eh ng k th
stress s t r eh s, stretch s t r eh ch, strike s t r ay k, string s t r ih ng, strings s t r ih ng z, strip s t r ih p
stripes s t r ay p s, stroke s t r ow k, strong s t r ao ng, stronger s t r ao ng g er, strongest s t r ao ng g ax s t
struck s t r ah k, struggle s t r ah g ax l, stuck s t ah k, student s t uw d ax n t, studio s t uw d iy ow, study s t ah d iy
stuff s t ah f, stumble s t ah m b ax l, stupid s t uw p ax d, style s t ay l, subtle s ah t ax l, suburb s ah b er b
subway s ah b w ey, succeed s ax k s iy d, success s ax k s eh s, such s ah ch, suck s ah k, sudden s ah d ax n
suddenly s ah d ax n l iy, suffer s ah f er, suffering s ah f er ih ng, sugar sh uh g er, suicide s uw ax s ay d
suit s uw t, suitcase s uw t k ey s, sum s ah m, summer s ah m er, summertime s ah m er t ay m, sun s ah n
sunday s ah n d ey, sunflower s ah n f l aw er, sung s ah ng, sunglasses s ah n g l ae s ax z, sunk s ah ng k
sunlight s ah n l ay t, sunny s ah n iy, sunrise s ah n r ay z, suns s ah n z, sunset s ah n s eh t, sunshine s ah n sh ay n
super s uw p er, superhero s uw p er hh ih r ow, superman s uw p er m ae n, superstar s uw p er s t aa r, supply s ax p l ay
support s ax p ao r t, suppose s ax p ow z, supposed s ax p ow z d, sure sh uh r, surely sh uh r l iy, surf s er f
surface s er f ax s, surgery s er jh er iy, surprise s er p r ay z, surprised s er p r ay z d, surrender s er eh n d er
surround s er aw n d, survive s er v ay v, survivor s er v ay v er, susan s uw z ax n, suspect s ax s p eh k t, swallow s w aa l ow
swan s w aa n, swear s w eh r, sweat s w eh t, sweater s w eh t er, sweep s w iy p, sweet s w iy t, sweeter s w iy t er
sweetest s w iy t ax s t, sweetheart s w iy t hh aa r t, sweetie s w iy t iy, sweetly s w iy t l iy, sweetness s w iy t n ax s
swept s w eh p t, swim s w ih m, swimming s w ih m ih ng, swing s w ih ng, switch s w ih ch, sword s ao r d, swore s w ao r
sworn s w ao r n, symbol s ih m b ax l, symphony s ih m f ax n iy, symptom s ih m p t ax m, syndrome s ih n d r ow m, system s ih s t ax m
`);
D.push(`
table t ey b ax l, tables t ey b ax l z, taboo t ae b uw, tackle t ae k ax l, tag t ae g, tail t ey l
take t ey k, taken t ey k ax n, takes t ey k s, taking t ey k ih ng, tale t ey l, talent t ae l ax n t, tales t ey l z
talk t ao k, talked t ao k t, talking t ao k ih ng, talks t ao k s, tall t ao l, taller t ao l er, tambourine t ae m b er iy n
tame t ey m, tan t ae n, tangerine t ae n jh er iy n, tangle t ae ng g ax l, tangled t ae ng g ax l d, tango t ae ng g ow
tank t ae ng k, tap t ae p, tape t ey p, target t aa r g ax t, task t ae s k, taste t ey s t, tasted t ey s t ih d
tattoo t ae t uw, tattoos t ae t uw z, taught t ao t, tax t ae k s, taxi t ae k s iy, taylor t ey l er, tea t iy
teach t iy ch, teacher t iy ch er, team t iy m, tear t ih r, teardrop t ih r d r aa p, teardrops t ih r d r aa p s
tears t ih r z, tease t iy z, technology t eh k n aa l ax jh iy, teddy t eh d iy, teen t iy n, teenage t iy n ey jh
teenager t iy n ey jh er, teeth t iy th, telephone t eh l ax f ow n, television t eh l ax v ih zh ax n, tell t eh l
telling t eh l ih ng, tells t eh l z, temper t eh m p er, temperature t eh m p r ax ch er, temple t eh m p ax l
temporary t eh m p er eh r iy, temptation t eh m p t ey sh ax n, ten t eh n, tender t eh n d er, tenderly t eh n d er l iy
tenderness t eh n d er n ax s, tennessee t eh n ax s iy, tennis t eh n ax s, tense t eh n s, tension t eh n sh ax n
tent t eh n t, tenth t eh n th, term t er m, terms t er m z, terrible t eh r ax b ax l, terrified t eh r ax f ay d
territory t eh r ax t ao r iy, terror t eh r er, test t eh s t, texas t eh k s ax s, text t eh k s t, than dh ae n
thank th ae ng k, thankful th ae ng k f ax l, thanks th ae ng k s, that dh ae t, that's dh ae t s, the dh ax
thee dh iy, theater th iy ax t er, theatre th iy ax t er, their dh eh r, theirs dh eh r z, them dh eh m, theme th iy m
themselves dh eh m s eh l v z, then dh eh n, theory th ih r iy, therapy th eh r ax p iy, there dh eh r, there's dh eh r z
therefore dh eh r f ao r, these dh iy z, they dh ey, they'd dh ey d, they'll dh ey l, they're dh eh r, they've dh ey v
thick th ih k, thief th iy f, thieves th iy v z, thigh th ay, thin th ih n, thing th ih ng, things th ih ng z, think th ih ng k
thinking th ih ng k ih ng, thinks th ih ng k s, third th er d, thirst th er s t, thirsty th er s t iy, thirteen th er t iy n
thirty th er t iy, this dh ih s, thorn th ao r n, thorns th ao r n z, those dh ow z, thou dh aw, though dh ow, thought th ao t
thoughts th ao t s, thousand th aw z ax n d, thousands th aw z ax n d z, thread th r eh d, threat th r eh t, three th r iy
threw th r uw, thrill th r ih l, thriller th r ih l er, throat th r ow t, throne th r ow n, through th r uw
throughout th r uw aw t, throw th r ow, throwing th r ow ih ng, thrown th r ow n, thru th r uw, thumb th ah m
thunder th ah n d er, thunderstorm th ah n d er s t ao r m, thursday th er z d ey, thus dh ah s, thy dh ay, tick t ih k
ticket t ih k ax t, tickets t ih k ax t s, ticking t ih k ih ng, tickle t ih k ax l, tide t ay d, tides t ay d z, tie t ay
tied t ay d, tiger t ay g er, tight t ay t, tighter t ay t er, tightly t ay t l iy, 'til t ih l, til t ih l, till t ih l
timber t ih m b er, time t ay m, timeless t ay m l ax s, timer t ay m er, times t ay m z, timing t ay m ih ng, tin t ih n
tiny t ay n iy, tip t ih p, tiptoe t ih p t ow, tire t ay er, tired t ay er d, tissue t ih sh uw, title t ay t ax l
to t uw, toast t ow s t, today t ax d ey, toe t ow, toes t ow z, together t ax g eh dh er, toilet t oy l ax t
token t ow k ax n, tokyo t ow k iy ow, told t ow l d, tom t aa m, tomb t uw m, tommy t aa m iy, tomorrow t ax m aa r ow
tone t ow n, tongue t ah ng, tonight t ax n ay t, tony t ow n iy, too t uw, took t uh k, tool t uw l, tools t uw l z
tooth t uw th, top t aa p, topic t aa p ih k, torch t ao r ch, tore t ao r, torn t ao r n, tornado t ao r n ey d ow
torture t ao r ch er, toss t ao s, total t ow t ax l, totally t ow t ax l iy, touch t ah ch, touched t ah ch t
touching t ah ch ih ng, tough t ah f, tour t uh r, toward t ax w ao r d, towards t ax w ao r d z, towel t aw ax l
tower t aw er, towers t aw er z, town t aw n, toxic t aa k s ih k, toy t oy, toys t oy z, trace t r ey s, track t r ae k
tracks t r ae k s, trade t r ey d, tradition t r ax d ih sh ax n, traffic t r ae f ih k, tragedy t r ae jh ax d iy
tragic t r ae jh ih k, trail t r ey l, train t r ey n, trains t r ey n z, traitor t r ey t er, trance t r ae n s
transform t r ae n s f ao r m, trap t r ae p, trapped t r ae p t, trash t r ae sh, trauma t r ao m ax, travel t r ae v ax l
traveler t r ae v ax l er, traveling t r ae v ax l ih ng, tray t r ey, treasure t r eh zh er, treat t r iy t, tree t r iy
trees t r iy z, tremble t r eh m b ax l, trembling t r eh m b l ih ng, trend t r eh n d, trial t r ay ax l, tribe t r ay b
trick t r ih k, tricks t r ih k s, tried t r ay d, tries t r ay z, trigger t r ih g er, trip t r ih p, trippin' t r ih p ih n
triumph t r ay ax m f, trophy t r ow f iy, tropical t r aa p ih k ax l, trouble t r ah b ax l, troubled t r ah b ax l d
troubles t r ah b ax l z, truck t r ah k, true t r uw, truly t r uw l iy, trumpet t r ah m p ax t, trunk t r ah ng k
trust t r ah s t, trusted t r ah s t ih d, truth t r uw th, truths t r uw th s, try t r ay, trying t r ay ih ng
tub t ah b, tube t uw b, tuesday t uw z d ey, tulip t uw l ax p, tumble t ah m b ax l, tune t uw n, tunnel t ah n ax l
turn t er n, turned t er n d, turning t er n ih ng, turns t er n z, turtle t er t ax l, tv t iy v iy, twelve t w eh l v
twenty t w eh n t iy, twice t w ay s, twilight t w ay l ay t, twin t w ih n, twinkle t w ih ng k ax l, twins t w ih n z
twist t w ih s t, twisted t w ih s t ih d, two t uw, type t ay p, typical t ih p ax k ax l
ugly ah g l iy, uh ah, uh-huh ah hh ah, ultimate ah l t ax m ax t, ultraviolet ah l t r ax v ay ax l ax t, umbrella ah m b r eh l ax
unable ah n ey b ax l, unbreakable ah n b r ey k ax b ax l, uncle ah ng k ax l, under ah n d er, underground ah n d er g r aw n d
underneath ah n d er n iy th, understand ah n d er s t ae n d, understanding ah n d er s t ae n d ih ng, understood ah n d er s t uh d
underwater ah n d er w ao t er, undo ah n d uw, undone ah n d ah n, unfair ah n f eh r, unforgettable ah n f er g eh t ax b ax l
unholy ah n hh ow l iy, uniform y uw n ax f ao r m, union y uw n y ax n, unique y uw n iy k, unit y uw n ax t, unite y uw n ay t
united y uw n ay t ih d, universe y uw n ax v er s, university y uw n ax v er s ax t iy, unknown ah n n ow n, unless ax n l eh s
unlock ah n l aa k, unreal ah n r iy l, unspoken ah n s p ow k ax n, unstoppable ah n s t aa p ax b ax l, until ax n t ih l
unto ah n t uw, unusual ah n y uw zh uw ax l, up ah p, upon ax p aa n, upper ah p er, upset ax p s eh t, upside ah p s ay d
upstairs ax p s t eh r z, uptown ah p t aw n, urban er b ax n, urge er jh, urgent er jh ax n t, us ah s, usa y uw eh s ey
use y uw z, used y uw z d, useless y uw s l ax s, using y uw z ih ng, usual y uw zh ax w ax l, usually y uw zh ax w ax l iy
utopia y uw t ow p iy ax
vacation v ey k ey sh ax n, vacuum v ae k y uw m, vague v ey g, vain v ey n, valentine v ae l ax n t ay n, valley v ae l iy
value v ae l y uw, vampire v ae m p ay er, van v ae n, vanilla v ax n ih l ax, vanish v ae n ih sh, vanity v ae n ax t iy
vapor v ey p er, various v eh r iy ax s, vase v ey s, vast v ae s t, vegas v ey g ax s, vegetable v eh jh t ax b ax l
veil v ey l, vein v ey n, veins v ey n z, velvet v eh l v ax t, vendetta v eh n d eh t ax, venom v eh n ax m, venus v iy n ax s
verse v er s, version v er zh ax n, very v eh r iy, vessel v eh s ax l, vibe v ay b, vibes v ay b z, vibration v ay b r ey sh ax n
vice v ay s, victim v ih k t ax m, victory v ih k t er iy, video v ih d iy ow, view v y uw, villain v ih l ax n
village v ih l ax jh, vine v ay n, vinegar v ih n ax g er, vintage v ih n t ih jh, vinyl v ay n ax l, violence v ay ax l ax n s
violent v ay ax l ax n t, violet v ay ax l ax t, violin v ay ax l ih n, virgin v er jh ax n, virtual v er ch uw ax l
virtue v er ch uw, virus v ay r ax s, vision v ih zh ax n, visions v ih zh ax n z, visit v ih z ax t, visitor v ih z ax t er
vital v ay t ax l, vivid v ih v ax d, vocal v ow k ax l, vodka v aa d k ax, voice v oy s, voices v oy s ax z, void v oy d
volcano v aa l k ey n ow, volume v aa l y uw m, vote v ow t, vow v aw, vows v aw z, voyage v oy ax jh, vulnerable v ah l n er ax b ax l
wade w ey d, wage w ey jh, wagon w ae g ax n, waist w ey s t, wait w ey t, waited w ey t ih d, waiting w ey t ih ng
waits w ey t s, wake w ey k, waking w ey k ih ng, walk w ao k, walked w ao k t, walking w ao k ih ng, walks w ao k s
wall w ao l, wallet w ao l ax t, walls w ao l z, waltz w ao l t s, wander w aa n d er, wanderer w aa n d er er
wandering w aa n d er ih ng, wanna w aa n ax, want w aa n t, wanted w aa n t ih d, wanting w aa n t ih ng, wants w aa n t s
war w ao r, ward w ao r d, warm w ao r m, warmer w ao r m er, warmth w ao r m th, warn w ao r n, warning w ao r n ih ng
warrior w ao r iy er, warriors w ao r iy er z, wars w ao r z, was w aa z, wash w aa sh, washed w aa sh t, washington w aa sh ih ng t ax n
wasn't w aa z ax n t, waste w ey s t, wasted w ey s t ih d, wasting w ey s t ih ng, watch w aa ch, watched w aa ch t
watching w aa ch ih ng, water w ao t er, waterfall w ao t er f ao l, waters w ao t er z, wave w ey v, waves w ey v z
wax w ae k s, way w ey, ways w ey z, we w iy, we'd w iy d, we'll w iy l, we're w ih r, we've w iy v, weak w iy k
weakness w iy k n ax s, wealth w eh l th, weapon w eh p ax n, wear w eh r, wearing w eh r ih ng, weary w ih r iy
weather w eh dh er, weave w iy v, web w eh b, wedding w eh d ih ng, wednesday w eh n z d ey, weed w iy d, week w iy k
weekend w iy k eh n d, weeks w iy k s, weep w iy p, weeping w iy p ih ng, weigh w ey, weight w ey t, weird w ih r d
welcome w eh l k ax m, well w eh l, went w eh n t, wept w eh p t, were w er, weren't w er ax n t, west w eh s t
western w eh s t er n, wet w eh t, whale w ey l, what w ah t, what's w ah t s, whatever w ah t eh v er, wheat w iy t
wheel w iy l, wheels w iy l z, when w eh n, whenever w eh n eh v er, where w eh r, where's w eh r z, wherever w eh r eh v er
whether w eh dh er, which w ih ch, while w ay l, whimper w ih m p er, whip w ih p, whirl w er l, whirlwind w er l w ih n d
whiskey w ih s k iy, whisper w ih s p er, whispered w ih s p er d, whispering w ih s p er ih ng, whispers w ih s p er z
whistle w ih s ax l, white w ay t, who hh uw, who's hh uw z, whoa w ow, whoever hh uw eh v er, whole hh ow l
wholehearted hh ow l hh aa r t ih d, whom hh uw m, whoo w uw, whose hh uw z, why w ay, wicked w ih k ax d, wide w ay d
widow w ih d ow, wife w ay f, wifey w ay f iy, wig w ih g, wild w ay l d, wilderness w ih l d er n ax s, wildest w ay l d ax s t
wildfire w ay l d f ay er, wildflower w ay l d f l aw er, will w ih l, william w ih l y ax m, willing w ih l ih ng, willow w ih l ow
win w ih n, wind w ih n d, window w ih n d ow, windows w ih n d ow z, winds w ih n d z, windy w ih n d iy, wine w ay n
wing w ih ng, wings w ih ng z, wink w ih ng k, winner w ih n er, winning w ih n ih ng, winter w ih n t er, wipe w ay p
wire w ay er, wires w ay er z, wisdom w ih z d ax m, wise w ay z, wish w ih sh, wished w ih sh t, wishes w ih sh ax z
wishing w ih sh ih ng, wit w ih t, witch w ih ch, with w ih dh, within w ih dh ih n, without w ih th aw t, witness w ih t n ax s
wives w ay v z, woah w ow, woke w ow k, wolf w uh l f, wolves w uh l v z, woman w uh m ax n, women w ih m ax n, won w ah n
won't w ow n t, wonder w ah n d er, wondered w ah n d er d, wonderful w ah n d er f ax l, wonderland w ah n d er l ae n d
wondering w ah n d er ih ng, wonders w ah n d er z, wood w uh d, wooden w uh d ax n, woods w uh d z, woo w uw, wool w uh l
word w er d, words w er d z, wore w ao r, work w er k, worked w er k t, worker w er k er, working w er k ih ng, works w er k s
world w er l d, worlds w er l d z, worldwide w er l d w ay d, worm w er m, worn w ao r n, worried w er iy d, worry w er iy
worse w er s, worship w er sh ax p, worst w er s t, worth w er th, worthless w er th l ax s, worthy w er dh iy, would w uh d
would've w uh d ax v, wouldn't w uh d ax n t, wound w uw n d, wounded w uw n d ih d, wounds w uw n d z, wow w aw
wrap r ae p, wrapped r ae p t, wreck r eh k, wrist r ih s t, write r ay t, writer r ay t er, writing r ay t ih ng, written r ih t ax n
wrong r ao ng, wrote r ow t
x eh k s, xmas k r ih s m ax s, xo eh k s ow
y'all y ao l, ya y ax, yacht y aa t, yard y aa r d, yawn y ao n, yay y ey, yeah y ae, year y ih r, years y ih r z
yearn y er n, yearning y er n ih ng, yell y eh l, yellow y eh l ow, yes y eh s, yesterday y eh s t er d ey
yesterdays y eh s t er d ey z, yet y eh t, yo y ow, yoga y ow g ax, you y uw, you'd y uw d, you'll y uw l, you're y uh r
you've y uw v, young y ah ng, younger y ah ng g er, youngest y ah ng g ax s t, your y ao r, yours y ao r z, yourself y er s eh l f
yourselves y er s eh l v z, youth y uw th, yup y ah p, yuh y ah
zebra z iy b r ax, zero z ih r ow, zeros z ih r ow z, zip z ih p, zipper z ih p er, zodiac z ow d iy ae k, zombie z aa m b iy
zone z ow n, zones z ow n z, zoo z uw, zoom z uw m
`);
D.push(`
academic ae k ax d eh m ih k, accelerate ae k s eh l er ey t, accessory ae k s eh s er iy, accommodate ax k aa m ax d ey t
accurate ae k y er ax t, acknowledge ae k n aa l ih jh, acquaintance ax k w ey n t ax n s, acrobat ae k r ax b ae t
activate ae k t ax v ey t, activity ae k t ih v ax t iy, adequate ae d ax k w ax t, adjective ae jh ih k t ih v
administration ax d m ih n ih s t r ey sh ax n, admission ax d m ih sh ax n, adopt ax d aa p t, adorn ax d ao r n
advent ae d v eh n t, adverb ae d v er b, adversary ae d v er s eh r iy, advertise ae d v er t ay z
advertisement ae d v er t ay z m ax n t, advocate ae d v ax k ax t, aerial eh r iy ax l, affectionate ax f eh k sh ax n ax t
agency ey jh ax n s iy, agenda ax jh eh n d ax, aggression ax g r eh sh ax n, agriculture ae g r ih k ah l ch er, ahoy ax hh oy
aide ey d, ailment ey l m ax n t, alcove ae l k ow v, algebra ae l jh ax b r ax, align ax l ay n, allergic ax l er jh ih k
allergy ae l er jh iy, alligator ae l ax g ey t er, allocate ae l ax k ey t, alloy ae l oy, almond aa m ax n d, alpine ae l p ay n
alternative ao l t er n ax t ih v, aluminium ae l y uw m ih n iy ax m, aluminum ax l uw m ax n ax m, ambassador ae m b ae s ax d er
ambiguous ae m b ih g y uw ax s, ambitious ae m b ih sh ax s, amend ax m eh n d, amnesty ae m n ax s t iy, amoeba ax m iy b ax
amplify ae m p l ax f ay, analyst ae n ax l ax s t, analyze ae n ax l ay z, anatomy ax n ae t ax m iy, ancestor ae n s eh s t er
anchorage ae ng k er ih jh, angst aa ng s t, animate ae n ax m ey t, animation ae n ax m ey sh ax n, annex ae n eh k s
annihilate ax n ay ax l ey t, anoint ax n oy n t, antelope ae n t ax l ow p, anthology ae n th aa l ax jh iy
antibiotic ae n t iy b ay aa t ih k, antidote ae n t ih d ow t, antler ae n t l er, anvil ae n v ax l, apartheid ax p aa r t ay t
apparel ax p ae r ax l, apparent ax p eh r ax n t, appetizer ae p ax t ay z er, appliance ax p l ay ax n s, applicant ae p l ax k ax n t
application ae p l ax k ey sh ax n, appoint ax p oy n t, apprentice ax p r eh n t ax s, approve ax p r uw v, approximate ax p r aa k s ax m ax t
apricot ey p r ax k aa t, aquarium ax k w eh r iy ax m, arbitrary aa r b ax t r eh r iy, arc aa r k, archaeology aa r k iy aa l ax jh iy
archery aa r ch er iy, architecture aa r k ax t eh k ch er, archive aa r k ay v, aristocracy eh r ax s t aa k r ax s iy
armada aa r m aa d ax, armadillo aa r m ax d ih l ow, armistice aa r m ax s t ax s, arouse er aw z, array er ey
arrogance eh r ax g ax n s, arsonist aa r s ax n ih s t, artillery aa r t ih l er iy, artisan aa r t ax z ax n, ascent ax s eh n t
aspen ae s p ax n, assemble ax s eh m b ax l, assess ax s eh s, assign ax s ay n, assignment ax s ay n m ax n t
assistant ax s ih s t ax n t, associate ax s ow s iy ey t, association ax s ow s iy ey sh ax n, assortment ax s ao r t m ax n t
assumption ax s ah m p sh ax n, assurance ax sh uh r ax n s, asteroid ae s t er oy d, asthma ae z m ax, astronomy ax s t r aa n ax m iy
athletic ae th l eh t ih k, atlantis ax t l ae n t ax s, attain ax t ey n, attendant ax t eh n d ax n t, attendance ax t eh n d ax n s
attest ax t eh s t, attorney ax t er n iy, attribute ae t r ax b y uw t, auditorium aa d ax t ao r iy ax m, autism ao t ih z ax m
automatic ao t ax m ae t ih k, autonomy ao t aa n ax m iy, avocado ae v ax k aa d ow, avid ae v ax d, axle ae k s ax l
babble b ae b ax l, babysit b ey b iy s ih t, badminton b ae d m ih n t ax n, bagel b ey g ax l, bakery b ey k er iy, balm b aa m
bandana b ae n d ae n ax, banquet b ae ng k w ax t, barbecue b aa r b ih k y uw, barber b aa r b er, barbed b aa r b d
barley b aa r l iy, barracks b ae r ax k s, barricade b ae r ax k ey d, basil b ey z ax l, bayou b ay uw, bazaar b ax z aa r
beagle b iy g ax l, beak b iy k, beanie b iy n iy, beaver b iy v er, beehive b iy hh ay v, beige b ey zh, belch b eh l ch
bellow b eh l ow, benevolent b ax n eh v ax l ax n t, berserk b er s er k, beverage b eh v er ih jh, bias b ay ax s
bicker b ih k er, binary b ay n er iy, binoculars b ax n aa k y ax l er z, biography b ay aa g r ax f iy, birch b er ch
bishop b ih sh ax p, bison b ay s ax n, blacksmith b l ae k s m ih th, bladder b l ae d er, blanch b l ae n ch, bland b l ae n d
blasphemy b l ae s f ax m iy, bleak b l iy k, blemish b l eh m ih sh, blimp b l ih m p, blister b l ih s t er
blizzard b l ih z er d, bloat b l ow t, blog b l aa g, blot b l aa t, blouse b l aw s, blunder b l ah n d er, blunt b l ah n t
boar b ao r, bogus b ow g ax s, bolster b ow l s t er, bombard b aa m b aa r d, bonnet b aa n ax t, bonsai b aa n s ay
booklet b uh k l ax t, borough b er ow, bosom b uh z ax m, botanical b ax t ae n ax k ax l, boulder b ow l d er
boutique b uw t iy k, boycott b oy k aa t, bracket b r ae k ax t, bran b r ae n, bravado b r ax v aa d ow, brawl b r ao l
breach b r iy ch, breadth b r eh d th, bribery b r ay b er iy, bridal b r ay d ax l, bridesmaid b r ay d z m ey d
brigade b r ax g ey d, brisk b r ih s k, brittle b r ih t ax l, broccoli b r aa k ax l iy, brochure b r ow sh uh r
bronco b r aa ng k ow, brood b r uw d, broth b r ao th, brownie b r aw n iy, browse b r aw z, brunch b r ah n ch
brunette b r uw n eh t, brute b r uw t, buddha b uw d ax, buffet b ax f ey, bugle b y uw g ax l, bulky b ah l k iy
bumblebee b ah m b ax l b iy, bungalow b ah ng g ax l ow, bunk b ah ng k, buoy b uw iy, bureau b y uh r ow, burglar b er g l er
burrito b er iy t ow, bushel b uh sh ax l, bustle b ah s ax l, butler b ah t l er
cabbage k ae b ax jh, cadet k ax d eh t, caffeine k ae f iy n, calculate k ae l k y ax l ey t, calculator k ae l k y ax l ey t er
calf k ae f, caliber k ae l ax b er, calligraphy k ax l ih g r ax f iy, calorie k ae l er iy, camel k ae m ax l
camouflage k ae m ax f l aa zh, candid k ae n d ax d, candidate k ae n d ax d ey t, canine k ey n ay n, canister k ae n ax s t er
canopy k ae n ax p iy, cantaloupe k ae n t ax l ow p, capitol k ae p ax t ax l, cappuccino k ae p ax ch iy n ow, capsule k ae p s ax l
caption k ae p sh ax n, captivate k ae p t ax v ey t, carbon k aa r b ax n, cardigan k aa r d ax g ax n, cardinal k aa r d ax n ax l
caribbean k eh r ax b iy ax n, carnivore k aa r n ax v ao r, carpenter k aa r p ax n t er, carton k aa r t ax n
cartridge k aa r t r ih jh, cascade k ae s k ey d, cashier k ae sh ih r, casket k ae s k ax t, casserole k ae s er ow l
cassette k ax s eh t, caste k ae s t, casualty k ae zh ax w ax l t iy, catalog k ae t ax l ao g, catapult k ae t ax p ah l t
cater k ey t er, cauliflower k aa l ax f l aw er, caution k aa sh ax n, cautious k aa sh ax s, cavalry k ae v ax l r iy
cavern k ae v er n, cavity k ae v ax t iy, cease s iy s, cedar s iy d er, celery s eh l er iy, celtic k eh l t ih k
census s eh n s ax s, ceramic s er ae m ih k, certificate s er t ih f ih k ax t, chalice ch ae l ax s, chamber ch ey m b er
chameleon k ax m iy l iy ax n, champ ch ae m p, chandelier sh ae n d ax l ih r, chaplain ch ae p l ax n, charcoal ch aa r k ow l
chariot ch eh r iy ax t, charisma k er ih z m ax, chauffeur sh ow f er, cheddar ch eh d er, cheetah ch iy t ax, chemist k eh m ax s t
cherub ch eh r ax b, chestnut ch eh s n ah t, chickpea ch ih k p iy, chili ch ih l iy, chimpanzee ch ih m p ae n z iy
chipmunk ch ih p m ah ng k, chisel ch ih z ax l, chlorine k l ao r iy n, cholesterol k ax l eh s t er ao l, chowder ch aw d er
chronicle k r aa n ax k ax l, chubby ch ah b iy, chuckle ch ah k ax l, chunk ch ah ng k, cider s ay d er, cinnamon s ih n ax m ax n
circuit s er k ax t, circulate s er k y ax l ey t, citrus s ih t r ax s, civilian s ax v ih l y ax n, civilization s ih v ax l ax z ey sh ax n
clam k l ae m, clamp k l ae m p, clan k l ae n, clarinet k l eh r ax n eh t, clasp k l ae s p, classify k l ae s ax f ay
clatter k l ae t er, clause k l ao z, clench k l eh n ch, clergy k l er jh iy, clerk k l er k, client k l ay ax n t
climax k l ay m ae k s, clinch k l ih n ch, clone k l ow n, clot k l aa t, clove k l ow v, cluster k l ah s t er
cobweb k aa b w eh b, cockpit k aa k p ih t, cockroach k aa k r ow ch, cocoa k ow k ow, cocoon k ax k uw n, cod k aa d
cognitive k aa g n ax t ih v, coil k oy l, collaborate k ax l ae b er ey t, colleague k aa l iy g, collector k ax l eh k t er
colonel k er n ax l, colonial k ax l ow n iy ax l, colossal k ax l aa s ax l, comedian k ax m iy d iy ax n, comfy k ah m f iy
commemorate k ax m eh m er ey t, commence k ax m eh n s, commerce k aa m er s, commission k ax m ih sh ax n, committee k ax m ih t iy
commodity k ax m aa d ax t iy, commotion k ax m ow sh ax n, communion k ax m y uw n y ax n, commute k ax m y uw t, compact k ax m p ae k t
comparison k ax m p eh r ax s ax n, compartment k ax m p aa r t m ax n t, compatible k ax m p ae t ax b ax l, compel k ax m p eh l
compensate k aa m p ax n s ey t, competent k aa m p ax t ax n t, compile k ax m p ay l, complement k aa m p l ax m ax n t
complexion k ax m p l eh k sh ax n, complexity k ax m p l eh k s ax t iy, component k ax m p ow n ax n t, compost k aa m p ow s t
compound k aa m p aw n d, comprehend k aa m p r iy hh eh n d, compress k ax m p r eh s, compromise k aa m p r ax m ay z
compulsive k ax m p ah l s ih v, comrade k aa m r ae d, concave k aa n k ey v, concentrate k aa n s ax n t r ey t
concentration k aa n s ax n t r ey sh ax n, conceive k ax n s iy v, concentric k ax n s eh n t r ih k, concession k ax n s eh sh ax n
concise k ax n s ay s, condemn k ax n d eh m, condense k ax n d eh n s, condominium k aa n d ax m ih n iy ax m, conduct k ax n d ah k t
conductor k ax n d ah k t er, cone k ow n, confederate k ax n f eh d er ax t, conference k aa n f er ax n s, confine k ax n f ay n
confront k ax n f r ah n t, congress k aa ng g r ax s, conjure k aa n jh er, conquest k aa n k w eh s t, consent k ax n s eh n t
conservative k ax n s er v ax t ih v, conserve k ax n s er v, consistent k ax n s ih s t ax n t, console k ax n s ow l
consonant k aa n s ax n ax n t, conspiracy k ax n s p ih r ax s iy, constellation k aa n s t ax l ey sh ax n
constitution k aa n s t ax t uw sh ax n, construct k ax n s t r ah k t, construction k ax n s t r ah k sh ax n, consult k ax n s ah l t
consume k ax n s uw m, consumer k ax n s uw m er, contagious k ax n t ey jh ax s, contemplate k aa n t ax m p l ey t
contemporary k ax n t eh m p er eh r iy, contempt k ax n t eh m p t, contend k ax n t eh n d, contestant k ax n t eh s t ax n t
context k aa n t eh k s t, continent k aa n t ax n ax n t, contraband k aa n t r ax b ae n d, contribute k ax n t r ih b y uw t
contribution k aa n t r ax b y uw sh ax n, controversy k aa n t r ax v er s iy, convenient k ax n v iy n y ax n t, convent k aa n v eh n t
convention k ax n v eh n sh ax n, converse k ax n v er s, convert k ax n v er t, convey k ax n v ey, convict k ax n v ih k t
cooperate k ow aa p er ey t, coordinate k ow ao r d ax n ey t, cordial k ao r jh ax l, corduroy k ao r d er oy, corporation k ao r p er ey sh ax n
correspond k ao r ax s p aa n d, corrode k er ow d, corruption k er ah p sh ax n, cosmetic k aa z m eh t ih k, cosmos k aa z m ow s
cosy k ow z iy, cougar k uw g er, council k aw n s ax l, counsel k aw n s ax l, counterfeit k aw n t er f ih t, coupon k uw p aa n
courageous k er ey jh ax s, courier k er iy er, courteous k er t iy ax s, coverage k ah v er ih jh, covet k ah v ax t, coyote k ay ow t iy
crab k r ae b, crackle k r ae k ax l, craftsman k r ae f t s m ax n, cram k r ae m, cramp k r ae m p, cranberry k r ae n b eh r iy
crate k r ey t, crater k r ey t er, creak k r iy k, credible k r eh d ax b ax l, crescent k r eh s ax n t, crib k r ih b
cricket k r ih k ax t, cringe k r ih n jh, crinkle k r ih ng k ax l, criteria k r ay t ih r iy ax, critical k r ih t ih k ax l
criticize k r ih t ih s ay z, crocodile k r aa k ax d ay l, croissant k r ax s aa n t, crouch k r aw ch, crowbar k r ow b aa r
crude k r uw d, crumb k r ah m, crumple k r ah m p ax l, crunch k r ah n ch, crusade k r uw s ey d, crustacean k r ax s t ey sh ax n
cryptic k r ih p t ih k, cubicle k y uw b ih k ax l, cucumber k y uw k ah m b er, cuisine k w ih z iy n, culprit k ah l p r ih t
cultivate k ah l t ax v ey t, cumulative k y uw m y ax l ax t ih v, cunning k ah n ih ng, curator k y uh r ey t er, curb k er b
curd k er d, currency k er ax n s iy, curriculum k er ih k y ax l ax m, curry k er iy, cursor k er s er, curtsy k er t s iy
custard k ah s t er d, custody k ah s t ax d iy, cutlery k ah t l er iy, cyber s ay b er, cylinder s ih l ax n d er, cymbal s ih m b ax l
cypress s ay p r ax s
`);
D.push(`
dagger d ae g er, dahlia d ae l y ax, dainty d ey n t iy, dandruff d ae n d r ax f, dangle d ae ng g ax l, deacon d iy k ax n
dean d iy n, debris d ax b r iy, debtor d eh t er, decaf d iy k ae f, deceit d ih s iy t, decimal d eh s ax m ax l
declaration d eh k l er ey sh ax n, decoy d iy k oy, decrease d ih k r iy s, deduct d ih d ah k t, defect d iy f eh k t
defiant d ih f ay ax n t, deficit d eh f ax s ax t, definite d eh f ax n ax t, definition d eh f ax n ih sh ax n, deflate d ih f l ey t
deity d iy ax t iy, dejected d ih jh eh k t ih d, delegate d eh l ax g ax t, delegation d eh l ax g ey sh ax n
deliberate d ih l ih b er ax t, delicacy d eh l ax k ax s iy, delta d eh l t ax, deluxe d ax l ah k s, demolish d ih m aa l ih sh
demonstrate d eh m ax n s t r ey t, dense d eh n s, dentist d eh n t ax s t, deodorant d iy ow d er ax n t, deposit d ax p aa z ax t
depot d iy p ow, deputy d eh p y ax t iy, derby d er b iy, descend d ih s eh n d, despise d ih s p ay z, destined d eh s t ax n d
detach d ih t ae ch, detain d ih t ey n, detect d ih t eh k t, detergent d ih t er jh ax n t, deteriorate d ih t ih r iy er ey t
devastation d eh v ax s t ey sh ax n, devise d ih v ay z, diabetes d ay ax b iy t iy z, diagnose d ay ax g n ow s
diagram d ay ax g r ae m, dialect d ay ax l eh k t, dialogue d ay ax l ao g, diameter d ay ae m ax t er, diaper d ay p er
dictate d ih k t ey t, dictionary d ih k sh ax n eh r iy, diesel d iy z ax l, differ d ih f er, digest d ay jh eh s t
dilemma d ih l eh m ax, diligent d ih l ax jh ax n t, dimple d ih m p ax l, dingy d ih n jh iy, diploma d ih p l ow m ax
diplomat d ih p l ax m ae t, dire d ay er, directory d er eh k t er iy, disciple d ih s ay p ax l, discipline d ih s ax p l ax n
discreet d ih s k r iy t, discrimination d ih s k r ih m ax n ey sh ax n, discuss d ih s k ah s, discussion d ih s k ah sh ax n
disgust d ih s g ah s t, dismal d ih z m ax l, dispense d ih s p eh n s, dispute d ih s p y uw t, disrupt d ih s r ah p t
distinct d ih s t ih ng k t, distinguish d ih s t ih ng g w ih sh, distort d ih s t ao r t, distress d ih s t r eh s
distribute d ih s t r ih b y uw t, ditch d ih ch, diverse d ay v er s, divert d ay v er t, dividend d ih v ax d eh n d, dock d aa k
docile d aa s ax l, document d aa k y ax m ax n t, dodge d aa jh, dodgeball d aa jh b ao l, dogma d aa g m ax, doily d oy l iy
domain d ow m ey n, domestic d ax m eh s t ih k, dominant d aa m ax n ax n t, dominate d aa m ax n ey t, donate d ow n ey t
donor d ow n er, doodle d uw d ax l, doorknob d ao r n aa b, dorm d ao r m, dormant d ao r m ax n t, draftsman d r ae f t s m ax n
drainage d r ey n ih jh, drapes d r ey p s, drastic d r ae s t ih k, drench d r eh n ch, dribble d r ih b ax l, drone d r ow n
drool d r uw l, drought d r aw t, drowsy d r aw z iy, duckling d ah k l ih ng, dumpling d ah m p l ih ng, durable d uh r ax b ax l
duvet d uw v ey, dwarf d w ao r f, dwindle d w ih n d ax l, dynamic d ay n ae m ih k, dynamo d ay n ax m ow
earmuffs ih r m ah f s, earnest er n ax s t, eavesdrop iy v z d r aa p, eccentric ih k s eh n t r ih k, eclectic ih k l eh k t ih k
ecology ih k aa l ax jh iy, economic eh k ax n aa m ih k, economy ih k aa n ax m iy, edible eh d ax b ax l, editor eh d ax t er
educate eh jh ax k ey t, eel iy l, effective ih f eh k t ih v, efficient ih f ih sh ax n t, eiffel ay f ax l, ejection ih jh eh k sh ax n
elaborate ih l ae b er ax t, elated ih l ey t ih d, election ih l eh k sh ax n, electrician ih l eh k t r ih sh ax n
electron ih l eh k t r aa n, elegance eh l ax g ax n s, elevate eh l ax v ey t, eligible eh l ax jh ax b ax l
eliminate ih l ih m ax n ey t, elite ih l iy t, elk eh l k, eloquent eh l ax k w ax n t, emblem eh m b l ax m
embroider eh m b r oy d er, embryo eh m b r iy ow, emigrate eh m ax g r ey t, eminent eh m ax n ax n t, emit ih m ih t
emphasis eh m f ax s ax s, employ eh m p l oy, employee eh m p l oy iy, employer eh m p l oy er, employment eh m p l oy m ax n t
empower eh m p aw er, emulate eh m y ax l ey t, enact ih n ae k t, enamel ih n ae m ax l, encyclopedia ih n s ay k l ax p iy d iy ax
endorse eh n d ao r s, endurance eh n d uh r ax n s, energetic eh n er jh eh t ih k, engineer eh n jh ax n ih r, enhance eh n hh ae n s
ensemble aa n s aa m b ax l, enterprise eh n t er p r ay z, enthusiasm ih n th uw z iy ae z ax m, entity eh n t ax t iy
entrepreneur aa n t r ax p r ax n er, entry eh n t r iy, envious eh n v iy ax s, environment ih n v ay r ax n m ax n t
enzyme eh n z ay m, epidemic eh p ax d eh m ih k, equality ih k w aa l ax t iy, equation ih k w ey zh ax n, equip ih k w ih p
equipment ih k w ih p m ax n t, equity eh k w ax t iy, equivalent ih k w ih v ax l ax n t, erect ih r eh k t, errand eh r ax n d
erupt ih r ah p t, escort eh s k ao r t, espresso eh s p r eh s ow, essay eh s ey, establish ih s t ae b l ih sh, esteem ax s t iy m
estimate eh s t ax m ax t, ethical eh th ih k ax l, ethnic eh th n ih k, evacuate ih v ae k y uw ey t, evaluate ih v ae l y uw ey t
evaporate ih v ae p er ey t, evict ih v ih k t, evident eh v ax d ax n t, evolve ih v aa l v, exaggerate ih g z ae jh er ey t
examine ih g z ae m ax n, excavate eh k s k ax v ey t, exceed ih k s iy d, exception ih k s eh p sh ax n, excess eh k s eh s
exclaim ih k s k l ey m, exclude ih k s k l uw d, exclusive ih k s k l uw s ih v, excursion ih k s k er zh ax n, execute eh k s ax k y uw t
executive ih g z eh k y ax t ih v, exempt ih g z eh m p t, exercise eh k s er s ay z, exert ih g z er t, exhaust ih g z ao s t
exhibit ih g z ih b ax t, exhilarate ih g z ih l er ey t, expand ih k s p ae n d, expansion ih k s p ae n sh ax n
expedition eh k s p ax d ih sh ax n, expel ih k s p eh l, expire ih k s p ay er, explicit ih k s p l ih s ax t, exploit eh k s p l oy t
export eh k s p ao r t, extend ih k s t eh n d, extension ih k s t eh n sh ax n, extent ih k s t eh n t, exterior ih k s t ih r iy er
external ih k s t er n ax l, extinct ih k s t ih ng k t, extinguish ih k s t ih ng g w ih sh, extract ih k s t r ae k t
extravagant ih k s t r ae v ax g ax n t
fabricate f ae b r ih k ey t, facial f ey sh ax l, facility f ax s ih l ax t iy, faction f ae k sh ax n, faculty f ae k ax l t iy
fahrenheit f eh r ax n hh ay t, falcon f ae l k ax n, fallacy f ae l ax s iy, falter f ao l t er, famine f ae m ax n, fanatic f ax n ae t ih k
fascism f ae sh ih z ax m, fatigue f ax t iy g, faucet f ao s ax t, feasible f iy z ax b ax l, federal f eh d er ax l, feeble f iy b ax l
feline f iy l ay n, fertile f er t ax l, fertilizer f er t ax l ay z er, fester f eh s t er, festive f eh s t ih v, fetch f eh ch
feud f y uw d, fiber f ay b er, fickle f ih k ax l, fidget f ih jh ax t, fiesta f iy eh s t ax, figurine f ih g y er iy n
filament f ih l ax m ax n t, finale f ax n ae l iy, finance f ay n ae n s, finch f ih n ch, finesse f ax n eh s, fiscal f ih s k ax l
fisherman f ih sh er m ax n, fixture f ih k s ch er, flamingo f l ax m ih ng g ow, flannel f l ae n ax l, flare f l eh r, flask f l ae s k
flea f l iy, fleet f l iy t, flexible f l eh k s ax b ax l, flimsy f l ih m z iy, flinch f l ih n ch, flint f l ih n t
floral f l ao r ax l, florist f l ao r ax s t, flourish f l er ih sh, fluent f l uw ax n t, fluid f l uw ax d, flunk f l ah ng k
fluorescent f l uh r eh s ax n t, flurry f l er iy, foal f ow l, foe f ow, foliage f ow l iy ih jh, folklore f ow k l ao r
fondue f aa n d uw, font f aa n t, forbid f er b ih d, forfeit f ao r f ih t, forge f ao r jh, formal f ao r m ax l, format f ao r m ae t
formula f ao r m y ax l ax, fortify f ao r t ax f ay, fossil f aa s ax l, foster f aa s t er, fowl f aw l, fraction f r ae k sh ax n
fragrant f r ey g r ax n t, franchise f r ae n ch ay z, frantic f r ae n t ih k, fraud f r ao d, freckle f r eh k ax l
freelance f r iy l ae n s, freight f r ey t, frenzy f r eh n z iy, frequent f r iy k w ax n t, friction f r ih k sh ax n
frigid f r ih jh ax d, fringe f r ih n jh, frisbee f r ih z b iy, frolic f r aa l ih k, frugal f r uw g ax l, fudge f ah jh
fugitive f y uw jh ax t ih v, fumble f ah m b ax l, fumes f y uw m z, furnace f er n ax s, furnish f er n ih sh, furry f er iy
fuselage f y uw s ax l aa zh, futile f y uw t ax l
gadget g ae jh ax t, gallant g ae l ax n t, gallon g ae l ax n, gallop g ae l ax p, galore g ax l ao r, gambit g ae m b ih t
gander g ae n d er, garland g aa r l ax n d, garlic g aa r l ih k, garment g aa r m ax n t, garnish g aa r n ih sh, gasket g ae s k ax t
gauge g ey jh, gauntlet g ao n t l ax t, gazebo g ax z iy b ow, gazelle g ax z eh l, gecko g eh k ow, geese g iy s, gelatin jh eh l ax t ax n
gender jh eh n d er, genealogy jh iy n iy aa l ax jh iy, generator jh eh n er ey t er, genetic jh ax n eh t ih k, genre zh aa n r ax
geography jh iy aa g r ax f iy, geology jh iy aa l ax jh iy, geometry jh iy aa m ax t r iy, geranium jh er ey n iy ax m, germ jh er m
gerund jh eh r ax n d, geyser g ay z er, ghastly g ae s t l iy, gherkin g er k ax n, gigantic jh ay g ae n t ih k, gill g ih l
gimmick g ih m ih k, girder g er d er, glacier g l ey sh er, gladiator g l ae d iy ey t er, glamorous g l ae m er ax s, gland g l ae n d
glaze g l ey z, glitch g l ih ch, gloat g l ow t, glossary g l aa s er iy, glutton g l ah t ax n, gnome n ow m, goblet g aa b l ax t
goblin g aa b l ih n, goggles g aa g ax l z, gondola g aa n d ax l ax, gong g ao ng, gopher g ow f er, gorilla g er ih l ax
gourmet g uh r m ey, governor g ah v er n er, gradual g r ae jh uw ax l, graffiti g r ax f iy t iy, graft g r ae f t, granite g r ae n ax t
granola g r ax n ow l ax, graph g r ae f, graphic g r ae f ih k, grasp g r ae s p, grasshopper g r ae s hh aa p er, grate g r ey t
gratify g r ae t ax f ay, gravel g r ae v ax l, graze g r ey z, grenade g r ax n ey d, griddle g r ih d ax l, gridlock g r ih d l aa k
grievance g r iy v ax n s, grimace g r ih m ax s, gristle g r ih s ax l, grizzly g r ih z l iy, grocer g r ow s er, grocery g r ow s er iy
groom g r uw m, grope g r ow p, grouch g r aw ch, grove g r ow v, grovel g r aa v ax l, growl g r aw l, grudge g r ah jh
gruesome g r uw s ax m, grumble g r ah m b ax l, grumpy g r ah m p iy, grunt g r ah n t, guacamole g w aa k ax m ow l iy, guild g ih l d
guillotine g ih l ax t iy n, gulf g ah l f, gull g ah l, gulp g ah l p, gurgle g er g ax l, gust g ah s t, gymnasium jh ih m n ey z iy ax m
gymnast jh ih m n ax s t
habitat hh ae b ax t ae t, hacker hh ae k er, haiku hh ay k uw, halibut hh ae l ax b ax t, hamlet hh ae m l ax t, hammock hh ae m ax k
hamper hh ae m p er, hamster hh ae m s t er, handicap hh ae n d iy k ae p, handkerchief hh ae ng k er ch ih f, handlebar hh ae n d ax l b aa r
handyman hh ae n d iy m ae n, hangar hh ae ng er, harass hh er ae s, hare hh eh r, harmonica hh aa r m aa n ih k ax, harness hh aa r n ax s
harpoon hh aa r p uw n, hassle hh ae s ax l, hatch hh ae ch, hatchet hh ae ch ax t, haul hh ao l, haunch hh ao n ch, havoc hh ae v ax k
hawthorn hh ao th ao r n, hazard hh ae z er d, hazel hh ey z ax l, hearth hh aa r th, heave hh iy v, hedgehog hh eh jh hh aa g
heist hh ay s t, helium hh iy l iy ax m, hemisphere hh eh m ih s f ih r, hemlock hh eh m l aa k, herbal er b ax l, hereby hh ih r b ay
heritage hh eh r ax t ax jh, hermit hh er m ax t, heroic hh ih r ow ih k, heron hh eh r ax n, herring hh eh r ih ng, hexagon hh eh k s ax g aa n
hibernate hh ay b er n ey t, hiccup hh ih k ah p, hierarchy hh ay er aa r k iy, hilarious hh ih l eh r iy ax s, hinder hh ih n d er
hinge hh ih n jh, hippo hh ih p ow, hippopotamus hh ih p ax p aa t ax m ax s, historian hh ih s t ao r iy ax n, historic hh ih s t ao r ih k
hoard hh ao r d, hoarse hh ao r s, hobbit hh aa b ih t, hoist hh oy s t, holler hh aa l er, holster hh ow l s t er, homage aa m ih jh
hoodie hh uh d iy, hoof hh uh f, hooligan hh uw l ih g ax n, hopscotch hh aa p s k aa ch, horde hh ao r d, hormone hh ao r m ow n
hornet hh ao r n ax t, horoscope hh ao r ax s k ow p, hose hh ow z, hospitality hh aa s p ax t ae l ax t iy, hostile hh aa s t ax l
hover hh ah v er, huddle hh ah d ax l, humane hh y uw m ey n, humidity hh y uw m ih d ax t iy, humiliate hh y uw m ih l iy ey t
hummingbird hh ah m ih ng b er d, hump hh ah m p, hunch hh ah n ch, hurdle hh er d ax l, hurl hh er l, husky hh ah s k iy, hut hh ah t
hybrid hh ay b r ax d, hydrant hh ay d r ax n t, hydrogen hh ay d r ax jh ax n, hyena hh ay iy n ax, hygiene hh ay jh iy n
hyphen hh ay f ax n, hypothesis hh ay p aa th ax s ax s, hysterical hh ih s t eh r ih k ax l
`);
D.push(`
iceberg ay s b er g, icicle ay s ih k ax l, icing ay s ih ng, icon ay k aa n, identical ay d eh n t ih k ax l, identify ay d eh n t ax f ay
ideology ay d iy aa l ax jh iy, idiom ih d iy ax m, igloo ih g l uw, ignition ih g n ih sh ax n, iguana ih g w aa n ax
illiterate ih l ih t er ax t, illuminate ih l uw m ax n ey t, illustrate ih l ax s t r ey t, imitate ih m ax t ey t, immature ih m ax ch uh r
immediate ih m iy d iy ax t, immediately ih m iy d iy ax t l iy, immense ih m eh n s, immerse ih m er s, immigrant ih m ax g r ax n t
imminent ih m ax n ax n t, immune ih m y uw n, impending ih m p eh n d ih ng, imperial ih m p ih r iy ax l, import ih m p ao r t
impostor ih m p aa s t er, impressive ih m p r eh s ih v, inaccurate ih n ae k y er ax t, incense ih n s eh n s, incentive ih n s eh n t ih v
incline ih n k l ay n, increase ih n k r iy s, incubator ih n k y ax b ey t er, indent ih n d eh n t, index ih n d eh k s
indicate ih n d ax k ey t, individual ih n d ax v ih jh uw ax l, induce ih n d uw s, indulge ih n d ah l jh, industrial ih n d ah s t r iy ax l
inertia ih n er sh ax, infant ih n f ax n t, infect ih n f eh k t, inferior ih n f ih r iy er, infest ih n f eh s t, inflate ih n f l ey t
inflict ih n f l ih k t, informal ih n f ao r m ax l, infrared ih n f r er eh d, ingenious ih n jh iy n y ax s, ingredient ih n g r iy d iy ax n t
inhale ih n hh ey l, inherit ih n hh eh r ax t, initial ih n ih sh ax l, initiate ih n ih sh iy ey t, inject ih n jh eh k t
injure ih n jh er, injury ih n jh er iy, inlet ih n l eh t, inn ih n, innate ih n ey t, innovate ih n ax v ey t, input ih n p uh t
inquire ih n k w ay er, inquiry ih n k w ay r iy, insert ih n s er t, insignia ih n s ih g n iy ax, insomnia ih n s aa m n iy ax
inspect ih n s p eh k t, inspector ih n s p eh k t er, install ih n s t ao l, installment ih n s t ao l m ax n t, institute ih n s t ax t uw t
instruct ih n s t r ah k t, insulate ih n s ax l ey t, insurance ih n sh uh r ax n s, intact ih n t ae k t, integer ih n t ax jh er
integrity ih n t eh g r ax t iy, intellect ih n t ax l eh k t, intelligent ih n t eh l ax jh ax n t, intend ih n t eh n d
intercept ih n t er s eh p t, interior ih n t ih r iy er, internal ih n t er n ax l, interpret ih n t er p r ax t, interrupt ih n t er ah p t
intersection ih n t er s eh k sh ax n, interval ih n t er v ax l, intervene ih n t er v iy n, intestine ih n t eh s t ax n
intimate ih n t ax m ax t, intricate ih n t r ax k ax t, intrigue ih n t r iy g, invalid ih n v ax l ax d, invasion ih n v ey zh ax n
inventory ih n v ax n t ao r iy, invest ih n v eh s t, investigate ih n v eh s t ax g ey t, investor ih n v eh s t er, involve ih n v aa l v
irrigate ih r ax g ey t, irritate ih r ax t ey t, isolate ay s ax l ey t, itinerary ay t ih n er eh r iy
jackal jh ae k ax l, jaguar jh ae g w aa r, janitor jh ae n ax t er, jasmine jh ae z m ax n, javelin jh ae v ax l ax n, jester jh eh s t er
jigsaw jh ih g s ao, jockey jh aa k iy, jogger jh aa g er, journal jh er n ax l, journalist jh er n ax l ax s t, joust jh aw s t
jovial jh ow v iy ax l, jubilee jh uw b ax l iy, juggle jh ah g ax l, juggler jh ah g l er, jukebox jh uw k b aa k s, jumbo jh ah m b ow
junction jh ah ng k sh ax n, juniper jh uw n ax p er, jury jh uh r iy, juvenile jh uw v ax n ax l
kayak k ay ae k, kebab k ax b aa b, keg k eh g, kennel k eh n ax l, kernel k er n ax l, ketchup k eh ch ax p, kidney k ih d n iy
kiln k ih l n, kilogram k ih l ax g r ae m, kilometer k ax l aa m ax t er, kilt k ih l t, kimono k ax m ow n ow, kin k ih n
kinship k ih n sh ih p, kiosk k iy aa s k, kiwi k iy w iy, knack n ae k, knapsack n ae p s ae k, knead n iy d, knit n ih t
knob n aa b, koala k ow aa l ax, kosher k ow sh er
laboratory l ae b r ax t ao r iy, lacrosse l ax k r ao s, ladle l ey d ax l, lager l aa g er, lagoon l ax g uw n, lapse l ae p s
lard l aa r d, lark l aa r k, larva l aa r v ax, lasagna l ax z aa n y ax, lasso l ae s ow, latch l ae ch, lather l ae dh er
latitude l ae t ax t uw d, lattice l ae t ax s, launder l ao n d er, lawnmower l ao n m ow er, laxative l ae k s ax t ih v, leaflet l iy f l ax t
lecture l eh k ch er, ledge l eh jh, ledger l eh jh er, legion l iy jh ax n, legislature l eh jh ax s l ey ch er, leisure l iy zh er
lemur l iy m er, lenient l iy n iy ax n t, lentil l eh n t ax l, leotard l iy ax t aa r d, leprechaun l eh p r ax k aa n, lettuce l eh t ax s
leverage l eh v er ih jh, liability l ay ax b ih l ax t iy, liberal l ih b er ax l, librarian l ay b r eh r iy ax n, ligament l ih g ax m ax n t
limp l ih m p, linen l ih n ax n, lingo l ih ng g ow, linguist l ih ng g w ax s t, linoleum l ax n ow l iy ax m, lintel l ih n t ax l
lipid l ih p ax d, lobster l aa b s t er, locate l ow k ey t, locomotive l ow k ax m ow t ih v, locust l ow k ax s t, logo l ow g ow
loiter l oy t er, longitude l aa n jh ax t uw d, loom l uw m, loot l uw t, lotion l ow sh ax n, lumber l ah m b er, luminous l uw m ax n ax s
lunatic l uw n ax t ih k, lunge l ah n jh, lurk l er k, lute l uw t, lynx l ih ng k s
macaroni m ae k er ow n iy, mackerel m ae k er ax l, madden m ae d ax n, magnify m ae g n ax f ay, magnitude m ae g n ax t uw d
magnolia m ae g n ow l y ax, mahogany m ax hh aa g ax n iy, majestic m ax jh eh s t ih k, majority m ax jh ao r ax t iy, malaria m ax l eh r iy ax
mallet m ae l ax t, mammal m ae m ax l, mammoth m ae m ax th, mane m ey n, maneuver m ax n uw v er, mania m ey n iy ax
manicure m ae n ax k y uh r, manifest m ae n ax f eh s t, manipulate m ax n ih p y ax l ey t, mannequin m ae n ax k ax n, mantle m ae n t ax l
manual m ae n y uw ax l, manufacture m ae n y ax f ae k ch er, manuscript m ae n y ax s k r ih p t, margin m aa r jh ax n, marigold m eh r ax g ow l d
marina m er iy n ax, marinate m eh r ax n ey t, marital m eh r ax t ax l, maritime m eh r ax t ay m, marmalade m aa r m ax l ey d
marrow m eh r ow, marsh m aa r sh, marshal m aa r sh ax l, martial m aa r sh ax l, martyr m aa r t er, marvel m aa r v ax l
marvelous m aa r v ax l ax s, mascot m ae s k aa t, mascara m ae s k eh r ax, masculine m ae s k y ax l ax n, mash m ae sh, mason m ey s ax n
massacre m ae s ax k er, massage m ax s aa zh, mast m ae s t, mastery m ae s t er iy, maximize m ae k s ax m ay z, mayor m ey er
meadowlark m eh d ow l aa r k, measles m iy z ax l z, mechanism m eh k ax n ih z ax m, medallion m ax d ae l y ax n, meddle m eh d ax l
median m iy d iy ax n, mediate m iy d iy ey t, medic m eh d ih k, medical m eh d ih k ax l, medieval m ih d iy v ax l, mediocre m iy d iy ow k er
meek m iy k, megabyte m eh g ax b ay t, melon m eh l ax n, membrane m eh m b r ey n, memento m ax m eh n t ow, memo m eh m ow
memorize m eh m er ay z, menace m eh n ax s, mentor m eh n t ao r, merchant m er ch ax n t, mercury m er k y er iy, merge m er jh
meringue m er ae ng, mesh m eh sh, metaphor m eh t ax f ao r, meteorite m iy t iy er ay t, meter m iy t er, metric m eh t r ih k
metro m eh t r ow, microwave m ay k r ax w ey v, migrate m ay g r ey t, mildew m ih l d uw, militia m ax l ih sh ax, millennium m ax l eh n iy ax m
millimeter m ih l ax m iy t er, mimic m ih m ih k, minced m ih n s t, minimal m ih n ax m ax l, minimum m ih n ax m ax m, minister m ih n ax s t er
minnow m ih n ow, minority m ay n ao r ax t iy, minstrel m ih n s t r ax l, minus m ay n ax s, mischievous m ih s ch ax v ax s, miser m ay z er
mishap m ih s hh ae p, missile m ih s ax l, mitten m ih t ax n, moat m ow t, mobile m ow b ax l, moccasin m aa k ax s ax n, mock m aa k
moderate m aa d er ax t, modest m aa d ax s t, modify m aa d ax f ay, module m aa jh uw l, moist m oy s t, moisture m oy s ch er
molar m ow l er, molasses m ax l ae s ih z, molecule m aa l ax k y uw l, mollusk m aa l ax s k, momentum m ow m eh n t ax m
monarch m aa n er k, monastery m aa n ax s t eh r iy, monitor m aa n ax t er, monk m ah ng k, monopoly m ax n aa p ax l iy
monotone m aa n ax t ow n, monsoon m aa n s uw n, monument m aa n y ax m ax n t, moose m uw s, mop m aa p, morale m er ae l
morsel m ao r s ax l, mortgage m ao r g ih jh, mosaic m ow z ey ih k, mosquito m ax s k iy t ow, motive m ow t ih v, motto m aa t ow
mound m aw n d, mousse m uw s, mower m ow er, muffin m ah f ax n, muffle m ah f ax l, mule m y uw l, multiply m ah l t ax p l ay
mumble m ah m b ax l, munch m ah n ch, mural m y uh r ax l, murky m er k iy, muse m y uw z, mustache m ah s t ae sh, mustard m ah s t er d
mutiny m y uw t ax n iy, mutter m ah t er, mutual m y uw ch uw ax l, muzzle m ah z ax l, myriad m ih r iy ax d
`);
D.push(`
nachos n aa ch ow z, nag n ae g, naivety n ay iy v ax t iy, nanny n ae n iy, narrator n eh r ey t er, narrative n eh r ax t ih v
nasal n ey z ax l, nausea n ao z iy ax, naval n ey v ax l, navel n ey v ax l, navigate n ae v ax g ey t, navigation n ae v ax g ey sh ax n
necessity n ax s eh s ax t iy, nectar n eh k t er, negotiate n ax g ow sh iy ey t, neglect n ax g l eh k t, negligence n eh g l ax jh ax n s
neighbourhood n ey b er hh uh d, nephew n eh f y uw, neutron n uw t r aa n, newlywed n uw l iy w eh d, nibble n ih b ax l
nimble n ih m b ax l, nitrogen n ay t r ax jh ax n, nobility n ow b ih l ax t iy, nocturnal n aa k t er n ax l, nomad n ow m ae d
nominate n aa m ax n ey t, noodle n uw d ax l, norm n ao r m, nostalgia n aa s t ae l jh ax, nostalgic n aa s t ae l jh ih k
nostril n aa s t r ax l, notify n ow t ax f ay, notorious n ow t ao r iy ax s, nourish n er ih sh, novelty n aa v ax l t iy
novice n aa v ax s, nozzle n aa z ax l, nugget n ah g ax t, nuisance n uw s ax n s, numeral n uw m er ax l, numerous n uw m er ax s
nun n ah n, nursery n er s er iy, nurture n er ch er, nutmeg n ah t m eh g, nutrient n uw t r iy ax n t, nutrition n uw t r ih sh ax n
oar ao r, oat ow t, oatmeal ow t m iy l, obedient ow b iy d iy ax n t, obituary ow b ih ch uw eh r iy, objection ax b jh eh k sh ax n
objective ax b jh eh k t ih v, obligation aa b l ax g ey sh ax n, oblige ax b l ay jh, oblong aa b l ao ng, oboe ow b ow
obscure ax b s k y uh r, observation aa b z er v ey sh ax n, observatory ax b z er v ax t ao r iy, observe ax b z er v
obsess ax b s eh s, obsolete aa b s ax l iy t, obstacle aa b s t ax k ax l, obstinate aa b s t ax n ax t, obtain ax b t ey n
occasional ax k ey zh ax n ax l, occupation aa k y ax p ey sh ax n, occupy aa k y ax p ay, odor ow d er, offense ax f eh n s
offensive ax f eh n s ih v, ogre ow g er, ointment oy n t m ax n t, okra ow k r ax, omelet aa m l ax t, omission ow m ih sh ax n
omit ow m ih t, opal ow p ax l, opaque ow p ey k, operate aa p er ey t, operator aa p er ey t er, opponent ax p ow n ax n t
oppose ax p ow z, oppress ax p r eh s, optic aa p t ih k, optician aa p t ih sh ax n, optimism aa p t ax m ih z ax m
optimist aa p t ax m ih s t, optimistic aa p t ax m ih s t ih k, optional aa p sh ax n ax l, oracle ao r ax k ax l, oral ao r ax l
orbital ao r b ax t ax l, orchard ao r ch er d, orchid ao r k ax d, ordeal ao r d iy l, organic ao r g ae n ih k
organization ao r g ax n ax z ey sh ax n, organize ao r g ax n ay z, orient ao r iy eh n t, oriental ao r iy eh n t ax l
originate er ih jh ax n ey t, ornament ao r n ax m ax n t, ornate ao r n ey t, orphanage ao r f ax n ih jh, ostrich aa s t r ih ch
otter aa t er, outcry aw t k r ay, outdo aw t d uw, outlet aw t l eh t, output aw t p uh t, outrun aw t r ah n, oval ow v ax l
ovation ow v ey sh ax n, overdue ow v er d uw, overeat ow v er iy t, overlap ow v er l ae p, oversee ow v er s iy
overture ow v er ch er, overwhelm ow v er w eh l m, overwhelming ow v er w eh l m ih ng, ox aa k s, oxide aa k s ay d, ozone ow z ow n
pacifier p ae s ax f ay er, pacify p ae s ax f ay, paddle p ae d ax l, pageant p ae jh ax n t, pagoda p ax g ow d ax, pail p ey l
paisley p ey z l iy, palette p ae l ax t, pamper p ae m p er, pamphlet p ae m f l ax t, panel p ae n ax l, panorama p ae n er ae m ax
panther p ae n th er, pantry p ae n t r iy, papaya p ax p ay ax, parable p ae r ax b ax l, parallel p ae r ax l eh l
paralysis p er ae l ax s ax s, parameter p er ae m ax t er, paramedic p eh r ax m eh d ih k, paranoid p eh r ax n oy d
parasite p eh r ax s ay t, parcel p aa r s ax l, parchment p aa r ch m ax n t, pardon p aa r d ax n, parish p eh r ih sh, parka p aa r k ax
parliament p aa r l ax m ax n t, parlor p aa r l er, parody p eh r ax d iy, parole p er ow l, parrot p eh r ax t, parsley p aa r s l iy
participate p aa r t ih s ax p ey t, particle p aa r t ax k ax l, particular p er t ih k y ax l er, partition p aa r t ih sh ax n
partridge p aa r t r ih jh, passage p ae s ax jh, passive p ae s ih v, pasta p aa s t ax, paste p ey s t, pastime p ae s t ay m
pastor p ae s t er, pastry p ey s t r iy, pasture p ae s ch er, patent p ae t ax n t, paternal p ax t er n ax l, pathetic p ax th eh t ih k
patio p ae t iy ow, patriot p ey t r iy ax t, patrol p ax t r ow l, patron p ey t r ax n, pauper p ao p er, pavilion p ax v ih l y ax n
pawn p ao n, pea p iy, peacock p iy k aa k, peanut p iy n ah t, pear p eh r, peasant p eh z ax n t, pebble p eh b ax l, pecan p ih k aa n
peculiar p ih k y uw l y er, pedal p eh d ax l, peddler p eh d l er, pedestal p eh d ax s t ax l, pedestrian p ax d eh s t r iy ax n
peek p iy k, peel p iy l, peep p iy p, peer p ih r, peg p eh g, pelican p eh l ax k ax n, pellet p eh l ax t, pelvis p eh l v ax s
penalty p eh n ax l t iy, pendant p eh n d ax n t, pendulum p eh n jh ax l ax m, penetrate p eh n ax t r ey t, penguin p eh ng g w ax n
peninsula p ax n ih n s ax l ax, pension p eh n sh ax n, pentagon p eh n t ax g aa n, peony p iy ax n iy, perceive p er s iy v
percentage p er s eh n t ih jh, perception p er s eh p sh ax n, perch p er ch, percussion p er k ah sh ax n, perennial p er eh n iy ax l
perimeter p er ih m ax t er, periscope p eh r ax s k ow p, perk p er k, permission p er m ih sh ax n, permit p er m ih t
perpetual p er p eh ch uw ax l, persistent p er s ih s t ax n t, personality p er s ax n ae l ax t iy, perspective p er s p eh k t ih v
persuade p er s w ey d, pessimist p eh s ax m ax s t, pest p eh s t, pester p eh s t er, pesticide p eh s t ax s ay d
petition p ax t ih sh ax n, petrol p eh t r ax l, petroleum p ax t r ow l iy ax m, petticoat p eh t iy k ow t, pew p y uw
pharmacy f aa r m ax s iy, phenomenon f ax n aa m ax n aa n, philosophy f ax l aa s ax f iy, phobia f ow b iy ax, phoenix f iy n ih k s
phonics f aa n ih k s, phosphate f aa s f ey t, physician f ax z ih sh ax n, physics f ih z ih k s, pianist p iy ae n ax s t
pickle p ih k ax l, picnic p ih k n ih k, picturesque p ih k ch er eh s k, pierce p ih r s, piety p ay ax t iy, pike p ay k
pilgrim p ih l g r ax m, pillar p ih l er, pinch p ih n ch, pinnacle p ih n ax k ax l, pistachio p ax s t ae sh iy ow, piston p ih s t ax n
pivot p ih v ax t, pixel p ih k s ax l, placid p l ae s ax d, plaid p l ae d, plague p l ey g, plaintiff p l ey n t ax f
plantation p l ae n t ey sh ax n, plaque p l ae k, plasma p l ae z m ax, plaster p l ae s t er, plateau p l ae t ow, platform p l ae t f ao r m
platinum p l ae t ax n ax m, platoon p l ax t uw n, platter p l ae t er, plausible p l ao z ax b ax l, playpen p l ey p eh n, plaza p l aa z ax
pleat p l iy t, plight p l ay t, plod p l aa d, plow p l aw, pluck p l ah k, plum p l ah m, plumber p l ah m er, plume p l uw m
plunder p l ah n d er, plunge p l ah n jh, plural p l uh r ax l, plush p l ah sh, plywood p l ay w uh d, pneumonia n uw m ow n y ax
poach p ow ch, pod p aa d, podium p ow d iy ax m, polar p ow l er, pollen p aa l ax n, pollute p ax l uw t, pollution p ax l uw sh ax n
polyester p aa l iy eh s t er, pomegranate p aa m ax g r ae n ax t, pompous p aa m p ax s, poncho p aa n ch ow, pontoon p aa n t uw n
poodle p uw d ax l, populate p aa p y ax l ey t, population p aa p y ax l ey sh ax n, porcelain p ao r s ax l ax n
porcupine p ao r k y ax p ay n, pore p ao r, pork p ao r k, porridge p ao r ih jh, port p ao r t, portable p ao r t ax b ax l
portal p ao r t ax l, porter p ao r t er, portfolio p ao r t f ow l iy ow, portion p ao r sh ax n, posh p aa sh, posture p aa s ch er
postpone p ow s t p ow n, potassium p ax t ae s iy ax m, potent p ow t ax n t, pottery p aa t er iy, pouch p aw ch, poultry p ow l t r iy
pounce p aw n s, prairie p r eh r iy, prank p r ae ng k, precede p r ih s iy d, precinct p r iy s ih ng k t, precise p r ih s ay s
predator p r eh d ax t er, predict p r ih d ih k t, preface p r eh f ax s, prejudice p r eh jh ax d ax s, premiere p r ih m ih r
premise p r eh m ax s, premium p r iy m iy ax m, prescription p r ih s k r ih p sh ax n, preserve p r ih z er v, preside p r ih z ay d
prestige p r eh s t iy zh, presume p r ih z uw m, pretzel p r eh t s ax l, prevail p r ih v ey l, prevent p r ih v eh n t
previous p r iy v iy ax s, prick p r ih k, prickly p r ih k l iy, primary p r ay m eh r iy, prime p r ay m, primitive p r ih m ax t ih v
primrose p r ih m r ow z, principal p r ih n s ax p ax l, principle p r ih n s ax p ax l, priority p r ay ao r ax t iy, prism p r ih z ax m
privacy p r ay v ax s iy, privilege p r ih v l ax jh, probe p r ow b, procedure p r ax s iy jh er, proceed p r ax s iy d
proclaim p r ow k l ey m, prodigy p r aa d ax jh iy, product p r aa d ax k t, profession p r ax f eh sh ax n, professor p r ax f eh s er
profile p r ow f ay l, profound p r ax f aw n d, prohibit p r ow hh ih b ax t, projector p r ax jh eh k t er, prolong p r ax l ao ng
prominent p r aa m ax n ax n t, prompt p r aa m p t, prone p r ow n, pronoun p r ow n aw n, pronounce p r ax n aw n s
propaganda p r aa p ax g ae n d ax, propel p r ax p eh l, propeller p r ax p eh l er, property p r aa p er t iy, proportion p r ax p ao r sh ax n
proposal p r ax p ow z ax l, propose p r ax p ow z, prose p r ow z, prosecute p r aa s ax k y uw t, prospect p r aa s p eh k t
prosper p r aa s p er, prosperity p r aa s p eh r ax t iy, protein p r ow t iy n, protest p r ow t eh s t, prototype p r ow t ax t ay p
protrude p r ow t r uw d, proverb p r aa v er b, provide p r ax v ay d, province p r aa v ax n s, provoke p r ax v ow k, prowl p r aw l
prudent p r uw d ax n t, prune p r uw n, psychic s ay k ih k, psychology s ay k aa l ax jh iy, puberty p y uw b er t iy, pudding p uh d ih ng
pueblo p w eh b l ow, puff p ah f, pulley p uh l iy, pulp p ah l p, pulpit p uh l p ih t, puma p uw m ax, pumice p ah m ax s
punctual p ah ng k ch uw ax l, puncture p ah ng k ch er, pungent p ah n jh ax n t, puppeteer p ah p ax t ih r, purchase p er ch ax s
purify p y uh r ax f ay, purity p y uh r ax t iy, pursuit p er s uw t, putty p ah t iy, pyramid p ih r ax m ih d, python p ay th aa n
quack k w ae k, quaint k w ey n t, qualification k w aa l ax f ax k ey sh ax n, quantity k w aa n t ax t iy, quarantine k w ao r ax n t iy n
quarry k w ao r iy, quartet k w ao r t eh t, quench k w eh n ch, query k w ih r iy, questionnaire k w eh s ch ax n eh r, queue k y uw
quiche k iy sh, quill k w ih l, quirk k w er k, quiz k w ih z, quota k w ow t ax, quotient k w ow sh ax n t
`);
D.push(`
rabies r ey b iy z, raccoon r ae k uw n, racket r ae k ax t, radiant r ey d iy ax n t, radiator r ey d iy ey t er, radical r ae d ax k ax l
radish r ae d ih sh, radius r ey d iy ax s, raffle r ae f ax l, raft r ae f t, rafter r ae f t er, ragged r ae g ax d, ragtime r ae g t ay m
rake r ey k, ramble r ae m b ax l, ramp r ae m p, rampage r ae m p ey jh, ransom r ae n s ax m, rapid r ae p ax d, rapture r ae p ch er
rascal r ae s k ax l, rash r ae sh, raspberry r ae z b eh r iy, rational r ae sh ax n ax l, ravine r ax v iy n, reassure r iy ax sh uh r
recede r ih s iy d, receipt r ih s iy t, reception r ih s eh p sh ax n, recess r iy s eh s, recession r ih s eh sh ax n
recital r ax s ay t ax l, recite r ax s ay t, reckon r eh k ax n, recline r ih k l ay n, recognition r eh k ax g n ih sh ax n
recommend r eh k ax m eh n d, reconcile r eh k ax n s ay l, recruit r ax k r uw t, rectangle r eh k t ae ng g ax l, redeem r ih d iy m
reduce r ax d uw s, reel r iy l, referee r eh f er iy, reference r eh f er ax n s, reflex r iy f l eh k s, refrain r ih f r ey n
refrigerator r ih f r ih jh er ey t er, refuge r eh f y uw jh, refugee r eh f y uw jh iy, refund r iy f ah n d, regard r ih g aa r d
regime r ax zh iy m, region r iy jh ax n, register r eh jh ih s t er, regular r eh g y ax l er, regulate r eh g y ax l ey t
rehearsal r ih hh er s ax l, rehearse r iy hh er s, relative r eh l ax t ih v, relay r iy l ey, relevant r eh l ax v ax n t, relic r eh l ih k
relish r eh l ih sh, reluctant r ih l ah k t ax n t, rely r ih l ay, remnant r eh m n ax n t, remorse r ih m ao r s, renew r ih n uw
renovate r eh n ax v ey t, renown r ih n aw n, rental r eh n t ax l, repel r ih p eh l, repent r ih p eh n t, repertoire r eh p er t w aa r
replica r eh p l ih k ax, reptile r eh p t ay l, reputation r eh p y ax t ey sh ax n, require r iy k w ay er, resemble r ih z eh m b ax l
reservation r eh z er v ey sh ax n, reservoir r eh z ax v w aa r, residence r eh z ax d ax n s, respond r ih s p aa n d, response r ih s p aa n s
responsible r iy s p aa n s ax b ax l, restaurant r eh s t er aa n t, restrict r iy s t r ih k t, resume r ih z uw m, retain r ih t ey n
retaliate r iy t ae l iy ey t, retina r eh t ax n ax, retrieve r ih t r iy v, revise r ih v ay z, revive r ih v ay v, revolve r ih v aa l v
revolver r ih v aa l v er, rhinoceros r ay n aa s er ax s, rhubarb r uw b aa r b, ricochet r ih k ax sh ey, rigid r ih jh ax d, rim r ih m
rind r ay n d, rinse r ih n s, roast r ow s t, robust r ow b ah s t, rodent r ow d ax n t, rodeo r ow d iy ow, romp r aa m p
rookie r uh k iy, rooster r uw s t er, rotate r ow t ey t, rouge r uw zh, roulette r uw l eh t, rowdy r aw d iy, rubble r ah b ax l
rudder r ah d er, rugby r ah g b iy, rumble r ah m b ax l, rummage r ah m ih jh, rupture r ah p ch er, rural r uh r ax l
rebellion r ih b eh l y ax n, recorder r ih k ao r d er, recreation r eh k r iy ey sh ax n, reindeer r ey n d ih r, represent r eh p r ih z eh n t
resent r ih z eh n t, reserve r ih z er v, reside r ih z ay d, resign r ih z ay n, resolve r ih z aa l v, resort r ih z ao r t
ripen r ay p ax n, rugged r ah g ax d, sally s ae l iy, sewer s uw er, stingy s t ih n jh iy, summary s ah m er iy, bethany b eh th ax n iy
benjamin b eh n jh ax m ax n, budapest b uw d ax p eh s t, ya'll y ao l, y'know y ax n ow
saber s ey b er, safari s ax f aa r iy, saga s aa g ax, sage s ey jh, salamander s ae l ax m ae n d er, saliva s ax l ay v ax
salmon s ae m ax n, salon s ax l aa n, saloon s ax l uw n, salsa s aa l s ax, salvage s ae l v ax jh, sanction s ae ng k sh ax n
sandal s ae n d ax l, sandwich s ae n d w ih ch, sapphire s ae f ay er, sarcasm s aa r k ae z ax m, sarcastic s aa r k ae s t ih k
sardine s aa r d iy n, sash s ae sh, satchel s ae ch ax l, sauna s ao n ax, sausage s ao s ax jh, savanna s ax v ae n ax, savor s ey v er
savvy s ae v iy, saxophone s ae k s ax f ow n, scaffold s k ae f ax l d, scallop s k ae l ax p, scalp s k ae l p, scamper s k ae m p er
scandal s k ae n d ax l, scanner s k ae n er, scapegoat s k ey p g ow t, scarlet s k aa r l ax t, scavenger s k ae v ax n jh er
scholar s k aa l er, scholarship s k aa l er sh ih p, scientist s ay ax n t ax s t, scold s k ow l d, scooter s k uw t er, scorch s k ao r ch
scorn s k ao r n, scoundrel s k aw n d r ax l, scour s k aw er, scout s k aw t, scowl s k aw l, scramble s k r ae m b ax l, scrap s k r ae p
scrapbook s k r ae p b uh k, scraper s k r ey p er, scribble s k r ih b ax l, scrub s k r ah b, sculpture s k ah l p ch er, scurry s k er iy
scythe s ay dh, seam s iy m, secluded s ih k l uw d ih d, secondary s eh k ax n d eh r iy, secretary s eh k r ax t eh r iy
section s eh k sh ax n, sector s eh k t er, sediment s eh d ax m ax n t, segment s eh g m ax n t, selection s ax l eh k sh ax n
seminar s eh m ax n aa r, senate s eh n ax t, senator s eh n ax t er, sensor s eh n s er, sentry s eh n t r iy, sequel s iy k w ax l
sequence s iy k w ax n s, sequin s iy k w ax n, serene s er iy n, sergeant s aa r jh ax n t, serial s ih r iy ax l, sermon s er m ax n
serum s ih r ax m, shabby sh ae b iy, shack sh ae k, shackle sh ae k ax l, shampoo sh ae m p uw, shamrock sh ae m r aa k, shawl sh ao l
sheath sh iy th, sheen sh iy n, shelve sh eh l v, sherbet sh er b ax t, shingle sh ih ng g ax l, shortage sh ao r t ih jh
shortcut sh ao r t k ah t, shovel sh ah v ax l, shred sh r eh d, shrewd sh r uw d, shriek sh r iy k, shrimp sh r ih m p, shrine sh r ay n
shrink sh r ih ng k, shrivel sh r ih v ax l, shrub sh r ah b, shrug sh r ah g, shudder sh ah d er, shuffle sh ah f ax l
shuttle sh ah t ax l, sibling s ih b l ih ng, sickle s ih k ax l, siege s iy jh, sieve s ih v, signature s ih g n ax ch er
significant s ih g n ih f ih k ax n t, signify s ih g n ax f ay, silicon s ih l ax k ax n, sill s ih l, silo s ay l ow, simmer s ih m er
simulate s ih m y ax l ey t, simultaneous s ay m ax l t ey n iy ax s, sinew s ih n y uw, siphon s ay f ax n, sirloin s er l oy n
sitcom s ih t k aa m, skeptic s k eh p t ih k, skewer s k y uw er, skid s k ih d, skillet s k ih l ax t, skim s k ih m, skimp s k ih m p
skirmish s k er m ih sh, skit s k ih t, skunk s k ah ng k, slack s l ae k, slang s l ae ng, slant s l ae n t, slate s l ey t
sledge s l eh jh, sleet s l iy t, slender s l eh n d er, sleuth s l uw th, slime s l ay m, sling s l ih ng, slingshot s l ih ng sh aa t
slit s l ih t, sliver s l ih v er, slogan s l ow g ax n, slope s l ow p, sloth s l ao th, slouch s l aw ch, slug s l ah g, slum s l ah m
slump s l ah m p, slush s l ah sh, smear s m ih r, smirk s m er k, smock s m aa k, smog s m aa g, smolder s m ow l d er, smudge s m ah jh
smuggle s m ah g ax l, snack s n ae k, snail s n ey l, snare s n eh r, snarl s n aa r l, snatch s n ae ch, sneer s n ih r
sneeze s n iy z, sniff s n ih f, snippet s n ih p ax t, snob s n aa b, snooze s n uw z, snore s n ao r, snorkel s n ao r k ax l
snort s n ao r t, snout s n aw t, snug s n ah g, socket s aa k ax t, sodium s ow d iy ax m, software s ao f t w eh r, solar s ow l er
solemn s aa l ax m, solicit s ax l ih s ax t, solitary s aa l ax t eh r iy, soluble s aa l y ax b ax l, solvent s aa l v ax n t
sombrero s aa m b r eh r ow, sonnet s aa n ax t, sophomore s aa f m ao r, soprano s ax p r ae n ow, sorcerer s ao r s er er
sorority s er ao r ax t iy, souvenir s uw v ax n ih r, sovereign s aa v r ax n, soybean s oy b iy n, spade s p ey d
spaghetti s p ax g eh t iy, spaniel s p ae n y ax l, spank s p ae ng k, spatula s p ae ch ax l ax, spawn s p ao n, spear s p ih r
spearmint s p ih r m ih n t, species s p iy sh iy z, specific s p ax s ih f ih k, specimen s p eh s ax m ax n, speck s p eh k
spectacle s p eh k t ax k ax l, spectator s p eh k t ey t er, spectrum s p eh k t r ax m, speculate s p eh k y ax l ey t
speedometer s p ih d aa m ax t er, sphere s f ih r, sphinx s f ih ng k s, spike s p ay k, spinach s p ih n ih ch, spindle s p ih n d ax l
spinster s p ih n s t er, spire s p ay er, splinter s p l ih n t er, spoil s p oy l, spokesperson s p ow k s p er s ax n
sponsor s p aa n s er, spool s p uw l, spouse s p aw s, sprain s p r ey n, sprawl s p r ao l, sprig s p r ih g, sprout s p r aw t
spruce s p r uw s, spur s p er, squad s k w aa d, squadron s k w aa d r ax n, squall s k w ao l, squander s k w aa n d er
squash s k w aa sh, squat s k w aa t, squawk s k w ao k, squeak s k w iy k, squeal s k w iy l, squid s k w ih d, squint s k w ih n t
squire s k w ay er, squirm s k w er m, squirrel s k w er ax l, squirt s k w er t, stagger s t ae g er, stagnant s t ae g n ax n t
stale s t ey l, stalk s t ao k, stall s t ao l, stallion s t ae l y ax n, stamina s t ae m ax n ax, stammer s t ae m er, stamp s t ae m p
stampede s t ae m p iy d, stance s t ae n s, stanza s t ae n z ax, staple s t ey p ax l, stapler s t ey p l er, starch s t aa r ch
startle s t aa r t ax l, stash s t ae sh, static s t ae t ih k, stationery s t ey sh ax n eh r iy, statistic s t ax t ih s t ih k
statute s t ae ch uw t, steak s t ey k, stealth s t eh l th, steeple s t iy p ax l, stencil s t eh n s ax l, stew s t uw, steward s t uw er d
stimulate s t ih m y ax l ey t, stipulate s t ih p y ax l ey t, stockade s t aa k ey d, stomp s t aa m p, stool s t uw l, stoop s t uw p
storage s t ao r ih jh, stork s t ao r k, stove s t ow v, stowaway s t ow ax w ey, straddle s t r ae d ax l, straggle s t r ae g ax l
strait s t r ey t, strand s t r ae n d, strangle s t r ae ng g ax l, strap s t r ae p, strategy s t r ae t ax jh iy, straw s t r ao
streak s t r iy k, strenuous s t r eh n y uw ax s, stride s t r ay d, strife s t r ay f, strive s t r ay v, stroll s t r ow l
structure s t r ah k ch er, strum s t r ah m, strut s t r ah t, stubborn s t ah b er n, stucco s t ah k ow, studious s t uw d iy ax s
stun s t ah n, stunt s t ah n t, stutter s t ah t er, subject s ah b jh ih k t, submit s ax b m ih t, subscribe s ax b s k r ay b
substance s ah b s t ax n s, substitute s ah b s t ax t uw t, subtract s ax b t r ae k t, succulent s ah k y ax l ax n t, suds s ah d z
suede s w ey d, suffix s ah f ih k s, suffocate s ah f ax k ey t, suggest s ax g jh eh s t, suggestion s ax g jh eh s ch ax n
suite s w iy t, sulfur s ah l f er, sulk s ah l k, sullen s ah l ax n, sultan s ah l t ax n, summit s ah m ax t, summon s ah m ax n
sundae s ah n d ey, sundial s ah n d ay ax l, superb s uh p er b, superior s uw p ih r iy er, supervisor s uw p er v ay z er
supper s ah p er, supplement s ah p l ax m ax n t, surge s er jh, surgeon s er jh ax n, surname s er n ey m, surpass s er p ae s
surplus s er p l ah s, surreal s er iy l, surrogate s er ax g ax t, surveillance s er v ey l ax n s, survey s er v ey, suspend s ax s p eh n d
suspense s ax s p eh n s, suspicion s ax s p ih sh ax n, suspicious s ax s p ih sh ax s, sustain s ax s t ey n, swamp s w aa m p
swap s w aa p, swarm s w ao r m, swat s w aa t, swerve s w er v, swift s w ih f t, swindle s w ih n d ax l, swine s w ay n
swirl s w er l, swivel s w ih v ax l, swollen s w ow l ax n, swoop s w uw p, syllable s ih l ax b ax l, symmetry s ih m ax t r iy
sympathy s ih m p ax th iy, synagogue s ih n ax g aa g, synonym s ih n ax n ih m, synthetic s ih n th eh t ih k, syrup s ih r ax p
`);
D.push(`
tabby t ae b iy, tablet t ae b l ax t, tack t ae k, tactic t ae k t ih k, tadpole t ae d p ow l, taffy t ae f iy, tailor t ey l er
talon t ae l ax n, tandem t ae n d ax m, tangent t ae n jh ax n t, tantrum t ae n t r ax m, tapestry t ae p ax s t r iy
tapioca t ae p iy ow k ax, tarantula t er ae n ch ax l ax, tardy t aa r d iy, tariff t eh r ax f, tarnish t aa r n ih sh, tarp t aa r p
tart t aa r t, tassel t ae s ax l, tavern t ae v er n, technical t eh k n ih k ax l, technique t eh k n iy k, tedious t iy d iy ax s
teeter t iy t er, telegram t eh l ax g r ae m, telescope t eh l ax s k ow p, temperament t eh m p r ax m ax n t, tempest t eh m p ax s t
tempo t eh m p ow, tenant t eh n ax n t, tendency t eh n d ax n s iy, tendon t eh n d ax n, tentacle t eh n t ax k ax l
terminal t er m ax n ax l, termite t er m ay t, terrace t eh r ax s, terrain t er ey n, terrific t er ih f ih k, terrify t eh r ax f ay
tether t eh dh er, textile t eh k s t ay l, texture t eh k s ch er, thatch th ae ch, thaw th ao, theft th eh f t, therapist th eh r ax p ax s t
thermal th er m ax l, thermometer th er m aa m ax t er, thermos th er m ax s, thesis th iy s ax s, thicket th ih k ax t, thimble th ih m b ax l
thistle th ih s ax l, thrash th r ae sh, threshold th r eh sh hh ow l d, thrift th r ih f t, thrifty th r ih f t iy, thrive th r ay v
throb th r aa b, throng th r ao ng, thud th ah d, thug th ah g, thump th ah m p, tiara t iy aa r ax, tidal t ay d ax l, tidy t ay d iy
tile t ay l, tilt t ih l t, timid t ih m ax d, tinsel t ih n s ax l, tint t ih n t, tirade t ay r ey d, toad t ow d, toboggan t ax b aa g ax n
toddler t aa d l er, toffee t ao f iy, tofu t ow f uw, toil t oy l, tolerate t aa l er ey t, toll t ow l, tomato t ax m ey t ow
tonsil t aa n s ax l, topaz t ow p ae z, torment t ao r m eh n t, tortoise t ao r t ax s, toucan t uw k ae n, tournament t uh r n ax m ax n t
tow t ow, toxin t aa k s ax n, traction t r ae k sh ax n, tractor t r ae k t er, tramp t r ae m p, trample t r ae m p ax l
trampoline t r ae m p ax l iy n, tranquil t r ae ng k w ax l, transaction t r ae n z ae k sh ax n, transfer t r ae n s f er
transit t r ae n z ax t, translate t r ae n z l ey t, transmit t r ae n z m ih t, transparent t r ae n s p eh r ax n t
transplant t r ae n s p l ae n t, transport t r ae n s p ao r t, trapeze t r ax p iy z, trawler t r ao l er, treacherous t r eh ch er ax s
treadmill t r eh d m ih l, treason t r iy z ax n, trellis t r eh l ax s, tremendous t r ax m eh n d ax s, trench t r eh n ch
trespass t r eh s p ae s, triangle t r ay ae ng g ax l, tribute t r ih b y uw t, tributary t r ih b y ax t eh r iy, tricycle t r ay s ih k ax l
trifle t r ay f ax l, trillion t r ih l y ax n, trilogy t r ih l ax jh iy, trim t r ih m, trinket t r ih ng k ax t, trio t r iy ow
triple t r ih p ax l, tripod t r ay p aa d, trivia t r ih v iy ax, trolley t r aa l iy, trombone t r aa m b ow n, troop t r uw p
trot t r aa t, trough t r ao f, trousers t r aw z er z, trout t r aw t, trowel t r aw ax l, truant t r uw ax n t, truce t r uw s
truffle t r ah f ax l, tsunami s uw n aa m iy, tuba t uw b ax, tuck t ah k, tuition t uw ih sh ax n, tumor t uw m er, tuna t uw n ax
tundra t ah n d r ax, turbine t er b ay n, turbulence t er b y ax l ax n s, turkey t er k iy, turmoil t er m oy l, turnip t er n ax p
turquoise t er k oy z, turret t er ax t, tusk t ah s k, tutor t uw t er, tuxedo t ah k s iy d ow, tweed t w iy d, tweezers t w iy z er z
twig t w ih g, twine t w ay n, twirl t w er l, typhoon t ay f uw n, tyrant t ay r ax n t
udder ah d er, ukulele y uw k ax l ey l iy, ulcer ah l s er, ultimatum ah l t ax m ey t ax m, umpire ah m p ay er
unanimous y uw n ae n ax m ax s, undergo ah n d er g ow, unicorn y uw n ax k ao r n, unify y uw n ax f ay, universal y uw n ax v er s ax l
unravel ah n r ae v ax l, unruly ah n r uw l iy, untidy ah n t ay d iy, upholstery ax p ow l s t er iy, uranium y er ey n iy ax m
usher ah sh er, utensil y uw t eh n s ax l, utility y uw t ih l ax t iy, utter ah t er
vaccine v ae k s iy n, vagabond v ae g ax b aa n d, valiant v ae l y ax n t, valid v ae l ax d, valor v ae l er, valve v ae l v
vandal v ae n d ax l, vanquish v ae ng k w ih sh, variable v eh r iy ax b ax l, variety v er ay ax t iy, varnish v aa r n ih sh
vary v eh r iy, vault v ao l t, vegetarian v eh jh ax t eh r iy ax n, vehicle v iy ax k ax l, velocity v ax l aa s ax t iy, vendor v eh n d er
veneer v ax n ih r, venison v eh n ax s ax n, ventilate v eh n t ax l ey t, venture v eh n ch er, veranda v er ae n d ax, verb v er b
verdict v er d ih k t, verge v er jh, verify v eh r ax f ay, vermin v er m ax n, versatile v er s ax t ax l, vertical v er t ih k ax l
vest v eh s t, veteran v eh t er ax n, veterinarian v eh t r ax n eh r iy ax n, veto v iy t ow, vex v eh k s, viable v ay ax b ax l
vibrant v ay b r ax n t, vicinity v ax s ih n ax t iy, vicious v ih sh ax s, vigil v ih jh ax l, vigor v ih g er, villa v ih l ax
violation v ay ax l ey sh ax n, viper v ay p er, visible v ih z ax b ax l, visor v ay z er, visual v ih zh ax w ax l, vitamin v ay t ax m ax n
vivacious v ay v ey sh ax s, vocabulary v ow k ae b y ax l eh r iy, vocation v ow k ey sh ax n, vogue v ow g, volley v aa l iy
volleyball v aa l iy b ao l, voltage v ow l t ax jh, volunteer v aa l ax n t ih r, vomit v aa m ax t, voucher v aw ch er, vulture v ah l ch er
waddle w aa d ax l, wafer w ey f er, waffle w aa f ax l, wail w ey l, waitress w ey t r ax s, waive w ey v, walnut w ao l n ah t
walrus w ao l r ax s, wand w aa n d, ware w eh r, warehouse w eh r hh aw s, warp w ao r p, warrant w ao r ax n t, warranty w ao r ax n t iy
wart w ao r t, wary w eh r iy, wasp w aa s p, watt w aa t, wavy w ey v iy, weasel w iy z ax l, weld w eh l d, welfare w eh l f eh r
wharf w ao r f, wheelbarrow w iy l b eh r ow, whim w ih m, whimsical w ih m z ih k ax l, whisk w ih s k, whisker w ih s k er
whittle w ih t ax l, wick w ih k, wicker w ih k er, widen w ay d ax n, width w ih d th, wield w iy l d, wigwam w ih g w aa m, wiry w ay er iy
wizard w ih z er d, wobble w aa b ax l, wok w aa k, wolverine w uh l v er iy n, wombat w aa m b ae t, woodchuck w uh d ch ah k
woodpecker w uh d p eh k er, wrangle r ae ng g ax l, wreath r iy th, wreckage r eh k ax jh, wren r eh n, wrench r eh n ch, wrestle r eh s ax l
wretched r eh ch ax d, wriggle r ih g ax l, wring r ih ng, wrinkle r ih ng k ax l, xylophone z ay l ax f ow n, yak y ae k, yam y ae m
yarn y aa r n, yeast y iy s t, yield y iy l d, yodel y ow d ax l, yogurt y ow g er t, yolk y ow k, zeal z iy l, zealous z eh l ax s
zenith z iy n ax th, zest z eh s t, zigzag z ih g z ae g, zinc z ih ng k, zucchini z uw k iy n iy
alcoholic ae l k ax hh aa l ih k, ammo ae m ow, bae b ey, baddie b ae d iy, bling b l ih ng, booyah b uw y aa, bruh b r ah, dawg d ao g
diss d ih s, everythang eh v r iy th ae ng, froyo f r ow y ow, funkadelic f ah ng k ax d eh l ih k, gangsta g ae ng s t ax, gimme g ih m iy
gotcha g aa ch ax, hella hh eh l ax, holla hh aa l ax, homie hh ow m iy, hottie hh aa t iy, howdy hh aw d iy, jive jh ay v
kinda k ay n d ax, lemme l eh m iy, lil l ih l, lovey l ah v iy, oughta ao t ax, shawty sh ao t iy, shoulda sh uh d ax, sorta s ao r t ax
swag s w ae g, thang th ae ng, tryna t r ay n ax, whatcha w ah ch ax, wassup w ax s ah p, woulda w uh d ax, yall y ao l
yeehaw y iy hh ao, zillion z ih l y ax n, coulda k uh d ax, musta m ah s t ax, dunno d ax n ow, wanna's w aa n ax z
betcha b eh ch ax, gotchu g aa ch uw, cuz k ah z, coz k ah z, 'bout ax b aw t, 'cuz k ah z, c'mon k ax m aa n, cmon k ax m aa n
aaliyah aa l iy ax, adele ax d eh l, alan ae l ax n, albert ae l b er t, alexander ae l ax g z ae n d er, alicia ax l iy sh ax
amanda ax m ae n d ax, andy ae n d iy, angie ae n jh iy, anthony ae n th ax n iy, ariana aa r iy aa n ax, ashley ae sh l iy
barbara b aa r b r ax, becky b eh k iy, beyonce b iy aa n s ey, billie b ih l iy, brad b r ae d, brandon b r ae n d ax n, brenda b r eh n d ax
bruce b r uw s, bryan b r ay ax n, caroline k eh r ax l ay n, carrie k ae r iy, catherine k ae th r ax n, cecilia s ax s iy l y ax
charles ch aa r l z, charlotte sh aa r l ax t, chloe k l ow iy, christina k r ih s t iy n ax, christine k r ih s t iy n
christopher k r ih s t ax f er, cindy s ih n d iy, clara k l eh r ax, claire k l eh r, debbie d eh b iy, dennis d eh n ih s
diana d ay ae n ax, diane d ay ae n, donna d aa n ax, dylan d ih l ax n, eddie eh d iy, edward eh d w er d, elena eh l ax n ax
eleanor eh l ax n er, elise ih l iy s, emma eh m ax, evelyn eh v ax l ih n, freddie f r eh d iy, gabriel g ey b r iy ax l, gary g eh r iy
hannah hh ae n ax, harold hh eh r ax l d, heather hh eh dh er, henry hh eh n r iy, isabella ih z ax b eh l ax, jackie jh ae k iy
jacob jh ey k ax b, jake jh ey k, jason jh ey s ax n, jennifer jh eh n ax f er, jeremy jh eh r ax m iy, jerry jh eh r iy, jesse jh eh s iy
jessica jh eh s ih k ax, jimi jh ih m iy, joan jh ow n, joanna jh ow ae n ax, joel jh ow l, jonathan jh aa n ax th ax n, jose hh ow z ey
joshua jh aa sh uw ax, judy jh uw d iy, julia jh uw l y ax, julie jh uw l iy, karen k eh r ax n, kathy k ae th iy, katy k ey t iy
kenny k eh n iy, kim k ih m, kyle k ay l, larry l eh r iy, lauren l ao r ax n, leah l iy ax, lena l iy n ax, leonard l eh n er d
linda l ih n d ax, liz l ih z, lola l ow l ax, louise l uw iy z, lucas l uw k ax s, luke l uw k, lynn l ih n, madison m ae d ih s ax n
marco m aa r k ow, margaret m aa r g er ih t, martha m aa r th ax, martin m aa r t ax n, matthew m ae th y uw, maureen m ao r iy n
megan m eh g ax n, melissa m ax l ih s ax, michelle m ih sh eh l, miley m ay l iy, molly m aa l iy, monica m aa n ih k ax, nathan n ey th ax n
nicole n ih k ow l, olivia ax l ih v iy ax, oscar aa s k er, pamela p ae m ax l ax, patrick p ae t r ih k, paula p ao l ax, peggy p eh g iy
philip f ih l ax p, rebecca r ax b eh k ax, richard r ih ch er d, rita r iy t ax, roger r aa jh er, ronnie r aa n iy, roxanne r aa k s ae n
ryan r ay ax n, samantha s ax m ae n th ax, sandra s ae n d r ax, scott s k aa t, sean sh ao n, shannon sh ae n ax n, sharon sh eh r ax n
sophia s ow f iy ax, sophie s ow f iy, stella s t eh l ax, stephanie s t eh f ax n iy, steven s t iy v ax n, sue s uw, susie s uw z iy
tammy t ae m iy, thomas t aa m ax s, tiffany t ih f ax n iy, timmy t ih m iy, tina t iy n ax, valerie v ae l er iy, victoria v ih k t ao r iy ax
vincent v ih n s ax n t, wendy w eh n d iy, zoe z ow iy
amsterdam ae m s t er d ae m, athens ae th ax n z, atlanta ae t l ae n t ax, australia ao s t r ey l y ax, austria ao s t r iy ax
baltimore b ao l t ax m ao r, bangkok b ae ng k aa k, barcelona b aa r s ax l ow n ax, beijing b ey jh ih ng, belgium b eh l jh ax m
bermuda b er m y uw d ax, bethlehem b eh th l ih hh eh m, birmingham b er m ih ng hh ae m, bombay b aa m b ey, buenos b w ey n ax s
cairo k ay r ow, calcutta k ae l k ah t ax, cambridge k ey m b r ih jh, chile ch ih l iy, colorado k aa l er aa d ow, copenhagen k ow p ax n hh ey g ax n
cuba k y uw b ax, dallas d ae l ax s, delhi d eh l iy, denver d eh n v er, dublin d ah b l ih n, dubai d uw b ay, egypt iy jh ax p t
geneva jh ax n iy v ax, glasgow g l ae s g ow, hamburg hh ae m b er g, harlem hh aa r l ax m, havana hh ax v ae n ax, honolulu hh aa n ax l uw l uw
houston hh y uw s t ax n, hungary hh ah ng g er iy, idaho ay d ax hh ow, illinois ih l ax n oy, indiana ih n d iy ae n ax, iowa ay ax w ax
iran ih r aa n, iraq ih r aa k, israel ih z r iy ax l, istanbul ih s t aa n b uh l, jamaica jh ax m ey k ax, kansas k ae n z ax s
kentucky k ax n t ah k iy, kenya k eh n y ax, lisbon l ih z b ax n, louisiana l uw iy z iy ae n ax, madrid m ax d r ih d, malibu m ae l ax b uw
manila m ax n ih l ax, massachusetts m ae s ax ch uw s ax t s, melbourne m eh l b er n, memphis m eh m f ax s, miami m ay ae m iy
michigan m ih sh ih g ax n, milan m ax l aa n, minnesota m ih n ax s ow t ax, mississippi m ih s ax s ih p iy, missouri m ax z uh r iy
monaco m aa n ax k ow, montana m aa n t ae n ax, montreal m aa n t r iy ao l, morocco m er aa k ow, mumbai m uh m b ay, munich m y uw n ih k
nashville n ae sh v ih l, nebraska n ax b r ae s k ax, nepal n ax p aa l, netherlands n eh dh er l ax n d z, nigeria n ay jh ih r iy ax
oklahoma ow k l ax hh ow m ax, oregon ao r ax g ax n, oslo aa z l ow, ottawa aa t ax w ax, pakistan p ae k ih s t ae n, panama p ae n ax m aa
pennsylvania p eh n s ax l v ey n y ax, peru p er uw, philadelphia f ih l ax d eh l f iy ax, poland p ow l ax n d, portland p ao r t l ax n d
portugal p ao r ch ax g ax l, prague p r aa g, sahara s ax hh eh r ax, seoul s ow l, shanghai sh ae ng hh ay, siberia s ay b ih r iy ax
singapore s ih ng ax p ao r, stockholm s t aa k hh ow l m, sweden s w iy d ax n, switzerland s w ih t s er l ax n d, sydney s ih d n iy
taipei t ay p ey, thailand t ay l ae n d, toronto t er aa n t ow, ukraine y uw k r ey n, utah y uw t ao, vancouver v ae n k uw v er
venice v eh n ax s, vermont v er m aa n t, vienna v iy eh n ax, vietnam v iy eh t n aa m, virginia v er jh ih n y ax, wales w ey l z
wisconsin w ih s k aa n s ax n, wyoming w ay ow m ih ng, yorkshire y ao r k sh er
`);
D.push(`
vowel v aw ax l, noun n aw n, stead s t eh d, equate ih k w ey t, clothe k l ow dh, paragraph p eh r ax g r ae f, crease k r iy s
determine d ax t er m ax n, quart k w ao r t, fig f ih g, rung r ah ng, swam s w ae m, swum s w ah m, shaken sh ey k ax n
sought s ao t, dealt d eh l t, leapt l eh p t, spelt s p eh l t, spilt s p ih l t, bled b l eh d, sped s p eh d, spun s p ah n
strung s t r ah ng, swung s w ah ng, clung k l ah ng, flung f l ah ng, stung s t ah ng, wrung r ah ng, spat s p ae t, crept k r eh p t
wove w ow v, woven w ow v ax n, woken w ow k ax n, bade b ae d, forbade f er b ae d, arisen er ih z ax n, awoken ax w ow k ax n
shrank sh r ae ng k, shrunk sh r ah ng k, stank s t ae ng k, sprang s p r ae ng, sprung s p r ah ng, slung s l ah ng, stunk s t ah ng k
beheld b ih hh eh l d, withheld w ih th hh eh l d, forgave f er g ey v, overcame ow v er k ey m, probable p r aa b ax b ax l
mice m ay s, lice l ay s, oxen aa k s ax n, halves hh ae v z, selves s eh l v z, shelves sh eh l v z, calves k ae v z, loaves l ow v z
twelfth t w eh l f th, thrice th r ay s, shan't sh ae n t, ne'er n eh r, e'er eh r, lotta l aa t ax, cos k ah z, finna f ih n ax
oo uw, ooo uw, oooh uw, uhh ah, um ah m, haha hh aa hh aa, hahaha hh aa hh aa hh aa, heh hh eh, shh sh, shoo sh uw, eh eh
yah y aa, yea y ey, ay ay, oi oy, ole ow l ey, doo d uw, dum d ah m, di d iy, dee d iy, wop w aa p, sha sh aa, shoop sh uw p
shang sh ae ng, lalala l aa l aa l aa, nanana n aa n aa n aa, tra t r aa, fa f aa, sol s ow l, ti t iy, mi m iy, re r ey
woohoo w uw hh uw, yoohoo y uw hh uw, hoo hh uw, pow p aw, zap z ae p, wham w ae m, tock t aa k, ding d ih ng, dong d ao ng
brr b r, psst p s t, ugh ah g, yuck y ah k, whoops w uh p s, wee w iy, whee w iy, yippee y ih p iy, hooray hh uh r ey, hurrah hh er aa
lala l aa l aa, nana n aa n ax, dada d aa d aa, mamma's m aa m ax z, papi p aa p iy, mami m aa m iy
amor ax m ao r, corazon k ao r ax z ow n, adieu ax d uw, bonjour b ow n zh uh r, ciao ch aw, hola ow l ax, aloha's ax l ow hh aa z
sayonara s ay ax n aa r ax, konnichiwa k ow n iy ch iy w aa, arigato aa r iy g aa t ow, kawaii k ax w ay iy, senpai s eh n p ay
heartstrings hh aa r t s t r ih ng z, lullabies l ah l ax b ay z, sweetheart's s w iy t hh aa r t s, starlit s t aa r l ih t
moonbeam m uw n b iy m, sunbeam s ah n b iy m, daydreaming d ey d r iy m ih ng, stardust's s t aa r d ah s t s, heartbeat's hh aa r t b iy t s
rainbow's r ey n b ow z, forevermore's f er eh v er m ao r z, bittersweet's b ih t er s w iy t s
tonight's t ax n ay t s, today's t ax d ey z, tomorrow's t ax m aa r ow z, yesterday's y eh s t er d ey z, everyone's eh v r iy w ah n z
nobody's n ow b aa d iy z, somebody's s ah m b aa d iy z, everybody's eh v r iy b aa d iy z, nothing's n ah th ih ng z
something's s ah m th ih ng z, everything's eh v r iy th ih ng z, love's l ah v z, heart's hh aa r t s, life's l ay f s
world's w er l d z, baby's b ey b iy z, girl's g er l z, boy's b oy z, man's m ae n z, god's g aa d z, night's n ay t s
goin' g ow ih n, doin' d uw ih n, lovin' l ah v ih n, feelin' f iy l ih n, livin' l ih v ih n, dancin' d ae n s ih n, singin' s ih ng ih n
runnin' r ah n ih n, comin' k ah m ih n, somethin' s ah m th ih n, everythin' eh v r iy th ih n, nothin's n ah th ih n z
talkin' t ao k ih n, walkin' w ao k ih n, rockin' r aa k ih n, rollin' r ow l ih n, cryin' k r ay ih n, tryin' t r ay ih n
dyin' d ay ih n, lyin' l ay ih n, flyin' f l ay ih n, burnin' b er n ih n, waitin' w ey t ih n, thinkin' th ih ng k ih n
missin' m ih s ih n, lookin' l uh k ih n, makin' m ey k ih n, takin' t ey k ih n, breakin' b r ey k ih n, shakin' sh ey k ih n
`);

export const DICT_TEXT = D.join(String.fromCharCode(10));
