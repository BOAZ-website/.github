// PR 커버리지 댓글 확인. 실행: node .github/scripts/coverage-summary.test.js
'use strict';
const assert = require('assert');
const fs = require('fs'); const os = require('os'); const path = require('path');
const { fromJacoco, fromLcov, fromFile, codecovTotals, codecovPatchSection, fmtDelta, render, run, MARKER } = require('./coverage-summary.js');

(async () => {
  // jacoco: 패키지·클래스 counter 뒤에 오는 맨 끝 report counter를 써야 함
  const xml = '<report><package><counter type="LINE" missed="1" covered="1"/></package>'
    + '<counter type="BRANCH" missed="5" covered="15"/><counter type="LINE" missed="8" covered="92"/></report>';
  assert.deepStrictEqual(fromJacoco(xml), { lines: { covered: 92, total: 100 }, branches: { covered: 15, total: 20 } });

  // lcov: 파일별 LF/LH, BRF/BRH 합계. 줄이 없으면 오류
  const lcov = 'SF:a.ts\nLF:10\nLH:5\nBRF:4\nBRH:1\nend_of_record\nSF:b.ts\nLF:30\nLH:25\nend_of_record\n';
  assert.deepStrictEqual(fromLcov(lcov), { lines: { covered: 30, total: 40 }, branches: { covered: 1, total: 4 } });
  const empty = path.join(os.tmpdir(), 'cov-empty.info'); fs.writeFileSync(empty, 'SF:a\nend_of_record\n');
  assert.throws(() => fromFile(empty));

  // Codecov: complete일 때만 수치를 쓰고, 네트워크·파싱 오류는 null
  const fake = (d, ok = true) => async () => ({ ok, json: async () => d });
  const slug = { owner: 'o', repo: 'r' };
  assert.deepStrictEqual(await codecovTotals(slug, 's', fake({ state: 'complete', totals: { coverage: 86.5 } })), { coverage: 86.5 });
  assert.strictEqual(await codecovTotals(slug, 's', fake({ state: 'pending', totals: null })), null);
  assert.strictEqual(await codecovTotals(slug, 's', fake({}, false)), null);
  assert.strictEqual(await codecovTotals(slug, 's', async () => { throw new Error('ECONNRESET'); }), null);
  assert.strictEqual(await codecovTotals(slug, 's', async () => ({ ok: true, json: async () => { throw new SyntaxError('x'); } })), null);

  // 변화: 반올림 뒤 0이면 부호 없음
  assert.strictEqual(fmtDelta({ coverage: 86.504 }, { coverage: 86.5 }), '0.00%p');
  assert.strictEqual(fmtDelta({ coverage: 86.496 }, { coverage: 86.5 }), '0.00%p');
  assert.strictEqual(fmtDelta({ coverage: 86.6 }, { coverage: 86.5 }), '+0.10%p');
  assert.strictEqual(fmtDelta({ coverage: 86.4 }, { coverage: 86.5 }), '-0.10%p');
  assert.strictEqual(fmtDelta({ coverage: 1 }, null), '-');

  // 표와 출처 문구
  const body = render({ head: { coverage: 86.6 }, base: { coverage: 86.5 }, source: 'codecov', baseRef: 'dev', codecovUrl: 'u' });
  assert.ok(body.startsWith(MARKER));
  assert.ok(body.includes('| 86.50% | **86.60%** | +0.10%p |'));
  assert.ok(body.includes('다음 커밋 때'));
  assert.ok(render({ head: { coverage: 50 }, base: null, source: 'file', baseRef: 'dev', codecovUrl: 'u' }).includes('결과 파일로 계산한 수치'));

  // Codecov 댓글 본문: 제목 줄과 의견 요청 줄을 빼고 붙임
  const cc = '## [Codecov](u) Report\n:x: Patch coverage is `55.88%`\n| a | b |\n\n:loudspeaker: Thoughts? [Let us know!](x)';
  const sec = codecovPatchSection(cc);
  assert.ok(sec.includes('### 바꾼 줄의 커버리지') && sec.includes('Patch coverage is') && !sec.includes('Report') && !sec.includes(':loudspeaker:'));

  const realFetch = global.fetch;
  const pr = { number: 1, updated_at: '2026-12-22T08:00:00Z', head: { sha: 'h' }, base: { sha: 'b', ref: 'dev' } };
  const ctx = { repo: slug, payload: { pull_request: pr } };
  const quiet = { info() {}, warning() {} };
  const fakeGithub = (comments, ops) => ({ paginate: async () => comments, graphql: async (q, v) => ops.push(['min', v.id]),
    rest: { issues: { listComments: () => {}, updateComment: async (a) => ops.push(['update', a.comment_id, a.body]), createComment: async (a) => ops.push(['create', a.body]) } } });

  // 이번 푸시 뒤에 갱신된 Codecov 댓글은 합치고 접음
  global.fetch = fake({ state: 'complete', totals: { coverage: 80 } });
  let ops = [];
  await run({ github: fakeGithub([{ id: 9, node_id: 'N9', updated_at: '2026-12-22T08:01:00Z', user: { login: 'codecov[bot]', type: 'Bot' }, body: cc }], ops), context: ctx, core: quiet, file: '/없음', tries: 1, delayMs: 1, codecovTries: 1 });
  assert.strictEqual(ops[0][0], 'create'); assert.ok(ops[0][1].includes('**80.00%**') && ops[0][1].includes('Patch coverage is'));
  assert.deepStrictEqual(ops[1], ['min', 'N9']);

  // 푸시 뒤 갱신을 기다리다 새 내용이 오면 그 내용을 씀
  ops = []; let calls = 0;
  const stale = { id: 9, node_id: 'N9', updated_at: '2026-12-22T07:59:00Z', user: { login: 'codecov[bot]', type: 'Bot' }, body: cc.replace('55.88%', '10.00%') };
  const fresh = { ...stale, updated_at: '2026-12-22T08:02:00Z', body: cc };
  const g3 = fakeGithub([], ops); g3.paginate = async () => (++calls < 2 ? [stale] : [fresh]);
  await run({ github: g3, context: ctx, core: quiet, file: '/없음', tries: 1, delayMs: 1, codecovTries: 3 });
  assert.ok(ops[0][1].includes('55.88%') && !ops[0][1].includes('10.00%'));

  // 끝내 갱신되지 않으면(내용이 같아 Codecov가 고치지 않음) 기존 댓글을 옮겨 담고 접음
  ops = [];
  await run({ github: fakeGithub([stale], ops), context: ctx, core: quiet, file: '/없음', tries: 1, delayMs: 1, codecovTries: 2 });
  assert.ok(ops[0][1].includes('10.00%')); assert.deepStrictEqual(ops[1], ['min', 'N9']);

  // 앱으로 남길 때: 앱 댓글은 고치고, github-actions[bot]이 남긴 이전 커버리지 댓글은 접음
  ops = [];
  await run({ github: fakeGithub([
    { id: 5, node_id: 'N5', user: { login: 'github-actions[bot]', type: 'Bot' }, body: MARKER + '\nold' },
    { id: 6, node_id: 'N6', user: { login: 'coverage-reportbot[bot]', type: 'Bot' }, body: MARKER + '\nold' },
  ], ops), context: ctx, core: quiet, file: '/없음', botLogin: 'coverage-reportbot[bot]', tries: 1, delayMs: 1, codecovTries: 1 });
  assert.strictEqual(ops[0][0], 'update'); assert.strictEqual(ops[0][1], 6);
  assert.deepStrictEqual(ops.slice(1), [['min', 'N5']]);

  // 앱 댓글이 아직 없으면 새로 남기고 이전 github-actions[bot] 댓글은 접음
  ops = [];
  await run({ github: fakeGithub([{ id: 5, node_id: 'N5', user: { login: 'github-actions[bot]', type: 'Bot' }, body: MARKER + '\nold' }], ops), context: ctx, core: quiet, file: '/없음', botLogin: 'coverage-reportbot[bot]', tries: 1, delayMs: 1, codecovTries: 1 });
  assert.strictEqual(ops[0][0], 'create'); assert.deepStrictEqual(ops[1], ['min', 'N5']);

  // 첫 Codecov 댓글은 codecovTries를 넘겨도 codecovFirstTries까지 기다려 합치고 접음
  ops = []; calls = 0;
  const g4 = fakeGithub([], ops); g4.paginate = async () => (++calls < 4 ? [] : [fresh]);
  await run({ github: g4, context: ctx, core: quiet, file: '/없음', tries: 1, delayMs: 1, codecovTries: 2, codecovFirstTries: 4 });
  assert.ok(ops[0][1].includes('55.88%')); assert.deepStrictEqual(ops[1], ['min', 'N9']);

  // 이미 Codecov 댓글이 있으면 codecovTries까지만 기다림
  ops = []; calls = 0;
  const g5 = fakeGithub([], ops); g5.paginate = async () => { calls++; return [stale]; };
  await run({ github: g5, context: ctx, core: quiet, file: '/없음', tries: 1, delayMs: 1, codecovTries: 2, codecovFirstTries: 4 });
  assert.strictEqual(calls, 2);

  // Codecov 댓글이 아예 없으면 안내 문구만 남김
  ops = [];
  await run({ github: fakeGithub([], ops), context: ctx, core: quiet, file: '/없음', tries: 1, delayMs: 1, codecovTries: 1 });
  assert.strictEqual(ops.length, 1); assert.ok(ops[0][1].includes('다음 커밋 때'));

  // Codecov가 끝내 응답하지 않으면 결과 파일로 대신 남기고, 이전 댓글이 있으면 고침
  const f = path.join(os.tmpdir(), 'cov-test.info'); fs.writeFileSync(f, 'LF:4\nLH:3\n');
  global.fetch = fake({ state: 'pending' });
  ops = []; const warnings = [];
  await run({ github: fakeGithub([{ id: 7, user: { login: 'github-actions[bot]', type: 'Bot' }, body: MARKER + '\nold' }], ops), context: ctx, core: { info() {}, warning: (m) => warnings.push(m) }, file: f, tries: 2, delayMs: 1, codecovTries: 1 });
  global.fetch = realFetch;
  assert.strictEqual(ops[0][0], 'update'); assert.strictEqual(ops[0][1], 7); assert.ok(ops[0][2].includes('**75.00%**'));
  assert.strictEqual(warnings.length, 1);
  console.log('coverage-summary 검사 통과');
})().catch((e) => { console.error(e); process.exit(1); });
