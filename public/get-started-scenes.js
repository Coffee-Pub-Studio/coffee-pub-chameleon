// The pictures of Get started (GitHub #2298; Thomas: the picture is the environment's template's): one scene a name, drawn with the theme's
// own colours (.sdk-art, public/sdk/system.css). get-started.js loads this file when it first draws the card.
//
//   sceneHtml(name, { rows, done, icon })   the svg, as markup
//     name   one of server/templates.js SCENES; any other draws the shopfront
//     rows   the list's own, { id, state }: each step has a piece of the picture, a dotted outline until the step is done. A piece whose
//            step this person does not have is simply there, as is everything that belongs to no step; the notice of the terms is not
//     done   nothing is left: the bunting is up, and the piece of a skipped step is not drawn
//     icon   the environment's icon for the sign, { glyph, family, weight } of its icon font; null draws the cup
//
// Numbers are the picture's own units, 560 by 180 with the ground at y 174. Classes: l a line; a, b, c, d, g, k a fill (the main colour, the
// accent, paper, lamplight, the ground, the line colour); x only once the piece is done.

// ---- the cast, placed by each scene ----
const n1 = (v) => +v.toFixed(1);
const person = (x,H,fill,g=174,more='') => {const r=n1(H*.142),w=n1(H*.45),b=n1(H*.64-w/2),cy=n1(g-H*.86);return `<path class="${fill} l" d="M${n1(x-w/2)} ${g}v-${b}a${w/2} ${w/2} 0 0 1 ${w} 0v${b}z"/><circle class="d l" cx="${x}" cy="${cy}" r="${r}"/><path class="l x" d="M${n1(x-r*.38)} ${n1(cy+r*.22)}q${n1(r*.38)} ${n1(r*.36)} ${n1(r*.76)} 0"/>${more}`};
const wave = (x,H,g=174) => `<path class="l" d="M${n1(x+H*.22)} ${n1(g-H*.44)}q${n1(H*.2)} ${n1(-H*.05)} ${n1(H*.2)} ${n1(-H*.34)}"/>`;
const pack = (x,H,f,g=174) => `<rect class="${f} l" x="${n1(x-H*.38)}" y="${n1(g-H*.6)}" width="${n1(H*.26)}" height="${n1(H*.36)}" rx="4"/>`;
const hardhat = (x,H,f,g=174) => {const r=n1(H*.17),y=n1(g-H*.89);return `<path class="${f} l" d="M${n1(x-r*1.3)} ${y}h${n1(r*2.6)}M${n1(x-r)} ${y}a${r} ${r} 0 0 1 ${r*2} 0z"/>`};
const HEART = '<path class="b l" d="M0 8c-6-4-8-7-8-10a4.200 4.200 0 0 1 8-1.500 4.200 4.200 0 0 1 8 1.500c0 3-2 6-8 10z"/>';
const at = (x,y,s,k=1) => `<g transform="translate(${x} ${y})${k===1?'':` scale(${k})`}">${s}</g>`;
const board = (x) => at(x,0,`<path class="l" d="M-12 126l-8 48M12 126l8 48"/><path class="c l" d="M-13 124h26l6 38h-38z"/>${at(0,145,HEART)}`);
const signpost = (x) => at(x,0,`<path class="l" d="M0 106v68"/><path class="c l" d="M-20 108h34l9 11-9 11h-34z"/>${at(-2,118,HEART,.85)}<path class="a l" d="M17 136h-26l-8 7.500 8 7.500h26z"/>`);
const robot = (x) => at(x-417,0,'<path class="l" d="M417 112v8"/><circle class="b l" cx="417" cy="110" r="3"/><path class="c l" d="M405 174v-8a6 6 0 0 1 6-6h12a6 6 0 0 1 6 6v8z"/><rect class="d l" x="400" y="120" width="34" height="26" rx="8"/><path class="l" d="M417 146v14"/><g class="x"><circle class="k" cx="411" cy="131" r="2.300"/><circle class="k" cx="423" cy="131" r="2.300"/><path class="l" d="M413 138q4 3 8 0"/></g>');
const phone = (x) => at(x-467,0,'<rect class="c l" x="451" y="116" width="32" height="58" rx="7"/><rect class="a l" x="456" y="123" width="22" height="39" rx="2"/><circle class="b l" cx="482" cy="118" r="6.500"/><path class="l x" d="M467 133v14M461.500 142l5.500 5.500 5.500-5.500"/>');
const mailbox = (x) => at(x-522,0,'<path class="l" d="M522 154v20"/><path class="a l" d="M500 154v-16a10 10 0 0 1 10-10h24a10 10 0 0 1 10 10v16z"/><path class="c l" d="M500 154v-16a10 10 0 0 1 20 0v16z"/><path class="b l" d="M534 140v-25h10v8h-10"/>');
const letter = (x,y,k=1) => at(x,y,'<rect class="c l" x="-18" y="-12" width="36" height="24" rx="3"/><path class="l" d="M-17-10L0 3 17-10"/><circle class="b l" cx="17" cy="-12" r="5"/>',k);
const letterStand = (x) => at(x,0,'<path class="l" d="M-16 148v26M16 148v26"/><rect class="a l" x="-24" y="142" width="48" height="7" rx="3"/>')+letter(x,129);
const owl = (x) => at(x,0,'<path class="l" d="M0 156v18M-14 156h28"/><path class="a l" d="M-16 156v-30l6 5a18 18 0 0 1 20 0l6-5v30z"/><circle class="c l" cx="-6" cy="137" r="4.500"/><circle class="c l" cx="6" cy="137" r="4.500"/><path class="b l" d="M-3 143h6l-3 5z"/>')+letter(x+2,160,.62);
// A person's own two steps, the same in every scene: their address on a post left of the middle (a scene's `post` moves it off
// what stands there), their bell on one to the right.
const atPost = (x) => at(x,0,'<path class="l" d="M0 100v74"/><circle class="c l" cy="84" r="16"/><circle class="b l x" cy="84" r="3.500"/><path class="l x" d="M3.500 80.500v5a3 3 0 0 0 6 0v-1.500a9.500 9.500 0 1 0-4.500 8"/>');
const bellPost = (x) => at(x,0,'<path class="l" d="M0 103v71M0 70v4"/><path class="d l" d="M-14 98c7-2 4-11 6-17 1-5 4-7 8-7s7 2 8 7c2 6-1 15 6 17z"/><path class="b l" d="M-4 98a4 4 0 0 0 8 0z"/><path class="l x" d="M-17 80q-3 5 0 10M17 80q3 5 0 10"/>');
// The camera on its post between the helper and the phone, and light or dark as a sun half day, half night, in the sky on the right.
const camera = (x) => at(x,0,'<path class="l" d="M0 94v80"/><rect class="a l" x="-15" y="72" width="23" height="22" rx="4"/><path class="b l" d="M8 80l9-6v18l-9-6z"/><circle class="c l x" cx="-3.500" cy="83" r="5"/>');
const friendHeart = (x) => at(x,82,HEART,1.3);
const halfSun = (x) => at(x,0,'<circle class="d l" cy="78" r="12"/><path class="k l" d="M0 66a12 12 0 0 1 0 24z"/><path class="l x" d="M-17 78h-5M-12 66l-4-4M-12 90l-4 4M0 61v-5M0 95v5"/>');
// Joining in: a speech bubble over the two on the left for a first message, a heart beside them for a friend, and a magnifying
// glass for looking around.
const bubble = (x) => at(x,-10,'<path class="c l" d="M-17 66h34a5 5 0 0 1 5 5v14a5 5 0 0 1-5 5H0l-9 9v-9h-8a5 5 0 0 1-5-5V71a5 5 0 0 1 5-5z"/><g class="x"><circle class="k" cx="-8" cy="78" r="2.200"/><circle class="k" cy="78" r="2.200"/><circle class="k" cx="8" cy="78" r="2.200"/></g>');
const magnifier = (x) => at(x,-6,'<circle class="c l" cy="76" r="10"/><path class="l" d="M7 83l8 10"/><path class="l x" d="M-5 74a6 6 0 0 1 5-4"/>');
const notice = (x,y,post) => at(x,y,`${post?`<path class="l" d="M0 28v${174-y-28}"/>`:''}<rect class="c l" x="-10" width="20" height="28" rx="2"/><path class="l" d="M-5 7h10M-5 12.500h7"/><path class="l x" d="M-4 20l3 3 5.500-6"/>`);
const plate = (sign,x,y,w,h,f='a') => `<rect class="${f} l" x="${x-w/2}" y="${y}" width="${w}" height="${h}" rx="6"/>${sign(x,y+h/2,h*.6)}`;
const CUP = '<path class="l" d="M44 30h4a7 7 0 0 1 0 14h-5"/><path class="b l" d="M12 26h33v13a14 14 0 0 1-14 14h-5a14 14 0 0 1-14-14z"/><path class="l" d="M7 58h43M23 19c-4-5 3-6 0-11M34 19c-4-5 3-6 0-11"/>';

// ---- the scenes ---- each a function of p(step, drawing) and sign(x, y, height), which draws the icon
const SCENES = {
  shopfront: { flags: [[14,30,222,42],[338,42,546,30]], draw: (p, sign) => {let aw='';for(let i=0;i<8;i++)aw+=`<path class="${i%2?'c':'b'} l" d="M${166+i*28.5} 80h28.5v17a14.250 11 0 0 1-28.5 0z"/>`;return `
  <rect class="c l" x="176" y="76" width="208" height="98"/><path class="g l" d="M300 174v-56a4 4 0 0 1 4-4h36a4 4 0 0 1 4 4v56z"/><circle class="k" cx="337" cy="148" r="2"/>`
  +p('terms',notice(364,120))
  +p('space','<rect class="d l" x="194" y="116" width="82" height="40" rx="3"/><g class="x"><path class="l" d="M235 116v8M210 146h50M222 146v10M248 146v10"/><path class="b l" d="M226 132a9 8 0 0 1 18 0z"/></g>')
  +p('look','<path class="l" d="M248 76v-8M312 76v-8"/>'+plate(sign, 280,32,108,36)+aw)
  +p('people',person(58,68,'b')+person(95,54,'a'))+p('welcome',board(146))+p('profile',person(322,57,'a',174,wave(322,57)))+p('ai',robot(417))+p('app',phone(467))+p('email',mailbox(522))}},
  castle: { flags: [[14,34,192,26],[368,26,546,34]], draw: (p, sign) => {const tower=(x)=>`<path class="c l" d="M${x} 174V62h8v8h8v-8h8v8h8v-8h8v112z"/><path class="l" d="M${x+20} 92v12"/>`;return p('profile',person(332,54,'a',96,wave(332,54,96)))
  +'<path class="c l" d="M200 174V82h16v10h20V82h16v10h20V82h16v10h20V82h16v10h20V82h16v92z"/>'+tower(172)+tower(348)
  +p('space','<path class="d l" d="M250 174v-24a30 30 0 0 1 60 0v24z"/><path class="l x" d="M262 127v12M271 122v17M280 120v19M289 122v17M298 127v12M256 139h48"/>')
  +p('look','<path class="b l" d="M164 62L192 26l28 36zM340 62l28-36 28 36z"/><path class="a l" d="M258 66h44v20c0 14-10 21-22 26-12-5-22-12-22-26z"/>'+sign(280,86,24))
  +p('terms',notice(368,114))
  +p('people',person(56,64,'a',174,'<path class="b l" d="M38 114q18 7 36 0l-9-5L58 78 47 109z"/>')+person(95,56,'b',174,'<path class="c l" d="M85 125a10 11 0 0 1 20 0z"/><path class="l" d="M115 174v-46M110 138h10"/>'))
  +p('welcome',board(146))+p('ai',robot(421))+p('app',phone(470))+p('email',owl(522))}},
  library: { flags: [[14,30,198,36],[384,28,546,28]], draw: (p, sign) => {const B=[[9,30,'b'],[12,26,'a'],[8,32,'d'],[14,28,'c'],[10,32,'a'],[9,24,'b'],[13,30,'d'],[10,28,'a']];const shelf=(y,o)=>{let x=183;return B.map((_,i)=>{const [w,h,f]=B[(i+o)%8];const s=`<rect class="${f} l" x="${x}" y="${y-h}" width="${w}" height="${h}" rx="1.500"/>`;x+=w+3;return s}).join('')};return `
  <rect class="c l" x="176" y="52" width="124" height="122" rx="4"/><path class="l" d="M176 92h124M176 132h124M238 132v42M232 150v8M244 150v8"/>`
  +p('look',plate(sign, 238,14,76,32)+shelf(91,0)+shelf(131,3))
  +p('space','<path class="d" d="M338 78l-22 62h72l-22-62z"/><path class="l" d="M352 36v22"/><path class="b l" d="M332 78a20 20 0 0 1 40 0z"/>')
  +p('profile',person(352,58,'a',146,wave(352,58,146)))
  +p('space','<path class="l" d="M318 146v28M386 146v28"/><rect class="c l" x="308" y="139" width="88" height="8" rx="3"/><path class="b l" d="M320 139v-5h20v5z"/>')
  +p('terms',notice(412,66))
  +p('people',pack(58,66,'d')+person(58,66,'b')+pack(97,54,'b')+person(97,54,'a'))+p('welcome',board(146))+p('ai',robot(424))+p('app',phone(472))+p('email',letterStand(524))}},
  mountain: { post: 117, flags: [[14,36,246,12],[310,24,546,36]], draw: (p, sign) => `
  <path class="c l" d="M104 174L250 42l50 50 30-26 110 108z"/>`
  +p('look','<path class="a" d="M118 174c40-34 90-38 134-16s100 2 166 16z"/><path class="b l" d="M250 42l-25 22.500 13 6 12-8 12 8 14-3z"/><path class="l" d="M250 42V6"/><path class="a l" d="M250 8h56l-9 14 9 14h-56z"/>'+sign(273,22,19))
  +'<path class="l" d="M186 174c44-12 6-34 34-46s8-34 26-48"/>'
  +p('profile',person(203,50,'a',132,'<path class="l" d="M222 132l-4-34M214 112h6M186 132h40"/>'))
  +p('space','<path class="c l" d="M300 174v-38h66v38z"/><path class="b l" d="M291 138l42-32 42 32z"/><rect class="d l" x="309" y="146" width="20" height="15" rx="2"/><path class="d l" d="M339 174v-28h17v28z"/>')
  +p('terms',notice(390,112,1))
  +p('people',person(56,68,'b',174,'<path class="l" d="M34 174l4-48M41 144h4"/>')+person(95,56,'d'))+p('welcome',signpost(142))+p('ai',robot(426))+p('app',phone(474))+p('email',mailbox(526))},
  'building-site': { flags: [[14,34,236,30],[412,30,546,38]], draw: (p, sign) => `
  <path class="l" d="M366 174V26M380 174V26M366 50l14-12M366 74l14-12M366 98l14-12M366 122l14-12M366 146l14-12M366 170l14-12M236 26h176M236 16h130M286 26v20M373 6l-137 10M373 6l39 20M366 26V12h14v14"/>
  <path class="l" d="M196 118V84h138v34M264 84v34"/><rect class="c l" x="196" y="118" width="138" height="56"/><path class="g l" d="M292 174v-38h28v38z"/>`
  +p('look',plate(sign, 286,46,90,30)+'<rect class="b l" x="362" y="10" width="22" height="18" rx="3"/><rect class="b l" x="400" y="26" width="14" height="14" rx="2"/>'+[0,1,2,3,4,5].map((i)=>`<path class="${i%2?'c':'b'} l" d="M${196+i*23} 118h23v9h-23z"/>`).join(''))
  +p('space','<rect class="d l" x="208" y="138" width="68" height="26" rx="2"/><path class="l x" d="M242 138v26M208 151h68"/>')
  +p('profile',person(214,48,'a',118,hardhat(214,48,'d',118)))
  +p('terms',notice(348,116,1))
  +p('people',person(58,66,'b',174,hardhat(58,66,'a'))+person(96,56,'a',174,hardhat(96,56,'b')))+p('welcome',board(148))+p('ai',robot(418))+p('app',phone(468))+p('email',mailbox(523))},
  schoolhouse: { flags: [[14,30,252,30],[308,30,546,30]], draw: (p, sign) => `
  <rect class="c l" x="176" y="92" width="208" height="82"/><path class="g l" d="M262 174v-44a4 4 0 0 1 4-4h28a4 4 0 0 1 4 4v44z"/>`
  +p('look','<path class="b l" d="M164 94l26-30h180l26 30z"/><path class="c l" d="M256 94V42h48v52z"/><path class="a l" d="M248 42l32-28 32 28z"/><circle class="d l" cx="280" cy="68" r="17"/>'+sign(280,68,17))
  +p('space','<rect class="d l" x="186" y="112" width="48" height="40" rx="2"/><rect class="d l" x="312" y="112" width="60" height="40" rx="2"/><g class="x"><path class="l" d="M194 143h12M200 143v9M214 143h12M220 143v9M322 143h12M328 143v9M348 143h12M354 143v9"/><path class="a l" d="M324 118h36v14h-36z"/></g>')
  +p('terms',notice(248,118))
  +p('people',pack(58,60,'a')+person(58,60,'b')+pack(96,52,'b')+person(96,52,'a'))+p('welcome',board(146))+p('profile',person(280,54,'a',174,wave(280,54)))+p('ai',robot(420))+p('app',phone(469))+p('email',mailbox(523))},
  lounge: { post: 119, flags: [[14,26,224,38],[312,38,546,26]], draw: (p, sign) => `
  <path class="b l" d="M38 174l-5-26h34l-5 26z"/><path class="a l" d="M50 148c-4-22-24-26-30-22 0 14 12 24 30 22zM50 148c-2-34 8-48 20-50 8 16 0 40-20 50zM50 148c8-14 24-16 32-10-4 10-18 16-32 10z"/>
  <rect class="c l" x="198" y="112" width="138" height="44" rx="12"/>`
  +p('look',plate(sign, 268,32,88,38)+'<rect class="b l" x="198" y="112" width="138" height="44" rx="12"/>')
  +p('people',person(228,54,'a',156)+person(262,50,'d',156))+p('profile',person(304,54,'c',156,wave(304,54,156)))
  +'<path class="c l" d="M200 166h134v-18H200zM186 138a9 9 0 0 1 18 0v32h-18zM330 138a9 9 0 0 1 18 0v32h-18zM194 170v4M340 170v4"/>'
  +p('look','<path class="b l" d="M204 148h126v20H204zM186 138a9 9 0 0 1 18 0v32h-18zM330 138a9 9 0 0 1 18 0v32h-18zM267 148v20"/>')
  +p('space','<path class="d" d="M362 104l-14 70h56l-14-70z"/><path class="l" d="M376 104v70M366 174h20"/><path class="a l" d="M366 78h20l10 27h-40z"/>')
  +p('terms',notice(414,70))
  +p('welcome',board(138))+p('ai',robot(427))+p('app',phone(475))+p('email',letterStand(526))},
  'camper-van': { flags: [[14,42,184,40],[386,36,546,44]], draw: (p, sign) => `
  <path class="c l" d="M194 160v-50a16 16 0 0 1 16-16h116c14 0 21 5 27 17l12 23a12 12 0 0 1 2 6v20z"/>`
  +p('look','<path class="b l" d="M194 136h172.500a10 10 0 0 1 .5 4v20H194z"/>'+plate(sign, 238,18,92,30)+'<path class="l" d="M284 33h24"/><path class="b l" d="M308 33l-8-14h9l9 8h30c9 0 14 4 14 7s-5 7-14 7h-30c-6 0-10-3-10-8z"/><path class="c l" d="M334 35l-14 15h10l18-15zM336 27l-7-10h7l12 10z"/>')
  +p('space','<rect class="b l" x="212" y="68" width="36" height="22" rx="3"/><path class="l" d="M224 68v-5h12v5M206 92h98"/><rect class="a l" x="254" y="74" width="22" height="16" rx="3"/><rect class="d l" x="281" y="64" width="17" height="26" rx="3"/><rect class="d l" x="208" y="104" width="40" height="24" rx="3"/><rect class="d l" x="255" y="104" width="40" height="24" rx="3"/>')
  +'<path class="l" d="M302 130v-22a4 4 0 0 1 4-4h20c8 0 12 3 16 11l7 15z"/>'
  +p('profile','<path class="a l" d="M310 130a12 11 0 0 1 24 0z"/><circle class="d l" cx="322" cy="112" r="8"/><path class="l x" d="M319 114q3 3 6 0"/><path class="l" d="M334 126q11 0 12-13"/>')
  +'<circle class="g l" cx="232" cy="160" r="14"/><circle class="c l" cx="232" cy="160" r="5"/><circle class="g l" cx="328" cy="160" r="14"/><circle class="c l" cx="328" cy="160" r="5"/>'
  +p('terms',notice(384,116,1))
  +p('people',pack(58,66,'a')+person(58,66,'b',174,'<path class="d l" d="M43 110q15-5 30 0M49 109a9 9 0 0 1 18 0"/>')+pack(97,54,'b')+person(97,54,'a'))+p('welcome',signpost(150))+p('ai',robot(420))+p('app',phone(469))+p('email',mailbox(524))},
};

// The environment's icon, centred on a point.
const signOf = (icon) => (x, y, h) => (icon
  ? `<text class="k x" x="${n1(x)}" y="${n1(y)}" font-size="${n1(h)}" font-family="${icon.family}" font-weight="${icon.weight}" text-anchor="middle" dominant-baseline="central">${icon.glyph}</text>`
  : `<g class="x sdk-art-fine" transform="translate(${n1(x - h * 0.5)} ${n1(y - h * 0.54)}) scale(${n1(h / 60 * 100) / 100})">${CUP}</g>`);

// Bunting along a hanging line, a flag every 26 units.
function bunting(lines) {
  const fills = 'badc';
  const along = (t, a, b, c) => (1 - t) * (1 - t) * a + 2 * (1 - t) * t * b + t * t * c;
  return lines.map(([x1, y1, x2, y2]) => {
    const mx = (x1 + x2) / 2;
    const my = (y1 + y2) / 2 + 26;
    const n = Math.round((x2 - x1) / 26);
    const flags = Array.from({ length: n - 1 }, (_, i) => {
      const t = (i + 1) / n;
      return `<path class="${fills[(i + 1) % 4]} l" d="M${n1(along(t, x1, mx, x2) - 7)} ${n1(along(t, y1, my, y2))}h14l-7 14z"/>`;
    });
    return `<path class="l" d="M${x1} ${y1}Q${mx} ${my} ${x2} ${y2}"/>${flags.join('')}`;
  }).join('');
}

export const SCENE_NAMES = Object.keys(SCENES);

export function sceneHtml(name, { rows = [], done = false, icon = null } = {}) {
  const states = new Map(rows.map((r) => [r.id, r.state]));
  const on = (id) => {
    if (!states.has(id)) return id === 'terms' ? 'none' : 'yes';
    return states.get(id) === 'done' ? 'yes' : done ? 'none' : 'no';
  };
  const scene = SCENES[Object.hasOwn(SCENES, name) ? name : 'shopfront'];
  const piece = (id, drawing) => `<g class="sdk-art-piece" data-piece="${id}" data-on="${on(id)}">${drawing}</g>`;
  return `<svg class="sdk-art" viewBox="0 0 560 180" aria-hidden="true">${done ? `<g data-bunting>${bunting(scene.flags)}</g>` : ''}${scene.draw(piece, signOf(icon))}${piece('devices',camera(443))}${piece('mode',halfSun(532))}${piece('hello',bubble(78))}${piece('friend',friendHeart(30))}${piece('around',magnifier(151))}${piece('address',atPost(scene.post || 125))}${piece('notices',bellPost(493))}<path class="l" d="M8 174h544"/></svg>`;
}
