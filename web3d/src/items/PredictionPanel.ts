import type { ItemCatalog } from './ItemCatalog';
import type { ItemRecord } from './types';
import { FEATURE_KEYS } from './types';
import type { KNNPrediction } from './KNN';
import type { PredictionRecord } from './PredictionResults';
import { predictionResults } from './PredictionResults';
const label = (value: string) => value === 'food' ? 'Food' : 'Not Food';
function text(tag: string, value: string, className = ''): HTMLElement { const el = document.createElement(tag); el.textContent = value; el.className = className; return el; }
export function renderPrediction(host: HTMLElement, catalog: ItemCatalog, item: ItemRecord, prediction: KNNPrediction, outcome?: PredictionRecord): void {
  host.replaceChildren(); host.hidden = false;
  host.append(text('span', prediction.neighbors.some(n => n.itemId === item.id) ? 'An example you taught Munch before' : 'New item — not used in training', 'mmc-eyebrow'));
  host.append(text('h3', `${item.displayName}: Munch predicts ${label(prediction.predictedLabel)}!`));
  const details = document.createElement('details'); details.open = false;
  details.append(text('summary', 'Compare the item’s clues and size'));
  host.append(text('p', prediction.explanation));
  const clues = document.createElement('dl'); clues.className = 'mmc-knn-clues';
  for (const key of FEATURE_KEYS) { clues.append(text('dt', key), text('dd', item.features[key])); }
  clues.append(text('dt', 'Size (width × height × depth)'), text('dd', `${Object.values(item.dimensionsM).map(x => (x * 100).toFixed(1)).join(' × ')} cm`));
  details.append(clues);
  host.append(text('h4', `${prediction.effectiveK} nearest training examples`));
  const list = document.createElement('ol');
  for (const n of prediction.neighbors) list.append(text('li', `${catalog.get(n.itemId)?.displayName ?? n.itemId} — you labeled ${label(n.studentLabel)} · distance ${n.distance.toFixed(3)}`));
  host.append(list, text('p', `Votes: Food ${prediction.votes.food} · Not Food ${prediction.votes['non-food']}. Smaller distances mean more similar clues. Size is normalized using your training examples.`));
  host.append(details);
  const status = text('p', outcome ? `${outcome.correct ? 'Munch was right!' : 'Munch got this one wrong.'} This item is ${label(outcome.groundTruthLabel === 'food' ? 'food' : 'non-food')}. ${outcome.animationCompleted ? '' : 'The reaction was interrupted.'}` : `Munch will ${prediction.predictedLabel === 'food' ? 'eat' : 'leave'} this item. Let’s see if Munch was right!`, 'mmc-knn-outcome');
  status.setAttribute('role', 'status'); host.append(status);
}
export function renderLearningResults(host: HTMLElement, catalog: ItemCatalog, records: readonly PredictionRecord[], trainingCount: number): void {
  const r = predictionResults(records, trainingCount); host.replaceChildren();
  host.append(text('h3', 'What Munch learned'), text('p', `You provided ${r.trainingExamples} training examples. Munch encountered and predicted ${r.total} items: ${r.correct} correct, ${r.incorrect} incorrect. Accuracy: ${r.accuracy.toFixed(1)}%.`));
  host.append(text('p', 'K-Nearest Neighbors remembers the labels you teach. For each new item, Munch compares its clues and size with your examples, finds the closest three (or fewer if needed), and lets their labels vote. Different labels can change Munch’s decisions. The answers from this game never retrain Munch.'));
  host.append(text('h4', 'Items Munch confused'));
  if (!r.confused.length) host.append(text('p', r.total ? 'No mistaken predictions this round.' : 'No predictions yet — accuracy is shown as 0%.'));
  else { const list = document.createElement('ul'); for (const p of r.confused) list.append(text('li', `${catalog.get(p.itemId)?.displayName ?? p.itemId}: predicted ${label(p.predictedLabel)}, actually ${label(p.groundTruthLabel === 'food' ? 'food' : 'non-food')}.`)); host.append(list); }
}
