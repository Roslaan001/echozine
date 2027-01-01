import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { runInNewContext } from 'node:vm';

const cspPattern = /<meta http-equiv="Content-Security-Policy" content="([^"]+)"\s*\/>/;
const frameProtectionPattern = /<script>([\s\S]*?)<\/script>/;

for (const page of ['index.html', 'privacy.html', 'terms.html']) {
  test(`${page} includes browser security policy`, async () => {
    const html = await readFile(new URL(`../public/${page}`, import.meta.url), 'utf8');
    const policy = html.match(cspPattern)?.[1];
    const frameProtection = html.match(frameProtectionPattern)?.[1];
    assert.ok(policy, 'CSP meta policy is present');
    assert.ok(frameProtection, 'early frame-protection script is present');
    for (const directive of [
      "default-src 'self'",
      "base-uri 'self'",
      "object-src 'none'",
      "script-src 'self'",
      "frame-src 'none'",
      'https://*.backend.amplify.app',
      'https://*.execute-api.us-east-2.amazonaws.com',
    ]) assert.ok(policy.includes(directive), `policy includes ${directive}`);
    const frameProtectionHash = createHash('sha256').update(frameProtection).digest('base64');
    assert.ok(policy.includes(`'sha256-${frameProtectionHash}'`), 'CSP permits only the exact frame-protection inline script');
    assert.ok(!policy.includes('frame-ancestors'), 'meta CSP does not claim to enforce frame-ancestors');
    assert.match(html, /<meta name="referrer" content="strict-origin-when-cross-origin"\s*\/>/);
  });
}

test('frame protection leaves a top-level page visible', async () => {
  const html = await readFile(new URL('../public/index.html', import.meta.url), 'utf8');
  const source = html.match(frameProtectionPattern)?.[1];
  assert.ok(source);
  const document = { documentElement: { style: { display: '' } } };
  const window = { top: null, self: null, location: { href: 'https://echozine.amplify.app/' } };
  window.top = window;
  window.self = window;
  runInNewContext(source, { window, document });
  assert.equal(document.documentElement.style.display, '');
});

test('frame protection hides the page and attempts to escape an iframe', async () => {
  const html = await readFile(new URL('../public/index.html', import.meta.url), 'utf8');
  const source = html.match(frameProtectionPattern)?.[1];
  assert.ok(source);
  const document = { documentElement: { style: { display: '' } } };
  const parentWindow = { location: null };
  const window = { top: parentWindow, self: {}, location: { href: 'https://echozine.amplify.app/' } };
  runInNewContext(source, { window, document });
  assert.equal(document.documentElement.style.display, 'none');
  assert.equal(parentWindow.location, window.location.href);
});
