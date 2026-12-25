// 문서 PR 봇 승인 판정과 승인·재확인 확인. 실행: node .github/scripts/docs-approve.test.js
'use strict';
const assert = require('assert');
const { judge, check, approve } = require('./docs-approve.js');

const BOT = 'docs-approvebot[bot]';
const basePr = () => ({
  state: 'open', draft: false, user: { type: 'User' },
  head: { sha: 'h1', ref: 'docs/1-x', repo: { id: 1 } },
  base: { sha: 'b1', ref: 'dev', repo: { id: 1, default_branch: 'dev' } },
});
const pr = (edit) => { const p = basePr(); edit?.(p); return p; };
const file = (filename, additions = 1, deletions = 0, extra) => ({ filename, status: 'modified', additions, deletions, patch: '@@', ...extra });
const treeOf = (files, mode = '100644') => ({ truncated: false, tree: files.map((f) => ({ path: f.filename, mode })) });
const run = (files, p = pr(), tree = treeOf(files)) => judge(p, files, tree);
const ok = (...a) => assert.strictEqual(run(...a), null, JSON.stringify(a[0]));
const no = (...a) => assert.strictEqual(typeof run(...a), 'string', JSON.stringify(a));

// 가짜 github·core. prs는 pulls.get을 부를 때마다 차례로 돌려주고 마지막 값을 반복함(Error면 던짐)
function fake({ prs = [pr()], files = [file('README.md')], reviews = [], dismissError } = {}) {
  const calls = { approve: [], requestChanges: [], dismiss: [], summary: '', outputs: {}, compare: [], tree: [] };
  let n = 0;
  const listReviews = () => {};
  const github = {
    paginate: async (fn) => { assert.strictEqual(fn, listReviews); return reviews; },
    rest: {
      pulls: {
        listReviews,
        get: async () => {
          const p = prs[Math.min(n++, prs.length - 1)];
          if (p instanceof Error) throw p;
          return { data: p };
        },
        createReview: async (a) => { (a.event === 'APPROVE' ? calls.approve : calls.requestChanges).push(a); return { data: { id: 100 } }; },
        dismissReview: async (a) => { if (dismissError) throw dismissError; calls.dismiss.push(a); },
      },
      repos: { compareCommitsWithBasehead: async (a) => { calls.compare.push(a.basehead); return { data: { files } }; } },
      git: { getTree: async (a) => { calls.tree.push([a.tree_sha, a.recursive]); return { data: treeOf(files) }; } },
    },
  };
  const core = {
    setOutput: (k, v) => { calls.outputs[k] = v; },
    summary: { addRaw(s) { calls.summary += s; return this; }, async write() {} },
  };
  const context = { repo: { owner: 'BOAZ-website', repo: 'sample' }, payload: { pull_request: { number: 7 } } };
  return { calls, args: { github, context, core, sha: 'h1', botLogin: BOT } };
}

(async () => {
  // 줄 수: 20줄 승인, 21줄 거부. 여러 파일은 추가+삭제를 합산함
  ok([file('a.md', 20)]);
  no([file('a.md', 21)]);
  ok([file('a.md', 6, 4), file('docs/b.md', 5, 5)]);
  no([file('a.md', 6, 5), file('docs/b.md', 5, 5)]);
  ok([file('a.md', 1, 0, { status: 'added' })]);
  // 파일 수: 1~20개
  const many = (n) => Array.from({ length: n }, (_, i) => file(`d/${i}.md`));
  ok(many(20));
  no(many(21));
  no([]);
  no(undefined, pr(), treeOf([]));

  // 제외 경로: 이름은 모든 폴더, 폴더는 모든 깊이. 대소문자·전각 변형 포함
  for (const path of [
    'agents.md', 'CLAUDE.md', 'skill.md', 'agents.override.md', 'claude.local.md', 'gemini.md',
    'a/b/AGENTS.md', 'docs/Claude.Md', 'x/SKILL.md', 'ｃｌａｕｄｅ.md', 'a/ＡＧＥＮＴＳ.md',
    '.claude/a.md', '.kiro/specs/x/a.md', '.github/a.md', 'a/b/.claude/c/d.md', 'a/.KIRO/b.md', '．github/a.md', '.ｇｉｔｈｕｂ/a.md',
    'conventions/git.md', 'Conventions/sub/a.md', 'ｃｏｎｖｅｎｔｉｏｎｓ/a.md',
  ]) no([file(path)]);
  // 최상위가 아닌 conventions와 이름이 일부만 같은 파일은 대상
  for (const path of ['docs/conventions/a.md', 'conventions.md', 'my-claude.md', 'github/a.md']) ok([file(path)]);

  // 삭제·이름 변경·확장자
  for (const status of ['removed', 'renamed', 'copied', 'changed']) no([file('a.md', 1, 0, { status })]);
  for (const path of ['a.js', 'a.mdx', 'a.md.js', 'a.MD', 'md']) no([file(path)]);
  no([file('a.md'), file('src/a.js')]);
  // 0줄로 집계되는 파일을 1줄 파일과 섞어도 거부. patch가 없으면 거부
  no([file('a.md'), file('b.md', 0, 0)]);
  no([file('a.md', 1, 0, { patch: undefined })]);
  // 심볼릭 링크, 실행 파일, 서브모듈, 트리에 없는 파일, 잘린 트리
  const one = [file('a.md')];
  for (const mode of ['120000', '100755', '160000']) no(one, pr(), treeOf(one, mode));
  no(one, pr(), { truncated: false, tree: [] });
  no(one, pr(), { ...treeOf(one), truncated: true });

  // PR 조건
  no(one, pr((p) => { p.state = 'closed'; }));
  no(one, pr((p) => { p.draft = true; }));
  no(one, pr((p) => { p.user.type = 'Bot'; }));
  no(one, pr((p) => { p.head.repo = { id: 2 }; }));
  no(one, pr((p) => { p.head.repo = null; }));
  no(one, pr((p) => { p.base.ref = 'main'; }));
  for (const ref of ['dev', 'main', 'hotfix/1-x']) no(one, pr((p) => { p.head.ref = ref; }));
  ok(one, pr((p) => { p.head.ref = 'docs/dev'; }));

  // 1단계: 대상이면 sha를 넘기고, base...head 비교와 head 트리를 씀
  let f = fake();
  await check(f.args);
  assert.deepStrictEqual(f.calls.outputs, { sha: 'h1' });
  assert.deepStrictEqual(f.calls.compare, ['b1...h1']);
  assert.deepStrictEqual(f.calls.tree, [['h1', '1']]);
  // 대상이 아니면 출력 없이 성공하고 이유를 이스케이프해 요약에 남김
  f = fake({ files: [file('<img src=x>.js')] });
  await check(f.args);
  assert.deepStrictEqual(f.calls.outputs, {});
  assert.ok(f.calls.summary.includes('&lt;img src=x&gt;') && !f.calls.summary.includes('<img'));
  // API 오류는 실패로 끝남
  await assert.rejects(check(fake({ prs: [new Error('boom')] }).args), /boom/);

  // 2단계: 판정한 커밋으로 승인하고 유지함
  f = fake();
  await approve(f.args);
  assert.strictEqual(f.calls.approve.length, 1);
  assert.strictEqual(f.calls.approve[0].commit_id, 'h1');
  assert.strictEqual(f.calls.dismiss.length, 0);

  // 같은 커밋을 이미 승인했으면 건너뜀. 다른 커밋·다른 계정·취소된 승인·뒤의 변경 요청은 다시 승인함
  const review = (over) => ({ id: 5, user: { login: BOT }, state: 'APPROVED', commit_id: 'h1', ...over });
  f = fake({ reviews: [review()] });
  await approve(f.args);
  assert.strictEqual(f.calls.approve.length, 0);
  for (const reviews of [[review({ commit_id: 'h0' })], [review({ user: { login: 'dependa-approvebot[bot]' } })],
    [review({ state: 'DISMISSED' })], [review(), review({ id: 6, state: 'CHANGES_REQUESTED' })]]) {
    f = fake({ reviews });
    await approve(f.args);
    assert.strictEqual(f.calls.approve.length, 1, JSON.stringify(reviews));
  }
  // 이미 있던 승인도 재확인을 통과하지 못하면 취소함
  f = fake({ reviews: [review()], prs: [pr((p) => { p.draft = true; })] });
  await approve(f.args);
  assert.strictEqual(f.calls.dismiss[0].review_id, 5);

  // 판정과 재확인 사이에 head·대상·상태가 바뀌면 승인을 취소하고 성공으로 끝냄
  for (const edit of [(p) => { p.head.sha = 'h2'; }, (p) => { p.base.ref = 'main'; }, (p) => { p.state = 'closed'; }]) {
    f = fake({ prs: [basePr(), pr(edit)] });
    await check(f.args);
    assert.strictEqual(f.calls.outputs.sha, 'h1');
    await approve(f.args);
    assert.strictEqual(f.calls.dismiss.length, 1);
    assert.strictEqual(f.calls.dismiss[0].review_id, 100);
    assert.strictEqual(f.calls.requestChanges.length, 0);
    assert.ok(f.calls.summary.includes('승인하지 않음'));
  }
  // 재확인이 오류면 승인을 취소하고 실패로 끝냄
  f = fake({ prs: [new Error('boom')] });
  await assert.rejects(approve(f.args), /boom/);
  assert.strictEqual(f.calls.dismiss.length, 1);
  // 취소가 거부되면 REQUEST_CHANGES를 남기고 실패로 끝냄
  f = fake({ prs: [pr((p) => { p.head.sha = 'h2'; })], dismissError: new Error('Forbidden') });
  await assert.rejects(approve(f.args), /REQUEST_CHANGES/);
  assert.strictEqual(f.calls.requestChanges.length, 1);

  console.log('docs-approve 검사 통과');
})().catch((e) => { console.error(e); process.exit(1); });
