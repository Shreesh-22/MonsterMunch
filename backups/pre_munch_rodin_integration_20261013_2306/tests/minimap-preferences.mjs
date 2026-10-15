import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import ts from 'typescript';
const ui=await readFile(new URL('../src/ui/mmc-ui.ts',import.meta.url),'utf8');
const defaultLiteral=ui.match(/export const DEFAULT_SETTINGS: SettingsState = (\{[\s\S]*?\n\});/)[1];
const source=(await readFile(new URL('../src/ui/preferences.ts',import.meta.url),'utf8'))
 .replace(/import .* from '.\/mmc-ui';/,`const DEFAULT_SETTINGS = ${defaultLiteral};`)
 .replace(/import .* from '..\/core\/Quality';/,"const loadSavedQuality=()=> 'medium';");
const js=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2020,module:ts.ModuleKind.ES2020}}).outputText;
const storage=new Map();globalThis.localStorage={getItem:key=>storage.get(key)??null,setItem:(key,value)=>storage.set(key,value)};
Object.defineProperty(globalThis,'navigator',{value:{deviceMemory:8},configurable:true});globalThis.matchMedia=()=>({matches:false});
const {defaults,loadPreferences,savePreferences}=await import('data:text/javascript;base64,'+Buffer.from(js).toString('base64'));
assert.equal(defaults().minimapSize,'default');assert.equal(loadPreferences().minimapSize,'default');
for(const [old,expected]of [['small','small'],['medium','default'],['large','default'],['default','default']]){
 storage.set('mmc.preferences',JSON.stringify({minimapSize:old,music:37,hints:false,quality:'low',customUnrelated:'preserve'}));
 const loaded=loadPreferences(),stored=JSON.parse(storage.get('mmc.preferences'));
 assert.equal(loaded.minimapSize,expected);assert.equal(loaded.music,37);assert.equal(loaded.hints,false);assert.equal(loaded.quality,'low');
 assert.equal(stored.minimapSize,expected);assert.equal(stored.minimapSizeVersion,2);assert.equal(stored.customUnrelated,'preserve');
 assert.equal(loadPreferences().minimapSize,expected);
}
for(const size of ['small','default','large']){
 savePreferences({...defaults(),minimapSize:size});assert.equal(loadPreferences().minimapSize,size);
 assert.equal(JSON.parse(storage.get('mmc.preferences')).minimapSizeVersion,2);
}
storage.set('mmc.preferences',JSON.stringify({minimapSize:'garbage',music:37}));assert.equal(loadPreferences().minimapSize,'default');assert.equal(loadPreferences().music,37);
storage.set('mmc.preferences',JSON.stringify({minimapSize:'large',music:37}));globalThis.localStorage.setItem=()=>{throw new Error('read-only');};assert.equal(loadPreferences().minimapSize,'default');assert.equal(loadPreferences().music,37);
console.log('Minimap defaults, legacy migration, versioned persistence, unrelated preferences and read-only storage passed.');
