import { spawnSync } from 'node:child_process';

const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const result = spawnSync(npm, ['run', 'build'], {
  stdio: 'inherit',
  env: { ...process.env, BASE_PATH: '/pdf-utils' }
});

if (result.error) {
  console.error('GitHub Pages build could not start:', result.error);
  process.exitCode = 1;
} else {
  process.exitCode = result.status ?? 1;
}
