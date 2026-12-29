#!/usr/bin/env node
// List recent Claude Code sessions, suggest the most eventful one, film it. Listing and scoring are local, no model.
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import readline from 'node:readline/promises'; import { execFile, spawn, spawnSync } from 'node:child_process';
const here = import.meta.dirname, root = path.join(process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'), 'projects'), args = process.argv.slice(2), help = args.some(a => a === '-h' || a === '--help');
const li = args.findIndex(a => a.startsWith('--lang')), lang = li < 0 ? 'en' : args[li].split('=')[1] ?? args[li + 1]; if (li >= 0) args.splice(li, args[li].includes('=') ? 1 : 2);
const arg = args[0];
const SCAN = 60, SHOW = 15, MIN_EVENTS = 12, COST = 'about 2 minutes, 95k-150k input and 45k-55k output tokens';
const die = m => { console.error(m); process.exit(1) }, short = f => path.basename(f, '.jsonl').slice(0, 8);
if (args.some(a => a.startsWith('-')) || args.length > 1 || !['en', 'zh'].includes(lang)) { console.log(`Turn a Claude Code session into a pixel-art short.

  agentfilm                 list recent sessions, press Enter for the most eventful one
  agentfilm <session id>    film that session (the first few characters are enough)
  agentfilm <file.jsonl>    film that session file
  agentfilm --lang zh       captions in Chinese (default: en)

Films go to ./agentfilm-out/. Needs a logged-in claude command.
AGENTFILM_REDACT="acme,project-x" hides extra words before anything is sent.`); process.exit(help ? 0 : 1) }

const sessions = () => fs.existsSync(root) ? fs.readdirSync(root, { withFileTypes: true }).filter(d => d.isDirectory()).flatMap(d => fs.readdirSync(path.join(root, d.name)).filter(f => f.endsWith('.jsonl')).map(f => path.join(root, d.name, f))) : [];
const find = q => {
  if (q.endsWith('.jsonl')) return fs.existsSync(q) ? path.resolve(q) : die(`No such file: ${q}`);
  const hit = sessions().filter(f => path.basename(f).startsWith(q));
  return hit.length === 1 ? hit[0] : die(hit.length ? `${hit.length} sessions start with ${q}, type a few more characters:\n${hit.slice(0, 5).map(f => '  ' + path.basename(f, '.jsonl')).join('\n')}${hit.length > 5 ? '\n  …' : ''}` : `No session starts with ${q}`);
};

const slice = (file, len, tail) => { const size = fs.statSync(file).size, fd = fs.openSync(file), buf = Buffer.alloc(Math.min(len, size)); fs.readSync(fd, buf, 0, buf.length, tail ? size - buf.length : 0); fs.closeSync(fd); return buf.toString() };
// Backups and sync tools touch file times, so use the last timestamp inside the log
const lastTime = f => Date.parse(slice(f, 262144, true).match(/.*"timestamp":"([^"\\]+)"/s)?.[1]) || fs.statSync(f).mtimeMs;

// Score only what can be counted: subagents make the best pictures, then failures, then the user stepping in
const inspect = s => new Promise(ok => execFile(process.execPath, [path.join(here, 'src', 'extract.mjs'), s.file], { maxBuffer: 1e9 }, (e, out) => {
  if (e) return ok(null);
  const d = JSON.parse(out), n = k => d.events.filter(x => x.kind === k).length;
  if (d.events.length < MIN_EVENTS) return ok(null);
  const crew = n('dispatch'), fails = d.events.reduce((a, x) => a + (x.kind === 'tools' ? x.text.split('FAILED: ').length - 1 : 0), 0), turns = n('user') - 1;
  const cwd = slice(s.file, 262144).match(/"cwd":"((?:[^"\\]|\\.)*)"/)?.[1];
  ok({ ...s, min: d.stats.minutes, title: d.events[0].text.replace(/^User said: /, ''), project: cwd ? path.basename(JSON.parse(`"${cwd}"`)) : '?', live: Date.now() - s.time < 5 * 60e3,
    score: Math.min(crew, 12) * 4 + Math.min(fails, 5) * 2 + Math.min(turns, 5), why: [crew && `${crew} subagent${crew > 1 ? 's' : ''}`, fails && `${fails} failure${fails > 1 ? 's' : ''}`, turns > 0 && `${turns} follow-up${turns > 1 ? 's' : ''}`].filter(Boolean).join(' · ') });
}));
const recent = async () => {
  const all = sessions().map(file => ({ file, time: lastTime(file) })).sort((a, b) => b.time - a.time).slice(0, SCAN), out = []; let i = 0;
  await Promise.all(Array.from({ length: 6 }, async () => { while (i < all.length) { const k = i++; out[k] = await inspect(all[k]) } }));
  return out.filter(Boolean);
};

// CJK characters take two columns
const wide = c => /[\u1100-\u115f\u2e80-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe6f\uff00-\uff60\uffe0-\uffe6]|\p{Extended_Pictographic}/u.test(c) ? 2 : 1;
const fit = (s, n) => { let o = '', w = 0; for (const c of s) { if (w + wide(c) > n) break; o += c; w += wide(c) } return o + ' '.repeat(n - w) };
const ago = t => { const m = (Date.now() - t) / 60e3; return m < 60 ? `${Math.round(m)}m ago` : m < 1440 ? `${Math.round(m / 60)}h ago` : `${Math.round(m / 1440)}d ago` };
const choose = async () => {
  const all = await recent(), list = all.slice(0, SHOW); if (!list.length) die(`No session long enough to film in ${root}`);
  const best = all.filter(s => !s.live).reduce((a, s) => !a || s.score > a.score ? s : a, null);
  if (best && !list.includes(best)) list.push(best);
  console.log(`\nRecent sessions (very short ones are left out)\n`);
  list.forEach((s, i) => console.log(`${s === best ? '★' : ' '} ${String(i + 1).padStart(2)}  ${short(s.file)}  ${fit(ago(s.time), 9)} ${fit(s.project, 16)} ${fit(s.title, 38)} ${s.min} min${s.why && ' · ' + s.why}${s.live ? ' · still running' : ''}`));
  if (best) console.log(`\n★ Most eventful: ${list.indexOf(best) + 1} (${best.why || 'latest session long enough'})`);
  if (!process.stdin.isTTY) { console.log(`\nTo film one: agentfilm ${short((best || list[0]).file)}`); process.exit() }
  console.log(`A film takes ${COST}. A digest of the session (common secret formats and emails removed) goes to your own Claude account.`);
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout }); rl.on('SIGINT', () => process.exit(130));
  const a = (await rl.question(`\nNumber or session id${best ? ', Enter for ★' : ''}, q to quit: `)).trim(); rl.close();
  if (a === 'q' || (!a && !best)) process.exit();
  if (!a) return best.file;
  if (/^\d{1,2}$/.test(a)) return list[a - 1]?.file ?? die(`There is no number ${a}`);
  return find(a);
};

const file = arg ? find(arg) : await choose();
if (spawnSync('claude', ['--version']).error) die('The claude command was not found. Install Claude Code and log in first.');
const base = path.resolve('agentfilm-out', short(file)); let out = base;
for (let i = 2; fs.existsSync(out); i++) out = `${base}-${i}`;
console.log(`\nFilming ${short(file)}: ${COST}`);
const t0 = Date.now(), code = await new Promise(ok => spawn(process.execPath, [path.join(here, 'src', 'make.mjs'), file, out], { stdio: 'inherit', env: { ...process.env, FILM_LANG: lang } }).on('close', ok));
if (code) die(`\nNo film this time, see the message above. Partial files are in ${out}`);
const used = ['script', 'art', 'crew'].map(f => JSON.parse(fs.readFileSync(path.join(out, f + '.json'))).tokens), k = side => Math.round(used.reduce((a, t) => a + t[side], 0) / 1000) + 'k', page = path.join(out, 'index.html');
console.log(`\nDone in ${Math.round((Date.now() - t0) / 1000)}s, ${k('input')} input + ${k('output')} output tokens\n${page}\nWatch it once before you share it: redaction is best effort.`);
if (process.stdout.isTTY) { const [c, ...a] = { darwin: ['open'], win32: ['cmd', '/c', 'start', ''] }[process.platform] || ['xdg-open']; spawn(c, [...a, page], { stdio: 'ignore', detached: true }).on('error', () => {}).unref() }
