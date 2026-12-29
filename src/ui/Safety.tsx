import { Component, type ComponentChildren } from 'preact';
import { backupText, restart } from './store';

/** Shown instead of a blank page if the game ever crashes while drawing. */
export class Safety extends Component<{ children: ComponentChildren }, { broken: boolean }> {
  state = { broken: false };
  componentDidCatch(error: unknown) { console.error(error); this.setState({ broken: true }); }
  render() {
    if (!this.state.broken) return this.props.children;
    return <div class="veil"><div class="win" role="alert">
      <h2>Something broke</h2>
      <p>Reloading usually fixes it, and your game is saved. If it keeps happening, keep a copy of the text below and start again.</p>
      <textarea readOnly rows={4} value={backupText()} aria-label="Your saved game" />
      <button class="primary" onClick={() => location.reload()}>Reload</button>
      <button class="secondary" onClick={() => { restart(); this.setState({ broken: false }); }}>Start a new game</button>
    </div></div>;
  }
}
