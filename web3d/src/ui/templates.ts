import { devFlag } from '../core/devFlags';
const files = import.meta.glob('./components/**/*.html', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
export function component(path: string): HTMLElement {
  const template = document.createElement('template'); template.innerHTML = files[`./components/${path}.html`];
  return template.content.firstElementChild as HTMLElement;
}
export function button(label: string, action: string, primary = false): string {
  return `<button type="button" class="mmc-btn mmc-btn--${primary ? 'primary' : 'secondary'} mmc-btn--sm" data-action="${action}">${label}</button>`;
}
export function panel(title: string, body: string): HTMLElement {
  const el = document.createElement('section'); el.className = 'mmc-panel mmc-app-panel';
  el.innerHTML = `<h2 class="mmc-panel__title">${title}</h2>${body}`; return el;
}
export function createTemplates(root: HTMLElement): Record<string, HTMLElement> {
  const layers: Record<string, HTMLElement> = {};
  const mount = (name: string, child: HTMLElement, overlay = false) => {
    const layer = document.createElement('div'); layer.className = `mmc-scrim mmc-app-screen${overlay ? ' mmc-app-overlay' : ''}`;
    layer.dataset.screen = name; layer.hidden = true; layer.tabIndex = -1;
    layer.setAttribute('role', 'dialog'); layer.setAttribute('aria-modal', 'true'); layer.setAttribute('aria-label', name.split('_').join(' '));
    layer.append(child); root.append(layer); layers[name] = layer; return child;
  };
  const menu = component('main-menu/main-menu');
  menu.querySelector('[data-action="exit"]')?.parentElement?.remove();
  menu.querySelector('[data-action="dashboard"]')?.remove();
  const leaderboard=menu.querySelector('[data-action="how-to-play"]')!;
  leaderboard.setAttribute('data-action','leaderboard');leaderboard.querySelector('span')!.textContent='Leaderboard';leaderboard.querySelector('i')!.setAttribute('data-mmc-icon','trophy');
  const play=menu.querySelector<HTMLButtonElement>('[data-action="play"]')!;
  play.removeAttribute('data-action');play.type='submit';play.id='mmc-play';
  const form=document.createElement('form');form.id='mmc-session';form.noValidate=true;
  form.innerHTML='<div class="mmc-name-row" id="mmc-name-fields"><label class="mmc-field">First Name<input id="mmc-first-name" name="given-name" autocomplete="off" autocapitalize="words" spellcheck="false" maxlength="30" placeholder="First name" required aria-describedby="mmc-validation mmc-local-note"></label><label class="mmc-field">Last Name<input id="mmc-last-name" name="family-name" autocomplete="off" autocapitalize="words" spellcheck="false" maxlength="30" placeholder="Last name" required aria-describedby="mmc-validation mmc-local-note"></label></div><p id="mmc-validation" class="mmc-body" role="status" aria-live="polite"></p>';
  play.before(form);form.append(play);
  form.insertAdjacentHTML('beforeend',`<details id="mmc-resume" hidden><summary class="mmc-body">Recover an interrupted adventure</summary><p class="mmc-menu-welcome mmc-body" id="mmc-resume-message" role="status"></p><div id="mmc-continue-wrap"><button type="button" class="mmc-btn mmc-btn--primary mmc-btn--lg mmc-btn--block" data-action="continue-adventure"><i data-mmc-icon="play"></i><span>Recover Selected Adventure</span></button></div><button type="button" class="mmc-btn mmc-btn--secondary mmc-btn--lg mmc-btn--block" data-action="new-adventure"><span aria-hidden="true">＋</span><span>New Adventure</span></button></details>`);
  menu.querySelector('.mmc-menu')!.insertAdjacentHTML('beforeend','<p id="mmc-local-note" class="mmc-body mmc-muted mmc-local-note">Enter your first and last name. Your adventure is saved on this browser only.</p>');
  menu.querySelectorAll('.mmc-btn').forEach(button=>button.classList.add('mmc-btn--lg'));
  mount('MAIN_MENU',menu);
  mount('LEADERBOARD',panel('This Device’s Leaderboard',`<p class="mmc-body mmc-muted">Results from this device only. Players appear under the name they entered; nothing here is shared online.</p><div class="mmc-lb-host"></div>${button('Back','back-menu')}`));
  const tutorial = component('tutorial/tutorial-card');
  tutorial.removeAttribute('data-mmc');
  tutorial.querySelector('.mmc-icon-btn--close')!.remove();
  // Four short steps, each with a visual demonstration (TutorialAnimation fills .mmc-tutorial__media per step)
  const titles = ['Explore the City','Find Items','Teach Munch','Watch Munch Decide'];
  const texts = ['Move Munch with W A S D or the arrow keys. Hold Shift to run.','Follow the glowing arrows to an item. Press Space when you’re close.','Look at the clues, then choose Food or Not Food. Some things only look like food!','Munch compares a new item with the 3 closest examples you taught. They vote, and Munch decides! Finish to enter the Training Lab.'];
  tutorial.querySelectorAll('[data-tutorial-pane] p').forEach((p,i)=>p.textContent=texts[i]);
  tutorial.querySelectorAll('[data-tutorial-pane] h3').forEach((h,i)=>h.textContent=titles[i]);
  tutorial.querySelectorAll('.mmc-step').forEach((s,i)=>{ const n=s.querySelector('.mmc-step__num'); s.replaceChildren(...(n?[n]:[]), titles[i]); });
  tutorial.querySelector('.mmc-tutorial__media')!.replaceChildren();
  mount('TUTORIAL',tutorial);
  mount('PAUSED',component('pause-menu/pause-menu'),true);
  const settings = component('settings/settings-panel'); settings.removeAttribute('data-static');
  for (const key of ['textSpeed']) {
    const control=settings.querySelector<HTMLElement>(`[data-setting="${key}"]`)!;
    if (control instanceof HTMLInputElement) control.disabled=true; else control.querySelectorAll('button').forEach(b=>b.disabled=true);
    const hint=document.createElement('span'); hint.className='mmc-setting__hint'; hint.textContent='Unavailable — dialogue currently displays complete text.'; control.closest('.mmc-setting')!.append(hint);
  }
  settings.querySelector('#sp-pane-audio')!.insertAdjacentHTML('beforeend', `<div class="mmc-setting mmc-setting--stack"><div><span class="mmc-setting__label">Ambience</span><span class="mmc-setting__hint">Wind, nearby water and leaves.</span></div><div class="mmc-slider"><input class="mmc-range" type="range" min="0" max="100" step="5" value="20" data-setting="ambience" aria-label="Ambience volume"><output class="mmc-slider__value">20%</output></div></div>`);
  settings.querySelector('[data-setting="reduceMotion"]')!.closest('.mmc-setting')!.querySelector('.mmc-setting__hint')!.textContent='Reduces interface animations. City effects remain unchanged.';
  settings.querySelector('#sp-pane-gameplay')!.insertAdjacentHTML('beforeend', `<div class="mmc-setting mmc-setting--stack"><span class="mmc-setting__label">Minimap Size</span><span class="mmc-setting__hint">Change the map's display size. Nearby map coverage stays the same.</span><div class="mmc-seg" data-setting="minimapSize" role="radiogroup" aria-label="Minimap Size">${['small','default','large'].map(size=>`<button type="button" class="mmc-seg__opt" role="radio" data-value="${size}" aria-checked="${size==='default'}">${size[0].toUpperCase()+size.slice(1)}</button>`).join('')}</div></div>`);
  settings.querySelector('[data-setting="hints"]')!.closest('.mmc-setting')!.querySelector('.mmc-setting__hint')!.textContent='Show preview controls and gameplay hints.';
  settings.querySelector('#sp-pane-controls .mmc-keylist')!.innerHTML = [['Move','W A S D / Arrow keys'],['Run','Shift'],['Zoom in / out','Q / E'],['City map','M'],['Inspect nearby item','Space'],['Label training item: Food / Not Food','1 / 2'],['Next item','Space'],['Replay Munch’s thinking','R'],['Day / night','N'],['Collision debug','G'],['Pause / back','Escape']].map(([label,keys])=>`<div class="mmc-keylist__row"><span class="mmc-setting__label">${label}</span><span class="mmc-keylist__keys"><kbd class="mmc-kbd">${keys}</kbd></span></div>`).join('');
  settings.querySelector('.mmc-settings__actions')!.insertAdjacentHTML('afterbegin',button('Cancel','close'));
  mount('SETTINGS',settings,true);
  const training = panel('Training Lab', '<p class="mmc-body mmc-muted mmc-training-intro">Teach Munch! Look at each item, read its clues, then choose Food or Not Food. Munch learns from your choices.</p>');
  const trainingBody=component('training/training-panel'); trainingBody.querySelector('.mmc-counter__value')!.textContent='No examples yet'; trainingBody.querySelector('.mmc-progress')!.setAttribute('data-value','0');
  trainingBody.querySelectorAll<HTMLButtonElement>('.mmc-classify').forEach(b=>b.disabled=true); trainingBody.querySelector('.mmc-prompt__text')!.textContent='Waiting for a training item.';
  trainingBody.querySelector('.mmc-hint')!.textContent='Drag the item to turn it around. There are no trick questions — Munch learns from what you choose.';
  // 3D item stage: the real model renders into this figure (src/items/ItemPreview.ts); the <img> stays as the no-WebGL fallback.
  const figure=trainingBody.querySelector<HTMLElement>('.mmc-item')!; figure.classList.add('mmc-item--stage');
  figure.insertAdjacentHTML('beforeend','<div class="mmc-item-stage" data-item-stage></div><div class="mmc-item-loading" hidden><span class="mmc-item-loading__dot"></span>Loading item…</div>');
  figure.insertAdjacentHTML('afterend','<div class="mmc-item-card__caption mmc-item-name" aria-live="polite"></div>');
  trainingBody.querySelector('.mmc-classify--nonfood')!.childNodes.forEach(n=>{if(n.nodeType===Node.TEXT_NODE&&n.textContent?.trim()==='Non-Food')n.textContent='Not Food';});
  trainingBody.querySelector('.mmc-training')!.insertAdjacentHTML('afterend','<section class="mmc-item-features" aria-label="Item clues"><h3 class="mmc-item-features__title">Clues</h3><ul class="mmc-item-features__list"></ul></section>');
  training.append(trainingBody);
  const progress=component('training/training-progress'); progress.querySelector('.mmc-counter__value')!.textContent='No progress yet'; progress.querySelector('.mmc-pips')?.remove(); progress.querySelectorAll('.mmc-num').forEach(p=>p.textContent='—'); progress.querySelectorAll('.mmc-progress').forEach(p=>p.setAttribute('data-value','0')); training.append(progress);
  // Developer-only shortcut: needs a dev build AND ?devSkip in the URL (see documentation/GAME_FLOW.md).
  if(import.meta.env.DEV&&devFlag('devSkip'))training.insertAdjacentHTML('beforeend',button('DEV: SKIP TO CITY','dev-skip-city'));
  training.insertAdjacentHTML('beforeend',button('Settings','settings')+button('Main Menu','back-menu')); mount('TRAINING',training);
  const complete=component('training/training-complete'); complete.querySelector('.mmc-stars')?.remove(); complete.querySelector('p')!.textContent='No training completion data yet.'; complete.querySelector('button')!.disabled=true; complete.querySelector('button')!.setAttribute('data-action','begin-main-game'); mount('TRAINING_COMPLETE',complete);
  const results=component('results/results-card'); results.querySelector('.mmc-achievement')?.remove(); results.querySelector('.mmc-progress')?.remove(); results.querySelector('.mmc-inventory')?.remove(); results.querySelector('.mmc-celebrate__text')!.textContent='No results yet'; results.querySelector('.mmc-celebrate__text')!.setAttribute('data-text','No results yet'); results.querySelector<HTMLElement>('.mmc-stars')!.hidden=true; results.querySelector<HTMLElement>('.mmc-ring')!.hidden=true; results.querySelectorAll('.mmc-tally__num').forEach(el=>el.textContent='—');
  results.querySelector('.mmc-results__actions')!.innerHTML=button('Play Again','play-again')+button('Main Menu','back-menu'); results.insertAdjacentHTML('beforeend','<p class="mmc-body mmc-muted">Results will appear when real gameplay supplies them.</p>'); mount('RESULTS',results);
  mount('ASSESSMENT',panel('Assessment · Coming Soon',`<p class="mmc-body mmc-muted">Educational assessment content will be added in a later milestone.</p>${button('Main Menu','back-menu')}`));
  mount('STUDENT_DASHBOARD',panel('Student Dashboard · Coming Soon',`<p class="mmc-body mmc-muted">Student progress is not connected yet. No account or student records are created in this preview.</p>${button('Main Menu','back-menu')}`));
  const dialogue=component('dialogue/dialogue-box'); dialogue.querySelector('.mmc-dialogue__choices')?.remove(); dialogue.querySelector('button')!.setAttribute('data-action','dialogue-continue'); mount('DIALOGUE',dialogue,true);
  const hud=document.createElement('div'); hud.className='mmc-hud'; hud.hidden=true; hud.dataset.screen='HUD';
  hud.innerHTML='<div class="mmc-hud__tl"></div><div class="mmc-hud__tr"></div><div class="mmc-hud__bl"></div><div class="mmc-hud__br"></div>';
  const objective=component('gameplay-hud/objective-card'); objective.querySelector('.mmc-chip')?.remove(); objective.querySelector('.mmc-objective__title')!.textContent='Explore the city'; objective.querySelector('.mmc-objective__text')!.textContent='Teach Munch, then discover how your examples guide its decisions.'; hud.querySelector('.mmc-hud__tl')!.append(objective);
  // timer, score, tally and Help/Pause/Settings now come from the Warm Arcade GameHUD (src/ui/ArcadeScreens.ts)
  // Help / Pause / Settings: the Warm Arcade GameHUD controls (bottom-right) replace the old top-right hud-actions.
  // the bottom key help is the interactive KeyboardGuide (src/ui/KeyboardGuide.ts), mounted by Application
  // Main-game item encounter prompt (driven by src/items/ItemEncounterSystem.ts through Application.setEncounterPrompt).
  hud.insertAdjacentHTML('beforeend','<div class="mmc-encounter" hidden role="group" aria-label="Nearby item"><div class="mmc-encounter__name"></div><div class="mmc-encounter__text" aria-live="polite"></div><div class="mmc-encounter__actions"></div></div>');
   root.append(hud); layers.HUD=hud;
  const feedback=component('gameplay-hud/feedback-pill'); feedback.querySelectorAll('.mmc-feedback')[1].remove(); feedback.hidden=true; feedback.id='mmc-feedback'; hud.querySelector('.mmc-hud__bl')!.append(feedback);
  const notifications=document.createElement('div'); notifications.className='mmc-toast-stack'; notifications.setAttribute('aria-live','polite'); root.append(notifications);
  return layers;
}
