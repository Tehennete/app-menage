/*
 * Les petits objets de saison posés sur les cadres, dessinés à la main en pixels (un caractère = un pixel d'art,
 * soit 2 px d'écran). La dernière rangée d'un objet touche le bord du cadre, sauf mention contraire.
 */
import type { Season } from './season';

export interface Sprite {
  id: string;
  rows: string[];
  /** Couleur de chaque lettre, sans le dièse. Le point est transparent. */
  pal: Record<string, string>;
  /** Pend sous le bord du cadre (araignée, chauve-souris) au lieu d'être posé dessus. */
  hang?: boolean;
  /** Ne va que sur l'eau (voilier, canard). */
  water?: boolean;
  /** Flotte ou vole : pas de petit tas à ses pieds. */
  bare?: boolean;
  /** Le chat qui dépasse : une vedette, on n'en met qu'un de temps en temps. */
  peek?: boolean;
}

const s = (id: string, pal: Record<string, string>, rows: string[], more: Partial<Sprite> = {}): Sprite => ({ id, rows, pal, ...more });

/* ---------- Le chat de la maison, habillé selon la saison ---------- */

const CAT = { o: 'f0923a', d: 'c96a1e', w: 'fff4e6', k: '2a1626', n: 'ff8fa8' };
const catBody = ['okoko..', 'oonoo..', '.owo...', 'owwwo.o', 'ooooo.o', 'ooooooo'];
/** Un chat assis, de face, la queue relevée ; `top` remplace les oreilles (bonnet, chapeau…). */
const cat = (id: string, top: string[], pal: Record<string, string> = {}, body: string[] = catBody): Sprite => s(id, { ...CAT, ...pal }, [...top, ...body]);
const EARS = ['o...o..', 'odood..'];

/** Le chat qui regarde par-dessus le cadre : on voit ses oreilles, ses yeux, et ses pattes accrochées au bord. */
const PEEK = { o: 'f0923a', d: 'c96a1e', p: 'ffb3c7', k: '2a1626', w: 'fff4e6', n: 'ff8fa8' };
const PEEK_EARS = ['.o.......o.', 'ooo.....ooo', 'opoo...oopo'];
const PEEK_EYES = ['oookoookooo', 'oopwwnwwpoo'];
const PEEK_FACE = ['ooodododooo', 'ooooooooooo', ...PEEK_EYES];
const PEEK_PAWS = ['.www...www.', '.www...www.'];
const peek = (id: string, top: string[] = PEEK_EARS, pal: Record<string, string> = {}, face: string[] = PEEK_FACE): Sprite =>
  s(id, { ...PEEK, ...pal }, [...top, ...face, ...PEEK_PAWS], { bare: true, peek: true });

/* ---------- Noël ---------- */

const NOEL: Sprite[] = [
  s('bonhomme', { w: 'ffffff', s: 'cfdcf5', k: '2a2438', o: 'ff9a3c', r: 'e5484d', g: '3fae6b', b: '9a6a48' }, [
    '....w....',
    '...rrr...',
    '..rrrrr..',
    '..wwwww..',
    '..wkwkw..',
    '..wwwwoo.',
    '..ggggg..',
    'bwwwgwwsb',
    '.wwwkwws.',
    '.wwwwwss.',
  ]),
  s('sapin', { g: '35a868', G: '1f7a4a', y: 'ffd166', r: 'e5484d', w: 'ffffff', b: '8a5a3c' }, [
    '....y....',
    '....g....',
    '...ggG...',
    '..wgggG..',
    '...ggG...',
    '..ggrgG..',
    '.wggggGG.',
    '..gygGG..',
    'ggggggGGG',
    '....b....',
  ]),
  s('cadeau', { r: 'e5484d', R: 'b8323a', y: 'ffd166' }, ['.yy.yy.', '..yyy..', 'rrryrrr', 'RRRyRRR', 'rrryrrr', 'rrryrrr']),
  s('petit-cadeau', { b: '5b9cf0', B: '3f78cc', w: 'ffffff' }, ['.w.w.', '..w..', 'bbwbb', 'BBwBB', 'bbwbb']),
  s('rouge-gorge', { b: 'b08258', B: '8a6040', r: 'ff6b4a', o: 'ffd166', k: '2a1626' }, ['..bbbb.', 'obkbbbb', '.rrrbbB', '.rrrbBB', '..rrbB.', '..B.B..']),
  s('houx', { g: '35a868', G: '1f7a4a', r: 'e5484d' }, ['.gg..gg.', 'gGGrrGGg', '.ggrrgg.']),
  s('sucre-d-orge', { r: 'e5484d', w: 'ffffff' }, ['.wr.', 'r..w', 'w..r', '...w', '...r', '...w', '...r', '...w']),
  cat('chat-bonnet', ['...rrw.', '.rrrr..', 'wwwww..'], { r: 'e5484d' }),
  peek('chat-curieux', ['....rrr.W..', '.o.rrrrr.o.', 'ooWWWWWWWoo'], { r: 'e5484d', W: 'ffffff' }, ['opooooooopo', ...PEEK_EYES]),
];

/* ---------- Halloween ---------- */

const PUMPKIN = { o: 'ff8a2a', O: 'd96a14', p: 'ffb055', k: '2a1626', g: '5cbf6a' };
const HALLOWEEN: Sprite[] = [
  s('citrouille', PUMPKIN, [
    '.....g.....',
    '..ooogooo..',
    '.opkoookoO.',
    'opkkkokkkOO',
    'oooooooooOO',
    'okokokokoOO',
    '.okkkkkkoO.',
    '..oooooOO..',
  ]),
  s('citrouille-moyenne', PUMPKIN, ['....g....', '.ooogooo.', 'opoooooOO', 'okkookkOO', 'oooooooOO', 'ookkkkoOO', '.ooooooO.']),
  s('petite-citrouille', PUMPKIN, ['..gg..', '.oooo.', 'opoooO', 'opoooO', '.oooO.']),
  s('fantome', { w: 'f4f0ff', W: 'cfc6ee', k: '2a1626', p: 'ffb3c7' }, ['.wwww.', 'wwwwwW', 'wkwwkW', 'wwwwwW', 'wpkkpW', 'wwwwwW', 'wwwwwW', 'w.ww.W']),
  cat('chat-noir', ['o...o..', 'ooooo..'], { o: '6a57a0', d: '6a57a0', w: '6a57a0', k: 'ffd24a', n: 'ff8fa8' }),
  s('bougies', { y: 'fff2a8', o: 'ff8a2a', c: 'f3e6c8', C: 'cdbf9e' }, ['.y....', 'yo..y.', 'cC.yo.', 'cC.cC.', 'cC.cC.', 'cC.cC.', 'cC.cC.']),
  s('tombe', { s: '9a94b0', S: '77718f', d: '55506c', g: '5cbf6a' }, ['.sssss.', 'ssssssS', 'ssdddsS', 'ssssssS', 'ssddssS', 'ssssssS', 'gsssssS']),
  s('chapeau', { p: '7a5cc8', P: '5a429c', o: 'ff8a2a', y: 'ffd24a' }, ['....pp...', '...ppP...', '...ppP...', '..pppPP..', '..ooyoo..', 'pppppPPPP']),
  s('chaudron', { p: '5a5278', P: '443d5e', r: '77709a', g: '7be36a', G: '4fbf4a' }, ['.g...g..', '...g....', '.gGggGg.', 'rrrrrrrr', '.pppppP.', '.pppppP.', '..pppP..']),
  s('chauve-souris', { b: '8468c8', k: 'ffd24a' }, ['..b..', '.bbb.', 'bbbbb', 'bkbkb', '.b.b.'], { hang: true, bare: true }),
  s('araignee', { t: '7d70a8', k: '15101f', l: 'a79bd0', r: 'ff6b4a' }, ['..t..', '..t..', 'l.t.l', '.lkl.', 'lkrkl', 'l.k.l'], { hang: true, bare: true }),
  peek('chat-curieux', PEEK_EARS, { o: '6a57a0', d: '57468a', p: '8f7cc4', k: 'ffd24a', w: '8f7cc4', n: 'ff8fa8' }),
  s('fantome-curieux', { w: 'f4f0ff', W: 'cfc6ee', k: '2a1626', p: 'ffb3c7' }, ['..wwwww..', '.wwwwwwW.', 'wwkwwwkwW', 'wwwwwwwwW', 'wpwwkwwpW', 'wwwwwwwwW', 'ww.....ww', 'ww.....ww'], { bare: true, peek: true }),
];

/* ---------- Été ---------- */

const ETE: Sprite[] = [
  s('parasol', { r: 'ff5a4d', w: 'fff4e6', p: 'e8d9b8' }, ['...rwr...', '.rrwwwrr.', 'rrrwwwrrr', 'r..wpw..r', '....p....', '....p....', '....p....', '....p....', '....p....', '....p....']),
  s('chateau', { s: 'f0d49a', S: 'cfae6c', k: '8a6a3c', r: 'ff5a4d' }, ['....rr...', '....k....', '..s.s.S..', '..ssssS..', 's.sssSS.S', 'ssskksSSS', 'ssskksSSS']),
  s('seau', { w: 'fff4e6', b: '4fb3e8', B: '2f8fd0', y: 'ffd24a' }, ['.www..yyy', 'w...w..y.', 'bbbbB..y.', 'bbbbB..y.', '.bbB...y.']),
  s('crabe', { r: 'ff5a4d', R: 'd93f36', k: '2a1626' }, ['rr.....rr', 'r..r.r..R', '.rrkrkrR.', '.rrrrrrR.', 'r.r...r.R']),
  s('etoile-de-mer', { s: 'ff8a6b', S: 'ffb9a3' }, ['..s..', 'sssss', '.sSs.', 'ss.ss']),
  s('coquillage', { w: 'fff4e6', p: 'ffb7d0', d: 'e8c9b0' }, ['.ww.', 'wpdw', 'wdww']),
  s('ballon', { r: 'ff5a4d', w: 'ffffff', y: 'ffd24a', b: '4fb3e8' }, ['.rrww.', 'rrwwyy', 'rwwyyy', 'wwbbyy', 'wbbbby', '.bbby.']),
  cat('chat-lunettes', EARS, {}, ['kkkkk..', 'oonoo..', '.owo...', 'owwwo.o', 'ooooo.o', 'ooooooo']),
  s('voilier', { w: 'ffffff', W: 'dfe9fb', k: '8a5a3c', r: 'ff5a4d', R: 'd93f36' }, ['...w...', '...ww..', '...wwW.', '...wwwW', '...k...', 'rrrrrrR', '.rrrrR.'], { water: true, bare: true }),
  s('canard', { y: 'ffd24a', Y: 'e8b02a', o: 'ff8a2a', k: '2a1626' }, ['.yy...', 'ykyo..', '.yyyyy', '.yYYy.'], { water: true, bare: true }),
  peek('chat-curieux', PEEK_EARS, {}, ['ooodododooo', 'ooooooooooo', 'okkkkokkkko', 'oopwwnwwpoo']),
];

/* ---------- Automne ---------- */

const AUTOMNE: Sprite[] = [
  s('champignon', { r: 'e5484d', R: 'b8323a', w: 'fff4e6', c: 'f3e6c8', C: 'cdbf9e' }, ['..rrr..', '.rwrrR.', 'rrrrwrR', 'rwrrrrR', '..ccC..', '..ccC..']),
  s('petits-champignons', { b: 'c98a4a', B: '9c6430', c: 'f3e6c8' }, ['.bb....', 'bbbB.b.', '.cc.bbB', '.cc..c.']),
  s('gland', { b: '7a5230', o: 'd9a05a', O: 'b07c3c' }, ['..b.', 'bbbb', 'oooO', 'oooO', '.oO.']),
  s('herisson', { b: '8a6040', B: '5e3f28', c: 'f0d9b5', k: '2a1626' }, ['..bBbBb...', '.bBbBbBb..', 'bBbBbBbcc.', 'BbBbBbcckk', '.c..c..c..']),
  s('tas-de-feuilles', { a: 'e8a04a', y: 'e2b93b', r: 'b8472a', o: 'd9702b' }, ['....ay...', '..ayroa..', '.royaoyr.', 'ayoraoyra']),
  s('bottes', { y: 'ffd24a', Y: 'd9a81e' }, ['yy..yy.', 'yy..yy.', 'yy..yy.', 'yyy.yyy', 'YYY.YYY']),
  s('tasse', { s: 'd9cfc4', m: 'f3e6c8', r: 'e5484d', M: 'cdbf9e' }, ['.s...', '..s..', '.s...', 'mmmM.', 'rrrrm', 'mmmM.']),
  cat('chat-foulard', EARS, { r: 'e5484d' }, ['okoko..', 'oonoo..', '.rrr...', 'owrwo.o', 'ooooo.o', 'ooooooo']),
  peek('chat-curieux', ['.o...ay..o.', 'ooo.ayr.ooo', 'opoo.r.oopo'], { a: 'e8a04a', y: 'e2b93b', r: 'b8472a' }),
];

/* ---------- Printemps ---------- */

const PRINTEMPS: Sprite[] = [
  s('tulipes', { r: 'ff6b6b', p: 'ffb7d0', y: 'ffd76a', g: '5cbf6a', G: '3a8f4b' }, ['r.r...p.p', 'rrr...ppp', '.g..y..g.', '.g.yyy.g.', 'Gg..g..gG', '.g..g..g.']),
  s('paquerettes', { w: 'ffffff', y: 'ffd24a', g: '5cbf6a' }, ['.w.....', 'wyw..w.', '.w..wyw', '.g...w.', '.g...g.']),
  s('escargot', { b: 'c98a4a', B: '9c6430', o: 'f0b46a', c: 'f3e6c8', k: '2a1626' }, ['..bbb...', '.boobB.k', '.bobbB.c', '.bbbbBcc', 'cccccccc']),
  s('coccinelle', { r: 'ff5a4d', k: '2a1626' }, ['.rrr.', 'krkrr', 'krrkr']),
  s('papillon', { p: 'ffb7d0', P: 'ff8fb8', k: '2a1626' }, ['p.k.P', 'ppkPP', 'ppkPP', 'p.k.P', '.....', '.....'], { bare: true }),
  s('poussin', { y: 'ffe066', Y: 'f0c23a', o: 'ff8a2a', k: '2a1626' }, ['.yyy..', 'yykyo.', 'yyyyY.', '.yyYY.', '..o.o.']),
  s('pot-de-fleurs', { p: 'ffb7d0', y: 'ffd24a', g: '5cbf6a', t: 'd9805a', T: 'b0603e' }, ['.ppp.', '.pyp.', '.ppp.', '..g..', 'ttttT', '.ttT.', '.ttT.']),
  cat('chat-fleur', ['o..pp..', 'odopyp.'], { p: 'ffb7d0', y: 'ffd24a' }),
  peek('chat-curieux', ['.o.....f.o.', 'ooo...fyfoo', 'opoo...foop'], { f: 'ffffff', y: 'ffd24a' }),
];

/* ---------- Saint-Valentin ---------- */

const VALENTIN: Sprite[] = [
  s('coeur', { h: 'ff6b9a', H: 'ffb3c7', d: 'd94a7a' }, ['.hh.hh.', 'hHhhhhd', 'hhhhhhd', '.hhhhd.', '..hhd..', '...d...']),
  s('ballons', { r: 'ff6b9a', p: 'ffb3c7', s: 'cdb6c6' }, ['.r.r.....', 'rrrrr.p.p', '.rrr.pppp', '..r..pppp', '..s...pp.', '..s...p..', '...s..s..', '...s.s...', '....s....', '....s....']),
  s('lettre', { c: 'fff4e6', d: 'd9c2c8', h: 'ff6b9a' }, ['ccccccc', 'cdcccdc', 'ccdhdcc', 'ccchccc', 'ccccccc']),
  s('rose', { r: 'ff5a7a', R: 'c93a5c', g: '5cbf6a', G: '3a8f4b' }, ['.rr..', 'rRrr.', 'rrRr.', '.rr..', '..g..', '.Gg..', '..g..', '..g..']),
  s('gateau', { h: 'ff6b9a', w: 'fff4e6', p: 'ffb3c7', P: 'e88aa8' }, ['..h..', '.www.', 'wwwww', 'pPpPp', '.pPp.']),
  s('deux-chats', { o: 'f0923a', w: 'fff4e6', W: 'd9cfc4', k: '2a1626', n: 'ff8fa8', h: 'ff6b9a' }, [
    '.....h.h.....',
    '.....hhh.....',
    'o...o.h.w...w',
    'ooooo...wwwww',
    'okoko...wkwkw',
    'oonoo...wwnww',
    '.ooo.....www.',
    'ooooo...wwwww',
    'oooooooWwwwww',
  ]),
  s('petits-coeurs', { h: 'ff6b9a', p: 'ffb3c7' }, ['.....h.h', 'p.p..hhh', 'ppp...h.', '.p......']),
  peek('chat-curieux', ['.o..h.h..o.', 'ooo.hhh.ooo', 'opoo.h.oopo'], { h: 'ff6b9a' }),
];

export const SPRITES: Record<Season, Sprite[]> = { noel: NOEL, halloween: HALLOWEEN, ete: ETE, automne: AUTOMNE, printemps: PRINTEMPS, valentin: VALENTIN };
