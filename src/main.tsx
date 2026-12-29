import { render } from 'preact';
import { App } from './ui/App';
import { Safety } from './ui/Safety';
import './ui/keys';
import './ui/style.css';

render(<Safety><App /></Safety>, document.getElementById('app')!);
