import fs from 'node:fs';
const p = 'stream/v3-edit-runner.mjs';
let s = fs.readFileSync(p, 'utf8');
const oldCadence = 'loudnorm=I=-14.0:TP=-1.5:LRA=7.0,alimiter=limit=0.78:level=disabled:asc=true';
const newCadence = 'loudnorm=I=-14.0:TP=-2.0:LRA=7.0,alimiter=limit=0.60:level=disabled:asc=true';
const before = s.split(oldCadence).length - 1;
s = s.split(oldCadence).join(newCadence);
fs.writeFileSync(p, s);
console.log('replaced', before);
