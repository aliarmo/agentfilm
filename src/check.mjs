// Check a script against its events: ids exist, numbers have a source, time moves forward, text fits. Returns a list of problems.
import { lang, L } from './lang.mjs';
const nums = s => (s.replace(/(\d),(?=\d{3})/g, '$1').match(/\d+(\.\d+)?/g) || []).map(Number);
export function check(d, s) {
  const by = Object.fromEntries(d.events.map(e => [e.id, e])), stat = new Set(Object.values(d.stats).filter(v => typeof v === 'number')), cast = new Set(s.cast.map(c => c.name)), out = [];
  let prev = 0;
  if ([...s.title].length > L.title) out.push(`title has ${[...s.title].length} characters, limit ${L.title}`);
  for (const c of s.cast) if ([...c.label].length > L.label) out.push(`label "${c.label}" has ${[...c.label].length} characters, limit ${L.label}`);
  s.scenes.forEach((c, i) => {
    const at = `scene ${i + 1}`, ev = c.evidence.map(id => by[id]).filter(Boolean), words = c.caption + ' ' + (c.say || '');
    if (!ev.length || ev.length < c.evidence.length) return out.push(`${at}: cites an event that does not exist`);
    const ok = new Set([0, ...stat, ...nums(ev.map(e => e.text).join(' ')), ...Object.values(Object.groupBy(ev, e => e.kind)).map(a => a.length)]);
    for (const n of nums(words)) if (!ok.has(n)) out.push(`${at}: number ${n} is not in the cited events`);
    const spelled = lang === 'en' && words.match(/\b(two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|dozens?)\b/i); if (spelled) out.push(`${at}: write "${spelled[0]}" as digits`);
    if ([...c.caption].length > L.caption) out.push(`${at}: caption has ${[...c.caption].length} characters, limit ${L.caption}`);
    if (c.say && [...c.say].length > L.say) out.push(`${at}: say has ${[...c.say].length} characters, limit ${L.say}`);
    for (const a of c.actors) if (!['main', 'user'].includes(a) && !cast.has(a)) out.push(`${at}: actor "${a}" is not in cast`);
    if (!c.evidence.includes(c.at)) return out.push(`${at}: "at" is not in evidence`);
    const now = +c.at.slice(1); if (now < prev) out.push(`${at}: goes back in time, ${c.at} is before E${prev}`); prev = now;
  });
  return out;
}
