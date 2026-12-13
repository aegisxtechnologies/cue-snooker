// Captures mockup + app + side-by-side for named screens.
//   node design/tools/capture.mjs <NN> <name> <MockupFile> [steps.json ...]
// Steps files run in order on the app page (the board seed comes first for board states).
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

const [nn, name, mockup, ...steps] = process.argv.slice(2);
const tool = resolve('design/tools/shot.mjs'), out = resolve('design/port-evidence');
const run = args => execFileSync('node', [tool, ...args], { stdio: 'inherit' });
const base = `${out}/${nn}-${name}`;
run(['page', pathToFileURL(resolve(`design/cuecloud-mockups/screens/${mockup}.dc.html`)).href, `${base}-mockup.png`]);
run(['page', process.env.APP_URL ?? 'http://127.0.0.1:5173/?evidence', `${base}-app.png`, ...(steps.length ? [steps.map(s => resolve(s)).join(',')] : [])]);
run(['side', `${base}-mockup.png`, `${base}-app.png`, `${base}-side.png`]);
