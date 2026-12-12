/* global document */
import { startOwnerForest } from '/js/owner-forest-runtime.js';
import { createForestStructureScene } from '/js/forest-structure-scene.js';

const route = '/__study/structure';
const response = await fetch(route);
if (!response.ok) throw new Error('The structure study could not load its save.');
let record = await response.json();

document.querySelector('main.owner-forest').classList.add('structure-study-page');
document.querySelector('#owner-forest-title').textContent = 'Unsettled forest';
document.querySelector('.owner-forest__lede').textContent = 'Explore the grove and build wherever you find a place worth staying.';
startOwnerForest({ createExtension: api => createForestStructureScene(api, {
  read: () => record,
  async submit(command) {
    const response = await fetch(route, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(command)
    });
    if (response.status >= 500) throw new Error('Save unavailable.');
    const result = await response.json();
    if (Array.isArray(result.pieces)) record = result;
    return { saved: response.ok, message: result.problem };
  }
}) });
