import { useState } from 'preact/hooks';
import { backupText, say, useBackup } from './store';

/** Lets players keep a copy of their game, or move it to another browser. */
export function Backup({ onRestored }: { onRestored: () => void }) {
  const [text, setText] = useState('');
  const load = (backup: string) => {
    if (!useBackup(backup)) return say('That isn’t a Holo Hustle backup. Your game is unchanged.');
    setText(''); onRestored(); say('Backup loaded.');
  };
  const download = () => {
    const url = URL.createObjectURL(new Blob([backupText()], { type: 'application/json' }));
    Object.assign(document.createElement('a'), { href: url, download: 'holo-hustle-save.json' }).click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const copy = async () => {
    try { await navigator.clipboard.writeText(backupText()); say('Backup copied.'); }
    catch { say('Your browser blocked copying. Download the file instead.'); }
  };
  return (
    <details>
      <summary>Back up or move your game</summary>
      <div class="backup">
        <span>Your game is saved in this browser only. Clearing browser data deletes it.</span>
        <p><button class="secondary" onClick={download}>Download backup</button><button class="secondary" onClick={copy}>Copy backup</button></p>
        <label for="backup-file">Load a backup file. This replaces your current game.</label>
        <input id="backup-file" type="file" accept=".json,application/json" onChange={async e => {
          const file = e.currentTarget.files?.[0]; e.currentTarget.value = '';
          if (file) load(await file.text());
        }} />
        <label for="backup-text">Or paste a copied one</label>
        <textarea id="backup-text" value={text} onInput={e => setText(e.currentTarget.value)} />
        <p><button class="secondary" disabled={!text.trim()} onClick={() => load(text)}>Load pasted backup</button></p>
      </div>
    </details>
  );
}
