// PR 커버리지 댓글 확인. 실행: node .github/scripts/coverage-summary.test.js
'use strict';
const assert = require('assert');
const { fromJacoco, fromLcov, codecovTotals, render, run, MARKER } = require('./coverage-summary.js');

(async () => {
  // jacoco: 패키지·클래스 counter 뒤에 오는 맨 끝 report counter를 써야 함
  const xml = '<report><package><counter type="LINE" missed="1" covered="1"/></package>'
    + '<counter type="BRANCH" missed="5" covered="15"/><counter type="LINE" missed="8" covered="92"/></report>';
  assert.deepStrictEqual(fromJacoco(xml), { lines: { covered: 92, total: 100 }, branches: { covered: 15, total: 20 } });

  // lcov: 파일별 LF/LH, BRF/BRH 합계
  const lcov = 'SF:a.ts\nLF:10\nLH:5\nBRF:4\nBRH:1\nend_of_record\nSF:b.ts\nLF:30\nLH:25\nend_of_record\n';
  assert.deepStrictEqual(fromLcov(lcov), { lines: { covered: 30, total: 40 }, branches: { covered: 1, total: 4 } });

  // Codecov: complete일 때만 수치를 씀
  const fake = (d, ok = true) => async () => ({ ok, json: async () => d });
  const slug = { owner: 'o', repo: 'r' };
  assert.deepStrictEqual(await codecovTotals(slug, 's', fake({ state: 'complete', totals: { coverage: 86.5, hits: 865, lines: 1000 } })), { coverage: 86.5, hits: 865, lines: 1000 });
  assert.strictEqual(await codecovTotals(slug, 's', fake({ state: 'pending', totals: null })), null);
  assert.strictEqual(await codecovTotals(slug, 's', fake({}, false)), null);

  // 기준 대비 변화와 출처 문구
  const body = render({ head: { coverage: 86.6, hits: 866, lines: 1000 }, base: { coverage: 86.5, hits: 865, lines: 1000 }, source: 'codecov', sha: 'abcdef1234', baseRef: 'dev', codecovUrl: 'u' });
  assert.ok(body.startsWith(MARKER));
  assert.ok(body.includes('| 라인 커버리지 | 86.50% | **86.60%** | +0.10%p 🔼 |'));
  assert.ok(body.includes('Codecov 리포트와 같음'));
  const noBase = render({ head: { coverage: 50, hits: 1, lines: 2 }, base: null, source: 'file', sha: 'abcdef1234', baseRef: 'dev', codecovUrl: 'u' });
  assert.ok(noBase.includes('| 라인 커버리지 | - | **50.00%** | - |'));
  assert.ok(noBase.includes('결과 파일로 계산한 수치'));

  // Codecov가 끝내 응답하지 않으면 결과 파일로 대신 남기고, 이전 댓글이 있으면 고침
  const fs = require('fs'); const os = require('os'); const path = require('path');
  const f = path.join(os.tmpdir(), 'cov-test.info'); fs.writeFileSync(f, 'LF:4\nLH:3\n');
  const realFetch = global.fetch; global.fetch = fake({ state: 'pending' });
  const calls = [];
  const github = { paginate: async () => [{ id: 7, user: { type: 'Bot' }, body: MARKER + '\nold' }],
    rest: { issues: { listComments: () => {}, updateComment: async (a) => calls.push(['update', a.comment_id, a.body]), createComment: async () => calls.push(['create']) } } };
  const warnings = [];
  await run({ github, context: { repo: slug, payload: { pull_request: { number: 1, head: { sha: 'h' }, base: { sha: 'b', ref: 'dev' } } } }, core: { info() {}, warning: (m) => warnings.push(m) }, file: f, tries: 2, delayMs: 1 });
  global.fetch = realFetch;
  assert.strictEqual(calls.length, 1); assert.strictEqual(calls[0][0], 'update'); assert.strictEqual(calls[0][1], 7);
  assert.ok(calls[0][2].includes('**75.00%**'));
  assert.strictEqual(warnings.length, 1);
  console.log('coverage-summary 검사 통과');
})().catch((e) => { console.error(e); process.exit(1); });
