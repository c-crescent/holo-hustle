// Loans, unpaid bills and bankruptcy. Nobody can go broke before they rent a shop or borrow money.
import { CONFIG as C } from './config';
import { level, note, type Game, type Refusal } from './game';
import { worth } from './grading';
import { shopWorth } from './shop';

export interface Loan {
  /** Still to be paid back, without interest and without what is late. */
  left: number;
  /** Paid back every week, on top of the interest. */
  weekly: number;
  due: number;
  /** Payments that were missed. */
  late: number;
}
const L = C.loans;

export const loanLimit = (g: Game) => L.limits[level(g)];
/** Bills that should have been paid already. */
export const overdue = (g: Game) => (g.shop?.owes ?? 0) + (g.loan?.late ?? 0);
export const debt = (g: Game) => overdue(g) + (g.loan?.left ?? 0);
export const nextPayment = (g: Game) => g.loan ? Math.min(g.loan.weekly, g.loan.left) + Math.round(g.loan.left * L.interest) : 0;
/** Hours until the player goes bankrupt, while bills are overdue. */
export const graceLeft = (g: Game) => g.lateSince === undefined ? null : Math.max(0, g.lateSince + L.graceDays * 24 - g.hour);

export function borrow(g: Game, cents: number): Refusal {
  if (g.loan) return 'Pay back the loan you have first.';
  if (!loanLimit(g)) return `The bank lends from reputation level ${L.limits.findIndex(x => x > 0) + 1}.`;
  if (overdue(g)) return 'Pay your overdue bills first.';
  if (!Number.isInteger(cents) || cents < L.smallest || cents > loanLimit(g)) return 'The bank won’t lend that much.';
  g.cash += cents;
  g.loan = { left: cents, weekly: Math.ceil(cents / L.weeks), due: g.hour + 168, late: 0 };
  note(g, 'bank', 'Borrowed from the bank', cents);
  return null;
}

/** Pays back early, which saves the interest. */
export function repay(g: Game, cents: number): Refusal {
  if (!g.loan) return 'You don’t have a loan.';
  const paid = Math.min(cents, g.loan.left + g.loan.late);
  if (!Number.isInteger(cents) || paid < 1) return 'Enter an amount to pay.';
  if (paid > g.cash) return 'You don’t have enough cash.';
  g.cash -= paid;
  const late = Math.min(paid, g.loan.late);
  g.loan.late -= late; g.loan.left -= paid - late;
  settled(g, paid);
  return null;
}
function settled(g: Game, paid: number): void {
  const over = g.loan && !g.loan.left && !g.loan.late;
  if (paid) note(g, 'bank', over ? 'Paid off your loan' : 'Paid the bank', -paid);
  if (over) delete g.loan;
  if (!overdue(g)) delete g.lateSince;
}

/** Pays overdue bills as far as the cash goes, the rent first so the shop can open. */
export function payOverdue(g: Game): Refusal {
  if (!overdue(g)) return 'You have no overdue bills.';
  if (!g.cash) return 'You don’t have any cash.';
  const rent = Math.min(g.cash, g.shop?.owes ?? 0);
  if (rent) { g.cash -= rent; g.shop!.owes -= rent; note(g, 'shop', g.shop!.owes ? 'Paid part of the rent' : 'Paid the rent', -rent); }
  const late = Math.min(g.cash, g.loan?.late ?? 0);
  if (late) { g.cash -= late; g.loan!.late -= late; }
  settled(g, late);
  return null;
}

/** One hour at the bank. */
export function runBank(g: Game): void {
  const loan = g.loan;
  if (loan && g.hour >= loan.due) {
    const pay = nextPayment(g), paid = Math.min(g.cash, pay);
    loan.due += 168;
    loan.left -= Math.min(loan.weekly, loan.left);
    loan.late += pay - paid;
    g.cash -= paid;
    if (paid < pay) { if (paid) note(g, 'bank', 'Paid part of what you owe the bank', -paid); note(g, 'late', 'You couldn’t pay the bank', 0); } else settled(g, paid);
  }
  if (overdue(g) && g.cash >= overdue(g)) payOverdue(g);   // like the rent itself, late bills are taken once there is enough
  if (!overdue(g)) delete g.lateSince;
  else {
    g.lateSince ??= g.hour;
    const left = graceLeft(g)!;
    if (left === 0) bankrupt(g);
    else if (left % 168 === 0 && left < L.graceDays * 24) note(g, 'late', `${left / 168 === 1 ? 'One week' : `${left / 168} weeks`} left to pay your bills before you go bankrupt`, 0);
  }
}

/** The shop goes first, then cash, then cards from the most valuable down, with the collection last, until everything is paid. The rest stays. */
function bankrupt(g: Game): void {
  let owed = debt(g) - Math.round(shopWorth(g) * L.seizedAt);
  delete g.shop; delete g.loan; delete g.lateSince;
  if (owed < 0) { g.cash -= owed; owed = 0; }
  const cash = Math.min(g.cash, owed);
  g.cash -= cash; owed -= cash;
  for (const x of g.items.filter(o => o.copy === undefined).sort((a, b) => Number(!!a.keep) - Number(!!b.keep) || worth(g, b) - worth(g, a))) {
    if (owed <= 0) break;
    owed -= Math.round(worth(g, x) * L.seizedAt);
    g.items = g.items.filter(o => o !== x);
  }
  g.bankruptAt = g.hour;
  note(g, 'bankrupt', 'You went bankrupt. The bank took your shop', 0);
}
