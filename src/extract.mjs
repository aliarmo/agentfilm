// Session log -> numbered, redacted event list. Runs locally, no model. Usage: node extract.mjs <session.jsonl> > digest.json
// AGENTFILM_REDACT="acme,project-x" also hides those words and any link that contains them.
import fs from 'node:fs';
const file = process.argv[2], subDir = file.replace(/\.jsonl$/, '') + '/subagents';
const read = f => fs.readFileSync(f, 'utf8').split('\n').flatMap(l => { try { return [JSON.parse(l)] } catch { return [] } });
const own = (process.env.AGENTFILM_REDACT || '').split(',').map(w => w.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).filter(Boolean).join('|');
const hideOwn = s => own ? s.replace(new RegExp(`https?://[^\\s)|"']*(?:${own})[^\\s)|"']*`, 'gi'), '[link]').replace(new RegExp(own, 'gi'), '[hidden]') : s;
const redact = s => hideOwn(s).replace(/\/(?:Users|home)\/[^/\s"']+/g, '~').replace(/\/private\/tmp\/[^\s"')]+/g, '[temp file]').replace(/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g, '[secret]')
  .replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, '[email]').replace(/\b(?:sk-|gh[pousr]_|xox[abp]-|AKIA|eyJ)[\w.-]{10,}/g, '[secret]')
  .replace(/((?:token|secret|password|api[_-]?key)["']?\s*[:=]\s*["']?)[^\s"',]{6,}/gi, '$1[secret]').replace(/\b(Bearer\s+)[\w.~+/-]{12,}=*/gi, '$1[secret]');
const clip = (s, n) => { s = redact(s).replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n * .7) + ' … ' + s.slice(-n * .3) : s };
const REPORT = 2400; // subagent reports: cut too short, a detail loses the heading that says what it is about
const textOf = c => typeof c === 'string' ? c : (c || []).map(b => b.type === 'text' ? b.text : '').join('\n');
const resultText = b => typeof b.content === 'string' ? b.content : textOf(b.content);

// Messages that arrive while the main agent is busy (user interjections, subagent reports) are stored as queued_command attachments
const rows = read(file).map(r => r.attachment?.type === 'queued_command' ? { ...r, message: { role: 'user', content: r.attachment.prompt } } : r).filter(r => r.timestamp && !r.isSidechain && r.message);
const events = [], agentName = {}, calls = {}, returned = new Set();
let bag = null, total = 0;
const flush = () => { if (!bag) return; events.push({ t: bag.t, kind: 'tools', text: 'Main agent used tools: ' + Object.entries(bag.n).map(([k, v]) => `${k}×${v}`).join(', ') + (bag.notes.length ? '. ' + bag.notes.join('; ') : '') }); bag = null };
const add = (t, kind, text) => { flush(); events.push({ t, kind, text }) };
const giveBack = (t, id, text) => { if (returned.has(id)) return; returned.add(id); add(t, 'return', `Subagent "${agentName[id] || id}" reported: ${text}`) };

for (const r of rows) {
  const t = Date.parse(r.timestamp), c = r.message.content;
  if (r.message.role === 'assistant') for (const b of Array.isArray(c) ? c : []) {
    if (b.type === 'text' && b.text.trim()) add(t, 'say', 'Main agent said: ' + clip(b.text, 900));
    if (b.type !== 'tool_use') continue;
    total++; calls[b.id] = b;
    if (['Agent', 'Task'].includes(b.name)) { agentName[b.id] = b.input.description; add(t, 'dispatch', `Sent out subagent "${b.input.description}": ${clip(b.input.prompt || '', 220)}`) }
    else { bag ??= { t, n: {}, notes: [] }; bag.n[b.name] = (bag.n[b.name] || 0) + 1 }
  } else {
    for (const b of Array.isArray(c) ? c : []) if (b.type === 'tool_result') {
      const call = calls[b.tool_use_id], out = resultText(b); if (!call) continue;
      if (['Agent', 'Task'].includes(call.name)) { const id = out.match(/agentId: (\w+)/)?.[1]; if (id) agentName[id] = call.input.description; if (!/launched successfully|was delivered to you as a message from/.test(out)) giveBack(t, id || b.tool_use_id, clip(out, REPORT)) }
      else if (b.is_error) { bag ??= { t, n: {}, notes: [] }; bag.notes.push('FAILED: ' + clip(out, 220)) }
      else if (call.name === 'Bash' && /\b(test|vitest|jest|pytest|bench)\b/.test(call.input.command)) { bag ??= { t, n: {}, notes: [] }; bag.notes.push('Test output: ' + clip(out, 260)) }
    }
    const s = textOf(c), msg = s.match(/<agent-message from="(\w+)">([\s\S]*)/);
    // Background subagents can also report through a task notification
    const id = s.match(/<task-notification>[\s\S]*?<task-id>(\w+)<\/task-id>/)?.[1], done = s.match(/<result>([\s\S]*?)<\/result>/)?.[1], status = s.match(/<status>(\w+)<\/status>/)?.[1];
    if (id && agentName[id] && (done || status !== 'completed') && !/was delivered to you as a message from/.test(done)) giveBack(t, id, (status === 'completed' ? '' : `Status ${status}. `) + clip(done || '', REPORT));
    else if (msg) giveBack(t, msg[1], clip(msg[2].split('</agent-message>')[0].replace(/^\s*\[Subagent hand-back\][\s\S]*?(?=\n\s*\n|\n {2,})/, ''), REPORT));
    else if (/interrupted by user/.test(s)) add(t, 'user', 'User interrupted the main agent');
    else if (s.trim() && !r.isMeta && !/^\s*(<|Base directory|Launching|Caveat|This session is being)/.test(s)) add(t, 'user', 'User said: ' + clip(s, 700));
  }
}
flush();
const start = events.findIndex(e => e.kind === 'user'), ev = events.slice(Math.max(0, start));
let active = 0; ev.forEach((e, i) => { active += i ? Math.min(e.t - ev[i - 1].t, 15 * 60e3) : 0; e.min = +(active / 60e3).toFixed(1); e.id = 'E' + (i + 1) });
ev.forEach(e => delete e.t);
const subs = fs.existsSync(subDir) ? fs.readdirSync(subDir, { recursive: true }).filter(f => f.endsWith('.jsonl') && f.includes('agent-')).map(f => {
  const n = read(`${subDir}/${f}`).flatMap(r => Array.isArray(r.message?.content) ? r.message.content : []).filter(b => b.type === 'tool_use').length;
  return { name: agentName[f.match(/agent-(\w+)\.jsonl/)[1]] || '(unknown)', tools: n } }) : [];
const subTools = subs.reduce((a, s) => a + s.tools, 0);
const stats = { minutes: Math.round(active / 60e3), tools: total + subTools, mainTools: total, subagentTools: subTools, subagentCount: subs.length, userMessages: ev.filter(e => e.kind === 'user').length, subagents: subs };
console.log(JSON.stringify({ stats, events: ev }, null, 1));
