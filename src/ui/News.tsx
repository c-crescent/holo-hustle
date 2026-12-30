import { useEffect } from 'preact/hooks';
import { BY_ID, type Product } from '../engine/catalog';
import type { Game } from '../engine/game';
import { current, headline, isAbout, stage, topicName, type Story, type Topic } from '../engine/news';
import { ago, inDays } from './format';
import { Icon } from './Icon';
import { Heading } from './Tile';
import { keep, kept } from './view';

const SEEN = 'news.seen';
const latest = (g: Game) => String(g.news?.[0]?.id ?? '');

/** Opens the news. It lights up while there is a story the player hasn't seen. */
export function NewsButton({ g, on, onClick }: { g: Game; on: boolean; onClick: () => void }) {
  const lit = !on && latest(g) !== '' && kept(SEEN) !== latest(g);
  return <button class="fresh" aria-pressed={on} data-lit={lit ? '' : undefined} aria-label={lit ? 'News, something new' : 'News'} onClick={onClick}><Icon name="news" /> News</button>;
}

export const cardsOf = (t: Topic) => t.about === 'all' ? 'All cards' : `${topicName(t)} cards`;
/** What a story means for prices now. */
function meaning(g: Game, s: Story): string {
  const what = s.about === 'all' ? 'All prices' : `Prices of ${topicName(s)} cards${s.about === 'set' ? ' and packs' : ''}`, lot = s.about === 'pokemon' ? 'a lot' : 'a little', way = s.up ? 'rise' : 'fall';
  switch (stage(g, s)) {
    case 'rumour': return `Nobody knows yet if it’s true. If it is, ${what[0].toLowerCase()}${what.slice(1)} will ${way} ${lot}.`;
    case 'false': return 'It turned out not to be true. Prices go back to normal within days.';
    case 'moving': return `${what} will ${way} ${lot} over the next few days.`;
    case 'steady': return `${what} are ${lot === 'a lot' ? 'much' : 'a little'} ${s.up ? 'higher' : 'lower'} than usual for now.`;
    case 'fading': return `${what} are going back to normal.`;
    case 'over': return 'Over. Prices are back to normal.';
  }
}

export function News({ g, onShow }: { g: Game; onShow: (t: Topic) => void }) {
  const now = new Set(current(g)), top = latest(g), all = g.news ?? [];
  useEffect(() => keep(SEEN, top), [top]);
  return <div class="scroll"><div class="news">
    <Heading title="News" />
    <p class="muted">Stories change what people want, and prices follow for about two weeks. About one rumour in three isn’t true.</p>
    <ul>
      {g.cup && <Row title={`${g.cup.name} is coming`} when={`In ${inDays((g.cup.day - Math.floor(g.hour / 24)) * 24)}`} text={`People want ${g.cup.type} cards for their decks. Prices climb until then and come down again after it.`}
        own={owns(g, p => p.type === g.cup!.type)} go={() => onShow({ about: 'type', key: g.cup!.type })} what={`${g.cup.type} cards`} />}
      {all.map(s => <Row key={s.id} title={headline(s)} when={ago(g.hour - s.day * 24 - 7)} text={meaning(g, s)} rumour={s.rumour && stage(g, s) === 'rumour'} old={!now.has(s)}
        own={owns(g, p => isAbout(s, p))} go={() => onShow(s)} what={cardsOf(s)} />)}
    </ul>
    {!all.length && !g.cup && <p class="empty">Nothing in the news yet.</p>}
  </div></div>;
}
const owns = (g: Game, is: (p: Product) => boolean) => g.items.filter(x => is(BY_ID.get(x.product)!)).length + g.listings.filter(l => l.item && is(BY_ID.get(l.product)!)).length;

function Row({ title, when, text, rumour, old, own, what, go }: { title: string; when: string; text: string; rumour?: boolean; old?: boolean; own: number; what: string; go: () => void }) {
  return <li data-old={old ? '' : undefined}>
    <div><h3>{title}</h3><p>{rumour && <b class="tag">Rumour</b>}{text}</p><p class="muted">{when}{!old && `. You have ${own || 'none'} of them`}.</p></div>
    {!old && <button class="chip" aria-label={`Show ${what} in the listings`} onClick={go}>See the cards</button>}
  </li>;
}

/** The newest story that still moves prices, for the side panel. */
export function NewsToday({ g, onGo }: { g: Game; onGo: () => void }) {
  const s = current(g)[0];
  return <section><h3>In the news</h3>{s ? <ul class="todo"><li><span>{headline(s)}<small>{stage(g, s) === 'rumour' ? 'Rumour. ' : ''}{ago(g.hour - s.day * 24 - 7)}</small></span><button class="chip" onClick={onGo}>Read<span class="hide"> the news</span></button></li></ul>
    : <p class="muted">Nothing that moves prices.</p>}</section>;
}

/** One line for a card that is in the news. */
export function InNews({ g, p }: { g: Game; p: Product }) {
  const all = current(g).filter(s => stage(g, s) !== 'false' && isAbout(s, p));
  return all.length ? <p class="in-news"><Icon name="news" /><span>{all.map(s => `${headline(s)}${stage(g, s) === 'rumour' ? ' (rumour)' : ''}`).join('. ')}</span></p> : null;
}
