import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const html = read('public/index.html');
const css = read('public/styles-command-center.css');
const sw = read('public/sw.js');
const version = JSON.parse(read('public/version.json'));
const pkg = JSON.parse(read('package.json'));
const app = read('public/app.js');

assert.match(html, /styles-command-center\.css/, 'new command-center layer is loaded last');
assert.match(html, /class="core-panel-header"/, 'MAX has a distinct central core panel');
assert.match(html, /id="robotStatusLine" class="core-status-line"/, 'core status is tied to the real robot status text');
assert.match(html, /id="maxCompanion"/, 'the existing interactive MAX companion is preserved');
assert.match(html, /id="chatLog"/, 'the real message transcript is preserved');
assert.match(html, /id="chatInput"/, 'the real composer is preserved');
assert.match(html, /id="sendChat"/, 'the real send control is preserved');
assert.match(html, /id="workspaceRail"/, 'real account and tool rail remains present');
assert.match(html, /id="conversationList"/, 'saved conversations remain present');

const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map(match => match[1]);
assert.equal(new Set(ids).size, ids.length, 'all HTML IDs must be unique');
for (const id of ['newChat','chatSearch','conversationList','menuBtn','workspacePanelBtn','railUsageValue','railUsageBar','railOpenSettings','mobileChatsBtn','mobileWorkspaceBtn','mobileVoiceBtn','mobileSettingsBtn','sendChat','chatInput','fileInput','micButton','speakLast','generateImage','runCode','modeMenuToggle','modeMenu','robotCompanionButton','maxShopToggle']) {
  assert.ok(ids.includes(id), `required working control #${id} remains in the document`);
}

assert.match(css, /grid-template-areas: "avatar chat"/, 'MAX is placed as the central core next to the conversation screen');
assert.match(css, /\.unified-chat-log:empty\s*\{[^}]*display:\s*none/s, 'empty transcript does not steal the welcome panel height');
assert.match(css, /\.unified-chat-log\s*\{[^}]*overflow-y:\s*auto/s, 'only the transcript owns message scrolling');
assert.match(css, /\.composer-wrap\s*\{[^}]*flex:\s*0 0 auto/s, 'composer is outside the transcript scroll region');
assert.match(css, /\.composer-box textarea\s*\{[^}]*max-height:/s, 'composer input has a bounded growth height');
assert.match(css, /\.message-text pre[^}]*overflow-x:\s*auto/s, 'long code blocks scroll inside their own message');
assert.match(css, /\.message-text table[^}]*overflow-x:\s*auto/s, 'wide tables do not expand the page');
assert.match(css, /@media \(max-width: 850px\)/, 'phone layout has a dedicated breakpoint');
assert.match(css, /direction:\s*ltr; min-height:\s*0; height:\s*116px/, 'MAX phone dock uses stable grid direction while inner Arabic labels remain RTL');
assert.match(css, /@media \(max-width: 520px\)/, 'small phone layout has a dedicated breakpoint');
assert.match(css, /env\(safe-area-inset-bottom\)/, 'mobile composer respects the device safe area');
assert.match(css, /overflow-x:\s*hidden/, 'horizontal overflow is explicitly constrained');
assert.match(css, /prefers-reduced-motion:\s*reduce/, 'reduced-motion preference is respected');

const cssWithoutComments = css.replace(/\/\*[\s\S]*?\*\//g, '');
assert.equal((cssWithoutComments.match(/{/g) || []).length, (cssWithoutComments.match(/}/g) || []).length, 'CSS block braces are balanced');
assert.match(sw, /ahmed-ai-v60-omega-genesis/, 'PWA cache generation is bumped');
assert.match(sw, /styles-command-center\.css/, 'PWA precaches the new design stylesheet');
assert.equal(version.cache, 'ahmed-ai-v60-omega-genesis');
assert.equal(pkg.version, '60.1.0', 'the server/API version is V31');
assert.match(pkg.scripts.test, /tests-v27-command-center\.mjs/);
assert.match(app, /function closeWorkspaceRail\(/, 'workspace drawer behavior is kept');
assert.match(app, /function closeSidebar\(/, 'conversation drawer behavior is kept');
assert.match(app, /\$\$\('\[data-prompt\]'\)/, 'capability tiles remain real mode/prompt actions');

console.log('V27 NEURAL COMMAND CENTER: unique IDs, preserved real controls, independent transcript/composer, constrained code/tables, responsive breakpoints, reduced motion, and PWA assets passed.');
