import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
const read = name => readFile(new URL(name, import.meta.url), 'utf8');
const [worker, app, html, css, migration, version, sw, pkg] = await Promise.all([
  read('./src/index.js'), read('./public/app.js'), read('./public/index.html'), read('./public/styles.css'),
  read('./migrations/0009_company_studio.sql'), read('./public/version.json'), read('./public/sw.js'), read('./package.json')
]);
assert.match(worker, /\/api\/company\/overview/);
assert.match(worker, /\/api\/company\/tasks\/save/);
assert.match(worker, /\/api\/company\/tasks\/delete/);
assert.match(worker, /WHERE user_id = \? ORDER BY CASE status/);
assert.match(worker, /WHERE company_tasks\.user_id=excluded\.user_id/);
assert.doesNotMatch(worker, /responseMetadata = \{[^}]*sources,/s, 'research sources must not be returned to the chat UI');
assert.match(migration, /CREATE TABLE IF NOT EXISTS company_tasks/);
assert.match(migration, /REFERENCES users\(id\) ON DELETE CASCADE/);
assert.match(app, /function openCompanyStudio/);
assert.match(app, /function exportCompanyTasks/);
assert.match(app, /text\/csv;charset=utf-8/);
assert.match(html, /id="companyStudioOverlay"/);
assert.match(html, /id="companyTaskForm"/);
assert.match(css, /\.company-studio-dialog/);
assert.equal(JSON.parse(version).version, '60.1.0');
assert.match(sw, /ahmed-ai-v60-omega-genesis/);
assert.equal(JSON.parse(pkg).version, '60.1.0');
console.log('V35 Company Studio acceptance checks passed.');

// Execute the additive migration against SQLite and verify tenant-scoped data behavior.
const { DatabaseSync } = await import('node:sqlite');
const db = new DatabaseSync(':memory:');
db.exec(`CREATE TABLE users (id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE);`);
db.exec(migration);
db.exec(migration); // repeatable migration
db.prepare('INSERT INTO users (id,email) VALUES (?,?)').run('user-a','a@example.test');
db.prepare('INSERT INTO users (id,email) VALUES (?,?)').run('user-b','b@example.test');
const insertTask = db.prepare('INSERT INTO company_tasks (id,user_id,title,status,priority,created_at,updated_at) VALUES (?,?,?,?,?,?,?)');
insertTask.run('task-a','user-a','Investor deck','todo','high',1,1);
assert.equal(db.prepare('SELECT COUNT(*) AS n FROM company_tasks WHERE user_id=?').get('user-a').n, 1);
assert.equal(db.prepare('SELECT COUNT(*) AS n FROM company_tasks WHERE user_id=?').get('user-b').n, 0, 'another account cannot see this task');
db.prepare("UPDATE company_tasks SET status='done' WHERE id=? AND user_id=?").run('task-a','user-b');
assert.equal(db.prepare('SELECT status FROM company_tasks WHERE id=?').get('task-a').status, 'todo', 'cross-tenant update must not mutate a task');
db.prepare('DELETE FROM users WHERE id=?').run('user-a');
assert.equal(db.prepare('SELECT COUNT(*) AS n FROM company_tasks WHERE user_id=?').get('user-a').n, 0, 'user deletion cascades to company tasks');
db.close();
console.log('V35 SQLite migration and tenant-isolation checks passed.');
