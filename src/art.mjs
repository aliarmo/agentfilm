// Script -> art: props and staging. A model paints each prop cell by cell, another model that has not seen the brief guesses what it is.
// A wrong guess means one redraw; a second wrong guess drops the prop. Usage: node art.mjs digest.json script.json > art.json
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import zlib from 'node:zlib'; import { ask, spent } from './claude.mjs';
const [d, s] = process.argv.slice(2, 4).map(f => JSON.parse(fs.readFileSync(f)));
const PAL = { k: '#23303a', w: '#f4ecd8', y: '#f2c14e', b: '#3d7ea6', g: '#4f9d69', r: '#d1495b', e: '#8d99a0', o: '#ef8a3c', n: '#7d4f2a', s: '#f0c39a', l: '#a9d3dc', p: '#7a5c99' };
const str = { type: 'string' }, obj = (required, properties) => ({ type: 'object', required, properties }), arr = items => ({ type: 'array', items });
const by = Object.fromEntries(d.events.map(e => [e.id, e.text]));
const board = await ask(`You are the art director of a pixel-art short. The script is final. Pick the props and the staging of every scene. Goal: with all captions hidden, a viewer can still roughly guess what the story is about and what happens in each scene.
props: 4-7 props for the whole film. Each is one concrete thing or small scene that is recognisable at a glance ("a pelican riding a bicycle", "an old telephone receiver", "a thief running off with a money bag"). Draw things that belong to this story, never symbols that fit anywhere: no documents, computers, light bulbs, gears, speech bubbles, magnifiers or question marks. Turn abstract ideas into physical objects. Reusing one thing across scenes helps the viewer follow; the first prop is the star of the film. No real people, no company logos, no text in the picture. draw describes shape, pose, colours and the most recognisable feature.
crew: give each subagent that appears a small prop for what it is responsible for, easy to tell apart; copy name exactly from actors, prop is an id from props. These also go into props and do not count towards the 4-7; subagents with the same job (e.g. several judges) may share one. Use an empty array if there are no subagents.
visuals: one per scene, same order. effect is one of:
- show a / build a piece by piece / inspect a under a magnifier / broken: a cracks, total failure / gap: a has a missing piece, incomplete
- swap: old a is overturned and replaced by b / versus: a against b, score holds both scores, the winner jumps
- number: from is crossed out and becomes to (from may be empty, which just reveals to); a is what the number is about
- tally: how many of a batch are good and bad: good, bad are counts, a is what is counted
- team: subagents take the stage with their props and routes. Always use it for split, work, return, blocked and partial scenes with subagents
Do not repeat the same effect with the same prop in neighbouring scenes. Numbers in the picture must already be in that scene's caption or say, as digits. The picture must not be more dramatic than the caption: if there are only gaps, do not use broken. gap means part of the result is missing or unknown; a finished result with small flaws is not a gap, use inspect or show.`,
  JSON.stringify({ title: s.title, scenes: s.scenes.map(c => ({ kind: c.kind, caption: c.caption, say: c.say, actors: c.actors, evidence: c.evidence.map(id => (by[id] || '').slice(0, 260)) })) }),
  obj(['props', 'crew', 'visuals'], { crew: arr(obj(['name', 'prop'], { name: str, prop: str })), props: arr(obj(['id', 'name', 'draw'], { id: str, name: str, draw: str })), visuals: arr(obj(['effect'], { effect: { enum: ['show', 'build', 'inspect', 'broken', 'gap', 'swap', 'versus', 'number', 'tally', 'team'] }, a: str, b: str, from: str, to: str, score: arr({ type: 'number' }), good: { type: 'integer' }, bad: { type: 'integer' } })) }));

const crcChunk = (t, b) => { const x = Buffer.concat([Buffer.from(t), b]), h = Buffer.alloc(4), c = Buffer.alloc(4); h.writeUInt32BE(b.length); c.writeUInt32BE(zlib.crc32(x)); return Buffer.concat([h, x, c]) };
function png(rows, k = 12) {
  const W = 40 * k, H = 32 * k, raw = Buffer.alloc((W * 3 + 1) * H), head = Buffer.alloc(13);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const c = PAL[rows[y / k | 0][x / k | 0]] || '#dfcda6'; for (let i = 0; i < 3; i++) raw[y * (W * 3 + 1) + 1 + x * 3 + i] = parseInt(c.slice(1 + i * 2, 3 + i * 2), 16) }
  head.writeUInt32BE(W, 0); head.writeUInt32BE(H, 4); head[8] = 8; head[9] = 2;
  return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), crcChunk('IHDR', head), crcChunk('IDAT', zlib.deflateSync(raw)), crcChunk('IEND', Buffer.alloc(0))]);
}
const painter = 'You are a pixel artist. Draw on a character grid 40 wide and 32 high: exactly 32 rows of exactly 40 characters, . is transparent. Colours: k dark navy, w cream, y yellow, b blue, g green, r red, e grey, o orange, n brown, s skin, l light blue, p purple. The background is a pale sand floor, so separate the subject with a dark outline. Fill the frame, make the silhouette recognisable at a glance, stress the most recognisable feature, no text.';
async function paint(p) {
  const tries = [];
  for (let n = 0; n < 2; n++) try {
    const { rows } = await ask(painter, `Draw: ${p.name}. ${p.draw}` + (n ? `\nSomeone looked at your last version and saw "${tries[0]?.guess || 'an incomplete picture'}". Draw it in a more recognisable way.` : ''), obj(['rows'], { rows: arr(str) }), { model: 'sonnet' });
    const grid = Array.from({ length: 32 }, (_, y) => (rows[y] || '').replace(/[^kwybgreonslp]/g, '.').padEnd(40, '.').slice(0, 40));
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'prop-')); fs.writeFileSync(dir + '/image.png', png(grid));
    const { guess } = await ask('You only look at a picture and honestly say what you see. If you cannot tell, say so.', 'Open image.png in the current directory with the Read tool and say in one sentence what it shows.', obj(['guess'], { guess: str }), { model: 'sonnet', tools: 'Read', cwd: dir });
    const { same } = await ask('Decide whether the viewer recognised the main subject. True if the subject is right, even if details differ.', `Intended: ${p.name}\nViewer said: ${guess}`, obj(['same'], { same: { type: 'boolean' } }), { model: 'sonnet' });
    tries.push({ guess, same }); if (same) return { ...p, grid, tries };
  } catch (e) { tries.push({ guess: '', same: false, error: e.message.slice(0, 120) }) }
  return { ...p, tries };
}
const props = await Promise.all(board.props.slice(0, 14).map(paint)), ok = new Set(props.filter(p => p.grid).map(p => p.id));

// Fall back when staging breaks a rule: unusable prop -> another prop or the plain template; number not in the caption -> just show the prop
const nums = t => (String(t).replace(/(\d),(?=\d{3})/g, '$1').match(/\d+(\.\d+)?/g) || []).map(Number), dropped = [];
const visuals = s.scenes.map((c, i) => {
  const helpers = c.actors.some(a => a !== 'main' && a !== 'user'), v = helpers && ['split', 'work', 'return', 'blocked', 'partial'].includes(c.kind) ? { effect: 'team' } : board.visuals[i] || { effect: 'team' }, back = (why, r) => (dropped.push(`scene ${i + 1} ${v.effect}: ${why}`), r);
  if (v.effect === 'team') return helpers || !ok.size ? v : { effect: 'show', a: [...ok][0] };
  if (!ok.has(v.a)) return back('prop was not recognisable', ok.size ? { effect: 'show', a: [...ok][0] } : { effect: 'team' });
  const show = { effect: 'show', a: v.a }, seen = new Set(nums(c.caption + ' ' + (c.say || '')));
  if (['swap', 'versus'].includes(v.effect) && !ok.has(v.b)) return back('second prop was not recognisable', show);
  const used = { number: [...nums(v.from || ''), ...nums(v.to || '')], versus: v.score || [], tally: [v.good, v.bad].filter(Boolean) }[v.effect] || [];
  if (v.effect === 'number' && !nums(v.to || '').length || v.effect === 'tally' && !used.length) return back('no numbers given', show);
  // tally may derive the other half from "M of N"
  const okNum = n => seen.has(n) || v.effect === 'tally' && [...seen].some(a => [...seen].some(b => a - b === n));
  return used.every(okNum) ? v : back('number is not in the caption', show);
});
const crew = Object.fromEntries(board.crew.filter(c => ok.has(c.prop)).map(c => [c.name, c.prop]));
console.log(JSON.stringify({ props, crew, visuals, dropped, tokens: spent() }, null, 1));
