// @ts-nocheck
// Fichier assemblé automatiquement depuis supabase/functions-src/notify.ts (npm run build:notify).
// À coller tel quel dans Supabase : Edge Functions > notify.
import webpush from "npm:web-push@3.6.7";
import { createClient } from "npm:@supabase/supabase-js@2";
// src/engine/dates.ts
const pad = (n) => n < 10 ? "0" + n : "" + n;
const toISO = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parseISO = (s) => {
	const [y, m, d] = s.split("-").map(Number);
	return new Date(y, m - 1, d);
};
const addDays = (s, n) => {
	const d = parseISO(s);
	d.setDate(d.getDate() + n);
	return toISO(d);
};
/** Nombre de jours entre deux dates : a - b. */
const diffDays = (a, b) => Math.round((parseISO(a).getTime() - parseISO(b).getTime()) / 864e5);
/** Jour de la semaine, 0 = lundi ... 6 = dimanche. */
const weekday = (s) => (parseISO(s).getDay() + 6) % 7;
const monday = (s) => addDays(s, -weekday(s));
// src/engine/awayMode.ts
/** En minuscules, sans accents ni ponctuation, entouré d'espaces : pour chercher des mots entiers. */
const plain = (s) => ` ${s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ")} `;
const PETS = / (chats?|chatons?|chiens?|chiots?|animal|animaux|litieres?|croquettes?|gamelles?|nourrir|lapins?|aquariums?|poissons?|oiseaux?|cage) /;
const PLANTS = / (plantes?|fleurs?|arros\w*|jardin|potager|jardinieres?|semis) /;
const FLOORS = / (balais?|balayer|aspirateur|aspirer|serpillieres?|serpilleres?|sols?) /;
const DUST = / (poussieres?|vitres?|fenetres?|miroirs?) /;
/** Au-delà, ce n'est plus de l'entretien courant qu'on demande à quelqu'un qui passe (laver l'arbre à chat). */
const ROUTINE_DAYS = 14;
const everyDays = (t) => t.cycle.kind === "interval" ? t.cycle.every : t.cycle.kind === "weekdays" ? 7 : 99;
function guessAway(t) {
	const text = plain(`${t.name} ${t.group}`);
	const routine = everyDays(t) <= ROUTINE_DAYS;
	if (t.cycle.kind === "once") return "grow";
	if (t.animals?.length || PETS.test(text)) return routine ? "pets-do" : "pets-grow";
	if (PLANTS.test(text)) return routine ? "do" : "grow";
	if (FLOORS.test(text)) return "pets-grow";
	if (DUST.test(text)) return "grow";
	return "pause";
}
const awayModeOf = (t) => t.away ?? guessAway(t);
/** Autour du sol, mais pas le sol : l'entretien de l'appareil, un coin précis, le balai des toilettes. */
const NOT_FLOOR = / (vider|filtres?|sacs?|changer|charger|laver|nettoyer|reparer|ranger|acheter|sous|derriere|brosses?|toilettes|wc|canapes?|matelas|escaliers?|voiture) /;
/** Ce que fait une tâche au sol : 2 l'aspirateur, 1 le balai, 0 autre chose (la serpillière reste à part). */
function floorRank(name) {
	const t = plain(name);
	if (NOT_FLOOR.test(t)) return 0;
	if (/ (balais?|balayer) /.test(t)) return 1;
	return / (aspirateurs?|aspirer) /.test(t) ? 2 : 0;
}
// src/engine/engine.ts
/** Coefficient de pénibilité, de 1 (plutôt agréable) à 5 (vraiment pénible). */
const COEFS = [
	.75,
	.9,
	1,
	1.25,
	1.5
];
/** Poids = (durée + mise en route) × coefficient de pénibilité, en "minutes d'effort". */
const weight = (minutes, hardness) => {
	const h = Math.min(5, Math.max(1, Math.round(hardness)));
	return Math.max(1, Math.round((minutes + 1) * COEFS[h - 1]));
};
const taskWeight = (t) => weight(t.minutes, t.hardness);
/** Personnes qui participent à la répartition (sans celles parties du foyer). */
const activePeople = (state) => state.people.filter((p) => !p.left);
const activeIds = (state) => activePeople(state).map((p) => p.id);
/** Personnes exclues d'une tâche (condition « jamais pour »). */
const neverOf = (t) => Array.isArray(t.never) ? t.never : t.never ? [t.never] : [];
/**
* Les tâches à faire d'abord (condition « Seulement après ») : une liste, même pour une seule tâche ou des
* données anciennes. Jamais la tâche elle-même ; avec `tasks`, seulement celles qui existent encore.
*/
const afterOf = (t, tasks) => {
	const ids = Array.isArray(t.after) ? t.after : t.after ? [t.after] : [];
	return [...new Set(ids)].filter((id) => id !== t.id && (!tasks || tasks.some((x) => x.id === id)));
};
/** Capacité d'une personne un jour de la semaine (0 si non renseignée). */
const capOf = (caps, p, wd) => caps[p]?.[wd] ?? 0;
const zeros = (ids) => Object.fromEntries(ids.map((id) => [id, 0]));
/** Part des points d'une entrée qui revient à une personne. */
const share = (e, p) => e.by.includes(p) ? e.points / e.by.length : 0;
const sum = (a) => a.reduce((x, y) => x + y, 0);
/** Longueur moyenne du cycle en jours, ou null si la tâche n'est pas planifiée. */
const cycleLength = (c) => {
	if (c.kind === "interval") return Math.max(1, c.every);
	if (c.kind === "weekdays") return c.days.length ? 7 / c.days.length : null;
	if (c.kind === "once") return 4;
	return null;
};
const SHORT_DAYS = [
	"lun",
	"mar",
	"mer",
	"jeu",
	"ven",
	"sam",
	"dim"
];
/** Un intervalle en jours, dit simplement : « 3 j », « 2 semaines », « 6 mois », « an ». */
const everyWords = (every) => {
	if (every >= 28) {
		const m = Math.round(every / 30.4);
		if (Math.abs(m * 30.4 - every) <= 3) return m === 12 ? {
			n: 1,
			unit: "an"
		} : {
			n: m,
			unit: "mois"
		};
	}
	if (every >= 14 && every % 7 === 0) return {
		n: every / 7,
		unit: "semaine"
	};
	return {
		n: every,
		unit: "jour"
	};
};
const everyShort = (every) => {
	if (every <= 1) return "chaque jour";
	const { n, unit } = everyWords(every);
	if (unit === "jour") return `tous les ${n} j`;
	if (unit === "semaine") return `toutes les ${n} semaines`;
	if (unit === "an") return "chaque année";
	return n === 1 ? "chaque mois" : `tous les ${n} mois`;
};
/** Un délai en minutes, dit simplement : « 30 min », « 1 h 30 », « 2 jours ». */
const delayText = (minutes) => {
	const m = Math.max(0, Math.round(minutes));
	if (m % 1440 === 0 && m > 0) return m === 1440 ? "1 jour" : `${m / 1440} jours`;
	if (m < 60) return `${m} min`;
	return `${Math.floor(m / 60)} h${m % 60 ? " " + String(m % 60).padStart(2, "0") : ""}`;
};
/** « 1 h 30 après « Lancer la machine » », « le lendemain de … », « juste après … ». */
const afterWords = (c, tasks) => {
	const name = tasks?.find((t) => t.id === c.task)?.name;
	const of = name ? `« ${name} »` : "une autre tâche";
	if (c.delay <= 0) return `juste après ${of}`;
	if (c.delay === 1440) return `le lendemain de ${of}`;
	return `${delayText(c.delay)} après ${of}`;
};
const cycleShort = (c, tasks) => {
	if (c.kind === "interval") return everyShort(c.every);
	if (c.kind === "weekdays") return c.days.length === 7 ? "chaque jour" : [...c.days].sort((a, b) => a - b).map((d) => SHORT_DAYS[d]).join(", ");
	if (c.kind === "once") return "une fois";
	if (c.kind === "after") return afterWords(c, tasks);
	return "à la demande";
};
/** Entrées du journal regroupées par tâche, de la plus ancienne à la plus récente. */
const indexLog = (log) => {
	const idx = /* @__PURE__ */ new Map();
	for (const e of log) {
		if (!e.taskId) continue;
		const list = idx.get(e.taskId);
		if (list) list.push(e);
		else idx.set(e.taskId, [e]);
	}
	for (const list of idx.values()) list.sort((a, b) => a.date === b.date ? a.at - b.at : a.date < b.date ? -1 : 1);
	return idx;
};
/** Dernière fois où la tâche a été faite jusqu'à `upTo` (ou strictement avant si `exclusive`). */
const lastEntry = (idx, taskId, upTo, exclusive = false) => {
	const list = idx.get(taskId);
	if (!list) return null;
	for (let i = list.length - 1; i >= 0; i--) {
		const d = list[i].date;
		if (exclusive ? d < upTo : d <= upTo) return list[i];
	}
	return null;
};
/** La dernière fois où elle a vraiment été faite (« pas besoin cette fois » n'en est pas une). */
const lastDone = (idx, taskId, upTo, exclusive = false) => [...idx.get(taskId) ?? []].reverse().find((e) => !e.skip && (exclusive ? e.date < upTo : e.date <= upTo)) ?? null;
const entriesOn = (idx, taskId, date) => (idx.get(taskId) ?? []).filter((e) => e.date === date);
/** Prochaine échéance d'une tâche, connaissant la dernière date où elle a été faite. */
const monthOf$1 = (d) => Number(d.slice(5, 7)) - 1;
/** Hors saison, la prochaine fois est repoussée au début du prochain mois actif. */
const intoSeason = (task, d) => {
	const months = task.months;
	if (!months?.length || months.length === 12 || months.includes(monthOf$1(d))) return d;
	let x = d;
	for (let i = 0; i < 12; i++) {
		const [y, m] = [Number(x.slice(0, 4)), Number(x.slice(5, 7))];
		x = m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, "0")}-01`;
		if (months.includes(monthOf$1(x))) return x;
	}
	return d;
};
/** La tâche est-elle hors saison aujourd'hui ? */
const isPaused = (task, today) => !!task.months?.length && task.months.length < 12 && !task.months.includes(monthOf$1(today));
const nextDue = (task, last) => {
	const c = task.cycle;
	if (c.kind === "ondemand" || c.kind === "after") return null;
	if (c.kind === "once") return last ? null : c.date;
	if (c.kind === "interval") return intoSeason(task, last ? addDays(last, Math.max(1, c.every)) : task.startOn);
	if (!c.days.length) return null;
	let d = intoSeason(task, last ? addDays(last, 1) : task.startOn);
	for (let i = 0; i < 7; i++) {
		if (c.days.includes(weekday(d))) return d;
		d = addDays(d, 1);
	}
	return null;
};
const laterThan = (a, b) => a.date > b.date || a.date === b.date && a.at > b.at;
/**
* Une tâche « à la suite » est à faire quand la tâche d'avant a été faite depuis sa propre dernière fois :
* `delay` minutes après (à l'heure près si on la connaît), ou des jours entiers après.
*/
function chainDue(task, idx, upTo) {
	const c = task.cycle;
	if (c.kind !== "after") return null;
	const mine = (idx.get(task.id) ?? []).filter((e) => e.date <= upTo);
	const last = mine.length ? mine[mine.length - 1] : null;
	const trigger = (idx.get(c.task) ?? []).find((e) => !e.skip && e.date <= upTo && e.date >= task.startOn && (!last || laterThan(e, last)));
	if (!trigger) return null;
	const delay = Math.max(0, Math.round(c.delay));
	if (delay % 1440 === 0 && delay > 0) return {
		due: addDays(trigger.date, delay / 1440),
		time: null,
		trigger
	};
	if (!trigger.clock) return {
		due: addDays(trigger.date, Math.floor(delay / 1440)),
		time: null,
		trigger
	};
	const [h, m] = trigger.clock.split(":").map(Number);
	const total = h * 60 + (m || 0) + delay;
	const pad = (n) => String(n).padStart(2, "0");
	return {
		due: addDays(trigger.date, Math.floor(total / 1440)),
		time: `${pad(Math.floor(total % 1440 / 60))}:${pad(total % 60)}`,
		trigger
	};
}
/** Nombre de jours de retard à partir duquel une tâche devient urgente : la moitié du cycle, deux jours au moins. */
const urgentAfter = (c) => Math.max(2, Math.ceil((cycleLength(c) ?? 4) / 2));
/** Ce que pèse un retard : en parts de cycle, pas en jours. */
const pressure = (c, late) => late > 0 ? late / (cycleLength(c) ?? 4) : 0;
/**
* Jauge d'une tâche. Elle descend de 100 % (juste faite) à 50 % le jour prévu,
* puis jusqu'à 25 % quand la tâche devient urgente, et finit à 0.
* Le niveau suit le planning : fait tant que ce n'est pas le jour, à faire ensuite, urgent après trop de retard.
*/
const gauge = (task, last, today, state) => {
	const next = state ? dueWith(state, task, last, today) : nextDue(task, last);
	const due = next && next <= today && isPaused(task, today) ? intoSeason(task, today) : next;
	const len = cycleLength(task.cycle);
	if (!due || !len) return null;
	const late = diffDays(today, due);
	const limit = urgentAfter(task.cycle);
	const raw = late < 0 ? 50 + 50 * Math.min(1, -late / len) : 50 - 25 * (late / limit);
	return {
		pct: Math.max(0, Math.min(100, Math.round(raw))),
		level: late < 0 ? "ok" : late < limit ? "todo" : "urgent",
		due
	};
};
/** La pièce prioritaire : l'id d'une pièce, null pour tout l'appartement (par défaut), undefined s'il n'y en a pas. */
const priorityRoomOf = (state) => {
	const p = state.rules?.priorityRoom;
	if (p === null) return void 0;
	return p !== void 0 && state.rooms.some((r) => r.id === p) ? p : null;
};
const isPriorityRoom = (state, roomId) => priorityRoomOf(state) === roomId;
/** Une pièce dehors : passer l'aspirateur partout ne balaie pas la terrasse. */
const OUTSIDE = / (terrasses?|balcons?|jardin|cour|garage|cave|loggia|patio|exterieur|dehors) /;
const isOutside = (state, roomId) => {
	const r = roomId ? state.rooms.find((x) => x.id === roomId) : null;
	return !!r && OUTSIDE.test(plain(`${r.name} ${r.kind ?? ""}`));
};
/**
* Ce qu'une tâche remplace d'office, pour les sols : l'aspirateur remplace le balai de la même pièce, et celui de la
* pièce prioritaire remplace balais et aspirateurs des autres pièces ; le balai, seulement les autres balais.
*/
function autoCovers(state, t) {
	const rank = floorRank(t.name);
	if (!rank || t.cycle.kind === "once" || t.cycle.kind === "ondemand") return [];
	const far = isPriorityRoom(state, t.roomId) && !isOutside(state, t.roomId);
	return state.tasks.filter((x) => {
		const r = x.id === t.id || x.cycle.kind === "once" || x.cycle.kind === "ondemand" ? 0 : floorRank(x.name);
		if (!r) return false;
		return x.roomId === t.roomId ? r < rank : far && r <= rank && !isOutside(state, x.roomId);
	}).map((x) => x.id);
}
const coverLists = /* @__PURE__ */ new WeakMap();
/**
* Ce qu'une tâche remplace vraiment : ses choix (dans les autres pièces, seulement depuis la pièce prioritaire), et
* ce qu'elle remplace d'office, sauf ce qu'on a décoché.
*/
function coversOf(state, task) {
	let m = coverLists.get(state);
	if (!m) coverLists.set(state, m = /* @__PURE__ */ new Map());
	let out = m.get(task.id);
	if (out) return out;
	const mine = isPriorityRoom(state, task.roomId) ? task.covers : task.covers.filter((c) => state.tasks.find((x) => x.id === c)?.roomId === task.roomId);
	const auto = autoCovers(state, task).filter((c) => !task.uncovers?.includes(c) && !mine.includes(c));
	out = auto.length ? [...mine, ...auto] : mine;
	m.set(task.id, out);
	return out;
}
const homeAwayDays = /* @__PURE__ */ new WeakMap();
/**
* Le logement est-il vide ce jour-là ? Oui si le foyer est en vacances, ou si chacun est absent de son côté.
* Le ménage est alors en pause : rien à faire, et ces jours ne comptent pas comme du retard.
*/
function homeAway(state, date) {
	if (!state.absences?.length) return false;
	let m = homeAwayDays.get(state);
	if (!m) homeAwayDays.set(state, m = /* @__PURE__ */ new Map());
	let v = m.get(date);
	if (v === void 0) {
		const ids = activeIds(state);
		m.set(date, v = ids.length > 0 && ids.every((p) => isAbsent(state, p, date)));
	}
	return v;
}
/** Le dernier jour des vacances en cours (null si quelqu'un est là). */
function awayUntil(state, today) {
	if (!homeAway(state, today)) return null;
	let d = today;
	while (homeAway(state, addDays(d, 1))) d = addDays(d, 1);
	return d;
}
const holidayLists = /* @__PURE__ */ new WeakMap();
/** Toutes les périodes où le logement est vide, dans l'ordre. */
function holidaysOf(state) {
	if (!state.absences?.length) return [];
	let out = holidayLists.get(state);
	if (out) return out;
	out = [];
	let covered = "";
	for (const start of [...new Set(state.absences.map((a) => a.from))].sort()) {
		if (start <= covered || !homeAway(state, start)) continue;
		const to = awayUntil(state, start);
		const all = state.absences.filter((a) => a.person === "foyer" && a.from <= to && a.to >= start);
		out.push({
			from: start,
			to,
			stay: [...new Set(all.flatMap((a) => a.stay ?? []))],
			visit: all.find((a) => a.visit)?.visit ?? null,
			note: all.find((a) => a.note)?.note ?? ""
		});
		covered = to;
	}
	holidayLists.set(state, out);
	return out;
}
/** Ce que devient une tâche pendant ces vacances-là, selon les animaux qui restent et qui passe. */
function holidayMode(task, h) {
	let m = awayModeOf(task);
	if (m === "pets-do" || m === "pets-grow") m = h.stay.includes("*") || (task.animals?.length ? task.animals.some((a) => h.stay.includes(a)) : h.stay.length > 0) ? m === "pets-do" ? "do" : "grow" : "pause";
	if (m === "do" && !h.visit) return "grow";
	if (m === "pause" && h.visit === "dort") return "grow";
	return m;
}
/** Jusque-là, une tâche en pause repart à zéro au retour (l'évier est vide) ; au-delà, son compteur se fige. */
const SHORT_CYCLE = 4;
/**
* L'échéance d'une tâche, vacances comprises. En pause : les courtes repartent à zéro au retour, les longues reprennent
* leur compteur où il en était. Elle s'accumule : due au retour. Faite par qui passe : elle a suivi son rythme.
* Rien de tout cela n'est du retard ; seul reste celui d'avant le départ, pour les tâches longues.
*/
function dueWith(state, task, last, today) {
	const d = dueAfterHolidays(state, task, last, today);
	const later = task.later;
	return d && later && later.from <= today && d < later.date && (!last || last < later.from) ? later.date : d;
}
function dueAfterHolidays(state, task, last, today) {
	let d = nextDue(task, last);
	if (!d || !state.absences?.length) return d;
	for (const h of holidaysOf(state)) {
		if (h.from > today) break;
		if (last ? h.to <= last : h.to < task.startOn) continue;
		const mode = task.cycle.kind === "once" ? "grow" : holidayMode(task, h);
		const short = task.cycle.kind !== "once" && (cycleLength(task.cycle) ?? 99) <= SHORT_CYCLE;
		const len = diffDays(h.to, last && last >= h.from ? addDays(last, 1) : h.from) + 1;
		if (mode === "do") {
			let v = d < h.from ? h.from : d;
			let seen = null;
			while (v && v <= h.to && v !== seen) {
				seen = v;
				v = nextDue(task, v);
			}
			if (seen) d = nextDue(task, seen) ?? d;
		} else if (mode === "pause" && short) d = nextDue(task, h.to) ?? d;
		else if (mode === "pause" && (task.cycle.kind === "interval" || d < h.from)) d = addDays(d, len);
		else if (d <= h.to) d = d < h.from && !short ? addDays(d, len) : addDays(h.to, 1);
	}
	return d;
}
/** Une échéance passée, sans compter les jours où le logement était vide : prévue pendant les vacances, elle est due au retour. */
function catchUp(state, due, today) {
	if (due >= today || !state.absences?.length) return due;
	let late = 0;
	for (let d = due; d < today; d = addDays(d, 1)) if (!homeAway(state, d)) late++;
	return addDays(today, -late);
}
const isAbsent = (state, p, date) => state.absences.some((a) => (a.person === p || a.person === "foyer") && a.from <= date && date <= a.to);
/** Échange en cours pour une tâche un jour donné (en attente ou accepté). */
const swapFor = (state, taskId, date) => state.swaps.filter((s) => s.taskId === taskId && s.date === date && s.status !== "declined").sort((a, b) => b.at - a.at)[0] ?? null;
/** Capacités en vigueur une semaine donnée : celles figées cette semaine-là, sinon les plus récentes avant. */
function capsFor(state, date) {
	const m = monday(date);
	let best = null;
	for (const k in state.weekCaps) if (k <= m && (best === null || k > best)) best = k;
	return best ? state.weekCaps[best] : state.caps;
}
/**
* Plan d'une journée. Il est calculé à partir de l'état en début de journée
* (journal des jours précédents), pour que la répartition ne bouge pas au fil des cases cochées.
*/
/** Les journées passées déjà recalculées, pour retrouver à qui revenait une tâche en retard. */
const pastPlans = /* @__PURE__ */ new WeakMap();
function dayPlan(state, today, idx = indexLog(state.log), nested = false) {
	const due = /* @__PURE__ */ new Map();
	const empty = homeAway(state, today);
	for (const task of state.tasks) {
		const pulled = task.pulled?.date === today;
		if (empty && !pulled) continue;
		if (task.cycle.kind === "after") {
			if (isPaused(task, today) && !pulled) continue;
			const c = chainDue(task, idx, today);
			if (c && c.due <= today) {
				const at = catchUp(state, c.due, today);
				const late = diffDays(today, at);
				due.set(task.id, {
					task,
					due: at,
					raw: c.due,
					late,
					urgent: late >= 2,
					at: c.due === today ? c.time : null,
					chain: c
				});
			} else if (pulled || entriesOn(idx, task.id, today).length) due.set(task.id, {
				task,
				due: today,
				raw: today,
				late: 0,
				urgent: false,
				at: null,
				chain: null
			});
			continue;
		}
		const last = lastEntry(idx, task.id, today, true);
		const lastDate = last ? last.date : null;
		const raw = nextDue(task, lastDate);
		const real = dueWith(state, task, lastDate, today);
		if (!raw || !real || real > today || isPaused(task, today)) {
			if (pulled) due.set(task.id, {
				task,
				due: today,
				raw: today,
				late: 0,
				urgent: false
			});
			continue;
		}
		const d = real;
		const g = gauge(task, lastDate, today, state);
		due.set(task.id, {
			task,
			due: d,
			raw,
			late: diffDays(today, d),
			urgent: !!g && g.level === "urgent"
		});
	}
	const skipped = [];
	const covering = [...due.values()].map((x) => x.task).filter((t) => coversOf(state, t).length);
	const covered = new Set(covering.flatMap((t) => coversOf(state, t).filter((c) => c !== t.id)));
	/** Elles en remplacent d'autres aujourd'hui : les repousser laisserait tout en plan. */
	const instead = /* @__PURE__ */ new Set();
	for (const task of [...covering.filter((t) => !covered.has(t.id)), ...covering.filter((t) => covered.has(t.id))]) {
		if (!due.has(task.id)) continue;
		for (const sid of coversOf(state, task)) {
			const s = due.get(sid);
			if (!s || sid === task.id || s.task.pulled?.date === today) continue;
			if (entriesOn(idx, sid, today).some((e) => !e.coveredBy)) continue;
			due.delete(sid);
			instead.add(task.id);
			skipped.push({
				task: s.task,
				by: task
			});
		}
	}
	const waiting = [];
	for (const { task } of [...due.values()]) {
		const befores = afterOf(task).map((id) => state.tasks.find((t) => t.id === id)).filter((t) => !!t);
		if (!befores.length) continue;
		if (entriesOn(idx, task.id, today).length || task.pulled?.date === today) continue;
		const lastT = lastEntry(idx, task.id, today, true);
		const doneSince = (b) => (idx.get(b.id) ?? []).some((e) => !e.skip && e.date <= today && (!lastT || e.date > lastT.date));
		const all = !!task.afterAll && befores.length > 1;
		const missing = befores.filter((b) => !doneSince(b));
		if (!(all ? missing.length === 0 : missing.length < befores.length)) {
			due.delete(task.id);
			waiting.push({
				task,
				after: missing,
				all
			});
		}
	}
	const wd = weekday(today);
	const ws = monday(today);
	const baseCaps = capsFor(state, today);
	const ids = activeIds(state);
	const away = Object.fromEntries(ids.map((p) => [p, isAbsent(state, p, today)]));
	const present = ids.filter((p) => !away[p]);
	const capToday = (p) => away[p] ? 0 : capOf(baseCaps, p, wd);
	const weekCap = Object.fromEntries(ids.map((p) => [p, sum((baseCaps[p] ?? []).map((v, i) => i === wd && away[p] ? 0 : v))]));
	const load = zeros(ids);
	for (const e of state.log) if (e.date >= ws && e.date < today) {
		for (const p of e.by) if (p in load) load[p] += share(e, p);
	}
	const planned = zeros(ids);
	const count = zeros(ids);
	const candidates = (task) => {
		const nev = neverOf(task);
		const pool = present.length ? present : ids;
		const ok = pool.filter((p) => !nev.includes(p));
		return ok.length ? ok : pool;
	};
	const pickAuto = (w, pool) => {
		const ratio = (p) => (load[p] + planned[p] + w) / Math.max(1, weekCap[p]);
		const sorted = [...pool].sort((a, b) => ratio(a) - ratio(b) || ids.indexOf(a) - ids.indexOf(b));
		return sorted.find((p) => planned[p] + w <= capToday(p)) ?? sorted[0];
	};
	const w0 = (t) => entriesOn(idx, t.id, today).find((e) => !e.coveredBy)?.est ?? taskWeight(t);
	const rank = (t) => t.assign.kind === "fixed" || t.assign.kind === "same" ? 0 : t.assign.kind === "alternate" ? 1 : 2;
	const timed = (t) => !!t.time || t.cycle.kind === "after";
	const steady = (t) => timed(t) || (cycleLength(t.cycle) ?? 99) <= 1;
	const spread = state.rules?.spread !== false;
	const order = [...due.values()].sort((a, b) => Number(a.task.cycle.kind === "after") - Number(b.task.cycle.kind === "after") || Number(steady(b.task)) - Number(steady(a.task)) || pressure(b.task.cycle, b.late) - pressure(a.task.cycle, a.late) || (spread ? (cycleLength(a.task.cycle) ?? 99) - (cycleLength(b.task.cycle) ?? 99) : 0) || rank(a.task) - rank(b.task) || b.late - a.late || w0(b.task) - w0(a.task) || (a.task.id < b.task.id ? -1 : 1));
	const max = state.rules?.maxPerDay ?? null;
	/**
	* Tant qu'il reste de la place dans la journée de quelqu'un, une tâche en retard peut encore lui aller,
	* même si elle dépasse un peu : sinon une grosse tâche ne passerait jamais. Une fois plein, on étale.
	*/
	const roomFor = (p, _w) => planned[p] < capToday(p);
	const sameAsBefore = (task, pool) => {
		if (task.cycle.kind !== "after") return void 0;
		const mine = entriesOn(idx, task.id, today).find((e) => !e.coveredBy);
		if (!mine) return void 0;
		return ([...idx.get(task.cycle.task) ?? []].reverse().find((e) => e.date <= today && !laterThan(e, mine))?.by ?? mine.by).find((p) => pool.includes(p)) ?? mine.by.find((p) => pool.includes(p));
	};
	const keepLate = state.rules?.keepLate !== false;
	const planOn = (day) => {
		let m = pastPlans.get(state);
		if (!m) pastPlans.set(state, m = /* @__PURE__ */ new Map());
		let p = m.get(day);
		if (!p) m.set(day, p = dayPlan(state, day, idx, true));
		return p;
	};
	const ownerOf = (task, d) => {
		const noted = (state.owners ?? []).filter((o) => o.date >= d && o.date < today && o.by[task.id]);
		if (noted.length) return noted.reduce((a, b) => b.date > a.date ? b : a).by[task.id];
		if (nested) return void 0;
		const taken = state.swaps.filter((s) => s.taskId === task.id && s.status === "accepted" && s.date >= d && s.date < today).sort((a, b) => a.date < b.date ? 1 : -1)[0];
		if (taken) return taken.to;
		const floor = addDays(today, -14);
		for (let day = d > floor ? d : floor; day < today; day = addDays(day, 1)) {
			const row = planOn(day).rows.find((r) => r.task.id === task.id && !r.done);
			if (row) return row.assigned;
		}
	};
	const postponed = [];
	const spreadOut = [];
	const pulledPts = {};
	const rows = [];
	/** Les tâches qui comptent dans la journée prévue de quelqu'un. */
	const counted = /* @__PURE__ */ new Set();
	/** Les tâches en retard faites alors que la journée était pleine. */
	const anyway = [];
	for (const { task, due: d, raw, late, urgent, at: chainAt, chain } of order) {
		const w = w0(task);
		const at = task.time ?? chainAt ?? null;
		const pool = candidates(task);
		let assigned;
		const before = chain?.trigger.by.find((p) => pool.includes(p));
		if (task.assign.kind === "fixed" && pool.includes(task.assign.person)) assigned = task.assign.person;
		else if (task.assign.kind === "same" && (before ?? sameAsBefore(task, pool))) assigned = before ?? sameAsBefore(task, pool);
		else if (task.assign.kind === "alternate") {
			const prev = lastDone(idx, task.id, today, true);
			const start = prev && prev.by.length === 1 ? ids.indexOf(prev.by[0]) : -1;
			assigned = (start < 0 ? null : [...ids.slice(start + 1), ...ids.slice(0, start + 1)].find((p) => pool.includes(p))) ?? pickAuto(w, pool);
		} else assigned = pickAuto(w, pool);
		const owner = keepLate && raw < today && task.assign.kind !== "fixed" ? ownerOf(task, raw) : void 0;
		const kept = !!owner && pool.includes(owner);
		const heldBy = owner && !kept && away[owner] ? owner : void 0;
		if (kept) assigned = owner;
		const swap = swapFor(state, task.id, today);
		if (swap && swap.status === "accepted" && !away[swap.to]) assigned = swap.to;
		const pull = task.pulled && task.pulled.date === today ? task.pulled : null;
		if (pull?.by && pool.includes(pull.by)) assigned = pull.by;
		const todays = entriesOn(idx, task.id, today);
		const done = chain ? null : todays.find((e) => !e.coveredBy) ?? todays[0] ?? null;
		if (max !== null && !timed(task) && !done && !pull && (count[assigned] ?? 0) >= max) {
			const free = pool.filter((p) => p !== assigned && count[p] < max);
			if (task.assign.kind !== "fixed" && !kept && free.length) assigned = pickAuto(w, free);
			else {
				postponed.push(task);
				continue;
			}
		}
		if (spread && raw < today && !steady(task) && !instead.has(task.id) && !pull && !roomFor(assigned, w)) {
			const free = pool.filter((p) => p !== assigned && roomFor(p, w));
			if (task.assign.kind !== "fixed" && !kept && !(swap && swap.status === "accepted") && free.length) assigned = pickAuto(w, free);
			else if (done) {
				const row = {
					task,
					points: done.coveredBy ? w : done.points,
					planned: w,
					due: d,
					late,
					urgent,
					assigned: done.by[0] ?? assigned,
					done,
					at
				};
				rows.push(row);
				anyway.push(row);
				continue;
			} else {
				spreadOut.push(task);
				continue;
			}
		}
		if (!(assigned in planned)) {
			planned[assigned] = 0;
			count[assigned] = 0;
		}
		counted.add(task.id);
		if (pull) {
			pulledPts[assigned] = (pulledPts[assigned] ?? 0) + w;
			rows.push({
				task,
				points: w,
				planned: w,
				due: d,
				late,
				urgent,
				assigned,
				done,
				at,
				pulled: true
			});
			continue;
		}
		if (!timed(task)) count[assigned]++;
		planned[assigned] += w;
		rows.push({
			task,
			points: w,
			planned: w,
			due: d,
			late,
			urgent,
			assigned,
			done,
			at,
			...heldBy ? { heldBy } : {},
			...chain ? { chainBy: chain.trigger.by } : {}
		});
	}
	for (const p of Object.keys(pulledPts)) planned[p] = (planned[p] ?? 0) + pulledPts[p];
	const gained = zeros(ids);
	const used = { ...planned };
	const gainOf = (e) => e.est === void 0 ? 0 : Math.max(0, e.est - e.points);
	const roomOf = (p) => capToday(p) - (used[p] ?? 0);
	const upcoming = [];
	for (const task of state.tasks) {
		if (empty || task.cycle.kind !== "interval" || task.cycle.every < 2 || task.time || afterOf(task).length || due.has(task.id) || isPaused(task, today)) continue;
		const last = lastEntry(idx, task.id, today, true);
		const d = dueWith(state, task, last ? last.date : null, today);
		if (!d || d <= today) continue;
		const ahead = diffDays(d, today);
		if (ahead > 7 || ahead > task.cycle.every / 2) continue;
		upcoming.push({
			task,
			due: d
		});
	}
	upcoming.sort((a, b) => a.due < b.due ? -1 : a.due > b.due ? 1 : a.task.id < b.task.id ? -1 : 1);
	const firstToday = (t) => entriesOn(idx, t.id, today).find((e) => !e.coveredBy) ?? null;
	const earlyDone = upcoming.filter((u) => firstToday(u.task));
	const later = /* @__PURE__ */ new Set([...anyway.map((r) => r.task.id), ...earlyDone.map((u) => u.task.id)]);
	for (const e of state.log) {
		if (e.date !== today || e.coveredBy || e.taskId && (counted.has(e.taskId) || later.has(e.taskId))) continue;
		for (const p of e.by) if (p in used) used[p] += share(e, p);
	}
	for (const r of rows) {
		const e = r.done;
		if (!e || e.coveredBy || !counted.has(r.task.id) || !e.by.includes(r.assigned)) continue;
		const gain = gainOf(e);
		if (gain <= 0) continue;
		gained[r.assigned] = (gained[r.assigned] ?? 0) + gain;
		used[r.assigned] -= gain;
	}
	const fits = (p, w) => (gained[p] ?? 0) > 0 && roomOf(p) >= w / 2;
	for (const r of [...anyway].sort((a, b) => a.done.at - b.done.at)) {
		const e = r.done;
		const p = r.assigned;
		if (!e.coveredBy && p in planned && e.by.includes(p) && fits(p, r.planned)) {
			r.bonus = true;
			counted.add(r.task.id);
			planned[p] += e.points;
			used[p] += e.points;
			gained[p] += gainOf(e);
		} else for (const q of e.by) if (q in used) used[q] += share(e, q);
	}
	for (const u of [...earlyDone].sort((a, b) => firstToday(a.task).at - firstToday(b.task).at)) {
		const e = firstToday(u.task);
		const p = e.by[0];
		const w = e.est ?? taskWeight(u.task);
		if (p in planned && fits(p, w)) {
			counted.add(u.task.id);
			planned[p] += e.points;
			used[p] += e.points;
			gained[p] += gainOf(e);
			rows.push({
				task: u.task,
				points: e.points,
				planned: w,
				due: u.due,
				late: diffDays(today, u.due),
				urgent: false,
				assigned: p,
				done: e,
				at: null,
				bonus: true,
				early: true
			});
		} else for (const q of e.by) if (q in used) used[q] += share(e, q);
	}
	if (spread && Object.values(gained).some((g) => g > 0)) for (const task of [...spreadOut]) {
		const w = taskWeight(task);
		const free = candidates(task).filter((p) => task.assign.kind !== "fixed" || p === task.assign.person).filter((p) => fits(p, w) && (max === null || !!task.time || count[p] < max)).sort((a, b) => roomOf(b) - roomOf(a) || ids.indexOf(a) - ids.indexOf(b));
		if (!free.length) continue;
		const assigned = free[0];
		const info = due.get(task.id);
		spreadOut.splice(spreadOut.indexOf(task), 1);
		used[assigned] += w;
		planned[assigned] += w;
		if (!task.time) count[assigned]++;
		rows.push({
			task,
			points: w,
			planned: w,
			due: info.due,
			late: info.late,
			urgent: info.urgent,
			assigned,
			done: null,
			at: task.time ?? null,
			bonus: true
		});
	}
	if (Object.values(gained).some((g) => g > 0)) for (const u of upcoming) {
		if (firstToday(u.task)) continue;
		const w = taskWeight(u.task);
		const free = candidates(u.task).filter((p) => u.task.assign.kind !== "fixed" || p === u.task.assign.person).filter((p) => fits(p, w) && (max === null || count[p] < max)).sort((a, b) => roomOf(b) - roomOf(a) || ids.indexOf(a) - ids.indexOf(b));
		if (!free.length) continue;
		const assigned = free[0];
		used[assigned] += w;
		planned[assigned] += w;
		count[assigned]++;
		rows.push({
			task: u.task,
			points: w,
			planned: w,
			due: u.due,
			late: diffDays(today, u.due),
			urgent: false,
			assigned,
			done: null,
			at: null,
			bonus: true,
			early: true
		});
	}
	for (const r of rows) if (!counted.has(r.task.id) && !r.bonus) r.extra = true;
	for (const r of rows) {
		if (!r.done || r.done.coveredBy || r.points === r.done.points) continue;
		if (counted.has(r.task.id) && r.assigned in planned) planned[r.assigned] += r.done.points - r.points;
		r.points = r.done.points;
	}
	const passed = state.log.filter((e) => e.skip && !e.coveredBy && e.date === today);
	for (let i = rows.length - 1; i >= 0; i--) if (rows[i].done?.skip) rows.splice(i, 1);
	rows.sort((a, b) => {
		if (a.at || b.at) {
			if (a.at && b.at) return a.at < b.at ? -1 : a.at > b.at ? 1 : 0;
			return a.at ? -1 : 1;
		}
		return pressure(b.task.cycle, b.late) - pressure(a.task.cycle, a.late) || b.late - a.late || b.planned - a.planned;
	});
	const chained = chainOrder(rows);
	const inRows = new Set(rows.map((r) => r.task.id));
	const extras = [];
	const done = zeros(ids);
	for (const e of state.log) {
		if (e.date !== today) continue;
		for (const p of e.by) done[p] = (done[p] ?? 0) + share(e, p);
		if (!e.skip && !e.coveredBy && (!e.taskId || !inRows.has(e.taskId))) extras.push(e);
	}
	extras.sort((a, b) => a.at - b.at);
	const next = [];
	const announced = /* @__PURE__ */ new Set();
	const walk = (parent, depth) => {
		if (depth > 10) return;
		for (const f of state.tasks) {
			if (f.cycle.kind !== "after" || f.cycle.task !== parent.id || f.id === parent.id) continue;
			if (inRows.has(f.id) || announced.has(f.id) || isPaused(f, today)) continue;
			announced.add(f.id);
			const c = chainDue(f, idx, today);
			next.push({
				task: f,
				after: parent,
				depth,
				due: c && c.due > today ? c.due : null
			});
			walk(f, depth + 1);
		}
	};
	for (const r of chained) walk(r.task, 1);
	for (const e of extras) {
		const t = e.taskId ? state.tasks.find((x) => x.id === e.taskId) : null;
		if (t) walk(t, 1);
	}
	return {
		rows: chained,
		next,
		waiting,
		postponed,
		spread: spreadOut,
		skipped,
		passed,
		extras,
		planned,
		done,
		gained
	};
}
/**
* Range chaque suite juste sous la tâche qui la déclenche, quand les deux sont dans la liste (et la suite de la
* suite sous celle-ci). Le reste garde son ordre.
*/
function chainOrder(rows) {
	const ids = new Set(rows.map((r) => r.task.id));
	const kids = /* @__PURE__ */ new Map();
	const roots = [];
	for (const r of rows) {
		const parent = r.task.cycle.kind === "after" ? r.task.cycle.task : null;
		if (parent && parent !== r.task.id && ids.has(parent)) kids.set(parent, [...kids.get(parent) ?? [], r]);
		else roots.push(r);
	}
	const out = [];
	const put = (r, depth) => {
		out.push(r);
		if (depth < 20) for (const k of kids.get(r.task.id) ?? []) put(k, depth + 1);
	};
	for (const r of roots) put(r, 0);
	return out.length === rows.length ? out : rows;
}
// src/engine/actions.ts
const copyCaps = (c) => Object.fromEntries(Object.entries(c).map(([k, v]) => [k, [...v]]));
/** Qui a dit merci (les anciennes données n'ont que la date). */
const thanksOf = (e) => e.thanks ?? [];
const DEFAULT_CAP = 20;
const COAT_CYCLE = [
	"roux",
	"blanc",
	"noir",
	"calico",
	"siamois",
	"gris",
	"smoking",
	"bleu",
	"creme",
	"ecaille",
	"brun"
];
function emptyState(today, people = [{
	id: "p1",
	name: "Moi"
}], home = {
	name: "Mon foyer",
	kind: "seul"
}) {
	const caps = Object.fromEntries(people.map((p) => [p.id, Array(7).fill(DEFAULT_CAP)]));
	return {
		version: 1,
		createdOn: today,
		home,
		people: people.map((p, i) => ({
			id: p.id,
			name: p.name,
			fur: COAT_CYCLE[i % COAT_CYCLE.length]
		})),
		rooms: [],
		tasks: [],
		log: [],
		caps,
		weekCaps: { [monday(today)]: copyCaps(caps) },
		chronos: [],
		absences: [],
		swaps: [],
		groups: [],
		rules: { maxPerDay: null },
		animals: [],
		shop: [],
		catSections: [],
		catItems: [],
		shopPrefs: { favCount: 10 },
		wishes: [],
		notes: [],
		expenses: [],
		health: [],
		incomes: [],
		taxes: [],
		recurring: [],
		photos: [],
		tags: [],
		finance: { currency: "EUR" }
	};
}
// src/sync/entities.ts
/** Reconstruit l'état à partir des entités. `base` fournit ce qui manquerait (prénoms, capacités). */
function fromEntities(m, base) {
	const meta = m.get("meta") ?? {
		createdOn: base.createdOn,
		roomOrder: []
	};
	const rooms = [];
	const people = [];
	const tasks = [];
	const log = [];
	const weekCaps = {};
	const absences = [];
	const swaps = [];
	const owners = [];
	const animals = [];
	const shop = [];
	const catSections = [];
	const catItems = [];
	const expenses = [];
	const tags = [];
	const wishes = [];
	const notes = [];
	const health = [];
	const incomes = [];
	const taxes = [];
	const recurring = [];
	const photos = [];
	for (const [key, data] of m) if (key.startsWith("absence:")) absences.push(data);
	else if (key.startsWith("swap:")) swaps.push(data);
	else if (key.startsWith("owners:")) owners.push(data);
	else if (key.startsWith("animal:")) animals.push(data);
	else if (key.startsWith("shop:")) shop.push(data);
	else if (key.startsWith("catsec:")) catSections.push(data);
	else if (key.startsWith("catitem:")) catItems.push(data);
	else if (key.startsWith("expense:")) expenses.push(data);
	else if (key.startsWith("tag:")) tags.push(data);
	else if (key.startsWith("wish:")) wishes.push(data);
	else if (key.startsWith("note:")) notes.push(data);
	else if (key.startsWith("health:")) health.push(data);
	else if (key.startsWith("income:")) incomes.push(data);
	else if (key.startsWith("tax:")) taxes.push(data);
	else if (key.startsWith("recur:")) recurring.push(data);
	else if (key.startsWith("photo:")) photos.push(data);
	else if (key.startsWith("person:")) people.push(data);
	else if (key.startsWith("room:")) rooms.push(data);
	else if (key.startsWith("task:")) tasks.push(data);
	else if (key.startsWith("log:")) log.push(data);
	else if (key.startsWith("week:")) weekCaps[key.slice(5)] = data;
	const order = new Map(meta.roomOrder.map((id, i) => [id, i]));
	rooms.sort((a, b) => (order.get(a.id) ?? 999) - (order.get(b.id) ?? 999) || a.name.localeCompare(b.name));
	tasks.sort((a, b) => a.name.localeCompare(b.name) || (a.id < b.id ? -1 : 1));
	log.sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1));
	const porder = new Map((meta.personOrder ?? []).map((id, i) => [id, i]));
	people.sort((a, b) => (porder.get(a.id) ?? 999) - (porder.get(b.id) ?? 999) || (a.id < b.id ? -1 : 1));
	return {
		version: 1,
		createdOn: meta.createdOn,
		home: m.get("home") ?? base.home,
		people: people.length ? people : base.people,
		rooms,
		tasks,
		log,
		caps: m.get("caps") ?? base.caps,
		weekCaps,
		chronos: chronosOf(m),
		absences: absences.sort((a, b) => a.from < b.from ? -1 : a.from > b.from ? 1 : a.id < b.id ? -1 : 1),
		swaps: swaps.sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1)),
		owners: owners.sort((a, b) => a.date < b.date ? -1 : 1),
		groups: m.get("groups") ?? base.groups ?? [],
		rules: m.get("rules") ?? base.rules ?? { maxPerDay: null },
		animals: animals.sort((a, b) => a.name.localeCompare(b.name) || (a.id < b.id ? -1 : 1)),
		shop: shop.sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1)),
		catSections: catSections.sort((a, b) => a.order - b.order || a.name.localeCompare(b.name)),
		catItems: catItems.sort((a, b) => a.name.localeCompare(b.name, "fr")),
		shopPrefs: m.get("shopprefs") ?? base.shopPrefs ?? { favCount: 10 },
		expenses: expenses.sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : a.at - b.at),
		tags: tags.sort((a, b) => a.name.localeCompare(b.name, "fr")),
		finance: m.get("finance") ?? base.finance ?? { currency: "EUR" },
		wishes: wishes.sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1)),
		notes: notes.sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1)),
		incomes: incomes.sort((a, b) => a.month < b.month ? -1 : a.month > b.month ? 1 : 0),
		taxes,
		recurring: recurring.sort((a, b) => a.at - b.at),
		photos: photos.sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1)),
		health: health.sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : a.at - b.at)
	};
}
/** Les chronos en cours ; l'ancien chrono unique (clé « chrono ») est repris. */
function chronosOf(m) {
	const out = [];
	for (const [k, v] of m) if (k.startsWith("chrono:")) out.push(v);
	const old = m.get("chrono");
	if (old && !out.some((c) => c.startedAt === old.startedAt)) out.push({
		id: "ancien",
		...old
	});
	return out.sort((a, b) => a.startedAt - b.startedAt);
}
// src/engine/share.ts
const DEFAULT_RULE = {
	mode: "egal",
	blend: 50,
	goal: "ecart",
	gap: 10,
	period: "glissant",
	tags: null
};
const ruleOf = (state) => state.finance.rule ?? DEFAULT_RULE;
const monthOf = (d) => d.slice(0, 7);
const monthIndex = (m) => Number(m.slice(0, 4)) * 12 + Number(m.slice(5, 7)) - 1;
const pad2 = (n) => String(n).padStart(2, "0");
const daysIn = (m) => new Date(Number(m.slice(0, 4)), Number(m.slice(5, 7)), 0).getDate();
/** Jour de la semaine d'une date, 0 = lundi. */
const dow = (m, day) => (new Date(Number(m.slice(0, 4)), Number(m.slice(5, 7)) - 1, day).getDay() + 6) % 7;
/** Le rappel tombe-t-il ce mois-là ? */
const reminderMonth = (r, m) => {
	return ((monthIndex(m) - monthIndex(r.start)) % r.every + r.every) % r.every === 0;
};
/** Le jour du rappel dans un mois donné (sans regarder si le rappel tombe ce mois-là). */
function reminderDay(r, m) {
	const last = daysIn(m);
	let day;
	if (r.kind === "date") day = r.day >= 29 ? last : Math.max(1, Math.min(r.day, last));
	else if (r.nth === -1) day = last - (dow(m, last) - r.weekday + 7) % 7;
	else day = 1 + (r.weekday - dow(m, 1) + 7) % 7 + 7 * (r.nth - 1);
	return `${m}-${pad2(day)}`;
}
/** Le rappel du foyer, s'il sert (répartition selon les revenus, rappel réglé). */
function incomeReminderOf(state) {
	const rule = ruleOf(state);
	return rule.mode === "revenus" && rule.reminder ? rule.reminder : null;
}
new RegExp(`\\b(${[
	"mcdo",
	"mc ?do",
	"macdo",
	"mac ?do",
	"mcdonalds?",
	"mc ?donalds?",
	"domac",
	"do ?mac",
	"deumac",
	"mcdal",
	"burger ?king",
	"bk",
	"kfc",
	"quick",
	"subway",
	"sub",
	"five ?guys",
	"big ?fernand",
	"o ?tacos",
	"tacos ?avenue",
	"french ?tacos",
	"pizza ?hut",
	"dominos?",
	"popeyes",
	"taco ?bell",
	"chipotle",
	"flunch",
	"brioche ?doree",
	"pomme ?de ?pain",
	"class ?croute",
	"bagelstein",
	"king ?marcel",
	"burger ?&? ?fries",
	"chicken ?street",
	"pitaya ?street",
	"gimm(y|ies)",
	"gummy",
	"tatcho",
	"crousty",
	"chikin",
	"jo ?s ?burger",
	"barlou",
	"glam",
	"burgers?",
	"bjrger",
	"cheese",
	"kebab",
	"kebap",
	"keb",
	"doner",
	"grecs?",
	"grecque",
	"tacos",
	"burritos?",
	"nachos",
	"pizzas?",
	"shawarmax?",
	"falafels?",
	"frites",
	"friterie",
	"nuggets?",
	"chicken",
	"hot ?dogs?",
	"panini",
	"croque",
	"sandwichs?",
	"dwich",
	"wraps?",
	"bagels?",
	"mal ?bou(f|ffe)",
	"fast ?food"
].join("|")})\\b`);
// src/engine/health.ts
const healthOf = (state, animal, kind) => state.health.filter((h) => h.animal === animal && (!kind || h.kind === kind)).sort((a, b) => a.date < b.date ? 1 : a.date > b.date ? -1 : b.at - a.at);
const norm = (s) => (s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
/**
* Les rappels en cours : pour chaque vaccin, traitement ou contrôle, la dernière entrée qui
* prévoit un rappel. Refaire le même vaccin (même nom) remplace le rappel précédent.
*/
function reminders(state, today, animal) {
	const latest = /* @__PURE__ */ new Map();
	for (const h of state.health) {
		if (animal && h.animal !== animal) continue;
		if (h.kind !== "vaccin" && h.kind !== "soin" && h.kind !== "veto") continue;
		if (!state.animals.some((a) => a.id === h.animal)) continue;
		const key = `${h.animal}|${h.kind === "veto" ? "veto" : h.kind + ":" + norm(h.name)}`;
		const cur = latest.get(key);
		if (!cur || h.date > cur.date || h.date === cur.date && h.at > cur.at) latest.set(key, h);
	}
	for (const a of state.animals) {
		if (animal && a.id !== animal) continue;
		for (const act of a.activities ?? []) {
			if (!act.every) continue;
			const last = lastActivity(state, a.id, act.id);
			if (last) latest.set(`${a.id}|act:${act.id}`, {
				...last,
				name: act.name,
				next: addDays(last.date, act.every)
			});
		}
	}
	return [...latest.values()].filter((h) => h.next).map((h) => {
		const days = diffDays(h.next, today);
		return {
			entry: h,
			due: h.next,
			days,
			level: days <= 0 ? "urgent" : days <= 14 ? "bientot" : "plus-tard"
		};
	}).sort((a, b) => a.due < b.due ? -1 : a.due > b.due ? 1 : 0);
}
/** Le nom d'un rappel : « Vaccin Typhus et coryza », « Vermifuge », « Contrôle chez le véto ». */
const reminderLabel = (h) => h.kind === "activite" ? h.name ?? "Activité" : h.kind === "vaccin" ? `Vaccin ${h.name ?? ""}`.trim() : h.kind === "veto" ? "Contrôle chez le véto" : h.name ?? "Traitement";
/** La dernière fois qu'une activité a été faite. */
const lastActivity = (state, animal, activity) => healthOf(state, animal, "activite").find((h) => h.activity === activity);
// src/engine/together.ts
/** Les mots pour cette personne qu'elle n'a pas encore lus. */
const unreadNotes = (state, me) => state.notes.filter((n) => n.from !== me && (n.to === null || n.to === me) && !n.readBy.includes(me));
// src/notify/plan.ts
const DEFAULT_PREFS = {
	morning: true,
	morningAt: "08:30",
	fixed: true,
	evening: false,
	eveningAt: "20:30",
	care: true,
	income: true,
	notes: true,
	swaps: true,
	thanks: true
};
/**
* Des préférences complètes à partir de ce qu'un appareil a enregistré, peut-être avec une ancienne version :
* les soins des animaux suivaient alors le résumé du matin, et ce qui est nouveau est allumé.
*/
function fullPrefs(saved) {
	const p = saved && typeof saved === "object" ? saved : {};
	const base = {
		...DEFAULT_PREFS,
		...p
	};
	return {
		...base,
		care: p.care ?? base.morning
	};
}
/**
* Ce qui se passe entre nous (mot, tâche proposée, merci) porte l'identifiant de la chose elle-même :
* le serveur s'en souvient d'un jour sur l'autre, pour qu'un mot laissé à 23 h 55 ne sonne pas deux fois.
*/
const isEventTag = (tag) => /^(mot|echange|reponse|merci):/.test(tag);
/** Passé ce délai, ce qui n'a pas pu être annoncé ne l'est plus (serveur en panne, appareil abonné après coup). */
const EVENT_FRESH_MS = 432e5;
/** Les mercis d'une même demi-heure sont annoncés ensemble. */
const THANKS_FRESH_MS = 18e5;
/** Fenêtres d'envoi : un rappel en retard (serveur en pause) part encore un moment, puis plus du tout. */
const SUMMARY_WINDOW = 180;
const FIXED_WINDOW = 90;
/**
* À qui rappeler une suite déclenchée : à la personne à qui elle revient. Si celle-ci n'a aucun appareil abonné,
* la personne qui a fait la tâche d'avant est prévenue aussi : quelqu'un doit savoir que le linge attend.
*/
function chainRecipients(state, row) {
	const reachable = (p) => (state.people.find((x) => x.id === p && !x.left)?.pushDevices ?? []).length > 0;
	if (reachable(row.assigned)) return [row.assigned];
	return [row.assigned, ...(row.chainBy ?? []).filter((p) => p !== row.assigned && reachable(p))];
}
const minutes = (hhmm) => {
	const [h, m] = hhmm.split(":").map(Number);
	return h * 60 + (m || 0);
};
const inWindow = (clock, from, span) => {
	const d = minutes(clock) - minutes(from);
	return d >= 0 && d < span;
};
const hourText = (t) => t.replace(/^0/, "").replace(":", "h");
/** Une heure plus tard dans la même journée (« 15:30 » + 30 → « 16:00 »), ou null si elle passe minuit. */
const plusMinutes = (hhmm, n) => {
	const total = minutes(hhmm) + n;
	return total >= 1440 ? null : `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
};
const listText = (rows, max = 4) => {
	const names = rows.map((r) => r.task.name);
	if (names.length <= max) return names.length > 1 ? names.slice(0, -1).join(", ") + " et " + names[names.length - 1] : names.join("");
	return names.slice(0, max).join(", ") + ` et ${names.length - max} autre${names.length - max > 1 ? "s" : ""}`;
};
const plural = (n, w) => `${n} ${w}${n > 1 ? "s" : ""}`;
const quoted = (names) => {
	const q = names.map((n) => `« ${n} »`);
	return q.length > 3 ? `${q.slice(0, 3).join(", ")} et ${plural(q.length - 3, "autre")}` : q.length > 1 ? `${q.slice(0, -1).join(", ")} et ${q[q.length - 1]}` : q.join("");
};
/** Un texte sur une ligne, coupé proprement s'il est long. */
const clip = (text, max) => {
	const t = text.replace(/\s+/g, " ").trim();
	return t.length <= max ? t : t.slice(0, max - 1).replace(/\s+\S*$/, "") + "…";
};
/** Date et heure locales (« 2026-12-10 », « 08:05 ») dans un fuseau horaire. */
function localNow(at, timeZone) {
	let parts;
	try {
		parts = new Intl.DateTimeFormat("en-CA", {
			timeZone,
			year: "numeric",
			month: "2-digit",
			day: "2-digit",
			hour: "2-digit",
			minute: "2-digit",
			hourCycle: "h23"
		}).formatToParts(at);
	} catch {
		return localNow(at, "Europe/Paris");
	}
	const get = (t) => parts.find((p) => p.type === t)?.value ?? "00";
	return {
		today: `${get("year")}-${get("month")}-${get("day")}`,
		clock: `${get("hour")}:${get("minute")}`
	};
}
/**
* Les rappels à envoyer maintenant à cette personne. `sent` : ce qui est déjà parti aujourd'hui, et les
* annonces « entre nous » parties hier ; `nowMs` : l'instant présent, pour savoir ce qui vient d'arriver.
*/
function notesFor(state, person, prefs, today, clock, sent, nowMs = Date.now()) {
	const me = state.people.find((p) => p.id === person && !p.left);
	if (!me) return [];
	const plan = dayPlan(state, today);
	const open = plan.rows.filter((r) => r.assigned === person).filter((r) => !r.done);
	const notes = [];
	const add = (n) => {
		if (!sent.has(n.tag)) notes.push(n);
	};
	if (prefs.morning && inWindow(clock, prefs.morningAt, SUMMARY_WINDOW) && open.length) {
		const pts = Math.round(open.reduce((a, r) => a + r.points, 0));
		add({
			tag: "matin",
			title: `${me.name}, ${plural(open.length, "tâche")} aujourd'hui (${pts} pts)`,
			body: listText(open)
		});
	}
	if (prefs.fixed) {
		for (const r of open) if (r.task.time && inWindow(clock, r.task.time, FIXED_WINDOW)) add({
			tag: "heure:" + r.task.id,
			title: `${r.task.name} · ${hourText(r.task.time)}`,
			body: r.late > 0 ? "En retard, à faire dès que possible." : "C'est l'heure !"
		});
		for (const r of plan.rows) {
			if (r.done || r.task.cycle.kind !== "after" || !r.at || !chainRecipients(state, r).includes(person)) continue;
			const why = cycleShort(r.task.cycle, state.tasks);
			const first = `suite:${r.task.id}:${r.at}`;
			const forOther = r.assigned === person ? "" : ` Pour ${state.people.find((p) => p.id === r.assigned)?.name ?? "quelqu'un d'autre"}, qui n'a pas activé les notifications.`;
			const again = plusMinutes(r.at, 30);
			if (inWindow(clock, r.at, FIXED_WINDOW) && !sent.has(first)) notes.push({
				tag: first,
				title: `${r.task.name} · ${hourText(r.at)}`,
				body: `C'est le moment : ${why}.${forOther}`
			});
			else if (again && sent.has(first) && inWindow(clock, again, FIXED_WINDOW)) add({
				tag: `relance:${r.task.id}:${r.at}`,
				title: `${r.task.name} · toujours à faire`,
				body: `Prévue à ${hourText(r.at)}, ${why}.${forOther}`
			});
		}
	}
	if (prefs.care && inWindow(clock, prefs.morningAt, SUMMARY_WINDOW)) for (const r of reminders(state, today)) {
		const step = r.days === 7 ? "j-7" : r.days === 0 ? "j0" : r.days < 0 && -r.days % 7 === 0 ? "retard" + -r.days : null;
		if (!step) continue;
		const pet = state.animals.find((a) => a.id === r.entry.animal);
		if (!pet) continue;
		const when = r.days === 7 ? "dans une semaine" : r.days === 0 ? "c'est aujourd'hui" : `en retard de ${-r.days} jours`;
		add({
			tag: `sante:${r.entry.id}:${step}`,
			title: `${pet.name} : ${reminderLabel(r.entry)}`,
			body: `Rappel ${when}.`
		});
	}
	const rem = incomeReminderOf(state);
	if (prefs.income && rem && inWindow(clock, prefs.morningAt, SUMMARY_WINDOW) && reminderMonth(rem, monthOf(today)) && reminderDay(rem, monthOf(today)) === today) add({
		tag: "revenus",
		title: `${me.name}, revenus à mettre à jour`,
		body: "C’est le jour : saisissez vos revenus (ou dites que rien n’a changé), la répartition des dépenses suivra."
	});
	if (prefs.evening && inWindow(clock, prefs.eveningAt, SUMMARY_WINDOW)) {
		const n = eveningSummary(state, person, today, open);
		if (n) add(n);
	}
	for (const n of eventNotes(state, person, prefs, today, nowMs, sent)) add(n);
	return notes;
}
/**
* Ce qui vient de se passer entre nous : un mot laissé pour moi, une tâche qu'on me propose (ou la réponse
* à ma proposition), un merci. Annoncé dès que possible, tant que c'est récent et que ça compte encore.
*/
function eventNotes(state, person, prefs, today, nowMs, sent) {
	const out = [];
	const nameOf = (id) => state.people.find((p) => p.id === id)?.name ?? "Quelqu'un";
	const fresh = (at, span = EVENT_FRESH_MS) => nowMs - at < span;
	if (prefs.notes) {
		for (const n of unreadNotes(state, person)) if (fresh(n.at)) out.push({
			tag: "mot:" + n.id,
			title: `${nameOf(n.from)} vous a laissé un mot`,
			body: clip(n.text, 160)
		});
	}
	if (prefs.swaps) for (const s of state.swaps) {
		const task = state.tasks.find((t) => t.id === s.taskId);
		if (!task || s.date < today || !fresh(s.at)) continue;
		const day = s.date === today ? "aujourd'hui" : s.date === addDays(today, 1) ? "demain" : `le ${Number(s.date.slice(8))}`;
		if (s.to === person && s.status === "pending") out.push({
			tag: "echange:" + s.id,
			title: `${nameOf(s.from)} vous propose une tâche`,
			body: `« ${task.name} », ${day}. À accepter ou refuser dans l'app.`
		});
		else if (s.from === person && s.status !== "pending") {
			const yes = s.status === "accepted";
			out.push({
				tag: "reponse:" + s.id,
				title: `${nameOf(s.to)} ${yes ? "prend" : "ne prend pas"} « ${task.name} »`,
				body: yes ? `C'est noté pour ${day}.` : `Elle reste pour vous, ${day}.`
			});
		}
	}
	if (prefs.thanks) {
		const got = state.log.filter((e) => e.by.includes(person) && !!e.thankedAt && fresh(e.thankedAt, THANKS_FRESH_MS) && thanksOf(e).some((p) => p !== person) && !sent.has("merci:" + e.id)).sort((a, b) => (b.thankedAt ?? 0) - (a.thankedAt ?? 0));
		if (got.length) {
			const who = [...new Set(got.flatMap((e) => thanksOf(e)).filter((p) => p !== person))].map(nameOf);
			const names = [...new Set(got.map((e) => e.name))];
			out.push({
				tag: "merci:" + got[0].id,
				title: `${who.length > 1 ? who.slice(0, -1).join(", ") + " et " + who[who.length - 1] : who[0]} vous ${who.length > 1 ? "disent" : "dit"} merci`,
				body: `Pour ${quoted(names)}.`,
				covers: got.slice(1).map((e) => "merci:" + e.id)
			});
		}
	}
	return out;
}
/**
* Le résumé du soir : ce qui reste aujourd'hui, ce qui attend demain (tâches et soins des animaux)
* et les mots non lus. Rien à dire : pas de notification.
*/
function eveningSummary(state, person, today, open) {
	const me = state.people.find((p) => p.id === person);
	if (!me) return null;
	const tomorrow = addDays(today, 1);
	const next = dayPlan(state, tomorrow).rows.filter((r) => r.assigned === person && !r.done);
	const care = reminders(state, tomorrow).filter((r) => r.days === 0);
	const unread = unreadNotes(state, person);
	const lines = [];
	if (open.length) lines.push(`Il reste aujourd'hui : ${listText(open)}.`);
	if (next.length) {
		const pts = Math.round(next.reduce((a, r) => a + r.points, 0));
		lines.push(`Demain, ${plural(next.length, "tâche")} (${pts} pts) : ${listText(next)}.`);
	}
	for (const r of care.slice(0, 2)) {
		const pet = state.animals.find((a) => a.id === r.entry.animal);
		if (pet) lines.push(`Demain pour ${pet.name} : ${reminderLabel(r.entry)}.`);
	}
	if (unread.length) {
		const from = [...new Set(unread.map((n) => state.people.find((p) => p.id === n.from)?.name).filter(Boolean))];
		lines.push(`${plural(unread.length, "mot")} non lu${unread.length > 1 ? "s" : ""}${from.length ? " de " + from.join(" et ") : ""}.`);
	}
	if (!lines.length) return null;
	return {
		tag: "soir",
		title: !open.length && !unread.length && next.length ? `${me.name}, demain` : `${me.name}, le résumé du soir`,
		body: lines.join("\n")
	};
}
/**
* Ce qu'on envoie au téléphone pour une notification. Un appareil abonné dans plusieurs foyers (`shared`) voit le nom
* du foyer devant le titre, et des étiquettes séparées par foyer (le résumé du matin de l'un ne remplace pas celui de
* l'autre). Le foyer part toujours avec : en touchant la notification, l'app ouvre ce foyer-là.
*/
function pushPayload(n, home) {
	return {
		title: home.shared && home.name ? `${home.name} : ${n.title}` : n.title,
		body: n.body,
		tag: home.shared ? `${home.id.slice(0, 8)}:${n.tag}` : n.tag,
		foyer: home.id
	};
}
// supabase/functions-src/notify.ts
const CORS = {
	"access-control-allow-origin": "*",
	"access-control-allow-headers": "authorization, x-client-info, apikey, content-type",
	"access-control-allow-methods": "POST, OPTIONS"
};
const json = (body, status = 200) => new Response(JSON.stringify(body), {
	status,
	headers: {
		"content-type": "application/json",
		...CORS
	}
});
/** Clé d'administration : la nouvelle clé secrète (sb_secret_...) si elle existe, sinon l'ancienne service_role. */
/**
* Les clés d'administration possibles : l'ancienne clé service_role (toujours fournie par Supabase),
* puis la nouvelle clé secrète (sb_secret_...).
*/
const adminKeys = () => {
	const out = [];
	const legacy = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
	if (legacy) out.push(legacy);
	try {
		const keys = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}");
		if (keys.default) out.push(keys.default);
	} catch {}
	if (!out.length) throw new Error("Secret manquant : SUPABASE_SERVICE_ROLE_KEY");
	return out;
};
/**
* Un client qui a vraiment les droits d'administration : une clé refusée, ou qui ne voit pas les
* abonnements (traitée comme un simple visiteur), est écartée au profit de la suivante.
*/
let adminDb = null;
async function admin() {
	if (adminDb) return adminDb;
	const url = env("SUPABASE_URL");
	let last = "";
	for (const key of adminKeys()) {
		const db = createClient(url, key, { auth: {
			persistSession: false,
			autoRefreshToken: false
		} });
		const { error } = await db.from("push_sent").select("subscription_id").limit(1);
		if (!error) {
			adminDb = db;
			return db;
		}
		last = error.message;
	}
	throw new Error("Accès administrateur à la base refusé" + (last ? ` (${last})` : "") + " : lancez supabase/maj-droits-rappels.sql dans le SQL Editor");
}
const env = (name) => {
	const v = Deno.env.get(name);
	if (!v) throw new Error(`Secret manquant : ${name}`);
	return v;
};
Deno.serve(async (req) => {
	if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
	try {
		const db = await admin();
		const subject = env("VAPID_SUBJECT");
		if (!/^(mailto:|https:)/.test(subject)) throw new Error("Secret VAPID_SUBJECT mal rempli : il doit commencer par « mailto: » suivi d'une adresse e-mail");
		try {
			webpush.setVapidDetails(subject, env("VAPID_PUBLIC_KEY"), env("VAPID_PRIVATE_KEY"));
		} catch {
			throw new Error("Secrets VAPID_PUBLIC_KEY ou VAPID_PRIVATE_KEY mal remplis : recopiez-les depuis secrets.txt");
		}
		/**
		* Un appareil abonné dans plusieurs foyers : on dit de quel foyer vient la notification (son nom devant le titre),
		* on sépare ses étiquettes (le résumé du matin d'un foyer ne remplace pas celui de l'autre), et on donne le foyer
		* à l'app, qui l'ouvre quand on touche la notification.
		*/
		const push = async (s, n, home) => {
			try {
				await webpush.sendNotification({
					endpoint: s.endpoint,
					keys: {
						p256dh: s.p256dh,
						auth: s.auth
					}
				}, JSON.stringify(pushPayload(n, home)), {
					TTL: 3600,
					urgency: /^(heure|suite|relance|mot|echange|reponse):/.test(n.tag) ? "high" : "normal"
				});
				return "ok";
			} catch (e) {
				const code = e.statusCode;
				if (code === 404 || code === 410) {
					await db.from("push_subscriptions").delete().eq("id", s.id);
					return "gone";
				}
				console.error("envoi impossible", code, e.message);
				return "error";
			}
		};
		/** Un passage : pour chaque foyer, ses données, puis pour chaque appareil ce qui est à envoyer maintenant. */
		const pass = async (byHousehold) => {
			let sent = 0;
			const endpoints = [...new Set([...byHousehold.values()].flat().map((s) => s.endpoint))];
			const homesOf = /* @__PURE__ */ new Map();
			for (let i = 0; i < endpoints.length; i += 200) {
				const { data } = await db.from("push_subscriptions").select("endpoint, household_id").in("endpoint", endpoints.slice(i, i + 200));
				for (const r of data ?? []) homesOf.set(r.endpoint, (homesOf.get(r.endpoint) ?? /* @__PURE__ */ new Set()).add(r.household_id));
			}
			for (const [household, list] of byHousehold) {
				const items = /* @__PURE__ */ new Map();
				for (let from = 0;; from += 1e3) {
					const { data, error: e } = await db.from("items").select("id, data").eq("household_id", household).eq("deleted", false).range(from, from + 999);
					if (e) throw e;
					for (const it of data ?? []) items.set(it.id, it.data);
					if (!data || data.length < 1e3) break;
				}
				if (!items.size) continue;
				for (const s of list) {
					const { today, clock } = localNow(/* @__PURE__ */ new Date(), s.time_zone);
					const state = fromEntities(items, emptyState(today));
					const { data: done } = await db.from("push_sent").select("tag, day").eq("subscription_id", s.id).in("day", [today, addDays(today, -1)]);
					const already = new Set((done ?? []).filter((d) => d.day === today || isEventTag(d.tag)).map((d) => d.tag));
					const notes = notesFor(state, s.person, fullPrefs(s.prefs), today, clock, already, Date.now());
					for (const n of notes) {
						const { data: claimed } = await db.from("push_sent").upsert({
							subscription_id: s.id,
							day: today,
							tag: n.tag
						}, {
							onConflict: "subscription_id,day,tag",
							ignoreDuplicates: true
						}).select();
						if (!claimed?.length) continue;
						if (n.covers?.length) await db.from("push_sent").upsert(n.covers.map((tag) => ({
							subscription_id: s.id,
							day: today,
							tag
						})), {
							onConflict: "subscription_id,day,tag",
							ignoreDuplicates: true
						});
						const r = await push(s, n, {
							id: household,
							name: state.home?.name || "Foyer",
							shared: (homesOf.get(s.endpoint)?.size ?? 1) > 1
						});
						if (r === "ok") sent++;
						if (r === "gone") break;
					}
				}
			}
			return sent;
		};
		if (req.headers.get("x-cron-secret") === null) {
			const token = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
			const { data: user } = await db.auth.getUser(token);
			if (!user?.user) return json({ error: "Connexion requise" }, 401);
			const { endpoint, household } = await req.json().catch(() => ({}));
			if (typeof household === "string") {
				if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(household)) return json({ error: "Foyer inconnu" }, 400);
				const { data: member, error: memberError } = await db.from("members").select("person").eq("household_id", household).eq("user_id", user.user.id).maybeSingle();
				if (memberError) throw new Error("Lecture des membres impossible : " + memberError.message);
				if (!member) return json({ error: "Foyer inconnu" }, 403);
				const { data: subs, error: subsError } = await db.from("push_subscriptions").select("*").eq("household_id", household);
				if (subsError) throw new Error("Lecture des abonnements impossible : " + subsError.message);
				const list = subs ?? [];
				return json({
					ok: true,
					sent: list.length ? await pass(/* @__PURE__ */ new Map([[household, list]])) : 0
				});
			}
			const { data: sub, error: subError } = await db.from("push_subscriptions").select("*").eq("endpoint", typeof endpoint === "string" ? endpoint : "").eq("user_id", user.user.id).maybeSingle();
			if (subError) throw new Error("Lecture des abonnements impossible : " + subError.message);
			if (!sub) return json({ error: "Cet appareil n’est pas abonné" }, 404);
			const r = await push(sub, {
				tag: "essai",
				title: "Ménage : les rappels marchent",
				body: "Vous recevrez ici vos rappels de tâches."
			}, {
				id: sub.household_id,
				name: "",
				shared: false
			});
			return json({ result: r });
		}
		if (req.headers.get("x-cron-secret") !== env("CRON_SECRET")) return json({ error: "Interdit" }, 401);
		const { data: subs, error } = await db.from("push_subscriptions").select("*");
		if (error) throw error;
		const byHousehold = /* @__PURE__ */ new Map();
		for (const s of subs ?? []) byHousehold.set(s.household_id, [...byHousehold.get(s.household_id) ?? [], s]);
		return json({
			ok: true,
			sent: await pass(byHousehold)
		});
	} catch (e) {
		console.error(e);
		return json({ error: e.message }, 500);
	}
});
