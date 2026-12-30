import { useState } from 'preact/hooks';
import { out, SETS } from '../engine/catalog';
import { guidePrice, type Game } from '../engine/game';
import { cardsIn, GOALS, owned, extrasIn, setProgress, type Goal } from '../engine/goals';
import { Art } from './Art';
import { day, money, weekAndYear } from './format';
import { act } from './store';
import { Heading } from './Tile';
import { Coming } from './Events';
import { Weeks } from './Today';
import { useKept } from './view';

const PARTS = { goals: 'Milestones', sets: 'Sets', history: 'History' } as const;
type Part = keyof typeof PARTS;

export function Progress({ g, onFind, onSettings }: { g: Game; /** Looks for a card on the market. */ onFind: (name: string) => void; /** Small screens have no room for Settings in the menu. */ onSettings: () => void }) {
  const [part, setPart] = useKept<Part>('progress.part', 'goals', Object.keys(PARTS));
  return <>
    <Heading title="Progress"><span class="muted small-only">{weekAndYear(g.hour)}</span><button class="chip small-only" onClick={onSettings}>Settings</button></Heading>
    <div class="seg three" role="group" aria-label="Parts of this page">{(Object.keys(PARTS) as Part[]).map(id => <button key={id} aria-pressed={part === id} onClick={() => setPart(id)}>{PARTS[id]}</button>)}</div>
    {part === 'goals' && <div class="scroll"><Goals g={g} /></div>}
    {part === 'sets' && <Sets g={g} onFind={onFind} />}
    {part === 'history' && <><div class="small-only" style={{ placeContent: 'stretch' }}><Coming g={g} /></div><Weeks g={g} /><div class="scroll">{g.log.length ? <ul class="log">{g.log.map((e, i) => (
      <li key={g.log.length - i}><span>{day(e.hour)}</span><span>{e.text}</span><b class={e.cents > 0 ? 'up' : ''}>{e.cents ? (e.cents > 0 ? '+' : '') + money(e.cents) : ''}</b></li>
    ))}</ul> : <p class="empty">Your purchases, deliveries and sales will be listed here.</p>}</div></>}
  </>;
}

const Bar = ({ share }: { share: number }) => <span class="meter" aria-hidden="true"><i style={{ width: `${Math.min(100, Math.floor(share * 100))}%` }} /></span>;
const reward = (goal: Goal) => goal.packs === 1 ? '1 booster pack' : `${goal.packs} booster packs`;

/** One milestone with how far along it is. */
export function GoalRow({ g, goal }: { g: Game; goal: Goal }) {
  const when = g.goals[goal.id], [now, target] = when === undefined ? goal.at(g) : [1, 1], show = (n: number) => goal.money ? money(n).replace(/\.\d\d$/, '') : n;
  return <li data-done={when === undefined ? undefined : ''}>
    <p><b>{goal.title}</b><span class="muted">{when !== undefined ? `Reached ${day(when)}` : target > 1 ? `${show(now)} of ${show(target)}` : 'Not yet'}{goal.packs > 0 && `, ${when === undefined ? 'gives' : 'gave'} ${reward(goal)}`}</span></p>
    <Bar share={now / target} />
  </li>;
}
/** The unreached milestones the player is closest to. */
export const nextGoals = (g: Game, count: number) => GOALS.filter(x => g.goals[x.id] === undefined)
  .map((goal, i) => { const [now, target] = goal.at(g); return { goal, share: now / target, i }; }).sort((a, b) => b.share - a.share || a.i - b.i).slice(0, count).map(x => x.goal);

function Goals({ g }: { g: Game }) {
  return <>
    <p class="muted">{Object.keys(g.goals).length} of {GOALS.length} reached. Packs you win go straight to your inventory.</p>
    <ul class="goals">{GOALS.map(goal => <GoalRow key={goal.id} g={g} goal={goal} />)}</ul>
  </>;
}

function Sets({ g, onFind }: { g: Game; onFind: (name: string) => void }) {
  const [set, setSet] = useKept<string>('progress.set', SETS[0].id, SETS.map(s => s.id)), [all, setAll] = useState(true), have = owned(g), p = setProgress(g, set, have);
  const extra = extrasIn(set), shown = [...(all ? cardsIn(set) : p.missing), ...extra.filter(c => all || !have.has(c.id))];
  return <>
    <div class="filters pair">
      <select id="set" aria-label="Set" value={set} onChange={e => setSet(e.currentTarget.value)}>{out(g).sets.map(s => { const x = setProgress(g, s.id, have); return <option key={s.id} value={s.id}>{s.name}, {x.have} of {x.all}</option>; })}</select>
      <button class="chip" aria-pressed={!all} onClick={() => setAll(!all)}>Only missing</button>
      <button class="chip" aria-pressed={g.keepOne} title="Commons and uncommons sold together leave one of each" onClick={() => { g.keepOne = !g.keepOne; act(null, g.keepOne ? 'Selling commons and uncommons together now keeps one of each.' : 'Selling commons and uncommons together now sells every copy.'); }}>Keep one of each</button>
    </div>
    <div class="setline"><Bar share={p.have / p.all} /><p class="muted">{p.missing.length ? `You have ${p.have} of ${p.all}. The missing ones cost about ${money(p.cost)} at market prices. Pick one to look for it on the market.` : `All ${p.all} cards. This set is complete.`}{extra.length > 0 && ` You have ${extra.filter(c => have.has(c.id)).length} of its ${extra.length} extra cards, which don’t count toward it.`}</p></div>
    <div class="scroll"><ul class="album">{shown.map(c => { const got = have.has(c.id); return <li key={c.id}>
      <button data-got={got ? '' : undefined} aria-label={`${c.name}, ${got ? 'you have it' : `missing, market price ${money(guidePrice(g, c.id))}`}`} title={c.name} disabled={got} onClick={() => onFind(c.name)}><span class={`frame ${got ? c.rarity : ''}`}><Art p={c} /></span><span>{got ? c.name : money(guidePrice(g, c.id))}</span></button>
    </li>; })}</ul></div>
  </>;
}
