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
  const menu = component('main-menu/main-menu'); menu.querySelector('[data-action="exit"]')?.parentElement?.remove(); mount('MAIN_MENU', menu);
  mount('SESSION_SETUP', panel('Local Session Setup', `<p class="mmc-body mmc-muted">Development preview · session verification is not connected. Use a sample or anonymous name.</p><form id="mmc-session" novalidate><label class="mmc-field">Display name<input id="mmc-name" name="displayName" autocomplete="off" maxlength="32" placeholder="Anonymous Explorer" aria-describedby="mmc-validation" required></label><label class="mmc-field">Session code<input id="mmc-code" name="sessionCode" autocomplete="off" maxlength="16" placeholder="LOCAL" aria-describedby="mmc-validation" required></label><p id="mmc-validation" class="mmc-body" role="status" aria-live="polite"></p><div class="mmc-app-actions">${button('Back','back-menu')}<button class="mmc-btn mmc-btn--primary mmc-btn--sm" type="submit">Continue</button></div></form>`));
  const tutorial = component('tutorial/tutorial-card');
  tutorial.querySelector('.mmc-icon-btn--close')!.setAttribute('data-action','tutorial-dismiss');
  const texts = ['Use WASD or the arrow keys to explore this local city preview. Hold Shift to run.','Students will teach Munch to tell food from things we cannot eat. The training items are coming in a later milestone.','Munch learns from the examples you label as Food or Non-Food. Training examples help it notice patterns.','Later, Munch will use what it learned to make predictions. This preview lets you explore; predictions are not connected yet.'];
  tutorial.querySelectorAll('[data-tutorial-pane] p').forEach((p,i)=>p.textContent=texts[i]);
  tutorial.querySelector('.mmc-tutorial__media')!.innerHTML = '<div class="mmc-portrait mmc-portrait--lg" aria-label="Character portrait placeholder"><span class="mmc-portrait__label">Character portrait</span></div>';
  const foot = document.createElement('div'); foot.className='mmc-app-actions'; foot.innerHTML=button('Skip','tutorial-finish')+button('Finish','tutorial-finish',true); tutorial.append(foot);
  mount('TUTORIAL',tutorial);
  mount('PAUSED',component('pause-menu/pause-menu'),true);
  const settings = component('settings/settings-panel'); settings.removeAttribute('data-static');
  for (const key of ['music','textSpeed']) {
    const control=settings.querySelector<HTMLElement>(`[data-setting="${key}"]`)!;
    if (control instanceof HTMLInputElement) control.disabled=true; else control.querySelectorAll('button').forEach(b=>b.disabled=true);
    const hint=document.createElement('span'); hint.className='mmc-setting__hint'; hint.textContent=key==='music'?'Unavailable — no music system exists yet.':'Unavailable — dialogue currently displays complete text.'; control.closest('.mmc-setting')!.append(hint);
  }
  settings.querySelector('[data-setting="reduceMotion"]')!.closest('.mmc-setting')!.querySelector('.mmc-setting__hint')!.textContent='Reduces interface animations. City effects remain unchanged.';
  settings.querySelector('[data-setting="hints"]')!.closest('.mmc-setting')!.querySelector('.mmc-setting__hint')!.textContent='Show preview controls and gameplay hints.';
  settings.querySelector('#sp-pane-controls .mmc-keylist')!.innerHTML = [['Move','W A S D / Arrow keys'],['Run','Shift'],['Zoom in / out','Q / E'],['Day / night','N'],['Collision debug','G'],['Pause / back','Escape']].map(([label,keys])=>`<div class="mmc-keylist__row"><span class="mmc-setting__label">${label}</span><span class="mmc-keylist__keys"><kbd class="mmc-kbd">${keys}</kbd></span></div>`).join('');
  settings.querySelector('.mmc-settings__actions')!.insertAdjacentHTML('afterbegin',button('Cancel','close'));
  mount('SETTINGS',settings,true);
  const training = panel('Training UI Preview', '<p class="mmc-body mmc-muted">No training dataset is connected. These controls are ready for future gameplay data.</p>');
  const trainingBody=component('training/training-panel'); trainingBody.querySelector('.mmc-counter__value')!.textContent='No examples yet'; trainingBody.querySelector('.mmc-progress')!.setAttribute('data-value','0');
  trainingBody.querySelectorAll<HTMLButtonElement>('.mmc-classify').forEach(b=>b.disabled=true); trainingBody.querySelector('.mmc-prompt__text')!.textContent='Waiting for a training item.';
  training.append(trainingBody);
  const progress=component('training/training-progress'); progress.querySelector('.mmc-counter__value')!.textContent='No progress yet'; progress.querySelector('.mmc-pips')?.remove(); progress.querySelectorAll('.mmc-num').forEach(p=>p.textContent='—'); progress.querySelectorAll('.mmc-progress').forEach(p=>p.setAttribute('data-value','0')); training.append(progress);
  training.insertAdjacentHTML('beforeend',button('Back to exploration','explore')); mount('TRAINING',training);
  const complete=component('training/training-complete'); complete.querySelector('.mmc-stars')?.remove(); complete.querySelector('p')!.textContent='No training completion data yet.'; complete.querySelector('button')!.disabled=true; complete.insertAdjacentHTML('beforeend',button('Back to exploration','explore')); mount('TRAINING_COMPLETE',complete);
  const results=component('results/results-card'); results.querySelector('.mmc-achievement')?.remove(); results.querySelector('.mmc-progress')?.remove(); results.querySelector('.mmc-inventory')?.remove(); results.querySelector('.mmc-celebrate__text')!.textContent='No results yet'; results.querySelector('.mmc-celebrate__text')!.setAttribute('data-text','No results yet'); results.querySelector<HTMLElement>('.mmc-stars')!.hidden=true; results.querySelector<HTMLElement>('.mmc-ring')!.hidden=true; results.querySelectorAll('.mmc-tally__num').forEach(el=>el.textContent='—');
  results.querySelector('.mmc-results__actions')!.innerHTML=button('Main Menu','back-menu'); results.insertAdjacentHTML('beforeend','<p class="mmc-body mmc-muted">Results will appear when real gameplay supplies them.</p>'); mount('RESULTS',results);
  mount('ASSESSMENT',panel('Assessment · Coming Soon',`<p class="mmc-body mmc-muted">Educational assessment content will be added in a later milestone.</p>${button('Main Menu','back-menu')}`));
  mount('STUDENT_DASHBOARD',panel('Student Dashboard · Coming Soon',`<p class="mmc-body mmc-muted">Student progress is not connected yet. No account or student records are created in this preview.</p>${button('Main Menu','back-menu')}`));
  const dialogue=component('dialogue/dialogue-box'); dialogue.querySelector('.mmc-dialogue__choices')?.remove(); dialogue.querySelector('button')!.setAttribute('data-action','dialogue-continue'); mount('DIALOGUE',dialogue,true);
  const hud=document.createElement('div'); hud.className='mmc-hud'; hud.hidden=true; hud.dataset.screen='HUD';
  hud.innerHTML='<div class="mmc-hud__tl"></div><div class="mmc-hud__tr"></div><div class="mmc-hud__bl"></div><div class="mmc-hud__br"></div>';
  const objective=component('gameplay-hud/objective-card'); objective.querySelector('.mmc-chip')?.remove(); objective.querySelector('.mmc-objective__title')!.textContent='Explore the city'; objective.querySelector('.mmc-objective__text')!.textContent='Local preview · training and predictions are coming later.'; hud.querySelector('.mmc-hud__tl')!.append(objective);
  hud.querySelector('.mmc-hud__tr')!.innerHTML='<span id="mmc-timer" class="mmc-chip mmc-chip--timer" hidden></span><span id="mmc-score" class="mmc-chip mmc-chip--score" hidden></span>';
  const actions=component('gameplay-hud/hud-actions'); actions.style.gap='10px'; actions.querySelectorAll('.mmc-keyhint').forEach(el=>el.remove()); actions.querySelectorAll('button').forEach((el,i)=>el.dataset.action=['how-to-play','pause','settings'][i]); hud.querySelector('.mmc-hud__tr')!.append(actions);
  hud.querySelector('.mmc-hud__bl')!.innerHTML='<span class="mmc-keyhint">WASD / Arrows · Shift run · Q/E zoom · N day/night</span>';
  hud.querySelector('.mmc-hud__br')!.innerHTML=button('Training UI Preview','training-preview'); root.append(hud); layers.HUD=hud;
  const feedback=component('gameplay-hud/feedback-pill'); feedback.querySelectorAll('.mmc-feedback')[1].remove(); feedback.hidden=true; feedback.id='mmc-feedback'; hud.querySelector('.mmc-hud__bl')!.append(feedback);
  const notifications=document.createElement('div'); notifications.className='mmc-toast-stack'; notifications.setAttribute('aria-live','polite'); root.append(notifications);
  return layers;
}
