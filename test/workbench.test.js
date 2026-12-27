import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';

function createElement(tag, id = '', attrs = {}) {
  const el = {
    tagName: tag.toUpperCase(),
    id,
    attrs: {...attrs},
    children: [],
    className: attrs.class || '',
    textContent: '',
    innerHTML: '',
    value: '',
    hidden: Object.hasOwn(attrs, 'hidden'),
    open: false,
    files: [],
    dataset: {},
    style: {},
    onclick: null,
    oninput: null,
    onchange: null,
    setAttribute(name, val) {
      this.attrs[name] = String(val);
    },
    getAttribute(name) {
      return Object.hasOwn(this.attrs, name) ? this.attrs[name] : null;
    },
    append(...nodes) {
      this.children.push(...nodes);
    },
    replaceChildren(...nodes) {
      this.children = [...nodes];
      this.textContent = nodes.map(n => (typeof n === 'string' ? n : n.textContent)).join('');
    },
    focus() {
      this.ownerDocument.activeElement = this;
    },
    click() {
      this.ownerDocument.downloads.push({
        href: this.href,
        download: this.download,
      });
    },
  };
  if (attrs['data-i18n']) el.dataset.i18n = attrs['data-i18n'];
  return el;
}

let workbenchLoadId=0;
async function loadWorkbench() {
  const html = await readFile('site/index.html', 'utf8');
  const ids = [
    'language', 'log', 'files', 'log-drop-zone', 'baseline', 'clear-baseline', 'code-files',
    'code-count', 'analyze', 'state', 'results', 'json', 'markdown', 'clear',
    'sample', 'copy-command', 'export-status', 'sample-node', 'sample-go', 'sample-pytest', 'sample-rust', 'sample-docker',
  ];
  const elements = new Map();
  const dropHintMatch = html.match(/<span data-i18n="dropLogs">([^<]*)<\/span>/);
  const dropHint = dropHintMatch ? createElement('span', '', {'data-i18n':'dropLogs'}) : null;
  if(dropHint)dropHint.innerHTML=dropHintMatch[1];
  const presetLabelMatch=html.match(/<[^>]+data-i18n="samplePresets"[^>]*>([^<]*)<\/[^>]+>/);
  const presetLabel=presetLabelMatch?createElement('span','',{'data-i18n':'samplePresets'}):null;
  if(presetLabel)presetLabel.innerHTML=presetLabelMatch[1];
  const downloads = [];
  const blobs = [];
  const revoked = [];
  const doc = {
    documentElement: {lang: 'en'},
    title: '',
    activeElement: null,
    downloads,
    getElementById(id) {
      return elements.get(id) ?? null;
    },
    querySelector(selector) {
      if (selector === '.exports') return exportsEl;
      return null;
    },
    querySelectorAll(selector) {
      return selector==='[data-i18n]'?[dropHint,presetLabel].filter(Boolean):[];
    },
    createElement(tag) {
      const el = createElement(tag);
      el.ownerDocument = doc;
      return el;
    },
  };

  for (const id of ids) {
    if ((id === 'export-status' || id.startsWith('sample-')) && !html.includes('id="'+id+'"')) continue;
    const el = createElement(id === 'log' ? 'textarea' : 'div', id);
    el.ownerDocument = doc;
    elements.set(id, el);
  }
  const exportsEl = createElement('div', '', {class: 'exports', ...(html.includes('class="exports" hidden') ? {hidden: ''} : {})});
  exportsEl.ownerDocument = doc;

  const saved = {
    document: globalThis.document,
    URL: globalThis.URL,
    Blob: globalThis.Blob,
    setTimeout: globalThis.setTimeout,
  };
  globalThis.document = doc;
  globalThis.Blob = class MockBlob {
    constructor(parts, opts) {
      this.parts = parts;
      this.type = opts?.type;
      blobs.push(this);
    }
  };
  globalThis.URL = {
    createObjectURL(blob) {
      return `blob:mock/${blobs.indexOf(blob)}`;
    },
    revokeObjectURL(url) {
      revoked.push(url);
    },
  };
  globalThis.setTimeout = fn => {
    revoked.push(fn);
    return 0;
  };

  const contextUrl = pathToFileURL(resolve('src/context.js')).href;
  const engineUrl = pathToFileURL(resolve('src/engine.js')).href;
  const appSource = (await readFile('site/app.js', 'utf8'))
    .replace("'./src/context.js'", JSON.stringify(contextUrl))
    .replace("'./src/engine.js'", JSON.stringify(engineUrl));
  const moduleUrl = `data:text/javascript;base64,${Buffer.from(appSource, 'utf8').toString('base64')}#${++workbenchLoadId}`;

  try {
    await import(moduleUrl);
  } finally {
    // Keep globals restored via returned cleanup helper.
  }

  return {
    html,
    dropHint,
    presetLabel,
    doc,
    exportsEl,
    elements,
    downloads,
    blobs,
    cleanup() {
      globalThis.document = saved.document;
      globalThis.URL = saved.URL;
      globalThis.Blob = saved.Blob;
      globalThis.setTimeout = saved.setTimeout;
    },
  };
}

test('workbench keeps export controls reachable with a dedicated live status outside results', async () => {
  const html = await readFile('site/index.html', 'utf8');
  assert.doesNotMatch(html, /class="exports"[^>]*\bhidden\b/);
  const statusMatch = html.match(/<[^>]*\bid="export-status"[^>]*>/);
  assert.ok(statusMatch, 'expected #export-status element in site/index.html');
  assert.match(statusMatch[0], /\brole="status"/);
  assert.match(statusMatch[0], /\baria-live="polite"/);
  assert.match(statusMatch[0], /\baria-atomic="true"/);

  const resultsStart = html.indexOf('id="results"');
  const exportsStart = html.indexOf('class="exports"');
  const statusStart = html.indexOf('id="export-status"');
  assert.ok(resultsStart < exportsStart && exportsStart < statusStart,
    '#export-status should live outside #results so announcements do not re-read reports');
});

test('export buttons announce localized feedback, preserve focus, and leave results untouched', async t => {
  const wb = await loadWorkbench();
  t.after(() => wb.cleanup());

  const jsonBtn = wb.elements.get('json');
  const mdBtn = wb.elements.get('markdown');
  const langBtn = wb.elements.get('language');
  const sampleBtn = wb.elements.get('sample');
  const clearBtn = wb.elements.get('clear');
  const logEl = wb.elements.get('log');
  const resultsEl = wb.elements.get('results');
  const statusEl = wb.elements.get('export-status');
  assert.ok(statusEl, 'expected #export-status element');

  // Empty session (EN): clicking JSON gives a clear message and keeps focus.
  jsonBtn.focus();
  jsonBtn.onclick({currentTarget: jsonBtn});
  assert.equal(wb.downloads.length, 0);
  assert.equal(wb.doc.activeElement, jsonBtn);
  assert.match(statusEl.textContent, /no report/i);
  assert.equal(resultsEl.children.length, 0);

  // Switch to PT-BR: empty-state notice updates in place and Markdown gives PT-BR notice.
  langBtn.onclick();
  assert.match(statusEl.textContent, /nenhum relatório/i);
  mdBtn.focus();
  mdBtn.onclick({currentTarget: mdBtn});
  assert.equal(wb.downloads.length, 0);
  assert.equal(wb.doc.activeElement, mdBtn);
  assert.match(statusEl.textContent, /nenhum relatório/i);

  // Switch back to EN and analyze the sample log.
  langBtn.onclick();
  await sampleBtn.onclick();
  assert.equal(statusEl.textContent, '');
  const resultsSnapshot = resultsEl.children.slice();
  assert.ok(resultsSnapshot.length > 0, 'expected rendered report findings');

  // Successful JSON export request (EN).
  jsonBtn.onclick({currentTarget: jsonBtn});
  assert.equal(wb.downloads.length, 1);
  assert.equal(wb.downloads[0].download, 'cifuse-report.json');
  assert.equal(wb.blobs[0].type, 'application/json');
  assert.equal(wb.doc.activeElement, jsonBtn);
  assert.match(statusEl.textContent, /JSON.*cifuse-report\.json/i);
  assert.deepEqual(resultsEl.children, resultsSnapshot);

  // Successful Markdown export request (EN).
  mdBtn.onclick({currentTarget: mdBtn});
  assert.equal(wb.downloads.length, 2);
  assert.equal(wb.downloads[1].download, 'cifuse-report.md');
  assert.equal(wb.blobs[1].type, 'text/markdown');
  assert.equal(wb.doc.activeElement, mdBtn);
  assert.match(statusEl.textContent, /Markdown.*cifuse-report\.md/i);
  assert.deepEqual(resultsEl.children, resultsSnapshot);

  // Switch to PT-BR and export both formats.
  const localized = langBtn.onclick();
  jsonBtn.onclick({currentTarget: jsonBtn});
  assert.equal(wb.downloads.length, 2, "an in-progress report must not export the old result");
  await localized;
  assert.equal(statusEl.textContent, '');
  const ptSnapshot = resultsEl.children.slice();

  jsonBtn.onclick({currentTarget: jsonBtn});
  assert.equal(wb.doc.activeElement, jsonBtn);
  assert.match(statusEl.textContent, /download.*JSON.*cifuse-report\.json/i);
  assert.deepEqual(resultsEl.children, ptSnapshot);

  mdBtn.onclick({currentTarget: mdBtn});
  assert.equal(wb.doc.activeElement, mdBtn);
  assert.match(statusEl.textContent, /download.*Markdown.*cifuse-report\.md/i);
  assert.deepEqual(resultsEl.children, ptSnapshot);

  // Editing input clears stale export status and keeps export controls reachable.
  logEl.oninput();
  assert.equal(statusEl.textContent, '');
  assert.equal(wb.exportsEl.hidden, false);

  // After clearing session, export reports empty state again.
  await sampleBtn.onclick();
  jsonBtn.onclick({currentTarget: jsonBtn});
  assert.notEqual(statusEl.textContent, '');
  clearBtn.onclick();
  assert.equal(statusEl.textContent, '');
  assert.equal(wb.exportsEl.hidden, false);
  jsonBtn.onclick({currentTarget: jsonBtn});
  assert.equal(wb.doc.activeElement, jsonBtn);
  assert.match(statusEl.textContent, /nenhum relatório/i);
});

test('workbench displays separate named outcome changes and translates uncertainty', async t => {
  const wb=await loadWorkbench();
  t.after(()=>wb.cleanup());
  const {analyze,exportReport}=await import('../src/engine.js');
  const name='tests/test_cart.py::test_quantity';
  const baseline=await exportReport(analyze([{name:'previous.log',text:`FAILED ${name} - assert 3 == 2`} ]));
  const content=new TextEncoder().encode(JSON.stringify(baseline));
  const baselineInput=wb.elements.get('baseline');
  baselineInput.files=[{size:content.length,arrayBuffer:async()=>content.buffer}];
  await baselineInput.onchange();
  wb.elements.get('log').value=`${name} PASSED`;
  await wb.elements.get('analyze').onclick();
  const text=()=>wb.elements.get('results').children.map(n=>n.textContent).join('\n');
  assert.match(text(),/Changed observations across runs/);
  assert.match(text(),/test_quantity · failed \(previous\.log:1\) → passed \(pasted\.log:1\)/);
  assert.match(text(),/Reruns and investigation/);
  await wb.elements.get('language').onclick();
  assert.match(text(),/Observações alteradas entre execuções/);
  assert.match(text(),/falhou \(previous\.log:1\) → passou \(pasted\.log:1\)/);
});

const logFile=(name,text)=>{
  const bytes=new TextEncoder().encode(text);
  return {name,size:bytes.length,arrayBuffer:async()=>bytes.buffer};
};
const fileDrop=(files)=>{
  const event={dataTransfer:{files,types:['Files'],dropEffect:'none'},prevented:false,preventDefault(){this.prevented=true;}};
  return event;
};
test('workbench drop zone and file picker intake preserve log names and local report evidence', async t=>{
  const wb=await loadWorkbench();
  t.after(()=>wb.cleanup());
  assert.match(wb.html,/id="log-drop-zone"/);
  assert.match(wb.html,/accept="\.log,\.txt"/);
  const zone=wb.elements.get('log-drop-zone'),picker=wb.elements.get('files');
  const first=logFile('job.log','npm error code ERESOLVE'),second=logFile('steps.TXT','Error: connect ECONNREFUSED 127.0.0.1:5432');
  const over=fileDrop([first,second]);
  zone.ondragover(over);
  assert.equal(over.prevented,true);
  assert.equal(over.dataTransfer.dropEffect,'copy');
  assert.equal(zone.dataset.dragging,'true');
  zone.ondragleave();
  assert.equal(zone.dataset.dragging,'false');
  picker.value='previous';
  const drop=fileDrop([first,second]);
  await zone.ondrop(drop);
  assert.equal(drop.prevented,true);
  assert.equal(picker.value,'');
  assert.equal(zone.dataset.dragging,'false');
  assert.match(wb.elements.get('log').value,/--- job\.log ---/);
  await wb.elements.get('analyze').onclick();
  wb.elements.get('json').onclick();
  const dropped=JSON.parse(wb.blobs.at(-1).parts[0]);
  assert.equal(dropped.summary.files,2);
  assert.deepEqual(dropped.errorGroups.flatMap(g=>g.files.map(f=>f.path)),['job.log','steps.TXT']);
  picker.files=[first,second];
  await picker.onchange();
  await wb.elements.get('analyze').onclick();
  wb.elements.get('json').onclick();
  assert.deepEqual(JSON.parse(wb.blobs.at(-1).parts[0]),dropped);
  assert.equal(wb.dropHint.innerHTML,'Drop .log or .txt files here');
  await wb.elements.get('language').onclick();
  assert.equal(wb.dropHint.innerHTML,'Solte arquivos .log ou .txt aqui');
  await wb.elements.get('language').onclick();
  assert.equal(wb.dropHint.innerHTML,'Drop .log or .txt files here');
});
test('workbench rejects unsupported or oversized drops before reading files, with localized errors', async t=>{
  const wb=await loadWorkbench();
  t.after(()=>wb.cleanup());
  const zone=wb.elements.get('log-drop-zone');
  let reads=0;
  const bad={name:'not-a-log.zip',size:1,arrayBuffer:async()=>{reads++;return new ArrayBuffer(1);}};
  await zone.ondrop(fileDrop([bad]));
  assert.equal(reads,0);
  assert.match(wb.elements.get('results').textContent,/\.log.*\.txt/);
  await wb.elements.get('language').onclick();
  await zone.ondrop(fileDrop([{...bad,name:'huge.log',size:6*1024*1024}]));
  assert.equal(reads,0);
  assert.match(wb.elements.get('results').textContent,/Máximo de 100 arquivos/);
  const picker=wb.elements.get('files');
  picker.files=[bad];
  await picker.onchange();
  assert.equal(reads,0);
  assert.match(wb.elements.get('results').textContent,/Escolha arquivos/);
  await zone.ondrop(fileDrop(Array.from({length:101},(_,i)=>({...bad,name:`file-${i}.log`}))));
  assert.equal(reads,0);
  assert.match(wb.elements.get('results').textContent,/Máximo de 100 arquivos/);
});
test('workbench ignores an older pending drop after a user selects another input', async t=>{
  const wb=await loadWorkbench();
  t.after(()=>wb.cleanup());
  const zone=wb.elements.get('log-drop-zone');
  let resolveRead;
  const slow={name:'slow.log',size:1,arrayBuffer:()=>new Promise(resolve=>{resolveRead=resolve;})};
  const pending=zone.ondrop(fileDrop([slow]));
  const log=wb.elements.get('log');
  log.value='manually pasted';
  log.oninput();
  resolveRead(new TextEncoder().encode('old').buffer);
  await pending;
  assert.equal(log.value,'manually pasted');
  assert.equal(wb.elements.get('state').textContent,'Ready');
  assert.match(wb.elements.get('results').textContent,/Analyze log/);
  const textDrag={dataTransfer:{files:[],types:['text/plain']},prevented:false,preventDefault(){this.prevented=true;}};
  zone.ondragover(textDrag);
  assert.equal(textDrag.prevented,false);
});

test('replacing a log clears old rendered evidence during loading and in the ready state', async t=>{
  const wb=await loadWorkbench();
  t.after(()=>wb.cleanup());
  const zone=wb.elements.get('log-drop-zone'),picker=wb.elements.get('files');
  const results=wb.elements.get('results'),state=wb.elements.get('state');
  await wb.elements.get('sample').onclick();
  assert.equal(state.textContent,'Analysis complete');
  const previous=results.children.slice();
  let resolveRead;
  const next={name:'next.log',size:1,arrayBuffer:()=>new Promise(resolve=>{resolveRead=resolve;})};
  const pending=zone.ondrop(fileDrop([next]));
  assert.equal(state.textContent,'Loading logs');
  assert.match(results.textContent,/Loading log files/);
  assert.ok(previous.every(node=>!results.children.includes(node)));
  wb.elements.get('json').onclick();
  assert.equal(wb.downloads.length,0);
  await wb.elements.get('analyze').onclick();
  assert.equal(state.textContent,'Loading logs');
  assert.match(results.textContent,/Loading log files/);
  await wb.elements.get('language').onclick();
  assert.equal(state.textContent,'Carregando logs');
  assert.match(results.textContent,/Carregando arquivos/);
  resolveRead(new TextEncoder().encode('npm error code ERESOLVE').buffer);
  await pending;
  assert.equal(state.textContent,'Pronto');
  assert.match(results.textContent,/Analisar log/);
  assert.ok(previous.every(node=>!results.children.includes(node)));
  // The same state transition applies to picker fallback, without auto-analysis.
  await wb.elements.get('analyze').onclick();
  assert.equal(state.textContent,'Análise concluída');
  picker.files=[logFile('later.txt','Error: connect ECONNREFUSED localhost:5432')];
  await picker.onchange();
  assert.equal(state.textContent,'Pronto');
  assert.match(results.textContent,/Analisar log/);
  await wb.elements.get('language').onclick();
  assert.equal(state.textContent,'Ready');
  assert.match(results.textContent,/Analyze log/);
  await wb.elements.get('analyze').onclick();
  assert.equal(state.textContent,'Analysis complete');
  assert.doesNotMatch(results.textContent,/Select Analyze log/);
});

test('clearing or loading the example supersedes pending drop and its loading notice', async t=>{
  const wb=await loadWorkbench();
  t.after(()=>wb.cleanup());
  const zone=wb.elements.get('log-drop-zone'),state=wb.elements.get('state'),results=wb.elements.get('results');
  for(const button of ['clear','sample']){
    let resolveRead;
    const pending=zone.ondrop(fileDrop([{name:'slow.txt',size:1,arrayBuffer:()=>new Promise(resolve=>{resolveRead=resolve;})}]));
    assert.equal(state.textContent,'Loading logs');
    await wb.elements.get(button).onclick();
    const nextState=state.textContent,nextInput=wb.elements.get('log').value,nextResults=results.children.slice();
    resolveRead(new TextEncoder().encode('stale').buffer);
    await pending;
    assert.equal(state.textContent,nextState);
    assert.equal(wb.elements.get('log').value,nextInput);
    assert.deepEqual(results.children,nextResults);
    assert.notEqual(nextState,'Loading logs');
  }
});

test('tool chips filter a mixed log, keep counts and follow the language', async t=>{
  const wb=await loadWorkbench();
  t.after(()=>wb.cleanup());
  const results=wb.elements.get('results');
  const bar=()=>results.children.find(n=>n.className==='tool-filter');
  const labels=()=>bar().children.map(n=>n.textContent);
  const pressed=()=>bar().children.filter(n=>n.getAttribute('aria-pressed')==='true').map(n=>n.textContent);
  const visible=()=>results.children.filter(n=>n.className==='error-group'&&!n.hidden)
    .flatMap(group=>group.children.filter(n=>n.className==='file-group'&&!n.hidden)
      .map(file=>`${file.children[0].children.map(n=>n.textContent).join(' ')} of ${group.children[0].children[1].textContent}`));
  wb.elements.get('log').value=[
    "src/api.ts(1,2): error TS2322: Type 'string' is not assignable to type 'number'.",
    "src/api.ts(1,2): error TS2322: Type 'string' is not assignable to type 'number'.",
    'FAILED tests/test_cart.py::test_quantity - assert 3 == 2',
    'FAIL tests/auth.test.ts',
    'error[E0308]: mismatched types',
    ' --> src/main.rs:4:5',
    '[ERROR] COMPILATION ERROR :',
    'main.go:7:2: error: undefined name',
    'Error: connect ECONNREFUSED 127.0.0.1:5432',
  ].join('\n');
  await wb.elements.get('analyze').onclick();
  assert.deepEqual(labels(),['All (8)','Maven (1)','Cargo (1)','Python (1)','Go (1)','Node (3)','Other (1)']);
  assert.deepEqual(pressed(),['All (8)']);
  assert.equal(bar().getAttribute('role'),'group');
  assert.ok(bar().children.every(n=>n.tagName==='BUTTON'));
  const all=visible();

  // The failed tests of both tools share a group, so its count follows the filter.
  bar().children.find(n=>n.textContent==='Node (3)').onclick();
  assert.deepEqual(pressed(),['Node (3)']);
  assert.deepEqual(visible(),['Source file: src/api.ts ×2 of ×2','Source file: tests/auth.test.ts ×1 of ×1']);
  await wb.elements.get('language').onclick();
  assert.deepEqual(pressed(),['Node (3)']);
  assert.equal(labels()[0],'Todas (8)');
  assert.equal(labels().at(-1),'Outras (1)');
  assert.equal(bar().getAttribute('aria-label'),'Filtrar por ferramenta');
  await wb.elements.get('language').onclick();
  bar().children[0].onclick();
  assert.deepEqual(visible(),all);

  // A new analysis starts unfiltered, and one tool needs no chips.
  bar().children[1].onclick();
  await wb.elements.get('analyze').onclick();
  assert.deepEqual(pressed(),['All (8)']);
  wb.elements.get('log').value='FAIL tests/auth.test.ts';
  await wb.elements.get('analyze').onclick();
  assert.equal(bar(),undefined);
});

test('tool filters prioritize source files over tool names elsewhere in diagnostics', async t=>{
  const wb=await loadWorkbench();
  t.after(()=>wb.cleanup());
  wb.elements.get('log').value=[
    'src/maven/task.ts(1,2): error TS2322: Expected the Maven setting to be a string',
    'tasks/node/health.go:7:2: error: undefined name',
    '[ERROR] COMPILATION ERROR :',
  ].join('\n');
  await wb.elements.get('analyze').onclick();
  const bar=wb.elements.get('results').children.find(node=>node.className==='tool-filter');
  assert.deepEqual(bar.children.map(node=>node.textContent),['All (3)','Maven (1)','Go (1)','Node (1)']);
});

test('five sample preset buttons analyze immediately without a log file and retain localized controls',async t=>{
  const wb=await loadWorkbench();
  t.after(()=>wb.cleanup());
  const cases=[
    ['node','ERR_MODULE_NOT_FOUND','missing-module'],
    ['go','demo/queue','timeout'],
    ['pytest','tests/test_cart.py::test_quantity','test-failure'],
    ['rust','error[E0308]','type-error'],
    ['docker','[builder 3/4] RUN npm ci','docker-build']
  ];
  assert.equal(wb.presetLabel?.innerHTML,'Load a sample log');
  const log=wb.elements.get('log'),state=wb.elements.get('state'),json=wb.elements.get('json');
  for(const lang of ['en','pt-BR']){
    if(lang==='pt-BR')await wb.elements.get('language').onclick();
    for(const [key,marker,rule] of cases){
      const button=wb.elements.get('sample-'+key);
      assert.ok(button,'Missing '+key+' preset');
      button.focus();
      await button.onclick();
      assert.ok(log.value.includes(marker),key);
      assert.equal(state.textContent,lang==='en'?'Analysis complete':'Análise concluída');
      assert.equal(wb.doc.activeElement,button);
      json.onclick();
      const report=JSON.parse(wb.blobs.at(-1).parts[0]);
      assert.equal(report.lang,lang);
      assert.equal(report.summary.files,1);
      assert.ok(report.findings.some(f=>f.rule===rule),key);
      assert.ok(report.findings.every(f=>f.locations.every(l=>l.file==='sample-'+key+'.log')));
    }
  }
  assert.equal(wb.presetLabel.innerHTML,'Carregar um log de exemplo');
  await wb.elements.get('sample').onclick();
  assert.match(log.value,/src\/api\.ts/);
});

test('a preset supersedes pending uploads and stale analysis, remains editable and follows a rapid language switch',async t=>{
  const wb=await loadWorkbench();
  t.after(()=>wb.cleanup());
  const zone=wb.elements.get('log-drop-zone'),log=wb.elements.get('log'),json=wb.elements.get('json');
  let finish;
  const pending=zone.ondrop(fileDrop([{name:'slow.log',size:1,arrayBuffer:()=>new Promise(resolve=>{finish=resolve;})}]));
  const first=wb.elements.get('sample-node');
  const second=wb.elements.get('sample-pytest');
  assert.ok(first&&second);
  const earlier=first.onclick(),later=second.onclick();
  const localized=wb.elements.get('language').onclick();
  await Promise.all([earlier,later,localized]);
  finish(new TextEncoder().encode('stale uploaded content').buffer);
  await pending;
  assert.match(log.value,/tests\/test_cart.py/);
  json.onclick();
  const report=JSON.parse(wb.blobs.at(-1).parts[0]);
  assert.equal(report.lang,'pt-BR');
  assert.ok(report.findings.every(f=>f.locations.every(l=>l.file==='sample-pytest.log')));
  log.value='ENOSPC';
  log.oninput();
  await wb.elements.get('analyze').onclick();
  json.onclick();
  const edit=JSON.parse(wb.blobs.at(-1).parts[0]);
  assert.equal(edit.findings[0].rule,'disk-full');
  assert.equal(edit.findings[0].locations[0].file,'pasted.log');
});

test('a pending baseline selected before a preset is applied to its completed report',async t=>{
  const wb=await loadWorkbench();
  t.after(()=>wb.cleanup());
  const {analyze,exportReport}=await import('../src/engine.js');
  const prior=await exportReport(analyze([{name:'before.log',text:'panic: test timed out after 30s\nFAIL    demo/queue    30.004s\nFAIL    demo/queue    30.007s'}]));
  const bytes=new TextEncoder().encode(JSON.stringify(prior));
  let finish;
  const baseline=wb.elements.get('baseline');
  baseline.files=[{size:bytes.length,arrayBuffer:()=>new Promise(resolve=>{finish=resolve;})}];
  const pending=baseline.onchange();
  const sample=wb.elements.get('sample-go').onclick();
  finish(bytes.buffer);
  await Promise.all([pending,sample]);
  wb.elements.get('json').onclick();
  const report=JSON.parse(wb.blobs.at(-1).parts[0]);
  assert.equal(report.summary.unchanged,prior.summary.groups);
  assert.equal(report.summary.new,0);
});

test('a source folder finishing during preset analysis is included in the completed report',async t=>{
  const wb=await loadWorkbench();
  t.after(()=>wb.cleanup());
  const bytes=new TextEncoder().encode(Array(30).fill('// sample').join('\n'));
  let finish;
  const picker=wb.elements.get('code-files');
  picker.files=[{name:'lib.rs',webkitRelativePath:'root/src/lib.rs',size:bytes.length,arrayBuffer:()=>new Promise(resolve=>{finish=resolve;})}];
  const pending=picker.onchange();
  const sample=wb.elements.get('sample-rust').onclick();
  finish(bytes.buffer);
  await Promise.all([pending,sample]);
  wb.elements.get('json').onclick();
  const report=JSON.parse(wb.blobs.at(-1).parts[0]);
  assert.equal(report.context.sourceFiles,1);
  assert.ok(report.findings.some(f=>f.codeLocations.some(l=>l.path==='src/lib.rs'&&l.verified)));
});

test('clearing a selected baseline while a preset is hashing produces an uncompared report',async t=>{
  const wb=await loadWorkbench();
  t.after(()=>wb.cleanup());
  const {analyze,exportReport}=await import('../src/engine.js');
  const prior=await exportReport(analyze([{name:'before.log',text:'ENOSPC'}]));
  const bytes=new TextEncoder().encode(JSON.stringify(prior));
  const baseline=wb.elements.get('baseline');
  baseline.files=[{size:bytes.length,arrayBuffer:async()=>bytes.buffer}];
  await baseline.onchange();
  const sample=wb.elements.get('sample-node').onclick();
  wb.elements.get('clear-baseline').onclick();
  await sample;
  wb.elements.get('json').onclick();
  const report=JSON.parse(wb.blobs.at(-1).parts[0]);
  assert.equal(report.summary.new,null);
  assert.equal(report.summary.resolved,null);
  assert.ok(report.findings.every(f=>f.status==='uncompared'));
});

test('a pending invalid optional input still reports its error without losing the selected sample',async t=>{
  const wb=await loadWorkbench();
  t.after(()=>wb.cleanup());
  const bytes=new TextEncoder().encode('invalid baseline');
  let finish;
  const baseline=wb.elements.get('baseline'),sampleBtn=wb.elements.get('sample-node');
  baseline.files=[{size:bytes.length,arrayBuffer:()=>new Promise(resolve=>{finish=resolve;})}];
  const pending=baseline.onchange(),sample=sampleBtn.onclick();
  finish(bytes.buffer);
  await Promise.all([pending,sample]);
  assert.equal(wb.elements.get('state').textContent,'Input error');
  assert.match(wb.elements.get('results').textContent,/Invalid baseline JSON/);
  assert.match(wb.elements.get('log').value,/ERR_MODULE_NOT_FOUND/);
  wb.elements.get('json').onclick();
  assert.equal(wb.downloads.length,0);
  await wb.elements.get('analyze').onclick();
  assert.equal(wb.elements.get('state').textContent,'Analysis complete');
  wb.elements.get('json').onclick();
  assert.equal(JSON.parse(wb.blobs.at(-1).parts[0]).findings[0].rule,'missing-module');
});

test('a failing optional source read keeps the sample editable and blocks stale export',async t=>{
  const wb=await loadWorkbench();
  t.after(()=>wb.cleanup());
  let reject;
  const picker=wb.elements.get('code-files');
  picker.files=[{name:'lib.rs',webkitRelativePath:'root/src/lib.rs',size:1,arrayBuffer:()=>new Promise((_,r)=>{reject=r;})}];
  const pending=picker.onchange(),sample=wb.elements.get('sample-rust').onclick();
  reject(Error('source read failed'));
  await Promise.all([pending,sample]);
  assert.equal(wb.elements.get('state').textContent,'Input error');
  assert.match(wb.elements.get('results').textContent,/source read failed/);
  assert.match(wb.elements.get('log').value,/error\[E0308\]/);
  wb.elements.get('json').onclick();
  assert.equal(wb.downloads.length,0);
  await wb.elements.get('analyze').onclick();
  assert.equal(wb.elements.get('state').textContent,'Analysis complete');
  wb.elements.get('json').onclick();
  assert.equal(JSON.parse(wb.blobs.at(-1).parts[0]).context.sourceFiles,0);
});
