import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const workflow = await readFile(new URL('./.github/workflows/ahmed-autopilot.yml', import.meta.url), 'utf8');
const pkg = JSON.parse(await readFile(new URL('./package.json', import.meta.url), 'utf8'));

assert.ok(workflow.includes('cron: "*/5 * * * *"'), 'five-minute schedule must remain enabled');
assert.match(workflow, /cancel-in-progress:\s*false/);
assert.match(workflow, /NETLIFY_BUILD_HOOK:\s*\$\{\{\s*secrets\.NETLIFY_BUILD_HOOK\s*\}\}/);
assert.match(workflow, /curl --fail-with-body[^\n]*--request POST "\$NETLIFY_BUILD_HOOK"/);
assert.match(workflow, /netlify_result=build-triggered/);
assert.match(workflow, /git-auto-deploy-required/);
assert.match(workflow, /NETLIFY_RESULT:/);
assert.match(workflow, /CLOUDFLARE_API_TOKEN is not configured/);
assert.match(pkg.scripts.test, /tests-v60-autopilot-deploy\.mjs/);

console.log('PASS: five-minute Autopilot schedule is protected from cancelling its active run.');
console.log('PASS: successful validated merges request a Netlify production build when its hook is configured.');
console.log('PASS: missing Netlify hook is reported honestly and requires Git-based auto deploy.');
console.log('PASS: Cloudflare deployment remains independently guarded by its token.');
console.log('PASS: owner notification includes the Netlify deployment trigger status.');
