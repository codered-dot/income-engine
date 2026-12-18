export function parseCliArgs(argv = process.argv) {
  const flags = {};
  const positionals = [];
  const args = argv.slice(2);
  for (let i = 0; i < args.length; i += 1) {
    const a = args[i];
    if (!a.startsWith('--')) { positionals.push(a); continue; }
    const body = a.slice(2);
    if (body.includes('=')) {
      const idx = body.indexOf('=');
      flags[body.slice(0, idx)] = body.slice(idx + 1);
      continue;
    }
    if (body.startsWith('no-')) {
      flags[body] = true;
      flags[body.slice(3)] = false;
      continue;
    }
    const next = args[i + 1];
    if (next !== undefined && !next.startsWith('--')) {
      flags[body] = next;
      i += 1;
    } else {
      flags[body] = true;
    }
  }
  return { flags, positionals };
}
