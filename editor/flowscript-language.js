// FlowScript language support for Monaco: highlighting, live rename of shape
// names (linked editing), F2 rename, autocomplete, go to definition, find
// references, occurrence highlight, hover, and near-duplicate hints.
//
// Shared by editor/index.html, docs/editor.html and server/ui/editor.html.
// All parsing logic lives in the flowscript.js bundle (src/language/); this
// file only adapts it to Monaco.
//
// Usage:
//   import * as fs from './flowscript.js';
//   import { installFlowScriptLanguage, attachFlowScriptEditor } from './flowscript-language.js';
//   installFlowScriptLanguage(monaco, fs);       // before monaco.editor.create
//   attachFlowScriptEditor(monaco, editor, fs);  // after
//   attachDiagramMenus(editor, fs, { theme, direction, preview });  // toolbar selects + preview pane

const LANG = 'flowscript';
const LIVE_KEY = 'flowscript.liveRename';

export const FLOWSCRIPT_MONARCH = {
  tokenizer: {
    root: [
      [/\/\/.*$/, 'comment'],
      [/^---\s*$/, 'keyword'],
      [/[^\s,:{}"'>@#]@[\w.-]*/, ''], // bob@example.com is label text, not an @id
      [/@(theme|direction|spacing|font|routing|corner-radius|connections|layout|line-jumps|engine|title-position)\b/, 'keyword'],
      [/@[\w-]+/, 'variable'],
      [/#(start|end|decision|process|subprocess|io|data|circle|note|group|lane|manual|delay)\b/, 'type'],
      [/~>|->/, 'operator'],
      [/"[^"]*"/, 'string'],
      [/'[^']*'/, 'string'],
      [/^[a-zA-Z_][\w-]*(?=\s*:)/, 'attribute.name'],
      [/\b(yes|no|true|false)\b(?=\s*:)/, 'string'],
    ],
  },
};

// Per-model state. The "settled" index is the text as it stood when the user
// last clicked or moved the cursor. Live rename starts only from a settled
// index, on an explicit cursor move, so typing a new name that happens to
// begin like an existing one never renames the existing one.
const state = new WeakMap();
function stateOf(model) {
  let s = state.get(model);
  if (!s) {
    s = { settledVersion: -1, settledIndex: null, lastGood: null, diags: [] };
    state.set(model, s);
  }
  return s;
}

function toRange(monaco, r) {
  return new monaco.Range(r.line, r.startCol, r.line, r.endCol);
}

function indexFor(fs, model) {
  const s = stateOf(model);
  const idx = fs.analyze(model.getValue());
  if (idx.doc) s.lastGood = idx;
  return idx;
}

function settle(fs, model) {
  const s = stateOf(model);
  s.settledVersion = model.getVersionId();
  s.settledIndex = indexFor(fs, model);
}

let installed = false;

export function installFlowScriptLanguage(monaco, fs) {
  if (installed) return;
  installed = true;
  monaco.languages.register({ id: LANG });
  monaco.languages.setMonarchTokensProvider(LANG, FLOWSCRIPT_MONARCH);
  monaco.languages.setLanguageConfiguration(LANG, {
    comments: { lineComment: '//' },
    // A "word" for double-click and Ctrl+D: a whole label up to a delimiter.
    wordPattern: /[^\s,:{}"'@#\->~](?:[^,:{}"'@#\n]|[^\s,:{}"'@#]@)*[^\s,:{}"'@#\->~]|[^\s,:{}"'@#\->~]/,
  });

  // ---- F2 rename ----
  monaco.languages.registerRenameProvider(LANG, {
    resolveRenameLocation(model, position) {
      const idx = fs.analyze(model.getValue());
      if (!idx.doc) return { range: new monaco.Range(1, 1, 1, 1), text: '', rejectReason: 'Fix the parse error first, then rename.' };
      const sym = fs.symbolAt(idx, position.lineNumber, position.column);
      if (!sym) return { range: new monaco.Range(1, 1, 1, 1), text: '', rejectReason: 'Put the cursor on a shape name or an @id to rename it.' };
      const o = sym.occurrence;
      return { range: toRange(monaco, o), text: sym.kind === 'node' ? sym.label : '@' + sym.name };
    },
    provideRenameEdits(model, position, newName) {
      const src = model.getValue();
      const idx = fs.analyze(src);
      const res = fs.renameAt(src, idx, position.lineNumber, position.column, newName);
      if (!res.ok) return { edits: [], rejectReason: res.error };
      if (res.mergesWith && !window.confirm(
        `"${newName}" is already a shape (line ${res.mergesWith.line}). Renaming will merge the two shapes into one. Continue?`)) {
        return { edits: [], rejectReason: 'Rename cancelled.' };
      }
      const versionId = model.getVersionId();
      return {
        edits: res.edits.map(e => ({
          resource: model.uri, versionId,
          textEdit: { range: toRange(monaco, e.range), text: e.text },
        })),
      };
    },
  });

  // ---- Autocomplete ----
  const K = monaco.languages.CompletionItemKind;
  const kindMap = { node: K.Class, keyword: K.Keyword, directive: K.Property, value: K.Value, alias: K.Reference, condition: K.EnumMember, snippet: K.Snippet };
  monaco.languages.registerCompletionItemProvider(LANG, {
    triggerCharacters: ['@', '#', '>', ' ', "'", '-'],
    provideCompletionItems(model, position, context) {
      const src = model.getValue();
      const line = position.lineNumber, col = position.column;
      const ctx = fs.completionContext(src, line, col);
      if (!ctx) return { suggestions: [] };
      const typed = model.getLineContent(line).slice(ctx.startCol - 1, col - 1);
      // Plain lines pop up only on Ctrl+Space (or after '#'), so Enter at the
      // end of a new step never accepts some other shape's name.
      // Typing "tit" or "---" on line 1 offers the Title snippet on its own.
      const titleOnly = autoInvoked && (ctx.kind === 'title-snippet' || ctx.titleSnippet);
      if (ctx.kind === 'line-start' && autoInvoked && !titleOnly) return { suggestions: [] };
      if (context.triggerCharacter === ' ' && !(ctx.kind === 'node-name' && typed === '') && ctx.kind !== 'directive-value') {
        return { suggestions: [] };
      }
      let idx = fs.analyze(src);
      if (!idx.doc) idx = stateOf(model).lastGood ?? idx;
      const range = new monaco.Range(line, ctx.startCol, line, col);
      const items = fs.completionCandidates(src, idx, line, col, ctx)
        .filter(c => !titleOnly || c.titleBlock)
        .map(c => ({
          label: c.label,
          insertText: c.insertText ?? c.label,
          // The Title snippet matches whatever was typed ("tit", "---").
          filterText: c.titleBlock ? typed : c.label,
          detail: c.detail,
          kind: kindMap[c.kind] ?? K.Text,
          sortText: String(c.rank + 1).padStart(6, '0') + c.label,
          range,
          // The typed word goes away; the command puts the block at the top.
          ...(c.titleBlock && titleCommandId ? { command: { id: titleCommandId, title: 'Insert title', arguments: [c.titleBlock] } } : {}),
        }));
      return { suggestions: items, incomplete: false };
    },
  });

  // ---- Navigation ----
  monaco.languages.registerDefinitionProvider(LANG, {
    provideDefinition(model, position) {
      const idx = fs.analyze(model.getValue());
      const sym = fs.symbolAt(idx, position.lineNumber, position.column);
      if (!sym) return null;
      return { uri: model.uri, range: toRange(monaco, fs.definitionOf(idx, sym)) };
    },
  });
  monaco.languages.registerReferenceProvider(LANG, {
    provideReferences(model, position) {
      const idx = fs.analyze(model.getValue());
      const sym = fs.symbolAt(idx, position.lineNumber, position.column);
      if (!sym) return [];
      return fs.occurrencesOf(idx, sym).map(r => ({ uri: model.uri, range: toRange(monaco, r) }));
    },
  });
  monaco.languages.registerDocumentHighlightProvider(LANG, {
    provideDocumentHighlights(model, position) {
      const idx = fs.analyze(model.getValue());
      const sym = fs.symbolAt(idx, position.lineNumber, position.column);
      if (!sym) return [];
      const H = monaco.languages.DocumentHighlightKind;
      return fs.occurrencesOf(idx, sym).map(r => ({
        range: toRange(monaco, r), kind: r.kind === 'definition' ? H.Write : H.Read,
      }));
    },
  });
  monaco.languages.registerHoverProvider(LANG, {
    provideHover(model, position) {
      const idx = fs.analyze(model.getValue());
      const sym = fs.symbolAt(idx, position.lineNumber, position.column);
      if (!sym) return null;
      const text = sym.kind === 'node'
        ? fs.describeNode(idx, sym.nodeId)
        : `**@${sym.name}**${sym.nodeId ? ' → ' + (idx.doc.nodes.get(sym.nodeId)?.label ?? '') : ' (not declared yet)'}`;
      const n = fs.occurrencesOf(idx, sym).length;
      const hint = n > 1 ? '\n\nEdit the name to rename all, or press F2.' : '';
      return { range: toRange(monaco, sym.occurrence), contents: [{ value: text + hint }] };
    },
  });

  // ---- Quick fixes for near-duplicate names ----
  monaco.languages.registerCodeActionProvider(LANG, {
    provideCodeActions(model, range) {
      const actions = [];
      for (const d of stateOf(model).diags) {
        if (!d.fix || !range.intersectRanges(toRange(monaco, d.range))) continue;
        actions.push({
          title: d.fix.title,
          kind: 'quickfix',
          isPreferred: true,
          edit: { edits: [{ resource: model.uri, versionId: model.getVersionId(), textEdit: { range: toRange(monaco, d.range), text: d.fix.text } }] },
        });
      }
      return { actions, dispose() {} };
    },
  });
}

// Monaco tells the provider nothing about whether Ctrl+Space was pressed or
// the popup opened by itself while typing; track keys to tell them apart.
let autoInvoked = true;
// Command that inserts the Title snippet at the top of the file (issue #72);
// set by attachFlowScriptEditor for the editor on the page.
let titleCommandId = null;

export function attachFlowScriptEditor(monaco, editor, fs) {
  titleCommandId = editor.addCommand(0, (_accessor, plan) => {
    if (!plan) return;
    editor.setPosition({ lineNumber: plan.line, column: plan.col });
    editor.getContribution('snippetController2')?.insert(plan.snippet);
    editor.focus();
  }, '');
  let liveOn = localStorage.getItem(LIVE_KEY) !== 'off';
  editor.updateOptions({ acceptSuggestionOnEnter: 'smart', wordBasedSuggestions: 'off' });

  editor.onKeyDown(e => {
    autoInvoked = !(e.ctrlKey && e.keyCode === monaco.KeyCode.Space);
  });

  if (!document.getElementById('fs-language-style')) {
    const style = document.createElement('style');
    style.id = 'fs-language-style';
    style.textContent =
      '.fs-linked{background:rgba(32,128,141,.14);outline:1px solid rgba(32,128,141,.55);border-radius:2px}' +
      '.fs-rename-chip{font:12px Inter,system-ui,sans-serif;padding:4px 10px;border-radius:12px;' +
      'background:var(--vscode-editorWidget-background,#f0f0f3);color:var(--vscode-editorWidget-foreground,inherit);' +
      'border:1px solid rgba(32,128,141,.55);box-shadow:0 1px 4px rgba(0,0,0,.15);cursor:pointer;' +
      'user-select:none;margin:0 16px 10px 0;max-width:440px}';
    document.head.appendChild(style);
  }

  // ---- Status chip: live rename toggle + what is being renamed ----
  const chip = document.createElement('div');
  chip.className = 'fs-rename-chip';
  chip.title = 'Click to turn live rename on or off. F2 renames a shape at any time.';
  editor.addOverlayWidget({
    getId: () => 'flowscript.renameChip',
    getDomNode: () => chip,
    getPosition: () => ({ preference: monaco.editor.OverlayWidgetPositionPreference.BOTTOM_RIGHT_CORNER }),
  });

  // ---- Live rename session ----
  // When the cursor is moved (click, arrows) into a shape name that appears
  // more than once, every spelling is outlined. Typing inside the name
  // changes them all; Esc or moving away ends the session.
  let session = null; // { coll, nodeId }
  let applying = false;

  function endSession() {
    if (!session) return;
    session.coll.clear();
    session = null;
    refreshChip();
  }

  function startSession(model, pos) {
    endSession();
    if (!liveOn || editor.getSelections().length > 1) return;
    const s = stateOf(model);
    if (model.getVersionId() !== s.settledVersion || !s.settledIndex) return;
    const ranges = fs.linkedRanges(model.getValue(), s.settledIndex, pos.lineNumber, pos.column);
    if (!ranges) return;
    const i = ranges.findIndex(r => r.line === pos.lineNumber && pos.column >= r.startCol && pos.column <= r.endCol);
    const ordered = [ranges[i], ...ranges.filter((_, j) => j !== i)];
    const sym = fs.symbolAt(s.settledIndex, pos.lineNumber, pos.column);
    session = {
      nodeId: sym.nodeId,
      coll: editor.createDecorationsCollection(ordered.map(r => ({
        range: toRange(monaco, r),
        options: {
          className: 'fs-linked',
          stickiness: monaco.editor.TrackedRangeStickiness.AlwaysGrowsWhenTypingAtEdges,
        },
      }))),
    };
    refreshChip();
  }

  function mirror(model, changes) {
    const primary = session.coll.getRange(0);
    if (!primary || primary.startLineNumber !== primary.endLineNumber ||
        !changes.every(c => primary.intersectRanges(c.range))) {
      endSession();
      return;
    }
    const text = model.getValueInRange(primary);
    // A delimiter would split the label; stop mirroring instead.
    if (/[,:{}"#\n]|->|~>|(^|\s)@/.test(text)) { endSession(); return; }
    const edits = [];
    for (let i = 1; i < session.coll.length; i++) {
      const r = session.coll.getRange(i);
      if (r && model.getValueInRange(r) !== text) edits.push({ range: r, text });
    }
    if (!edits.length) return;
    applying = true;
    try {
      if (editor.popUndoStop) editor.popUndoStop(); // one Ctrl+Z undoes keystroke + mirrors
      editor.executeEdits('flowscript.liveRename', edits);
    } finally {
      applying = false;
    }
  }

  function refreshChip() {
    const model = editor.getModel();
    if (session && model) {
      const primary = session.coll.getRange(0);
      const text = primary ? model.getValueInRange(primary).trim() : '';
      const s = stateOf(model);
      const other = s.settledIndex?.doc && [...s.settledIndex.doc.nodes.values()]
        .find(n => n.id !== session.nodeId && n.label === text);
      chip.textContent = other
        ? `⚠ "${text}" already exists: the two shapes will merge · Ctrl+Z undoes`
        : `Renaming ${session.coll.length} places · Esc edits just this one`;
      chip.style.opacity = '1';
    } else {
      chip.textContent = liveOn ? 'Live rename: on' : 'Live rename: off (F2 still renames)';
      chip.style.opacity = '.85';
    }
  }

  chip.addEventListener('click', () => {
    liveOn = !liveOn;
    localStorage.setItem(LIVE_KEY, liveOn ? 'on' : 'off');
    if (!liveOn) endSession();
    refreshChip();
  });

  editor.addAction({
    id: 'flowscript.toggleLiveRename',
    label: 'FlowScript: Toggle live rename',
    contextMenuGroupId: '1_modification',
    run: () => chip.click(),
  });
  const ctxKey = editor.createContextKey('flowscriptLiveRename', false);
  editor.addCommand(monaco.KeyCode.Escape, () => { endSession(); ctxKey.set(false); },
    'flowscriptLiveRename && !suggestWidgetVisible && !renameInputVisible');

  // ---- Settling + hints ----
  let settleTimer = null;
  let diagTimer = null;

  function updateDiagnostics() {
    const model = editor.getModel();
    if (!model) return;
    const idx = indexFor(fs, model);
    const diags = fs.diagnose(idx);
    stateOf(model).diags = diags;
    const S = monaco.MarkerSeverity;
    monaco.editor.setModelMarkers(model, LANG, diags.map(d => ({
      startLineNumber: d.range.line, startColumn: d.range.startCol,
      endLineNumber: d.range.line, endColumn: d.range.endCol,
      severity: d.severity === 'warning' ? S.Warning : S.Info,
      message: d.message,
      source: 'flowscript',
    })));
  }

  editor.onDidChangeModelContent(e => {
    const model = editor.getModel();
    if (session && !applying) mirror(model, e.changes);
    ctxKey.set(!!session);
    clearTimeout(settleTimer);
    settleTimer = setTimeout(() => settle(fs, model), 1000);
    clearTimeout(diagTimer);
    diagTimer = setTimeout(updateDiagnostics, 300);
    refreshChip();
  });

  editor.onDidChangeCursorPosition(e => {
    const model = editor.getModel();
    if (!model) return;
    if (e.reason !== monaco.editor.CursorChangeReason.Explicit) return;
    // A click, arrow key or jump means the user stopped typing here.
    if (session) {
      const primary = session.coll.getRange(0);
      if (primary && primary.containsPosition(e.position) && editor.getSelections().length === 1) return;
      endSession();
    }
    settle(fs, model);
    startSession(model, e.position);
    ctxKey.set(!!session);
  });
  editor.onDidChangeModel(() => {
    endSession();
    if (editor.getModel()) settle(fs, editor.getModel());
    updateDiagnostics();
    refreshChip();
  });

  if (editor.getModel()) settle(fs, editor.getModel());
  updateDiagnostics();
  refreshChip();
}

// ---- Theme and direction menus ----
// Both menus are a second way to write `@theme` / `@direction`: they show what
// the source says, and picking an option edits the source as one undo step.

/** Show the source's `@theme` and `@direction` in the menus and the preview pane. */
export function syncDiagramMenus(fs, source, { theme, direction, preview }) {
  // No @theme: "Auto". An unknown name draws as clean, like the renderer.
  const name = fs.directiveValue(source, 'theme');
  const picked = name === null ? null : fs.resolveTheme(name);
  theme.value = picked?.name ?? '';
  // White themes export without a background, so the pane supplies it.
  preview.style.background = picked?.background ?? '';

  const dir = (fs.directiveValue(source, 'direction') ?? 'TB').toUpperCase();
  const known = [...direction.options].some(o => o.value === dir);
  direction.value = known ? dir : 'TB';
  // Swimlanes are drawn as columns, so sideways flows leave their lanes.
  const lanes = fs.hasLanes(source);
  for (const o of direction.options) o.disabled = lanes && (o.value === 'LR' || o.value === 'RL');
  direction.title = lanes
    ? 'Which way the diagram flows (@direction). Sideways is not available with swimlanes yet.'
    : 'Which way the diagram flows (@direction)';
}

/** Write a directive into the editor; null removes it. */
function writeDirective(editor, fs, key, value) {
  const model = editor.getModel();
  const before = model.getValue();
  const after = fs.setDirective(before, key, value);
  if (after !== before) {
    // Replace only what changed, so the cursor and scroll position stay put.
    let start = 0;
    while (start < before.length && before[start] === after[start]) start++;
    let end = 0;
    while (end < Math.min(before.length, after.length) - start
      && before[before.length - 1 - end] === after[after.length - 1 - end]) end++;
    const a = model.getPositionAt(start), b = model.getPositionAt(before.length - end);
    editor.pushUndoStop();
    editor.executeEdits('flowscript.menu', [{
      range: { startLineNumber: a.lineNumber, startColumn: a.column, endLineNumber: b.lineNumber, endColumn: b.column },
      text: after.slice(start, after.length - end),
      forceMoveMarkers: true,
    }]);
    editor.pushUndoStop();
  }
  editor.focus(); // so Ctrl+Z undoes the choice
}

// The viewer's theme, kept for examples that don't set their own. Menu picks,
// typed changes and undo all count; loading a diagram (a flush) doesn't.
const PICKED_THEME_KEY = 'fs-picked-theme';

function rememberTheme(name) {
  try {
    if (name === null) localStorage.removeItem(PICKED_THEME_KEY);
    else localStorage.setItem(PICKED_THEME_KEY, name);
  } catch { /* storage blocked */ }
}

/** An example as the viewer should get it: with their theme, unless it has its own. */
export function withPickedTheme(fs, source) {
  let picked = null;
  try { picked = localStorage.getItem(PICKED_THEME_KEY); } catch { /* storage blocked */ }
  if (!picked || fs.directiveValue(source, 'theme') !== null) return source;
  return fs.setDirective(source, 'theme', picked);
}

export function attachDiagramMenus(editor, fs, { theme, direction }) {
  const current = () => fs.directiveValue(editor.getValue(), 'theme')?.toLowerCase() ?? null;
  let last = current();
  editor.onDidChangeModel(() => { last = current(); });
  editor.onDidChangeModelContent(e => {
    const now = current();
    // Half-typed names are not a choice yet.
    if (!e.isFlush && now !== last && (now === null || fs.listThemes().includes(now))) rememberTheme(now);
    last = now;
  });
  theme.addEventListener('change', () => writeDirective(editor, fs, 'theme', theme.value || null));
  direction.addEventListener('change', () => writeDirective(editor, fs, 'direction', direction.value));
}

/** Is this one of the examples, apart from its theme and direction? */
export function isExampleSource(fs, source, examples) {
  const bare = s => fs.setDirective(fs.setDirective(s, 'theme', null), 'direction', null);
  const text = bare(source);
  return Object.values(examples).some(e => bare(e) === text);
}
