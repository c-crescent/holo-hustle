import { useState } from 'preact/hooks';
import { CONFIG } from '../engine/config';
import type { Game } from '../engine/game';
import { dismiss, hire, lately, nameOf, rename, ROLES, setLimit, type Role, type Work } from '../engine/staff';
import type { Shop } from '../engine/shop';
import { Icon } from './Icon';
import { inDays, money } from './format';
import { act } from './store';

const S = CONFIG.staff, percent = (x: number) => `${Math.round(x * 100)}%`;
const PEOPLE: Record<Role, { job: string; adds: string; limit?: [label: string, choices: number[]]; most: number[]; earned: string }> = {
  clerk: {
    job: 'Answers people who want a box or a card for less, and reorders sets that run out.', adds: `${percent(S.customers - 1)} more customers.`,
    limit: ['Sells from', [80, 85, 90, 95, 100, 105, 110]], most: [5_000, 10_000, 20_000, 40_000], earned: 'brought in',
  },
  buyer: {
    job: 'Bargains with people who bring in cards and collections.', adds: `${S.singles} times as many people bring a card, and ${S.collections} times as many bring a collection.`,
    limit: ['Pays up to', [50, 60, 65, 70, 75, 80]], most: [1_500, 3_000, 6_000, 10_000], earned: 'below market',
  },
  host: {
    job: 'Plans a weekly event, and sells regulars the cards they ask for.', adds: `Events draw ${percent(S.turnout - 1)} more people, and you meet regulars twice as fast.`,
    most: [2_000, 5_000, 10_000], earned: 'from regulars',
  },
  seller: {
    job: 'Every morning, sells your spare commons and uncommons, fills the case, lists the rest online and lowers prices that don’t sell.',
    adds: `${S.slots} more selling places, a ${percent(S.feeRate)} fee instead of ${percent(CONFIG.feeRate)}, and spares sell at ${percent(S.bulkRate)} of market instead of ${percent(CONFIG.bulkRate)}.`,
    limit: ['Asks at least', [70, 80, 90, 95, 100, 110]], most: [1_000, 3_000, 6_000, 15_000], earned: 'brought in',
  },
};
const DID: Record<string, [one: string, many: string]> = {
  deals: ['deal settled', 'deals settled'], boxes: ['box ordered', 'boxes ordered'], cards: ['card bought', 'cards bought'], wishes: ['wish granted', 'wishes granted'], events: ['event planned', 'events planned'],
  spares: ['spare sold', 'spares sold'], sold: ['listing sold', 'listings sold'], listed: ['card listed', 'cards listed'], shown: ['card put in the case', 'cards put in the case'], prices: ['price lowered', 'prices lowered'],
};
/** What somebody did, in a few words. */
const summary = (w: Omit<Work, 'day'>) => Object.entries(w.did).filter(([k]) => DID[k]).map(([k, n]) => `${n} ${DID[k][n === 1 ? 0 : 1]}`).join(', ');

const LOOKS: Record<Role, { back: string; shirt: string; hair: string; skin: string; cut: string }> = {
  clerk: { back: '#274b6d', shirt: '#7cc4f0', hair: '#3b2418', skin: '#e9b992', cut: 'M17 25c0-19 30-19 30 0l-3-3c-6-1-13-1-16-6-1 4-5 6-8 6z' },
  buyer: { back: '#4b3a68', shirt: '#c5a4f3', hair: '#15151b', skin: '#a56a43', cut: 'M18 22c0-15 28-15 28 0-4-6-24-6-28 0z' },
  host: { back: '#6b3049', shirt: '#ff9fbb', hair: '#b8502f', skin: '#f3cfae', cut: 'M15 44c-3-38 37-38 34 0-3 2-5 1-6 0V25c-7 0-13-3-15-7-1 4-4 7-7 8v18c-1 1-3 2-6 0z' },
  seller: { back: '#2d5743', shirt: '#8fe0b0', hair: '#cfd3da', skin: '#d79b70', cut: 'M17 26c-2-7 2-15 15-15s17 8 15 15c-1-5-4-8-7-8H24c-3 0-6 3-7 8z' },
};
export function Portrait({ role }: { role: Role }) {
  const l = LOOKS[role];
  return <svg class="portrait" viewBox="0 0 64 64" aria-hidden="true">
    <rect width="64" height="64" rx="32" fill={l.back} /><path d="M10 64c0-16 10-20 22-20s22 4 22 20z" fill={l.shirt} /><path d="M27 38h10v8a5 5 0 0 1-10 0z" fill={l.skin} />
    <ellipse cx="32" cy="29" rx="12" ry="14" fill={l.skin} /><path d={l.cut} fill={l.hair} />
    <circle cx="27.5" cy="30" r="1.5" fill="#20222a" /><circle cx="36.5" cy="30" r="1.5" fill="#20222a" /><path d="M28 36q4 3 8 0" fill="none" stroke="#20222a" stroke-width="1.5" stroke-linecap="round" />
  </svg>;
}

/** Somebody's name, which can be changed where it stands. Enter or leaving it saves, Escape takes it back. */
function Name({ g, role }: { g: Game; role: Role }) {
  const name = nameOf(g, role), [text, setText] = useState<string | null>(null);
  const done = () => {
    if (text !== null && text.trim() !== name) { const refused = rename(g, role, text); act(refused, refused ?? `The ${S.people[role].title.toLowerCase()} is called ${nameOf(g, role)} now.`); }
    setText(null);
  };
  return <label class="name" title="Change the name"><input aria-label={`Name of the ${S.people[role].title.toLowerCase()}`} maxLength={S.longest} size={Math.max(3, (text ?? name).length)} autocomplete="off" spellcheck={false}
    value={text ?? name} onInput={e => setText(e.currentTarget.value)} onBlur={done}
    onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); else if (e.key === 'Escape') setText(null); }} /><Icon name="pen" /></label>;
}

/** The people who can work in the shop, with the limits the player gives them. */
export function Staff({ g, s }: { g: Game; s: Shop }) {
  return <section class="staff"><h3>Staff</h3>
    <p>Each person takes over some of the work and adds something of their own. They never sell from your collection, and cards that look wrong are left for you.</p>
    <ul>{ROLES.map(role => {
      const p = S.people[role], info = PEOPLE[role], w = s.staff[role], short = p.wage + S.reserve - g.cash, week = w && lately(g, w), what = week && summary(week);
      return <li key={role} data-on={w ? '' : undefined} aria-label={`${nameOf(g, role)}, ${p.title.toLowerCase()}`}>
        <Portrait role={role} />
        <div>
          <div class="person"><Name g={g} role={role} /><span>{p.title}, {money(p.wage)} a week</span></div>
          <p>{info.job} <b>Adds:</b> {info.adds}</p>
          {w && <div class="limits">
            {info.limit && <label>{info.limit[0]}<select value={w.percent} onChange={e => act(setLimit(g, role, { percent: Number(e.currentTarget.value) }))}>
              {[...new Set([...info.limit[1], w.percent])].sort((a, b) => a - b).map(x => <option key={x} value={x}>{x}% of market</option>)}</select></label>}
            <label>Leaves to you<select value={w.most} onChange={e => act(setLimit(g, role, { most: Number(e.currentTarget.value) }))}>
              {[...new Set([...info.most, w.most])].sort((a, b) => a - b).map(x => <option key={x} value={x}>over {money(x).replace('.00', '')}</option>)}</select></label>
            {role === 'host' && (['trade', 'party'] as const).map(kind => <button key={kind} class="chip" aria-pressed={w.events.includes(kind)}
              onClick={() => act(setLimit(g, role, { events: w.events.includes(kind) ? w.events.filter(k => k !== kind) : [...w.events, kind] }))}>{kind === 'trade' ? 'Trade nights' : 'Release parties'}</button>)}
          </div>}
          {w && <p class="muted">{w.here ? `Paid for ${inDays(w.due - g.hour)} more.` : `At home, because you’d have had less than ${money(S.reserve)} left. Back in ${inDays(w.due - g.hour)} if there’s enough then.`}
            {' '}{what ? `Last 7 days: ${what}${week!.cents > 0 ? `, ${money(week!.cents)} ${info.earned}` : ''}.` : 'Nothing done yet.'}</p>}
        </div>
        {w ? <button class="chip" onClick={() => act(dismiss(g, role), `${nameOf(g, role)} doesn’t work for you any more.`)}>Let go</button>
          : <button class="chip" disabled={short > 0} title={short > 0 ? `You need ${money(p.wage + S.reserve)}, so there’s money left after the wage` : undefined} onClick={() => act(hire(g, role), `${nameOf(g, role)} starts right away.`)}>Hire</button>}
      </li>;
    })}</ul>
    <p>Wages are paid each week. Anyone who would leave you with less than {money(S.reserve)} stays home that week and costs nothing.</p>
  </section>;
}

/** A line for each person, in the day's summary. */
export function StaffToday({ g }: { g: Game }) {
  const here = ROLES.filter(role => g.shop?.staff[role]);
  return here.length ? <section><h3>Your staff today</h3><ul class="todo crew">{here.map(role => {
    const w = g.shop!.staff[role]!;
    return <li key={role}><Portrait role={role} /><span>{nameOf(g, role)}<small>{w.here ? summary(lately(g, w, 1)) || 'Nothing yet' : 'At home this week'}</small></span></li>;
  })}</ul></section> : null;
}
