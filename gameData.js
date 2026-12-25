const SUITS = [
  { id: 'spades', symbol: '♠', name: 'โพดำ', color: 'black' },
  { id: 'hearts', symbol: '♥', name: 'โพแดง', color: 'red' },
  { id: 'diamonds', symbol: '♦', name: 'ข้าวหลามตัด', color: 'red' },
  { id: 'clubs', symbol: '♣', name: 'ดอกจิก', color: 'black' }
];

const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];

const PLAYER_COLORS = [
  '#d97706', '#dc2626', '#7c3aed', '#0891b2',
  '#059669', '#db2777', '#2563eb', '#ca8a04'
];

const CARD_RULES = {
  A: {
    rank: 'A',
    title: 'โดนคนเดียว',
    shortCue: 'ยกช็อตคนเดียวเต็มๆ ไม่มีเพื่อนหาร',
    subtitle: 'SOLO SHOT',
    image: '/assets/cards/char_A.svg',
    badgeColor: '#dc2626',
    description: 'เจ้าของตารับจบไปเลยคนเดียวเต็มๆ ไม่มีเพื่อนหาร',
    targetType: 'self'
  },
  '2': {
    rank: '2',
    title: 'เลือกเพื่อน 1 คน',
    shortCue: 'ชี้เพื่อนในวง 1 คนมาร่วมโดนด้วยกัน',
    subtitle: 'PICK 1 BUDDY',
    image: '/assets/cards/char_2.svg',
    badgeColor: '#ea580c',
    description: 'เจ้าของตาเลือกเพื่อนในวง 1 คน มาร่วมชะตากรรมโดนด้วยกัน',
    targetType: 'pick1'
  },
  '3': {
    rank: '3',
    title: 'เลือกเพื่อน 2 คน',
    shortCue: 'ชี้เพื่อนในวง 2 คนมาร่วมวงโดนพร้อมกัน',
    subtitle: 'PICK 2 BUDDIES',
    image: '/assets/cards/char_3.svg',
    badgeColor: '#d97706',
    description: 'เจ้าของตาเลือกเพื่อนในวง 2 คน มาร่วมวงโดนพร้อมกัน',
    targetType: 'pick2'
  },
  '4': {
    rank: '4',
    title: 'เพื่อนฝั่งซ้ายโดน',
    shortCue: 'คนฝั่งซ้ายมือรับบทลงโทษไปเลย',
    subtitle: 'LEFT NEIGHBOR',
    image: '/assets/cards/char_4.svg',
    badgeColor: '#db2777',
    description: 'คนฝั่งซ้ายมือของเจ้าของตาในวงรับบทลงโทษไปเลย',
    targetType: 'left'
  },
  '5': {
    rank: '5',
    title: 'โดนทุกคน',
    shortCue: 'ยกแก้วพร้อมกันทั้งวง ไม่มีใครรอด',
    subtitle: 'EVERYBODY DRINKS',
    image: '/assets/cards/char_5.svg',
    badgeColor: '#b91c1c',
    description: 'ยกพร้อมกันทั้งวง ไม่มีใครรอด ชนแก้วแล้วลุย',
    targetType: 'all'
  },
  '6': {
    rank: '6',
    title: 'เพื่อนฝั่งขวาโดน',
    shortCue: 'คนฝั่งขวามือรับบทลงโทษไปเลย',
    subtitle: 'RIGHT NEIGHBOR',
    image: '/assets/cards/char_6.svg',
    badgeColor: '#9333ea',
    description: 'คนฝั่งขวามือของเจ้าของตาในวงรับบทลงโทษไปเลย',
    targetType: 'right'
  },
  '7': {
    rank: '7',
    title: 'ดวลปอด / ลากเสียง',
    shortCue: 'หาคู่ดวลลากเสียง ใครหมดลมก่อนโดน',
    subtitle: 'LUNG DUEL & BUDDY',
    image: '/assets/cards/char_7.svg',
    badgeColor: '#0891b2',
    description: 'หาคู่ประลอง 1 คน ดวลลากเสียงยาวใครหมดลมก่อนแพ้รับบทลงโทษ (สามารถจับคู่บัดดี้กันได้จากหน้านี้)',
    targetType: 'duel'
  },
  '8': {
    rank: '8',
    title: 'Relax พักผ่อน',
    shortCue: 'รอดตัว ปลอดภัยสบายๆ ในตานี้',
    subtitle: 'SAFE & CHILL',
    image: '/assets/cards/char_8.svg',
    badgeColor: '#059669',
    description: 'รอดตัว พักผ่อนสบายๆ ปลอดภัยในตานี้',
    targetType: 'safe'
  },
  '9': {
    rank: '9',
    title: 'มินิเกม',
    shortCue: 'สุ่มเกมย่อยเล่นทั้งวง ใครแพ้โดน',
    subtitle: 'MINI-GAME ROULETTE',
    image: '/assets/cards/char_9.svg',
    badgeColor: '#7c3aed',
    description: 'สุ่มมินิเกมเล่นกันทั้งวง ใครแพ้หรือพลาดรับบทลงโทษ',
    targetType: 'minigame'
  },
  '10': {
    rank: '10',
    title: 'เลอะ (โปะแป้ง)',
    shortCue: 'ใช้แป้งโปะหน้า หรือปะหน้าตามกติกา',
    subtitle: 'POWDER FACE',
    image: '/assets/cards/char_10.svg',
    badgeColor: '#64748b',
    description: 'ใช้แป้งโปะหน้า หรือปะหน้าตามกติกาของวง',
    targetType: 'self'
  },
  J: {
    rank: 'J',
    title: 'จับหน้า',
    shortCue: 'แตะหน้าเมื่อไหร่รีบจับตาม คนช้าสุดโดน',
    subtitle: 'TOUCH FACE — PERSISTENT',
    image: '/assets/cards/char_J.svg',
    badgeColor: '#2563eb',
    description: 'ถือตำแหน่งยาวจนกว่าจะมีคนจั่วได้ J ใบต่อไป แตะหน้าตัวเองเมื่อไหร่ทุกคนต้องรีบจับหน้าตาม คนสุดท้ายโดน',
    targetType: 'status_j'
  },
  Q: {
    rank: 'Q',
    title: 'เพื่อนไม่คบ',
    shortCue: 'ห้ามคุย ห้ามสบตา หรือตอบคำถามคนนี้',
    subtitle: 'SILENT QUEEN — PERSISTENT',
    image: '/assets/cards/char_Q.svg',
    badgeColor: '#e11d48',
    description: 'ถือตำแหน่งยาวจนกว่าจะมีคนจั่วได้ Q ใบต่อไป ห้ามคุย ห้ามสบตา หรือตอบคำถามคนที่ได้ Q ใครเผลอโดนทันที',
    targetType: 'status_q'
  },
  K: {
    rank: 'K',
    title: 'กฎ King',
    shortCue: 'ทำตามภารกิจ King หรือตั้งกฎพิเศษประจำรอบ',
    subtitle: 'KING DECREE — PERSISTENT',
    image: '/assets/cards/char_K.svg',
    badgeColor: '#ca8a04',
    description: 'ถือตำแหน่ง King ยาวจนกว่าจะมีคนจั่วได้ K ใบต่อไป ทำตามภารกิจที่สุ่มได้หรือใช้กฎพิเศษประจำรอบ',
    targetType: 'king'
  }
};

const MINI_GAMES = [
  {
    id: 'mg-1',
    name: 'หมวดหมู่ห้ามซ้ำ (Category)',
    rule: 'เจ้าของตาตั้งหมวดหมู่ (เช่น ยี่ห้อรถ, ผลไม้, จังหวัด) วนพูดทีละคน ห้ามซ้ำ ห้ามช้าเกิน 3 วิ ใครตันก่อนโดน'
  },
  {
    id: 'mg-2',
    name: 'ต่อคำท้าย (Word Chain)',
    rule: 'พูดคำ 2 พยางค์ขึ้นไป คนถัดไปต้องเอาพยางค์สุดท้ายมาขึ้นต้นคำใหม่ วนไปเรื่อยๆ ใครคิดไม่ออกใน 3 วิ โดน'
  },
  {
    id: 'mg-3',
    name: 'ฉันไม่เคย... (Never Have I Ever)',
    rule: 'ทุกคนชู 3 นิ้ว เจ้าของตาเริ่มพูด "ฉันไม่เคย..." ใครเคยทำต้องพับนิ้วลง เล่นวนจนกว่าจะมีคนนิ้วหมดก่อน คนนั้นโดน'
  },
  {
    id: 'mg-4',
    name: 'ห้ามพูดคำว่า "ใช่ / ไม่ / เอ่อ"',
    rule: 'เจ้าของตาไล่ยิงคำถามเพื่อนทีละคน คนตอบห้ามพูดคำว่า "ใช่", "ไม่", "เอ่อ", "อืม" ใครเผลอหลุดโดนทันที'
  },
  {
    id: 'mg-5',
    name: 'นับเลขระเบิด 7 (Buzz 7)',
    rule: 'นับ 1, 2, 3... วนรอบวง เลขไหนมีเลข 7 หรือหาร 7 ลงตัว (7, 14, 17, 21...) ห้ามพูดเลข ให้ปรบมือแทน ใครพลาดโดน'
  },
  {
    id: 'mg-6',
    name: 'ใครน่าจะ...ที่สุด (Most Likely To)',
    rule: 'เจ้าของตาตั้งคำถาม "ใครน่าจะ...ที่สุด?" นับ 1-2-3 ทุกคนชี้พร้อมกัน คนที่โดนชี้เยอะที่สุดโดน'
  },
  {
    id: 'mg-7',
    name: 'จ้องตาวัดใจ (Staring Contest)',
    rule: 'เจ้าของตาเลือกคู่ดวล 1 คน จ้องตากันห้ามกะพริบตา ห้ามหลุดขำ ใครกะพริบหรือขำก่อนแพ้โดน'
  },
  {
    id: 'mg-8',
    name: 'เป่ายิ้งฉุบแพ้คัดออก (RPS Royale)',
    rule: 'ทุกคนเป่ายิ้งฉุบพร้อมกันรอบวง ดวลกันจนเหลือคนแพ้คนสุดท้าย คนนั้นโดน'
  },
  {
    id: 'mg-9',
    name: 'ใบ้คำไร้เสียง (Charades 15s)',
    rule: 'เจ้าของตาทำท่าใบ้ชื่อหนัง/สัตว์/อาชีพ ห้ามออกเสียง ให้คนฝั่งซ้ายทายภายใน 15 วิ ถ้าทายไม่ถูกโดนทั้งคู่ ถ้าถูกคนขวาโดน'
  },
  {
    id: 'mg-10',
    name: 'ตบเข่า-ปรบมือ-เรียกชื่อ (Rhythm)',
    rule: 'เข้าจังหวะตบเข่า-ปรบมือ แล้วพูดชื่อเพื่อนในวง คนถูกเรียกต้องเรียกชื่อคนต่อไปตามจังหวะ ใครหลุดจังหวะโดน'
  },
  {
    id: 'mg-11',
    name: '2 เรื่องจริง 1 เรื่องโกหก',
    rule: 'เจ้าของตาเล่าเรื่องตัวเอง 3 เรื่อง (จริง 2 โกหก 1) เพื่อนทุกคนโหวตทายข้อโกหก คนทายผิดโดน (ถ้าทายถูกหมด เจ้าของตาโดน)'
  },
  {
    id: 'mg-12',
    name: 'ห้ามยิ้ม ห้ามขำ 30 วิ',
    rule: 'ทุกคนทำหน้านิ่ง 30 วินาที เจ้าของตาต้องพยายามทำให้เพื่อนขำ ใครหลุดยิ้มก่อนโดน ถ้าไม่มีใครขำ เจ้าของตาโดน'
  },
  {
    id: 'mg-13',
    name: 'ทายสีไพ่ใบถัดไป',
    rule: 'ทุกคนทายว่าไพ่ใบถัดไปจะเป็น "สีแดง" หรือ "สีดำ" พอเปิดตาหน้า ฝั่งที่ทายผิดโดนยกแผง'
  },
  {
    id: 'mg-14',
    name: 'ร้องเพลงต่อท่อน (Finish The Lyric)',
    rule: 'เจ้าของตาร้องเพลงฮิต 1 ท่อนแล้วชี้เพื่อน เพื่อนต้องร้องต่อให้ได้ภายใน 5 วิ ถ้าร้องไม่ได้โดน ถ้าร้องได้ เจ้าของตาโดนเอง'
  },
  {
    id: 'mg-15',
    name: 'มือไวคว้าอากาศ (Fast Hands)',
    rule: 'ทุกคนวางมือบนโต๊ะ เจ้าของตาพูดคำสุ่มไปเรื่อยๆ พอพูดคำว่า "OHANA" ทุกคนต้องรีบชูมือขึ้นฟ้า คนช้าสุดโดน'
  },
  {
    id: 'mg-16',
    name: 'ผวนคำ / สลับพยางค์',
    rule: 'เจ้าของตาพูดคำ 2 พยางค์ แล้วชี้เพื่อน เพื่อนต้องผวนคำหรือสลับพยางค์ให้ทันใน 3 วิ ใครงงหรือช้าโดน'
  },
  {
    id: 'mg-17',
    name: 'แข่งแบตมือถือ (Battery Check)',
    rule: 'ทุกคนเปิดดูเปอร์เซ็นต์แบตมือถือตอนนี้ ใครแบตเหลือน้อยที่สุดในวง โดนไปเลย 1 ดอก'
  },
  {
    id: 'mg-18',
    name: 'สปีดคำศัพท์ ก-ฮ',
    rule: 'ไล่พูดคำที่ขึ้นต้นด้วย ก, ข, ค... วนรอบวง ห้ามซ้ำ ห้ามช้าเกิน 3 วิ ใครสะดุดหรือข้ามตัวอักษรโดน'
  }
];

const KING_CHALLENGES = [
  {
    id: 'k-1',
    title: 'นักเดินป่ามืออาชีพ',
    text: '{player} ได้ K ต้องลุกขึ้นจำลองตัวเองกำลังเดินป่าฝ่าดงดิบ พร้อมพากย์เสียงธรรมชาติประกอบ 15 วินาที'
  },
  {
    id: 'k-2',
    title: 'ทีเร็กซ์หิวโซ',
    text: '{player} ได้ K ต้องทำท่าทีเร็กซ์ (หดแขนไว้ข้างลำตัว) และห้ามเหยียดแขนจนกว่าจะมีคนได้ K ใบถัดไป'
  },
  {
    id: 'k-3',
    title: 'ผู้ประกาศข่าวด่วน',
    text: '{player} ได้ K ต้องรายงานข่าวด่วนสถานการณ์ในวงตอนนี้ ด้วยน้ำเสียงผู้ประกาศข่าวทีวีสุดจริงจัง 20 วินาที'
  },
  {
    id: 'k-4',
    title: 'สเต็ปแดนซ์ไร้ดนตรี',
    text: '{player} ได้ K ต้องลุกขึ้นเต้นท่าที่มั่นใจที่สุด 10 วินาทีแบบไม่มีเพลง เพื่อนในวงโหวตไม่ผ่านโดนซ้ำ'
  },
  {
    id: 'k-5',
    title: 'ตั้งกฎพระราชา (King\'s Law)',
    text: '{player} ได้ K ได้สิทธิ์ตั้ง "กฎพิเศษ" 1 ข้อให้ทั้งวงทำตามจนกว่าจะมีคนจั่วได้ K ใบถัดไป'
  },
  {
    id: 'k-6',
    title: 'สารคดีสัตว์โลก',
    text: '{player} ได้ K ต้องพากย์เสียงสารคดีสัตว์โลกบรรยายพฤติกรรมของเพื่อนฝั่งซ้ายและฝั่งขวาอย่างละ 10 วินาที'
  },
  {
    id: 'k-7',
    title: 'เดินแบบรันเวย์',
    text: '{player} ได้ K ต้องเดินแบบแคตวอล์กรอบวงพร้อมโพสท่าจิกกล้องตอนจบ 1 รอบเต็ม'
  },
  {
    id: 'k-8',
    title: 'โหมดหุ่นยนต์',
    text: '{player} ได้ K ต้องพูดด้วยเสียงหุ่นยนต์และขยับตัวแบบหุ่นยนต์จนกว่าจะครบ 1 รอบวง เผลอหลุดโดน'
  },
  {
    id: 'k-9',
    title: 'ซีนดราม่าหลังข่าว',
    text: '{player} ได้ K เลือกเพื่อน 1 คนแล้วเล่นบทละครดราม่าขอคืนดีแบบอินเนอร์จัดเต็ม 15 วินาที'
  },
  {
    id: 'k-10',
    title: 'สาธิตทางออกฉุกเฉิน',
    text: '{player} ได้ K ต้องสาธิตวิธีรัดเข็มขัดและทางออกฉุกเฉินบนเครื่องบินให้เพื่อนทั้งวงดูด้วยน้ำเสียงสุภาพที่สุด'
  },
  {
    id: 'k-11',
    title: 'ร็อกสตาร์โซโล่',
    text: '{player} ได้ K ต้องเล่นแอร์กีตาร์พร้อมร้องท่อนฮุกเพลงอะไรก็ได้แบบสุดเสียง 15 วินาที'
  },
  {
    id: 'k-12',
    title: 'คำสารภาพบาป',
    text: '{player} ได้ K ต้องเล่าความลับหรือวีรกรรมสุดเปิ่นในชีวิต 1 เรื่องที่คนในวงยังไม่เคยรู้ (ถ้าไม่เล่า โดนเบิ้ล 2 ดอก)'
  },
  {
    id: 'k-13',
    title: 'ร่ายคาถาโอนโทษ',
    text: '{player} ได้ K ต้องเสกคาถาใส่แก้วเพื่อน 1 คนพร้อมท่าประกอบสุดอลังการ แล้วเพื่อนคนนั้นต้องรับบทลงโทษแทน'
  },
  {
    id: 'k-14',
    title: 'ห้ามพูดภาษาไทย',
    text: '{player} ได้ K จนกว่าจะวนกลับมาถึงตาตัวเอง ห้ามพูดภาษาไทย (ให้ใช้ภาษาอังกฤษ/ภาษาใบ้/ภาษาถิ่น) เผลอพูดโดน'
  },
  {
    id: 'k-15',
    title: 'สายฟิตประจำวง',
    text: '{player} ได้ K ต้องลุกสควอท 10 ครั้ง หรือวิดพื้น 5 ครั้ง พร้อมนับเสียงดังๆ (หรือยอมแพ้โดน 1 ดอก)'
  },
  {
    id: 'k-16',
    title: 'แร็ปสดชื่อเพื่อน',
    text: '{player} ได้ K ต้องแร็ปสดฟรีสไตล์โดยใส่ชื่อเพื่อนในวงอย่างน้อย 3 คนลงไปในท่อนแร็ป'
  },
  {
    id: 'k-17',
    title: 'ลงท้ายประโยคด้วย "ครับผม/ค่ะท่าน"',
    text: '{player} ได้ K ต้องพูดลงท้ายทุกประโยคแบบสุภาพสุดขีดจนกว่าจะมีคนได้ K ใบถัดไป ใครจับได้ว่าลืม โดนทันที'
  },
  {
    id: 'k-18',
    title: 'โพสท่าหน้าตลก',
    text: '{player} ได้ K ทำหน้าตลกที่สุดค้างไว้ 5 วินาที ให้เพื่อนฝั่งขวาถ่ายรูปเก็บไว้เป็นที่ระลึก'
  },
  {
    id: 'k-19',
    title: 'นักมวยไหว้ครู',
    text: '{player} ได้ K ต้องรำไหว้ครูมวยไทยสั้นๆ พร้อมออกหมัดลมโชว์ความดุดัน 15 วินาที'
  },
  {
    id: 'k-20',
    title: 'นักพากย์รถแข่ง F1',
    text: '{player} ได้ K ต้องทำท่าขับรถแข่งและพากย์เสียงเครื่องยนต์เข้าโค้งแบบ F1 สุดมันส์ 15 วินาที'
  },
  {
    id: 'k-21',
    title: 'มุกจีบสุดเสี่ยว',
    text: '{player} ได้ K หันไปจ้องตาเพื่อนฝั่งซ้ายแล้วหยอดมุกเสี่ยว 1 มุกแบบห้ามหลุดขำ'
  },
  {
    id: 'k-22',
    title: 'เชฟมิชลินรีวิวกับแกล้ม',
    text: '{player} ได้ K หยิบกับแกล้มหรือเครื่องดื่มบนโต๊ะมารีวิวรสชาติแบบเชฟมิชลินสตาร์สุดเว่อร์วัง'
  }
];

function shuffleArray(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/**
 * Standard 52-card deck with Smart Spacing for J, Q, K:
 * - Splits the 52-card deck into 4 zones of 13 cards (1 J, 1 Q, 1 K per zone).
 * - Guarantees at least 9 cards between two of the SAME court rank (J-J, Q-Q, K-K).
 * - Guarantees at least 3 cards between ANY court cards (J/Q/K) so they never clump.
 */
function createShuffledDeck() {
  const courtRanks = ['J', 'Q', 'K'];
  const normalCards = [];
  const courtPools = { J: [], Q: [], K: [] };

  for (const suit of SUITS) {
    for (const rank of RANKS) {
      const card = {
        id: `${rank}-${suit.id}`,
        rank,
        suit: suit.id,
        symbol: suit.symbol,
        suitName: suit.name,
        color: suit.color,
        rule: CARD_RULES[rank]
      };
      if (courtPools[rank]) {
        courtPools[rank].push(card);
      } else {
        normalCards.push(card);
      }
    }
  }

  shuffleArray(normalCards);
  courtRanks.forEach((r) => shuffleArray(courtPools[r]));

  const MIN_SAME_RANK_GAP = 9;
  const MIN_ANY_COURT_GAP = 3;

  // Try placing 1 J, 1 Q, 1 K in each of the 4 zones (0..12, 13..25, 26..38, 39..51)
  for (let attempt = 0; attempt < 200; attempt++) {
    const slots = new Array(52).fill(null);
    const placedPositions = [];
    const lastRankPos = { J: -99, Q: -99, K: -99 };
    let ok = true;

    for (let zone = 0; zone < 4 && ok; zone++) {
      const zoneStart = zone * 13;
      const zoneEnd = zoneStart + 12;
      const ranksOrder = shuffleArray([...courtRanks]);

      for (const rank of ranksOrder) {
        const candidates = [];
        for (let pos = zoneStart; pos <= zoneEnd; pos++) {
          if (slots[pos] !== null) continue;
          if (pos - lastRankPos[rank] < MIN_SAME_RANK_GAP) continue;
          const tooCloseToAny = placedPositions.some(
            (p) => Math.abs(pos - p) < MIN_ANY_COURT_GAP
          );
          if (tooCloseToAny) continue;
          candidates.push(pos);
        }

        if (candidates.length === 0) {
          ok = false;
          break;
        }

        const chosenPos = candidates[Math.floor(Math.random() * candidates.length)];
        slots[chosenPos] = courtPools[rank][zone];
        placedPositions.push(chosenPos);
        lastRankPos[rank] = chosenPos;
      }
    }

    if (ok) {
      let normalIdx = 0;
      for (let i = 0; i < 52; i++) {
        if (slots[i] === null) {
          slots[i] = normalCards[normalIdx++];
        }
      }
      // Note: server draws via deck.pop(), so reversing preserves zone 0 at top of deck
      return slots.reverse();
    }
  }

  // Fallback (should never be reached)
  return shuffleArray([...normalCards, ...courtPools.J, ...courtPools.Q, ...courtPools.K]);
}

module.exports = {
  SUITS,
  RANKS,
  PLAYER_COLORS,
  CARD_RULES,
  MINI_GAMES,
  KING_CHALLENGES,
  createShuffledDeck
};
