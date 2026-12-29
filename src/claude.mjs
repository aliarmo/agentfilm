// Ask the local `claude` command for one structured answer.
import os from 'node:os'; import { spawn } from 'node:child_process';
process.on('uncaughtException', e => { console.error(`\n${e.message}`); process.exit(1) });
const tokens = { input: 0, output: 0 }; // input includes cached tokens
export const spent = () => tokens;
export const ask = (system, input, schema, { model = 'opus', tools = '', cwd = os.tmpdir() } = {}) => new Promise((ok, fail) => {
  const p = spawn('claude', ['-p', '--model', model, '--tools', tools, ...(tools ? ['--allowedTools', tools] : []), '--strict-mcp-config', '--disable-slash-commands', '--setting-sources', '', '--no-session-persistence', '--output-format', 'json', '--system-prompt', system, '--json-schema', JSON.stringify(schema)], { cwd, stdio: ['pipe', 'pipe', 'inherit'] });
  let out = ''; p.stdout.on('data', x => out += x); p.stdin.on('error', () => {}); p.stdin.end(input); p.on('error', fail);
  p.on('close', () => {
    let r; try { const j = JSON.parse(out); r = Array.isArray(j) ? j.at(-1) : j } catch { return fail(Error(`claude gave no usable answer: ${out.slice(0, 300) || '(empty)'}`)) }
    for (const u of Object.values(r.modelUsage || {})) { tokens.input += u.inputTokens + u.cacheReadInputTokens + u.cacheCreationInputTokens; tokens.output += u.outputTokens }
    r.structured_output ? ok(r.structured_output) : fail(Error(`claude: ${String(r.result).slice(0, 300)}`));
  });
});
