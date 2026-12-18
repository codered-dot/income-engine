import fs from 'node:fs';

let src = fs.readFileSync('stream/v3-edit-runner.mjs', 'utf8');
const bt = String.fromCharCode(96);
let lines = src.split('\n');
const vfIdx = lines.findIndex((l) => l.includes('const vf = '));
if (vfIdx < 0) throw new Error('vf line not found');
lines[vfIdx] = "    const vf = " + bt + "crop=${r.w}:${r.h}:${r.x}:${r.y},scale=${width}:${height}:flags=lanczos,setsar=1,fps=${fps},zoompan=z='min(zoom+${zoomStep},1.14)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=1:s=${width}x${height}:fps=${fps},setpts=(PTS-STARTPTS)/${spd},fps=${fps},${lutExpr},format=yuv420p" + bt + ";";
const vfLine = lines.findIndex((l) => l.includes("'-vf', vf, '-af', af,"));
if (vfLine < 0) throw new Error('vf arg line not found');
lines[vfLine] = lines[vfLine].replace("'-vf', vf, '-af', af,", "'-vf', vf, '-af', af, '-t', String(cut.duration_s),");
src = lines.join('\n');
const start = src.indexOf('  const filterComplex =');
const end = src.indexOf('\n}\n\nfunction extractBadgedBrightThumb');
if (start < 0 || end < 0) throw new Error('filter block not found');
const newBlock = [
  "  const filterComplex = " + bt + "[0:v]ass='${escAss}',fps=${fps},setsar=1,format=yuv420p[vmain];${audioChain}" + bt + ";",
  "  execFileSync('ffmpeg', [",
  "    ...inputs,",
  "    '-filter_complex', filterComplex,",
  "    '-map', '[vmain]', '-map', '[aout]', '-r', String(fps),",
  "    '-c:v', 'libx264', '-preset', 'veryfast', '-profile:v', 'high', '-b:v', `${bitrateKbps}k`,",
  "    '-minrate', `${minRateKbps}k`, '-maxrate', `${maxRateKbps}k`, '-bufsize', `${bufSizeKbps}k`,",
  "    '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', outPath",
  "  ], { stdio: 'inherit' });",
  "  execFileSync('ffmpeg', [",
  "    '-y', '-v', 'error', '-f', 'concat', '-safe', '0', '-i', listPath,",
  "    '-filter_complex', " + bt + "[0:v]ass='${escAss}',fps=${fps},setsar=1,format=yuv420p[vref]" + bt + ",",
  "    '-map', '[vref]', '-an', '-r', String(fps), '-t', '20',",
  "    '-c:v', 'ffv1', '-level', '3', '-g', '1', resolvedRef",
  "  ], { stdio: 'inherit' });"
].join('\n');
src = src.slice(0, start) + newBlock + src.slice(end);
fs.writeFileSync('stream/v3-edit-runner.mjs', src);
console.log('patched');
