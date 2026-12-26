/** Volume sliders, for the pause card and the title screen. */
import { setVolumes, volumes } from '../audio/settings.ts';
import { el } from './dom.ts';

export function soundCard(close: () => void): HTMLElement {
  const table = el('table');
  for (const [key, label] of [['all', 'Everything'], ['world', 'The land'], ['news', 'Alarms and news'], ['music', 'Music']] as const) {
    const slider = el('input'), shown = el('span', '', `${Math.round(volumes[key] * 100)}%`);
    Object.assign(slider, { type: 'range', min: '0', max: '100', value: String(Math.round(volumes[key] * 100)) });
    slider.setAttribute('aria-label', label);
    slider.addEventListener('input', () => { setVolumes({ [key]: Number(slider.value) / 100 }); shown.textContent = `${slider.value}%`; });
    table.append(el('tr', '', el('td', '', label), el('td', '', slider), el('td', '', shown)));
  }
  const behind = el('input');
  behind.type = 'checkbox'; behind.checked = volumes.behind;
  behind.addEventListener('change', () => setVolumes({ behind: behind.checked }));
  const done = el('button', '', 'Close');
  done.addEventListener('click', close);
  return el('div', 'full how sound', el('div', 'card', el('h2', '', 'Sound'), table, el('label', '', behind, ' Keep playing when another window is in front'), el('div', 'row', done)));
}
