const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const source = fs.readFileSync(path.join(__dirname, '..', 'src', 'app.jsx'), 'utf8');
const netlifyConfig = fs.readFileSync(path.join(__dirname, '..', 'netlify.toml'), 'utf8');

test('guest copy has no draft production notes or debug success messages', () => {
  assert.doesNotMatch(source, /provisional 3\.5|not a production template|need production confirmation|Retouched product preview|no errors|No errors/);
  assert.match(source, /Orders open \$\{EVENT\.dateLabel\}/);
});

test('welcome heading keeps its lines and italic middle line for default and edited text', () => {
  const welcome = source.slice(source.indexOf('function WelcomeScreen'), source.indexOf('function DetailsScreen'));
  const heading = welcome.match(/<GuestCopy slot="heading" fallback=[\s\S]*?\/>(?=\s*<\/h1>)/);
  assert.ok(heading, 'Welcome screen must provide its editable heading');
  const React = require('react');
  const {renderToStaticMarkup} = require('react-dom/server');
  const {transformSync} = require('esbuild');
  const compiled = transformSync('const heading = '+heading[0], {loader:'jsx'}).code;
  const element = Function('React', 'GuestCopy', compiled+'\nreturn heading;')(React, ()=>null);
  assert.equal(element.props.fallback, 'Live\ncustom\nBooth');
  for (const lines of [['Live','custom','Booth'],['Make','your','mark']]) {
    const html = renderToStaticMarkup(element.props.format(lines.join('\n')));
    assert.equal((html.match(/<br\s*\/?>/g)||[]).length, 2);
    assert.ok(html.startsWith(lines[0]+'<br'));
    assert.ok(html.endsWith(lines[2]));
    assert.match(html, new RegExp('<span[^>]*font-style:italic[^>]*>'+lines[1]+'</span>'));
  }
});

test('Nuvei personalisation exposes only top text and a fixed logo below', () => {
  assert.doesNotMatch(source, /bottomPersonalisation|bottomName|DecorationBottom|label="Bottom engraving"|both areas/);
  assert.match(source, /label=\{gift\.inputLabel\|\|\(gift\.studioProduct\?'Personalisation text':'Top engraving'\)\}/);
  assert.match(source, /Pre-engraved Nuvei logo/);
  assert.match(source, /<legend[^>]*><GuestCopy slot="font-label">\{gift\.studioProduct\?'Text font':'Engraving font'\}<\/GuestCopy><\/legend>/);
});

test('customer reviews their engraving before an irreversible submission', () => {
  assert.match(source, /Review order →/);
  assert.match(source, /Check before submitting/);
  assert.match(source, /nextDisabled={!checked \|\| submitting}/);
  assert.match(source, /reviewConfirmed: true/);
  assert.match(source, /no cancellation is allowed after submission/);
  assert.match(source, /One gift per email address/);
  assert.doesNotMatch(source, /duplicate-contact|One gift per contact number/);
});

test('does not ship the old client-side staff password or panel', () => {
  assert.doesNotMatch(source, /STAFF_PASSWORD|StaffPanel|onStaffTap|type="password"/);
});

test('every pre-submission screen has bottom Back navigation and submission blocks going back', () => {
  assert.match(source, /function StepNavigation/);
  assert.match(source, /onClick={onBack} disabled={busy}/);
  assert.equal((source.match(/<StepNavigation onBack={onBack}/g) || []).length, 4);
  assert.match(source, /if \(submissionInFlight\.current \|\| ticket\) return;/);
  assert.match(source, /onBack=\{\(\) => setReviewing\(false\)\}/);
});

test('does not put guest details into the external contact URL', () => {
  assert.doesNotMatch(source, /prefill_Name|prefill_Email|prefill_Company|contactUrl/);
  assert.match(source, /href=\{CONFIG\.CONTACT_FORM_URL\}/);
});

test('associates labels, hints and validation state with form inputs', () => {
  assert.match(source, /<label htmlFor=\{inputId\}/);
  assert.match(source, /id=\{inputId\} name=\{name\}/);
  assert.match(source, /aria-describedby=\{hint \? hintId : undefined\}/);
  assert.match(source, /aria-invalid=\{hintError \|\| undefined\}/);
  assert.match(source, /role=\{hintError \? 'alert' : undefined\}/);
});

test('exposes product and sticker selection state to assistive technology', () => {
  assert.match(source, /aria-pressed=\{selected\}/);
  assert.match(source, /aria-label=\{`\$\{gift\.name\}/);
  assert.match(source, /aria-label=\{`Letter \$\{s\.name\}`\}/);
});

test('shows a specific message for duplicate submission responses', () => {
  assert.match(source, /error\.status === 409/);
  assert.match(source, /error\.code === 'duplicate-email'/);
  assert.match(source, /This email has already been used\./);
});

test('does not persist guest details or tickets in browser storage', () => {
  assert.doesNotMatch(source, /localStorage\.(?:getItem|setItem|removeItem)\('lc\.(?:step|data|gift|pers|ticket)'/);
  assert.match(source, /const \[data, setData\] = useState\(\{ name: '', company: '', email: '', phone: '\+65' \}\)/);
});

test('does not expose a public email-enumeration request', () => {
  assert.doesNotMatch(source, /checkEmailExists|'check-email'/);
});

test('announces status and errors and moves focus after screen changes', () => {
  assert.match(source, /role="status" aria-live="polite"/);
  assert.match(source, /role="alert" aria-live="assertive"/);
  assert.match(source, /querySelector\('\.screen h1'\)\?\.focus\(\)/);
});

test('respects reduced-motion preferences and uses protected editor messages', () => {
  assert.match(html, /prefers-reduced-motion: reduce/);
  assert.match(source, /e\.origin !== window\.location\.origin/);
  assert.doesNotMatch(source, /postMessage\([^\n]+, '\*'\)/);
});

test('loads a compiled production bundle without browser Babel or CDN React', () => {
  assert.match(html, /<script src="\/app\.js" defer><\/script>/);
  assert.doesNotMatch(html, /text\/babel|unpkg\.com|react(?:-dom)?\.development\.js|babel\.min\.js/);
});

test('sets baseline browser security headers', () => {
  assert.match(netlifyConfig, /Content-Security-Policy/);
  assert.match(netlifyConfig, /frame-ancestors 'none'/);
  assert.match(netlifyConfig, /X-Frame-Options = "DENY"/);
  assert.match(netlifyConfig, /Permissions-Policy/);
  assert.match(netlifyConfig, /script-src 'self'/);
  assert.doesNotMatch(netlifyConfig, /unsafe-eval|unpkg\.com/);
});
