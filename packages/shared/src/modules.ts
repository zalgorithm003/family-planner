import { z } from 'zod';
import { TILE_KEYS } from './constants.js';

/** Bilingual text pair (Arabic / German). */
export const bi = z.object({ ar: z.string().max(300), de: z.string().max(300) });
export type Bi = z.infer<typeof bi>;
const B = (ar: string, de: string): Bi => ({ ar, de });

const weekday = z.number().int().min(0).max(6);

export const headerModule = z.object({ title: bi, subtitle: bi, motto: bi });
export const studyModule = z.object({
  subjects: z
    .array(
      z.object({
        key: z.string().min(1).max(40),
        label: bi,
        color: z.string().max(20),
        target: bi,
        goal: bi,
      }),
    )
    .max(12),
});
export const quranModule = z.object({ rows: z.array(z.object({ weekday, child: bi, review: bi })).max(14) });
export const sportsModule = z.object({ rows: z.array(z.object({ weekday, activity: bi })).max(14) });
export const hobbiesModule = z.object({
  rows: z.array(z.object({ weekday, activity: bi, icon: z.string().max(8) })).max(14),
});
export const drivingModule = z.object({ rows: z.array(z.object({ weekday, questions: bi })).max(14) });
export const mealsModule = z.object({ rows: z.array(z.object({ weekday, lunch: bi, dinner: bi })).max(14) });
export const weeklyChoresModule = z.object({ rows: z.array(z.object({ weekday, task: bi })).max(14) });
export const readingModule = z.object({
  rows: z.array(z.object({ weekday, arabic: z.string().max(60), german: z.string().max(60) })).max(14),
});
export const alarmsModule = z.object({
  items: z
    .array(
      z.object({
        id: z.string().min(1).max(40),
        time: z.string().regex(/^\d{2}:\d{2}$/),
        label: bi,
        icon: z.string().max(8),
        notify: z.boolean(),
      }),
    )
    .max(30),
});
const balanceCol = z.object({
  ar: z.array(z.string().max(120)).max(8),
  de: z.array(z.string().max(120)).max(8),
});
export const balanceModule = z.object({ self: balanceCol, family: balanceCol, soul: balanceCol });
export const motivationModule = z.object({ verse: bi, verseRef: bi, quote: bi, quoteRef: bi });
export const customBlocksModule = z.object({
  blocks: z
    .array(
      z.object({
        id: z.string().min(1).max(40),
        title: bi,
        icon: z.string().max(16).default('🧩'),
        color: z.string().regex(/^#[0-9a-fA-F]{6}$/).default('#247b78'),
        notes: z.object({ ar: z.string().max(2000).default(''), de: z.string().max(2000).default('') }),
        items: z
          .array(z.object({ id: z.string().min(1).max(40), title: bi }))
          .max(20)
          .default([]),
      }),
    )
    .max(16),
});
export const layoutModule = z.object({
  tileOrder: z.array(z.enum(TILE_KEYS)),
  hiddenTileKeys: z.array(z.enum(TILE_KEYS)).default([]),
});

export const MODULE_SCHEMAS = {
  header: headerModule,
  study: studyModule,
  quran: quranModule,
  sports: sportsModule,
  hobbies: hobbiesModule,
  driving: drivingModule,
  meals: mealsModule,
  weeklyChores: weeklyChoresModule,
  reading: readingModule,
  alarms: alarmsModule,
  balance: balanceModule,
  motivation: motivationModule,
  customBlocks: customBlocksModule,
  layout: layoutModule,
} as const;

export type ModuleKey = keyof typeof MODULE_SCHEMAS;
export const MODULE_KEYS = Object.keys(MODULE_SCHEMAS) as ModuleKey[];
export type ModuleData<K extends ModuleKey> = z.infer<(typeof MODULE_SCHEMAS)[K]>;
export type PlanModules = { [K in ModuleKey]: ModuleData<K> };

/* ---------------------------- default content ---------------------------- */

/** Saturday-first order, matching the original printed planners. */
const WEEK: number[] = [6, 0, 1, 2, 3, 4, 5];
const rows = <T>(items: T[]) => items.map((item, i) => ({ weekday: WEEK[i] as number, ...item }));

export function defaultModules(): PlanModules {
  return {
    header: {
      title: B('جدولي اليومي', 'Mein Tagesplan'),
      subtitle: B('خطوات صغيرة كل يوم', 'Kleine Schritte jeden Tag'),
      motto: B('بالعلم والاجتهاد أحقق أحلامي', 'Mit Lernen und Fleiß erreiche ich meine Träume'),
    },
    study: {
      subjects: [
        {
          key: 'german',
          label: B('الألمانية', 'Deutsch'),
          color: '#0284c7',
          target: B('20-30 دقيقة', '20-30 Minuten'),
          goal: B('قراءة وفهم وقواعد', 'Lesen, Verstehen und Grammatik'),
        },
        {
          key: 'math',
          label: B('الرياضيات', 'Mathematik'),
          color: '#ea580c',
          target: B('20 دقيقة', '20 Minuten'),
          goal: B('حساب ومسائل كلامية', 'Rechnen und Sachaufgaben'),
        },
        {
          key: 'english',
          label: B('الإنجليزية', 'Englisch'),
          color: '#9333ea',
          target: B('10 دقائق', '10 Minuten'),
          goal: B('كلمات وحوار', 'Vokabeln und Dialog'),
        },
        {
          key: 'arabic',
          label: B('العربية', 'Arabisch'),
          color: '#16a34a',
          target: B('20 دقيقة', '20 Minuten'),
          goal: B('قراءة وكتابة وقواعد', 'Lesen, Schreiben und Grammatik'),
        },
      ],
    },
    quran: {
      rows: rows([
        { child: B('حفظ 10-15 د', '10-15 Min. lernen'), review: B('—', '—') },
        { child: B('حفظ 10-15 د', '10-15 Min. lernen'), review: B('مراجعة', 'Wiederholung') },
        { child: B('حفظ 10-15 د', '10-15 Min. lernen'), review: B('مراجعة', 'Wiederholung') },
        { child: B('حفظ 10-15 د', '10-15 Min. lernen'), review: B('مراجعة', 'Wiederholung') },
        { child: B('حفظ 10-15 د', '10-15 Min. lernen'), review: B('مراجعة', 'Wiederholung') },
        { child: B('تسميع فقط', 'Nur Rezitation'), review: B('تسميع الأسبوع', 'Wochenrezitation') },
        { child: B('مكافأة وتشجيع', 'Belohnung'), review: B('—', '—') },
      ]),
    },
    sports: {
      rows: rows([
        { activity: B('مشي 30 دقيقة', '30 Min. Spaziergang') },
        { activity: B('تمارين الجسم 20 دقيقة', '20 Min. Körperübungen') },
        { activity: B('مشي', 'Spazieren') },
        { activity: B('تمارين منزلية أو تمدد', 'Hausübungen oder Dehnen') },
        { activity: B('مشي', 'Spazieren') },
        { activity: B('راحة أو تمدد', 'Ruhe oder Dehnen') },
        { activity: B('نشاط عائلي ممتع', 'Familienaktivität') },
      ]),
    },
    hobbies: {
      rows: rows([
        { activity: B('رسم وتلوين', 'Malen und Zeichnen'), icon: '🎨' },
        { activity: B('كرة قدم أو رياضة', 'Fußball oder Sport'), icon: '⚽' },
        { activity: B('ألعاب ذكاء وألغاز', 'Rätsel und Denkspiele'), icon: '🧩' },
        { activity: B('أشغال يدوية', 'Basteln'), icon: '✂️' },
        { activity: B('قراءة وقصة', 'Lesen und Geschichte'), icon: '📖' },
        { activity: B('تجربة علمية', 'Wissenschaftliches Experiment'), icon: '🧪' },
        { activity: B('نشاط يختاره بنفسه', 'Freie Aktivität'), icon: '⭐' },
      ]),
    },
    driving: {
      rows: rows([
        { questions: B('20 سؤال', '20 Fragen') },
        { questions: B('20 سؤال', '20 Fragen') },
        { questions: B('20 سؤال', '20 Fragen') },
        { questions: B('20 سؤال', '20 Fragen') },
        { questions: B('20 سؤال', '20 Fragen') },
        { questions: B('اختبار تجريبي', 'Probetest') },
        { questions: B('مراجعة الأخطاء', 'Fehler wiederholen') },
      ]),
    },
    meals: {
      rows: rows([
        { lunch: B('أرز + دجاج وسلطة', 'Reis + Hähnchen + Salat'), dinner: B('شوربة', 'Suppe') },
        {
          lunch: B('ساندويتش صحي + بيض', 'Gesundes Sandwich + Ei'),
          dinner: B('سلطة وجبنة', 'Salat und Käse'),
        },
        { lunch: B('معكرونة وخضار', 'Nudeln und Gemüse'), dinner: B('طبق أرز', 'Reisgericht') },
        { lunch: B('دجاج بالفرن', 'Ofenhähnchen'), dinner: B('خضار وحساء', 'Gemüse und Suppe') },
        { lunch: B('وجبة خفيفة', 'Leichte Mahlzeit'), dinner: B('وجبة عائلية', 'Familienessen') },
        { lunch: B('ساندويتش', 'Sandwich'), dinner: B('فاكهة وجبن', 'Obst und Käse') },
        { lunch: B('وجبة مفضلة', 'Lieblingsessen'), dinner: B('وجبة خفيفة', 'Leichte Mahlzeit') },
      ]),
    },
    weeklyChores: {
      rows: rows([
        { task: B('غرفة الجلوس', 'Wohnzimmer') },
        { task: B('المطبخ', 'Küche') },
        { task: B('الحمام', 'Bad') },
        { task: B('غرف النوم', 'Schlafzimmer') },
        { task: B('الخزائن', 'Schränke') },
        { task: B('تنظيف عام', 'Allgemeine Reinigung') },
        { task: B('ترتيب خفيف', 'Leichtes Aufräumen') },
      ]),
    },
    reading: {
      rows: rows([
        { arabic: '15', german: '15' },
        { arabic: '—', german: '—' },
        { arabic: '15', german: '15' },
        { arabic: '—', german: '—' },
        { arabic: '15', german: '15' },
        { arabic: 'قراءة حرة', german: 'Freies Lesen' },
        { arabic: 'قصة أو قرآن', german: 'Geschichte oder Quran' },
      ]),
    },
    alarms: {
      items: [
        {
          id: 'al1',
          time: '06:00',
          label: B('الاستيقاظ + الصلاة', 'Aufstehen + Gebet'),
          icon: '⏰',
          notify: true,
        },
        { id: 'al2', time: '06:30', label: B('ورد القرآن', 'Quran-Lesen'), icon: '📖', notify: true },
        { id: 'al3', time: '15:30', label: B('وقت الدراسة', 'Lernzeit'), icon: '✏️', notify: true },
        {
          id: 'al4',
          time: '18:00',
          label: B('رياضة أو مشي', 'Sport oder Spaziergang'),
          icon: '🏃',
          notify: true,
        },
        {
          id: 'al5',
          time: '20:30',
          label: B('أذكار وتجهيز الغد', 'Dhikr und Vorbereitung'),
          icon: '🌙',
          notify: true,
        },
      ],
    },
    balance: {
      self: {
        ar: ['الصلاة والرياضة', 'القرآن', 'متابعة الدراسة'],
        de: ['Gebet und Sport', 'Quran', 'Lernen verfolgen'],
      },
      family: {
        ar: ['روتين المذاكرة', 'قراءة عائلية', 'وقت عائلي دافئ'],
        de: ['Lernroutine', 'Gemeinsames Lesen', 'Familienzeit'],
      },
      soul: {
        ar: ['الصلاة والأذكار', 'القرآن الكريم', 'دعاء واستغفار'],
        de: ['Gebet und Dhikr', 'Quran', 'Bittgebet und Istighfar'],
      },
    },
    motivation: {
      verse: B('وَمَا تَوْفِيقِي إِلَّا بِاللَّهِ', 'Mein Erfolg ist nur bei Allah'),
      verseRef: B('هود: 88', 'Sure Hud: 88'),
      quote: B('أحلام كبيرة وخطوات صغيرة', 'Große Träume, kleine Schritte'),
      quoteRef: B('', ''),
    },
    customBlocks: { blocks: [] },
    layout: { tileOrder: [...TILE_KEYS], hiddenTileKeys: [] },
  };
}

export interface DefaultTaskSeed {
  time: string;
  ar: string;
  de: string;
  icon: string;
}

/** Starter daily timeline for a brand-new profile. */
export const DEFAULT_TIMELINE: readonly DefaultTaskSeed[] = [
  {
    time: '07:30',
    ar: 'الاستيقاظ + ترتيب السرير + غسل الوجه',
    de: 'Aufstehen + Bett machen + Gesicht waschen',
    icon: '🛏️',
  },
  { time: '08:00', ar: 'إفطار صحي مع العائلة', de: 'Gesundes Frühstück mit der Familie', icon: '🥗' },
  { time: '08:30', ar: 'صلاة + أذكار + قراءة قرآن', de: 'Gebet + Dhikr + Quran lesen', icon: '📖' },
  {
    time: '09:00 - 09:45',
    ar: 'اللغة العربية (قراءة وكتابة وقواعد)',
    de: 'Arabisch (Lesen, Schreiben und Grammatik)',
    icon: '📗',
  },
  {
    time: '10:00 - 10:45',
    ar: 'اللغة الألمانية (قراءة وقواعد)',
    de: 'Deutsch (Lesen und Grammatik)',
    icon: '🇩🇪',
  },
  {
    time: '11:00 - 11:45',
    ar: 'الرياضيات (حساب + مسائل)',
    de: 'Mathematik (Rechnen und Sachaufgaben)',
    icon: '🔢',
  },
  { time: '12:30', ar: 'الغداء + مساعدة في المنزل', de: 'Mittagessen + Haushaltshilfe', icon: '🍽️' },
  { time: '14:30 - 15:00', ar: 'قراءة قصة أو كتاب', de: 'Geschichte oder Buch lesen', icon: '📚' },
  { time: '16:00 - 16:40', ar: 'اللغة الإنجليزية', de: 'Englisch', icon: '🇬🇧' },
  { time: '16:40 - 17:30', ar: 'الهواية المفضلة', de: 'Lieblingshobby', icon: '🎨' },
  {
    time: '17:30 - 18:30',
    ar: 'خروج أو لعب مع الأصدقاء',
    de: 'Rausgehen oder mit Freunden spielen',
    icon: '🚴',
  },
  {
    time: '18:30 - 19:00',
    ar: 'ترتيب الغرفة + مهمة منزلية',
    de: 'Zimmer aufräumen + Hausaufgabe',
    icon: '🧹',
  },
  { time: '19:00 - 19:30', ar: 'العشاء مع العائلة', de: 'Abendessen mit der Familie', icon: '🍲' },
  {
    time: '20:00 - 20:30',
    ar: 'الاستحمام والاستعداد للنوم',
    de: 'Duschen und fürs Bett vorbereiten',
    icon: '🚿',
  },
  { time: '21:00', ar: 'النوم', de: 'Schlafenszeit', icon: '💤' },
];

export const DEFAULT_CHORES: readonly Omit<DefaultTaskSeed, 'time'>[] = [
  { ar: 'ترتيب السرير والغرفة', de: 'Bett und Zimmer aufräumen', icon: '🛏️' },
  { ar: 'غسل الصحون', de: 'Geschirr spülen', icon: '🍽️' },
  { ar: 'مسح المطبخ', de: 'Küche wischen', icon: '🧽' },
  { ar: 'ترتيب الأغراض', de: 'Sachen aufräumen', icon: '🧺' },
];

export const DEFAULT_HABITS = [
  { ar: 'شرب الماء', de: 'Wasser trinken', icon: '💧' },
  { ar: 'إفطار صحي', de: 'Gesundes Frühstück', icon: '🥗' },
  { ar: 'خضار أو سلطة', de: 'Gemüse oder Salat', icon: '🥦' },
  { ar: 'فاكهة', de: 'Obst', icon: '🍎' },
  { ar: 'مشي أو رياضة', de: 'Sport oder Spaziergang', icon: '🏃' },
  { ar: 'وقت هدوء', de: 'Ruhezeit', icon: '🧘' },
  { ar: 'نوم جيد', de: 'Guter Schlaf', icon: '😴' },
] as const;

export const DEFAULT_BADGES = [
  { id: 'streak-3', nameAr: 'ثلاثة أيام متتالية', nameDe: '3 Tage in Folge', icon: '🔥', rule: 'streak-3' },
  { id: 'streak-7', nameAr: 'أسبوع من الاستمرارية', nameDe: '7-Tage-Serie', icon: '🏅', rule: 'streak-7' },
  {
    id: 'streak-30',
    nameAr: 'شهر كامل من الالتزام',
    nameDe: 'Ein ganzer Monat',
    icon: '🏆',
    rule: 'streak-30',
  },
  { id: 'first-50', nameAr: 'أول 50 نجمة', nameDe: 'Erste 50 Sterne', icon: '⭐', rule: 'stars-50' },
  { id: 'first-100', nameAr: 'أول 100 نجمة', nameDe: 'Erste 100 Sterne', icon: '🌟', rule: 'stars-100' },
  { id: 'perfect-day', nameAr: 'يوم مثالي', nameDe: 'Perfekter Tag', icon: '💯', rule: 'perfect-day' },
  { id: 'perfect-week', nameAr: 'أسبوع مثالي', nameDe: 'Perfekte Woche', icon: '👑', rule: 'perfect-week' },
] as const;

export const DEFAULT_REWARDS = [
  { nameAr: 'اختيار العشاء', nameDe: 'Abendessen auswählen', icon: '🍽️', cost: 10 },
  { nameAr: 'وقت شاشة إضافي', nameDe: '30 Min. zusätzliche Bildschirmzeit', icon: '📱', cost: 20 },
  { nameAr: 'رحلة إلى المكان المفضل', nameDe: 'Ausflug zum Lieblingsort', icon: '🎡', cost: 35 },
  { nameAr: 'هدية مفاجأة', nameDe: 'Überraschungsgeschenk', icon: '🎁', cost: 50 },
] as const;
