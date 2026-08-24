/* Headless DOM test for agent-showcase demo chat engine (polling-based) */
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

const html = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf-8');
const dom = new JSDOM(html, {
  runScripts: 'dangerously',
  pretendToBeVisual: true,
  url: 'file:///C:/Users/Administrator/agent-showcase/index.html'
});
const { window } = dom;
const { document } = window;

window.matchMedia = window.matchMedia || (() => ({ matches: false, addListener(){}, removeListener(){} }));
if (!window.requestAnimationFrame) window.requestAnimationFrame = (cb) => setTimeout(cb, 0);

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

/* poll until the chat is idle: input enabled & no typing/caret elements */
async function waitIdle(timeoutMs = 15000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    const input = document.getElementById('chatInput');
    const busyMark = document.querySelectorAll('.typing, .caret').length;
    if (!input.disabled && busyMark === 0) return true;
    await sleep(100);
  }
  return false;
}

(async () => {
  const failures = [];
  const check = (name, cond, extra = '') => {
    console.log((cond ? 'PASS' : 'FAIL') + ' | ' + name + (extra ? ' | ' + extra : ''));
    if (!cond) failures.push(name);
  };

  await sleep(300);
  check('script ran (__demoReady)', window.__demoReady === true);
  check('capability rows rendered', document.querySelectorAll('.cap-row').length === 6);
  check('suggestion chips rendered', document.querySelectorAll('.chip').length === 5);

  // wait for welcome message to finish
  await waitIdle();
  check('welcome finished, idle', document.querySelectorAll('#chatBody .msg').length >= 1);

  // 1) chip click: "你能做什么？"
  document.querySelectorAll('.chip')[0].click();
  await sleep(150);
  check('user msg appended', document.querySelectorAll('#chatBody .msg.user').length === 1);

  await waitIdle();
  const bubbles = document.querySelectorAll('#chatBody .msg:not(.user) .bubble');
  const lastBubble = bubbles[bubbles.length - 1];
  check('assistant tools shown (>=2)', lastBubble.querySelectorAll('.toolline').length >= 2,
    'tools=' + lastBubble.querySelectorAll('.toolline').length);
  const text = lastBubble.innerText || lastBubble.textContent;
  check('reply mentions capabilities', /工具|对话|文档/.test(text), text.slice(0, 36).replace(/\n/g, ' '));
  check('no caret left', lastBubble.querySelectorAll('.caret').length === 0);
  check('bold rendered (no literal **)', !/\*\*/.test(lastBubble.innerHTML), lastBubble.innerHTML.slice(0, 60));
  check('input re-enabled', !document.getElementById('chatInput').disabled);

  // 2) type + click send: "你的能力边界是什么？"
  //    (jsdom cannot dispatch synthetic KeyboardEvent to listeners; click is the equivalent real path)
  const input = document.getElementById('chatInput');
  input.value = '你的能力边界是什么？';
  document.getElementById('sendBtn').click();
  await sleep(150);
  check('2nd user msg appended', document.querySelectorAll('#chatBody .msg.user').length === 2);

  await waitIdle();
  const bubbles2 = document.querySelectorAll('#chatBody .msg:not(.user) .bubble');
  const text2 = bubbles2[bubbles2.length - 1].innerText || bubbles2[bubbles2.length - 1].textContent;
  check('boundary reply matched', /边界|授权/.test(text2), text2.slice(0, 36).replace(/\n/g, ' '));
  check('input re-enabled (2)', !input.disabled);

  // 3) fallback: gibberish
  input.value = 'asdfqwerzxcv 12345';
  document.getElementById('sendBtn').click();
  await sleep(150);
  await waitIdle();
  const bubbles3 = document.querySelectorAll('#chatBody .msg:not(.user) .bubble');
  const text3 = bubbles3[bubbles3.length - 1].innerText || bubbles3[bubbles3.length - 1].textContent;
  check('fallback reply used', /演示剧本|预设问题/.test(text3), text3.slice(0, 36).replace(/\n/g, ' '));

  // 4) duplicate-click protection: while busy, ask() is ignored
  document.querySelectorAll('.chip')[0].click();
  await sleep(150);
  document.querySelectorAll('.chip')[0].click(); // second click while busy
  await waitIdle();
  check('busy guard works (no 5th user msg)', document.querySelectorAll('#chatBody .msg.user').length === 4);

  // 5) no leftover typing indicators
  check('no typing indicators left', document.querySelectorAll('.typing').length === 0);

  console.log(failures.length === 0 ? '\nALL TESTS PASSED' : `\n${failures.length} FAILURES: ` + failures.join('; '));
  process.exit(failures.length === 0 ? 0 : 1);
})().catch(e => { console.error('TEST CRASH:', e); process.exit(2); });
