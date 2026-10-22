import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { sanitizeDoc } from '../../src/infrastructure/library/sanitize-doc.js';

const clean = (html) => sanitizeDoc(html, { slug: 'mini', path: 'intro' });
const PERIGOS = /javascript|alert|onerror|onclick|<script|<style|formaction|<svg|<math|attributename/i;

describe('sanitizeDoc', () => {
  test('vetores de script ficam de fora', () => {
    const vetores = [
      '<svg><a href="jav&#9;ascript:alert(1)">x</a></svg>',
      '<svg><a xlink:href="javascript:alert(1)"><text>x</text></a></svg>',
      '<svg><animate attributeName="href" values="javascript:alert(1)"/></svg>',
      '<svg><set attributeName=href to="javascript:alert(1)"/></svg>',
      '<math><a href="javascript:alert(1)">x</a></math>',
      '<button formaction="javascript:alert(1)">x</button>',
      '<form action="javascript:alert(1)"><input type=submit></form>',
      '<a href="  java\nscript:alert(1)">x</a>',
      '<a href="JaVaScRiPt:alert(1)">x</a>',
      '<a href="data:text/html,<script>alert(1)</script>">x</a>',
      '<img src=x onerror=alert(1)>',
      '<p onclick="alert(1)">x</p>',
      '<iframe src="javascript:alert(1)"></iframe><object data="javascript:alert(1)"></object><embed src="x">',
      '<script>alert(1)</script><style>p{}</style><base href="//evil"><meta http-equiv=refresh content="0;url=x"><link rel=stylesheet href=x>',
    ];
    for (const v of vetores) assert.doesNotMatch(clean(v), PERIGOS, v);
  });

  test('links internos são reescritos e externos abrem fora', () => {
    const html = clean('<a href="rotas#basicas">a</a> <a href="https://example.com/x">b</a> <a href="mailto:a@b.c">c</a>');
    assert.ok(html.includes('href="#/estudos/biblioteca?doc=mini&amp;p=rotas&amp;a=basicas"'));
    assert.ok(html.includes('href="https://example.com/x" target="_blank" rel="noopener noreferrer"'));
    assert.ok(html.includes('href="mailto:a@b.c"'));
  });

  test('conteúdo comum da documentação é preservado', () => {
    const html = clean('<h1 id="t">Título</h1><pre data-language="php"><code class="x">$a = 1;</code></pre><table><tr><td colspan="2">c</td></tr></table><img src="data:image/png;base64,AAAA" alt="i">');
    for (const parte of ['<h1 id="t">Título</h1>', 'data-language="php"', '<code class="x">$a = 1;</code>', 'colspan="2"', 'src="data:image/png;base64,AAAA"']) assert.ok(html.includes(parte), parte);
  });
});
