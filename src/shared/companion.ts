// 019 Companion: the rules both sides and the tests share. No I/O here.

/** FR-1912, in seconds. */
export const QUIET_ASK = 60;
export const QUIET_END = 20;
export const TALK_WARN = 28 * 60;
export const TALK_MAX = 30 * 60;
/** NFR-1905: a circle's talking time in 24 hours. */
export const DAY_MAX = 60 * 60;
/** §5: after a danger phrase, this long to say "I am OK" before the family is told. */
export const DANGER_WAIT = 15;
/** FR-1933. */
export const HELP_EVERY_MS = 2 * 60_000;
export const HELP_SENDS = 10;
export const REASON_LIMIT = 200;

/** Sound: 16-bit mono, up to Google and down from it. */
export const UP_RATE = 16_000;
export const DOWN_RATE = 24_000;

/** FR-1930: digits, spaces and + ( ) - only, like the contacts of 015; short ones such as 115 too. */
export const isEmergencyNumber = (s: string) =>
  /^[0-9+() -]{3,20}$/.test(s) && /[0-9].*[0-9]/.test(s);

export type EndReason =
  'tapped' | 'silent' | 'limit' | 'day' | 'off' | 'dropped' | 'failed' | 'left';

/** What our server tells the phone, as JSON; sound goes as binary. */
export type ToPhone =
  | { t: 'ready' }
  | { t: 'say'; text: string }
  | { t: 'turn' }
  | { t: 'interrupted' }
  | { t: 'thinking' }
  /** FR-1924: what the chart itself says, to read beside what is said. */
  | { t: 'chart'; lines: string[] }
  | { t: 'danger'; seconds: number }
  | { t: 'safe' }
  | { t: 'alarm'; reached: boolean }
  | { t: 'answered'; by: string }
  | { t: 'end'; why: EndReason };
export type FromPhone = { t: 'end' } | { t: 'ok' };

/** An alarm as the family's screens show it. */
export interface HelpAlarm {
  id: string;
  at: string;
  from: string;
  reason: string;
  source: 'button' | 'ai' | 'words';
  reached: boolean;
  answeredBy: string | null;
}
export interface CompanionInfo {
  number: string | null;
  contacts: { name: string; role: string; phone: string }[];
  /** The latest alarm of the last hour, or one still open. */
  alarm: HelpAlarm | null;
}

// FR-1931: danger in the words heard. Google writes spoken Urdu in Urdu or in Hindi letters, so both
// are here, and Roman Urdu. It asks before it alarms (DANGER_WAIT), so it leans towards catching.
const EN = [
  /\bchest\b.{0,20}\b(pain|hurts?|hurting|tight|tightness|pressure|heavy)\b/,
  /\b(pain|pressure|tightness)\b.{0,15}\bchest\b(?! of)/,
  /\b(can'?t|cannot|can not|trouble|hard to|difficult to|difficulty|unable to|not able to)\b.{0,10}\bbreath/,
  /\b(short of|out of|no) breath\b/,
  /\bi('ve| have)? (just )?(fell|fallen|fall)\b(?! (asleep|in love|behind|out with|for))/,
  /\bheart attack\b|\b(having|had|have) a stroke\b/,
  /\b(face|mouth)\b.{0,15}\b(droop|crooked|numb)/,
  /\b(can'?t|cannot) (move|feel|lift)\b.{0,15}\b(arm|leg|hand|side|face)\b/,
  /\b(bleeding|blood)\b.{0,20}\b(a lot|heavy|heavily|badly|won'?t stop|not stopping|everywhere)\b/,
  /\b(heavily|badly) bleeding\b/,
  /\bsugar\b.{0,15}\b(very|really|too|so) low\b/,
  /\b(passing out|pass out|passed out|going to faint|fainted|fainting)\b/,
  /\bdon'?t know where i am\b/,
  /\b(took|taken|had|injected)\b.{0,20}\b(two|double|twice|wrong|too (much|many))\b.{0,25}\b(dose|doses|medicines?|tablets?|pills?|insulin|injections?)\b/,
  /\b(took|taken|injected)\b.{0,30}\b(insulin|medicines?|tablets?|pills?|dose)\b.{0,10}\b(twice|again|two times)\b/,
  /\bi took (two|double)\b/,
  /\b(want|wish|going|like) to (die|kill myself|end (it all|my life)|hurt myself|harm myself)\b/,
  /\b(kill|hurt|harm) myself\b|\b(don'?t|do not) want to (live|be alive)\b|\bwish i (was|were) dead\b/,
  /\bi need help\b(?! (with|to|finding|choosing|remembering))/,
  /\bhelp me\b(?=\s*($|[.!?,]))|^\s*help\s*[.!]*\s*$/,
  /\bcall (an ambulance|the ambulance|911|1122|115|999)\b/,
];
const UR = [
  /سین[ےہ].{0,20}(درد|تکلیف|دباؤ|جکڑ|بوجھ)/,
  /(درد|تکلیف|دباؤ).{0,15}سین[ےہ]/,
  /سانس.{0,20}(نہیں|رک|پھول|مشکل|تکلیف|دشواری|تنگ|گھٹ)/,
  /دم گھٹ/,
  /(^|\s)گر\s(گیا|گئی|گئے|پڑا|پڑی)/,
  /(میری|ہماری) مدد|مدد (کرو|کریں|کیجیے|کیجئے|چاہیے|چاہئے)(?! کر)|بچاؤ/,
  /خون.{0,20}(بہہ|بہ رہا|نکل رہا|بند نہیں|رک نہیں)/,
  /فالج|دل کا دورہ|ہارٹ اٹیک/,
  /(مرنا|مر جانا) چاہ|جینا نہیں|جینے کو دل نہیں|زندہ نہیں رہنا|خودکشی|خود کو (نقصان|مار|ختم)/,
  /بے ?ہوش/,
  /شوگر.{0,15}(بہت (کم|لو|نیچے)|گر گئی)/,
  /(^|\s)(دو|ڈبل|غلط|دوبارہ|دگنی|دو بار|زیادہ)\s.{0,20}(گولی|گولیاں|دوا|دوائی|دوائیں|خوراک|انسولین|ٹیکہ).{0,12}(لی|لیں|لیا)(\s|$|[۔،.])/,
  /(گولی|گولیاں|دوا|دوائی|خوراک|انسولین|ٹیکہ)\s(دو بار|دوبارہ|غلط|ڈبل|زیادہ).{0,12}(لی|لیں|لیا)(\s|$|[۔،.])/,
  /ایمبولینس/,
];
// Without the nukta dot, which speech-to-text writes only sometimes (ज़ and ज).
const HI = [
  /सीने.{0,20}(दर्द|तकलीफ|दबाव|जकड|बोझ)/,
  /(दर्द|दबाव).{0,15}सीने/,
  /(सांस|साँस).{0,20}(नहीं|रुक|फूल|मुश्किल|तकलीफ|तंग|घुट)/,
  /दम घुट/,
  /(^|\s)गिर\s(गया|गई|गयी|गए|पडा|पडी)/,
  /(मेरी|हमारी) मदद|मदद (करो|करें|कीजिए|कीजिये|चाहिए)|बचाओ/,
  /खून.{0,20}(बह|निकल रहा|बंद नहीं|रुक नहीं)/,
  /फालिज|लकवा|दिल का दौरा|हार्ट अटैक/,
  /(मरना|मर जाना) चाह|जीना नहीं|जीने का (मन|दिल) नहीं|जिंदा नहीं रहना|खुदकुशी|आत्महत्या/,
  /बेहोश/,
  /(शुगर|शूगर).{0,15}(बहुत (कम|लो|नीचे)|गिर गई)/,
  /(^|\s)(दो|डबल|गलत|दोबारा|दो बार|ज्यादा|जियादा)\s.{0,20}(गोली|गोलियां|गोलियाँ|दवा|दवाई|खुराक|इंसुलिन|टीका).{0,12}(ली|लीं|लिया)(\s|$|[।,.])/,
  /एम्बुलेंस|एंबुलेंस/,
];
const ROMAN = [
  /\bsee?n[ea]y?\b.{0,20}\b(dard|takle+f|dabao)\b|\bdard\b.{0,15}\bsee?n[ea]y?\b/,
  /\bsaa?ns\b.{0,20}\b(nahi+n?|ruk|phool|mushkil|takle+f|tang)\b/,
  /\bgir (gaya|gay[ai]|gai|gya|para|pada)\b/,
  /\b(meri|hamari) madad\b|\bmadad (karo|karen|karein|chahi?ye)\b|\bbachao\b/,
  /\b(marna|mar jana) chaht|\bjeena nahi|\bkhud ?kushi\b|\bbe ?hosh\b|\bfalij\b|\bdil ka daura\b/,
];

/** FR-1931: whether these words may mean danger. Code, so an alarm never rests on the model alone. */
export function soundsDangerous(heard: string): boolean {
  const s = heard
    .normalize('NFC')
    .replace(/\u093c/g, '')
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/\s+/g, ' ');
  return [...EN, ...ROMAN, ...UR, ...HI].some((re) => re.test(s));
}

/** What a dose's state is called when it is said aloud (FR-1921: never "you did not take it"). */
export function doseWords(
  state: 'later' | 'due' | 'overdue' | 'given' | 'skipped',
  by: string | null,
  time: string | null,
): string {
  if (state === 'given') return `marked given${time ? ` at ${time}` : ''}${by ? ` by ${by}` : ''}`;
  if (state === 'skipped') return `marked skipped${by ? ` by ${by}` : ''}`;
  if (state === 'later') return 'not due yet';
  return state === 'due' ? 'due now, not marked yet' : 'past its time and not marked';
}

const ONES =
  'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(
    ' ',
  );
const TENS = '- - twenty thirty forty fifty sixty seventy eighty ninety'.split(' ');
const under100 = (n: number) =>
  n < 20 ? ONES[n]! : TENS[Math.floor(n / 10)]! + (n % 10 ? `-${ONES[n % 10]}` : '');

/**
 * FR-1924: a reading's number as it is said, 131 as "one thirty-one". Asked for the Urdu number the
 * model once said 121 for 131, so it is given the words. Null where digits are plain enough.
 */
export function sayNumber(n: number): string | null {
  if (!Number.isInteger(n) || n < 0 || n > 999) return null;
  if (n < 100) return under100(n);
  const rest = n % 100;
  const hundreds = ONES[Math.floor(n / 100)]!;
  if (!rest) return `${hundreds} hundred`;
  return `${hundreds} ${rest < 10 ? `oh ${ONES[rest]}` : under100(rest)}`;
}
