// Session log -> one self-contained HTML film. Usage: node make.mjs <session.jsonl> <outDir>
import fs from 'node:fs'; import path from 'node:path'; import { spawnSync } from 'node:child_process'; import { lang } from './lang.mjs';
const [session, out] = process.argv.slice(2), here = import.meta.dirname, at = f => path.join(out, f), load = f => JSON.parse(fs.readFileSync(at(f)));
const step = (n, what, script, args, to) => {
  console.error(`  ${n}/4 ${what}…`);
  const r = spawnSync(process.execPath, [path.join(here, script), ...args], { maxBuffer: 1e9, stdio: ['ignore', 'pipe', 'inherit'] });
  if (r.status !== 0) process.exit(1);
  fs.writeFileSync(at(to), r.stdout);
};
fs.mkdirSync(out, { recursive: true });
step(1, 'reading the session', 'extract.mjs', [session], 'digest.json');
step(2, 'writing the script', 'direct.mjs', [at('digest.json')], 'script.json');
step(3, 'painting props (slowest step)', 'art.mjs', [at('digest.json'), at('script.json')], 'art.json');
step(4, 'gathering the crew', 'crew.mjs', [at('digest.json'), at('script.json')], 'crew.json');
const s = load('script.json'), art = load('art.json'), crew = load('crew.json');
// The page only gets what is drawn. The event list and evidence stay in the local json files.
const data = JSON.stringify({ lang, title: s.title, cast: s.cast, minutes: s.stats.minutes, tools: s.stats.tools, props: Object.fromEntries(art.props.filter(p => p.grid).map(p => [p.id, p.grid])), crew: art.crew,
  scenes: [...s.scenes.map(({ kind, caption, say, actors, minute }, i) => ({ kind, caption, say, actors, minute, visual: art.visuals[i] })), ...(crew.groups.length ? [{ kind: 'crew', caption: crew.caption, actors: [], groups: crew.groups }] : [])] }).replace(/</g, '\\u003c');
fs.writeFileSync(at('index.html'), fs.readFileSync(path.join(here, 'player.html'), 'utf8').replace('/*DATA*/null', () => data));
