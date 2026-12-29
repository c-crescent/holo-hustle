import { useId, useState } from 'preact/hooks';
import { borrow, debt, loanLimit, nextPayment, repay } from '../engine/bank';
import { BY_ID } from '../engine/catalog';
import { CONFIG } from '../engine/config';
import type { Game } from '../engine/game';
import { GOALS } from '../engine/goals';
import { Backup } from './Backup';
import { day, fullDay, inDays, money, parseMoney } from './format';
import { act } from './store';

const L = CONFIG.loans;

/** Borrowing, or paying back what was borrowed. */
export function Bank({ g }: { g: Game }) {
  const most = loanLimit(g), [text, setText] = useState(() => (most / 100).toFixed(0)), id = useId(), cents = parseMoney(text), can = cents !== null && cents >= L.smallest && cents <= most;
  if (g.loan) return <section><h3>Loan</h3>
    <p>You owe the bank {money(g.loan.left + g.loan.late)}. The next payment of {money(nextPayment(g))} is in {inDays(g.loan.due - g.hour)}.</p>
    <p class="buttons">{[5_000, 10_000].filter(x => x < g.loan!.left + g.loan!.late).map(x => <button key={x} class="secondary" disabled={g.cash < x} onClick={() => act(repay(g, x), 'Paid.')}>Pay {money(x)} early</button>)}
      <button class="secondary" disabled={g.cash < g.loan.left + g.loan.late} onClick={() => act(repay(g, g.loan!.left + g.loan!.late), 'Your loan is paid off.')}>Pay it all</button></p></section>;
  return <section><h3>Loan</h3>
    <p>The bank lends you up to {money(most)}. You pay it back over {L.weeks} weeks, with {L.interest * 100}% interest a week on what’s left.</p>
    <form class="borrow" onSubmit={e => { e.preventDefault(); if (cents !== null) act(borrow(g, cents), 'The money is in.'); }}>
      <label class="hide" for={id}>Amount to borrow</label>
      <input id={id} inputMode="decimal" autocomplete="off" value={text} onInput={e => setText(e.currentTarget.value)} />
      <button class="secondary" disabled={!can}>Borrow</button>
      <span class="muted">{can ? `First payment ${money(Math.ceil(cents / L.weeks) + Math.round(cents * L.interest))}, in 7 days` : `Between ${money(L.smallest)} and ${money(most)}`}</span>
    </form></section>;
}

/** What the whole run came to. */
function Summary({ g }: { g: Game }) {
  const best = g.best && BY_ID.get(g.best.product);
  return <table class="sums"><tbody>
    <tr><th scope="row">Playing since {day(0)}, 1999</th><td>{inDays(g.hour)}</td></tr>
    <tr><th scope="row">Sold in all</th><td>{money(g.sold)}</td></tr>
    <tr><th scope="row">Packs opened</th><td>{g.packsOpened}</td></tr>
    <tr><th scope="row">Holos pulled</th><td>{g.holosPulled}</td></tr>
    {best && <tr><th scope="row">Best pull</th><td>{best.name}, {money(g.best!.cents)}</td></tr>}
    <tr><th scope="row">Milestones</th><td>{Object.keys(g.goals).length} of {GOALS.length}</td></tr>
  </tbody></table>;
}

export function Fortune({ g, onClose }: { g: Game; onClose: () => void }) {
  return <div class="veil"><div class="win" role="dialog" aria-modal="true" aria-label="Last milestone reached">
    <h2>You made a fortune</h2><p>{money(CONFIG.fortune)} in all, on {fullDay(g.hour)}. This was the last big milestone, and the game goes on for as long as you like.</p>
    <Summary g={g} /><button class="primary" autofocus onClick={onClose}>Keep playing</button></div></div>;
}
/** The end of the crooked way. Nothing goes on after this. */
export function ThrownOut({ g, onNew }: { g: Game; onNew: () => void }) {
  return <div class="veil"><div class="win" role="dialog" aria-modal="true" aria-label="Game over">
    <h2>You were thrown out</h2><p>Too many buyers caught you selling fakes. The marketplace doesn’t want you back, and nobody trades with you any more. This is where the game ends.</p>
    <Summary g={g} /><p class="buttons"><button class="primary" autofocus onClick={onNew}>Start a new game</button></p><Backup onRestored={() => {}} /></div></div>;
}

export function Bankrupt({ g, onClose, onNew }: { g: Game; onClose: () => void; onNew: () => void }) {
  return <div class="veil"><div class="win" role="dialog" aria-modal="true" aria-label="Bankrupt">
    <h2>You went bankrupt</h2><p>Your bills went unpaid for {L.graceDays} days, so the bank took the shop and what it needed to cover them. {debt(g) ? '' : 'You owe nothing now.'} You keep your reputation and the cards that are left.</p>
    <Summary g={g} /><p class="buttons"><button class="primary" autofocus onClick={onClose}>Carry on with what’s left</button><button class="secondary" onClick={onNew}>Start a new game</button></p></div></div>;
}
