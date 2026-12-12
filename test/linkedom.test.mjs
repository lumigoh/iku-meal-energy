// Pins what linkedom's MutationObserver reports, because the zero-mutation tests (P6, M6 and M7)
// rely on it. Resolved in M0 (PLAN §9): every DOM write gives at least one record and reads give
// none, so "a second process(card) records 0 mutation records" can use linkedom directly.
// Quirks (see README): no 'characterData' records (text writes arrive as 'childList'), childList
// records target the observed root, and a class change gives two records.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseHTML } from 'linkedom';

const HTML = '<html><body><div id="a" title="t"><span>x</span><i>y</i><p><em>deep</em></p></div></body></html>';

async function recordsFor(op) {
  const { document, MutationObserver } = parseHTML(HTML);
  const records = [];
  const observer = new MutationObserver((list) => records.push(...list));
  observer.observe(document.body, { childList: true, attributes: true, characterData: true, subtree: true });
  op(document);
  await new Promise((resolve) => setTimeout(resolve, 0));
  records.push(...observer.takeRecords());
  observer.disconnect();
  return records;
}

const $ = (d, s) => d.querySelector(s);

const WRITES = {
  // attributes
  'setAttribute': (d) => $(d, '#a').setAttribute('class', 'k'),
  'setAttribute to the same value': (d) => $(d, '#a').setAttribute('title', 't'),
  'removeAttribute': (d) => $(d, '#a').removeAttribute('title'),
  'classList.add': (d) => $(d, '#a').classList.add('k'),
  'className': (d) => { $(d, '#a').className = 'k'; },
  'title property': (d) => { $(d, '#a').title = 'q'; },
  'dataset': (d) => { $(d, '#a').dataset.x = '1'; },
  'style': (d) => { $(d, '#a').style.color = 'red'; },
  'attribute deep in the subtree': (d) => $(d, 'em').setAttribute('x', '1'),
  // childList
  'appendChild': (d) => $(d, '#a').appendChild(d.createElement('b')),
  'append text': (d) => $(d, '#a').append('t'),
  'insertAdjacentElement': (d) => $(d, '#a').insertAdjacentElement('afterbegin', d.createElement('b')),
  're-append a node already in place': (d) => $(d, '#a').appendChild($(d, 'p')),
  'insertBefore (move)': (d) => $(d, '#a').insertBefore($(d, 'p'), $(d, 'span')),
  'remove': (d) => $(d, 'span').remove(),
  'replaceWith': (d) => $(d, 'span').replaceWith(d.createElement('b')),
  'innerHTML': (d) => { $(d, '#a').innerHTML = '<b>1</b>'; },
  'replaceChildren': (d) => $(d, '#a').replaceChildren(),
  // character data
  'Text.data': (d) => { $(d, 'span').firstChild.data = 'z'; },
  'Text.nodeValue': (d) => { $(d, 'span').firstChild.nodeValue = 'z'; },
  'Element.textContent': (d) => { $(d, 'span').textContent = 'z'; },
  'text deep in the subtree': (d) => { $(d, 'em').firstChild.data = 'z'; },
};

for (const [name, op] of Object.entries(WRITES)) {
  test(`linkedom MutationObserver records a write: ${name}`, async () => {
    assert.ok((await recordsFor(op)).length > 0);
  });
}

test('linkedom MutationObserver records nothing for reads', async () => {
  const records = await recordsFor((d) => {
    $(d, '#a').getAttribute('title');
    $(d, '#a').classList.contains('k');
    void $(d, 'span').textContent;
    void $(d, '#a').outerHTML;
    d.querySelectorAll('*');
  });
  assert.equal(records.length, 0);
});

test('linkedom MutationObserver reports childList and attributes record types', async () => {
  assert.deepEqual([...new Set((await recordsFor((d) => $(d, '#a').appendChild(d.createElement('b')))).map((r) => r.type))], ['childList']);
  assert.deepEqual([...new Set((await recordsFor((d) => $(d, '#a').setAttribute('x', '1'))).map((r) => r.type))], ['attributes']);
});

test('linkedom quirk: a text write is reported as childList, not characterData', async () => {
  // If this starts failing, linkedom has gained characterData records: update the README note.
  const types = (await recordsFor((d) => { $(d, 'span').firstChild.data = 'z'; })).map((r) => r.type);
  assert.ok(!types.includes('characterData'));
  assert.ok(types.includes('childList'));
});
