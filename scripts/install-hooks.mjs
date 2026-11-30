import { execFileSync } from 'node:child_process';

if (process.env.CI) {
  process.exit(0);
}

try {
  execFileSync('git', ['rev-parse', '--show-toplevel'], { stdio: 'ignore' });
  execFileSync('git', ['config', 'core.hooksPath', '.githooks'], { stdio: 'ignore' });
  console.log(
    'Git hooks installed: formatting before commits and full verification before pushes.'
  );
} catch {
  // Installing dependencies outside a Git checkout is supported.
}
