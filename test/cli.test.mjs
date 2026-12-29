import test from 'node:test'; import assert from 'node:assert'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { spawnSync } from 'node:child_process';
const root = path.join(import.meta.dirname, '..'), home = fs.mkdtempSync(path.join(os.tmpdir(), 'agentfilm-')), dir = path.join(home, 'projects', 'demo'); fs.mkdirSync(dir, { recursive: true });
const t0 = Date.parse('2026-01-01T00:00:00Z'); let n = 0;
const row = (role, content, more = {}) => ({ timestamp: new Date(t0 + n++ * 60e3).toISOString(), cwd: '/home/me/demo', message: { role, content }, ...more });
const text = s => [{ type: 'text', text: s }], use = (id, name, input) => [{ type: 'tool_use', id, name, input }], result = (id, content, is_error) => [{ type: 'tool_result', tool_use_id: id, content, is_error }];
const session = (id, agents) => {
  const rows = [row('user', 'Fix the login, mail me at someone@example.com, api_key=abcdef123456 ProjectX')];
  for (let i = 0; i < agents; i++) rows.push(row('assistant', use(`c${i}`, 'Agent', { description: `helper ${i}`, prompt: 'look around' })), row('user', result(`c${i}`, `Async agent launched successfully. agentId: a${i}`)));
  for (let i = 0; i < agents; i++) { // the three ways a report can arrive
    const note = `<task-notification><task-id>a${i}</task-id><status>completed</status><result>report ${i}</result></task-notification>`;
    rows.push(i % 3 === 0 ? row('user', note) : i % 3 === 1 ? row('user', `<agent-message from="a${i}">report ${i}</agent-message>`) : { ...row('user', ''), message: undefined, attachment: { type: 'queued_command', prompt: note } });
  }
  for (let i = 0; i < 6; i++) rows.push(row('assistant', use(`b${i}`, 'Bash', { command: 'ls' })), row('user', result(`b${i}`, 'boom', true)), row('assistant', text(`step ${i}`)));
  fs.writeFileSync(path.join(dir, `${id}.jsonl`), rows.map(r => JSON.stringify(r)).join('\n') + '\nnot json\n');
};
session('aaaa1111', 0); session('bbbb2222', 4); session('bbbb3333', 1);
const run = (file, args, env = {}) => spawnSync(process.execPath, [path.join(root, file), ...args], { encoding: 'utf8', input: '', env: { ...process.env, CLAUDE_CONFIG_DIR: home, ...env } });

test('extract finds every report and redacts secrets', () => {
  const out = run('src/extract.mjs', [path.join(dir, 'bbbb2222.jsonl')], { AGENTFILM_REDACT: 'projectx' }).stdout, d = JSON.parse(out), count = k => d.events.filter(e => e.kind === k).length;
  assert.equal(count('dispatch'), 4); assert.equal(count('return'), 4); assert.match(out, /helper 2\\" reported: report 2/);
  for (const secret of ['someone@example.com', 'abcdef123456', 'ProjectX']) assert.ok(!out.includes(secret), secret);
});
test('list suggests the session with the most subagents', () => {
  const r = run('cli.mjs', []); assert.equal(r.status, 0, r.stderr); assert.match(r.stdout, /★ +\d +bbbb2222/); assert.match(r.stdout, /4 subagents · 6 failures/); assert.match(r.stdout, /agentfilm bbbb2222/);
});
test('session ids: unknown and ambiguous', () => {
  assert.match(run('cli.mjs', ['zzz']).stderr, /No session starts with zzz/); assert.match(run('cli.mjs', ['bbbb']).stderr, /2 sessions start with bbbb/);
});
test('help and bad options', () => { assert.equal(run('cli.mjs', ['--help']).status, 0); assert.equal(run('cli.mjs', ['--nope']).status, 1); assert.equal(run('cli.mjs', ['--lang', 'fr']).status, 1) });
test('player script parses', () => { const html = fs.readFileSync(path.join(root, 'src/player.html'), 'utf8'); new Function(html.match(/<script>([\s\S]*)<\/script>/)[1].replace('/*DATA*/null', '{}')) });
test('player draws every kind of scene in both languages without undefined text', () => {
  const src = fs.readFileSync(path.join(root, 'src/player.html'), 'utf8').match(/<script>([\s\S]*)<\/script>/)[1];
  for (const lang of ['en', 'zh']) {
    const seen = [], ctx = new Proxy({}, { get: (o, k) => k in o ? o[k] : k === 'measureText' ? s => ({ width: String(s).length * 10 }) : k === 'fillText' ? s => seen.push(String(s)) : () => {}, set: (o, k, v) => (o[k] = v, true) });
    const el = new Proxy({}, { get: (o, k) => k in o ? o[k] : k === 'getContext' ? () => ctx : () => {}, set: (o, k, v) => (o[k] = v, true) }), window = {};
    const scenes = ['ask', 'split', 'work', 'blocked', 'partial', 'return', 'check', 'turn', 'deliver'].flatMap(kind => [['main', 'user'], ['main', 'a', 'b']].flatMap(actors => ['team', 'show'].map(effect => ({ kind, caption: 'c', say: 's', actors, minute: 1, visual: { effect, a: 'p' } }))));
    const data = { lang, title: 't', cast: [{ name: 'a', label: 'A' }, { name: 'b', label: 'B' }], minutes: 1, tools: 1, props: { p: Array(32).fill('k'.repeat(40)) }, crew: { a: 'p' }, scenes: [...scenes, { kind: 'crew', caption: 'all', actors: [], groups: [{ label: 'g', members: ['done', 'gap', 'failed', 'missing'] }] }] };
    new Function('document', 'window', 'location', 'matchMedia', 'addEventListener', 'requestAnimationFrame', src.replace('/*DATA*/null', JSON.stringify(data)))({ getElementById: () => el, documentElement: {} }, window, { search: '' }, () => ({ matches: true }), () => {}, () => {});
    for (let t = 0; t <= window.END; t += .5) window.renderAt(t);
    assert.ok(seen.length > 100); assert.deepEqual(seen.filter(s => /undefined|NaN|null/.test(s)), []);
  }
});
test('mp4 writer: boxes nest correctly and the sample offset points at the data', async () => {
  const src = fs.readFileSync(path.join(root, 'src/player.html'), 'utf8'), mp4 = new Function(src.match(/function mp4\([\s\S]*?\n}/)[0] + ';return mp4')();
  const b = Buffer.from(await mp4([{ data: new Uint8Array([1, 2, 3]), key: true }, { data: new Uint8Array([4, 5]), key: false }], new Uint8Array([1, 77, 0, 40]), 1280, 720, 30).arrayBuffer());
  const top = []; for (let i = 0; i < b.length; i += b.readUInt32BE(i)) top.push(b.toString('latin1', i + 4, i + 8)); assert.deepEqual(top, ['ftyp', 'moov', 'mdat']);
  assert.deepEqual([...b.subarray(b.readUInt32BE(b.indexOf('stco') + 12))], [1, 2, 3, 4, 5]);
});
