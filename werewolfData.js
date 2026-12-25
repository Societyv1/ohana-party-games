const WW_ROLES = {
  // ===== ฝั่งชาวบ้าน (Villager Team) =====
  villager: {
    id: 'villager',
    name: 'ชาวบ้าน',
    enName: 'VILLAGER',
    team: 'village',
    teamLabel: 'ฝั่งชาวบ้าน (ฝ่ายดี)',
    badgeColor: '#d97706',
    image: '/assets/werewolf/role_villager.jpg',
    shortDesc: 'ไม่มีพลังพิเศษ เน้นจับผิด วิเคราะห์คำพูด และโหวตกำจัดหมาป่า',
    description: 'ไม่มีพลังพิเศษ เน้นจับผิด วิเคราะห์คำพูด และโหวตกำจัดหมาป่าในตอนกลางวัน'
  },
  seer: {
    id: 'seer',
    name: 'ผู้หยั่งรู้ / เทพพยากรณ์',
    enName: 'SEER',
    team: 'village',
    teamLabel: 'ฝั่งชาวบ้าน (ฝ่ายดี)',
    badgeColor: '#7c3aed',
    image: '/assets/werewolf/role_seer.jpg',
    shortDesc: 'ตรวจได้คืนละ 1 คนว่าอยู่ฝั่งดีหรือฝั่งร้าย',
    description: 'ตื่นตอนกลางคืนตรวจได้คืนละ 1 คนว่าอยู่ฝั่งดีหรือฝั่งร้าย เพื่อนำข้อมูลมาชี้นำทีมในตอนเช้า'
  },
  guard: {
    id: 'guard',
    name: 'การ์ด',
    enName: 'GUARD',
    team: 'village',
    teamLabel: 'ฝั่งชาวบ้าน (ฝ่ายดี)',
    badgeColor: '#2563eb',
    image: '/assets/werewolf/role_guard.jpg',
    shortDesc: 'เลือกปกป้องผู้เล่น 1 คนในตอนกลางคืนให้รอดจากหมาป่า',
    description: 'เลือกปกป้องผู้เล่น 1 คนในตอนกลางคืน หากหมาป่าเลือกกินคนที่ถูกการ์ดคุ้มกันจะรอด (ห้ามกันคนเดิมซ้ำ 2 คืนติด)'
  },
  spellcaster: {
    id: 'spellcaster',
    name: 'ผู้ร่ายคำสาปใบ้',
    enName: 'SPELL-CASTER',
    team: 'village',
    teamLabel: 'ฝั่งชาวบ้าน (ฝ่ายดี)',
    badgeColor: '#6d28d9',
    image: '/assets/werewolf/role_spellcaster.jpg',
    shortDesc: 'สาปให้ผู้เล่น 1 คนพูดหรือสื่อสารไม่ได้ในเช้าวันนั้น',
    description: 'ตื่นตอนกลางคืนเพื่อร่ายคำสาปใบ้ใส่ผู้เล่น 1 คน ทำให้คนนั้นพูดหรือสื่อสารไม่ได้ตลอดช่วงเช้าวันนั้น (เลือกซ้ำได้)'
  },
  hunter: {
    id: 'hunter',
    name: 'นายพราน',
    enName: 'HUNTER',
    team: 'village',
    teamLabel: 'ฝั่งชาวบ้าน (ฝ่ายดี)',
    badgeColor: '#0f766e',
    image: '/assets/werewolf/role_hunter.jpg',
    shortDesc: 'ตายแล้วสามารถยิงลากผู้เล่นอื่นไปด้วยได้ 1 คน',
    description: 'อยู่ฝั่งชาวบ้าน หากถูกหมาป่ากัดตายหรือถูกโหวตประหาร สามารถยิงลากผู้เล่นที่ยังมีชีวิตอยู่ไปด้วยได้ทันที 1 คน'
  },

  // ===== ฝั่งอิสระ (Solo / Neutral Team) =====
  fool: {
    id: 'fool',
    name: 'คนบ้า',
    enName: 'FOOL / TANNER',
    team: 'solo',
    teamLabel: 'ฝั่งอิสระ (เล่นเพื่อตัวเอง)',
    badgeColor: '#ca8a04',
    image: '/assets/werewolf/role_fool.jpg',
    shortDesc: 'ทำให้ตัวเองถูกโหวตประหารตอนกลางวันเพื่อชนะเกมทันที',
    description: 'ตัวละครฝั่งอิสระ ไม่ขึ้นกับชาวบ้านหรือหมาป่า เป้าหมายหลักคือทำให้ตัวเองถูกโหวตประหารในตอนกลางวัน หากทำสำเร็จจะชนะเกมทันที'
  },

  // ===== ฝั่งหมาป่า (Werewolf Team) =====
  werewolf: {
    id: 'werewolf',
    name: 'มนุษย์หมาป่า',
    enName: 'WEREWOLF',
    team: 'wolf',
    teamLabel: 'ฝั่งหมาป่า (ฝ่ายร้าย)',
    badgeColor: '#dc2626',
    image: '/assets/werewolf/role_werewolf.jpg',
    shortDesc: 'ลืมตาเห็นกันตอนกลางคืนและเลือกกำจัดผู้เล่น 1 คนต่อคืน',
    description: 'ลืมตาเห็นกันในตอนกลางคืนและเลือกกำจัดผู้เล่น 1 คนต่อคืน เน้นเก็บตัวละครสำคัญอย่างผู้หยั่งรู้หรือการ์ด'
  },
  wolfcub: {
    id: 'wolfcub',
    name: 'ลูกหมาป่า',
    enName: 'WOLF CUB',
    team: 'wolf',
    teamLabel: 'ฝั่งหมาป่า (ฝ่ายร้าย)',
    badgeColor: '#ea580c',
    image: '/assets/werewolf/role_wolfcub.jpg',
    shortDesc: 'อยู่ฝั่งหมาป่า หากถูกโหวตออก คืนถัดไปหมาป่าฆ่าได้ 2 คน',
    description: 'อยู่ฝั่งหมาป่าและตื่นล่าพร้อมหมาป่าในตอนกลางคืน หากถูกโหวตออก คืนถัดไปฝั่งหมาป่าจะได้กำจัดผู้เล่นเพิ่มเป็น 2 คน'
  },
  minion: {
    id: 'minion',
    name: 'สมุนรับใช้ / มินเนี่ยน',
    enName: 'MINION',
    team: 'wolf',
    teamLabel: 'ฝั่งหมาป่า (ฝ่ายร้าย)',
    badgeColor: '#9f1239',
    image: '/assets/werewolf/role_minion.jpg',
    shortDesc: 'รู้ว่าใครเป็นหมาป่าตั้งแต่ต้นเกม แต่ไม่ได้ตื่นล่าพร้อมหมาป่า',
    description: 'อยู่ฝั่งหมาป่า รู้ว่าใครเป็นหมาป่าตั้งแต่คืนแรกเพื่อช่วยปั่นและปกป้องฝูงในตอนกลางวัน แต่ไม่ได้ตื่นล่าพร้อมหมาป่าทุกคืน'
  }
};

const PLAYER_COLORS = [
  '#b45309', '#b91c1c', '#6d28d9', '#0e7490',
  '#047857', '#be185d', '#1d4ed8', '#a16207'
];

function getRecommendedSetup(playerCount) {
  const n = Math.max(4, playerCount);
  const wolves = n >= 10 ? 2 : 1;
  const wolfcub = n >= 7;
  const minion = n >= 6;
  const seer = true;
  const guard = n >= 5;
  const spellcaster = n >= 6;
  const hunter = n >= 7;
  const fool = n >= 8;
  const specials =
    wolves +
    (wolfcub ? 1 : 0) +
    (minion ? 1 : 0) +
    (seer ? 1 : 0) +
    (guard ? 1 : 0) +
    (spellcaster ? 1 : 0) +
    (hunter ? 1 : 0) +
    (fool ? 1 : 0);
  const villager = Math.max(0, n - specials);
  return {
    werewolf: wolves,
    villager,
    wolfcub,
    minion,
    seer,
    guard,
    spellcaster,
    hunter,
    fool
  };
}

function buildRoleDeck(playerCount, config = {}) {
  const rec = getRecommendedSetup(playerCount);
  const wolfCount = Math.max(
    1,
    Math.min(Math.floor((playerCount - 1) / 2), Number(config.werewolf) || rec.werewolf)
  );

  const roles = [];
  for (let i = 0; i < wolfCount; i++) roles.push('werewolf');
  if (config.wolfcub && roles.length < playerCount) roles.push('wolfcub');
  if (config.minion && roles.length < playerCount) roles.push('minion');
  if (config.seer !== false && roles.length < playerCount) roles.push('seer');
  if (config.guard && roles.length < playerCount) roles.push('guard');
  if (config.spellcaster && roles.length < playerCount) roles.push('spellcaster');
  if (config.hunter && roles.length < playerCount) roles.push('hunter');
  if (config.fool && roles.length < playerCount) roles.push('fool');

  const requestedVillagers = Math.max(0, Number(config.villager) || 0);
  for (let i = 0; i < requestedVillagers && roles.length < playerCount; i++) {
    roles.push('villager');
  }

  while (roles.length < playerCount) {
    roles.push('villager');
  }

  for (let i = roles.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [roles[i], roles[j]] = [roles[j], roles[i]];
  }
  return roles;
}

module.exports = {
  WW_ROLES,
  PLAYER_COLORS,
  getRecommendedSetup,
  buildRoleDeck
};
