// 문서 PR 봇 승인 판정과 승인·재확인 확인. 실행: node .github/scripts/docs-approve.test.js
'use strict';
const assert = require('assert');
const harness = require('./harness-sync.js');
const { judge, judgeHotfix, closesNumber, check, approve } = require('./docs-approve.js');

const BOT = 'doguri-approvebot[bot]';
const basePr = () => ({
  state: 'open', draft: false, user: { type: 'User' },
  head: { sha: 'h1', ref: 'docs/1-x', repo: { id: 1 } },
  base: { sha: 'b1', ref: 'dev', repo: { id: 1, default_branch: 'dev' } },
});
const pr = (edit) => { const p = basePr(); edit?.(p); return p; };
const hotfixPr = (edit) => pr((p) => {
  Object.assign(p, { title: '[Hotfix] 로그인 500', body: '* Issue Number: Closes #9' });
  p.head.ref = 'hotfix/9-login';
  Object.assign(p.base, { ref: 'main', repo: { id: 1, name: 'backend', default_branch: 'dev' } });
  edit?.(p);
});
const hotfixIssue = (over) => ({ state: 'open', title: '[Hotfix] 로그인 500', ...over });
const file = (filename, additions = 1, deletions = 0, extra) => ({ filename, status: 'modified', additions, deletions, patch: '@@', ...extra });
const treeOf = (files, mode = '100644') => ({ truncated: false, tree: files.map((f) => ({ path: f.filename, mode })) });
const run = (files, p = pr(), tree = treeOf(files)) => judge(p, files, tree);
const ok = (...a) => assert.strictEqual(run(...a), null, JSON.stringify(a[0]));
const no = (...a) => assert.strictEqual(typeof run(...a), 'string', JSON.stringify(a));

// 가짜 github·core. prs는 pulls.get을 부를 때마다 차례로 돌려주고 마지막 값을 반복함(Error면 던짐)
function fake({ prs = [pr()], files = [file('README.md')], reviews = [], dismissError, issue = hotfixIssue() } = {}) {
  const calls = { approve: [], requestChanges: [], dismiss: [], summary: '', outputs: {}, compare: [], tree: [], issues: [] };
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
      issues: { get: async (a) => { calls.issues.push(a.issue_number); if (issue instanceof Error) throw issue; return { data: issue }; } },
      git: { getTree: async (a) => { calls.tree.push([a.tree_sha, a.recursive]); return { data: treeOf(files) }; } },
    },
  };
  const core = {
    setOutput: (k, v) => { calls.outputs[k] = v; },
    summary: { addRaw(s) { calls.summary += s; return this; }, async write() {} },
  };
  const context = { repo: { owner: 'BOAZ-website', repo: 'sample' }, payload: { pull_request: { ...(prs[0] instanceof Error ? pr() : prs[0]), number: 7 } } };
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

  // 장애 hotfix: 조건을 모두 지키면 줄 수·확장자와 관계없이 승인
  const code = [file('src/a.java', 300), file('b.ts', 0, 9, { status: 'removed' })];
  const hot = (p = hotfixPr(), files = code, i = hotfixIssue()) => judgeHotfix(p, files, i);
  const hotNo = (...a) => assert.strictEqual(typeof hot(...a), 'string', JSON.stringify(a));
  assert.strictEqual(hot(), null);
  for (const name of ['backend', 'frontend', 'frontend_admin', 'design-system']) assert.strictEqual(hot(hotfixPr((p) => { p.base.repo.name = name; })), null);
  for (const name of ['engineering-playbook', '.github', 'frontend_recruiting_admin']) hotNo(hotfixPr((p) => { p.base.repo.name = name; }));
  for (const title of ['[Fix] 로그인', '로그인 [Hotfix] x', '[Hotfix]']) hotNo(hotfixPr((p) => { p.title = title; }));
  for (const body of ['장애 아님. Closes #9', '**장애아님**']) hotNo(hotfixPr((p) => { p.body = body; }));
  hotNo(hotfixPr((p) => { p.draft = true; }));
  hotNo(hotfixPr((p) => { p.user.type = 'Bot'; }));
  hotNo(hotfixPr((p) => { p.head.repo = { id: 2 }; }));
  // 이슈: 없음, 닫힘, 다른 종류, PR 번호
  for (const i of [null, hotfixIssue({ state: 'closed' }), hotfixIssue({ title: '[Fix] x' }), hotfixIssue({ pull_request: {} })]) hotNo(hotfixPr(), code, i);
  // 파일: 없음, 300개 이상, .github와 CODEOWNERS(이동 전 경로 포함)
  hotNo(hotfixPr(), []);
  hotNo(hotfixPr(), null);
  hotNo(hotfixPr(), many(300));
  assert.strictEqual(hot(hotfixPr(), many(299)), null);
  for (const path of ['.github/workflows/cd.yml', 'a/.GitHub/x', 'CODEOWNERS', 'docs/codeowners']) {
    hotNo(hotfixPr(), [...code, file(path)]);
    hotNo(hotfixPr(), [file('x', 0, 0, { status: 'renamed', previous_filename: path })]);
  }
  // product-infra: Terraform 코드와 문서만. 게이트 코드·설정과 섞이거나 거기서 이동한 파일은 거부
  const infra = hotfixPr((p) => { p.base.repo.name = 'product-infra'; });
  assert.strictEqual(hot(infra, [file('envs/prod/main.tf', 40), file('envs/prod/a.tfvars'), file('docs/a.md')]), null);
  for (const path of ['scripts/plan_gate.py', 'tests/a.py', 'pyproject.toml', '.tflint.hcl', 'envs/prod/.terraform.lock.hcl', '.github/a.md', 'a.TF']) hotNo(infra, [file('a.tf'), file(path)]);
  hotNo(infra, [file('a.tf', 0, 0, { status: 'renamed', previous_filename: 'scripts/a.py' })]);
  // 본문의 Closes: 정확히 1개만. HTML 주석과 다른 저장소 이슈는 세지 않음
  assert.strictEqual(closesNumber('Closes #9'), 9);
  assert.strictEqual(closesNumber('Closes #9\nfixes #9 <!-- Closes #1 -->'), 9);
  for (const body of [null, '', '#9', 'Refs #9', '<!-- Closes #9 -->', '<!-- Closes #9', 'Closes #9, closes #8', 'Closes BOAZ-website/x#9']) assert.strictEqual(closesNumber(body), null, body);

  // hotfix 전체 흐름: 이슈를 읽고 승인하며 사후 리뷰를 안내함. 문서 PR은 이슈를 읽지 않음
  f = fake({ prs: [hotfixPr()], files: code });
  await check(f.args);
  await approve(f.args);
  assert.deepStrictEqual([f.calls.outputs.sha, f.calls.issues, f.calls.approve.length, f.calls.dismiss.length], ['h1', [9, 9], 1, 0]);
  assert.ok(f.calls.approve[0].body.includes('사후 리뷰'));
  // 기본 브랜치가 main인 저장소(product-infra)의 hotfix도 승인하고, 대상이 아닌 저장소의 hotfix는 승인하지 않음
  for (const [name, count] of [['product-infra', 1], ['engineering-playbook', 0]]) {
    f = fake({ prs: [hotfixPr((p) => { Object.assign(p.base.repo, { name, default_branch: 'main' }); })], files: [file('envs/prod/main.tf')] });
    await check(f.args);
    assert.strictEqual(Object.keys(f.calls.outputs).length, count);
  }
  f = fake();
  await approve(f.args);
  assert.ok(f.calls.approve[0].body.startsWith('문서만') && f.calls.issues.length === 0);
  // dev로 보내는 역머지와 이슈를 연결하지 않은 hotfix는 승인하지 않음
  for (const edit of [(p) => { p.base.ref = 'dev'; }, (p) => { p.body = ''; }]) {
    f = fake({ prs: [hotfixPr(edit)], files: code });
    await check(f.args);
    assert.deepStrictEqual(f.calls.outputs, {});
  }
  // 없는 이슈는 이유를 남기고 승인하지 않음. 다른 API 오류는 실패로 남김
  const apiError = (status) => Object.assign(new Error('api'), { status });
  for (const status of [404, 410]) {
    f = fake({ prs: [hotfixPr()], files: code, issue: apiError(status) });
    await check(f.args);
    assert.ok(!f.calls.outputs.sha && f.calls.summary.includes('없는 이슈'));
  }
  await assert.rejects(check(fake({ prs: [hotfixPr()], files: code, issue: apiError(500) }).args));
  // 승인 직후 조건을 벗어나면 취소함
  f = fake({ prs: [hotfixPr((p) => { p.title = '[Fix] x'; })], files: code });
  await approve(f.args);
  assert.strictEqual(f.calls.dismiss.length, 1);

  // 하네스 동기화 PR: 바뀐 파일이 merge base에서 plan을 돌린 결과와 같아야 함
  const templates = harness.loadTemplates();
  const sync = (edit) => pr((p) => {
    Object.assign(p, { number: 7, user: { login: harness.BOT, type: 'Bot' } });
    p.head.ref = harness.BRANCH;
    p.base.repo.name = 'sample';
    edit?.(p);
  });
  const blob = (path, content, mode = '100644') => ({ path, mode, type: 'blob', sha: harness.blobSha(content) });
  const AGENTS = `# AGENTS.md\n\n${templates.blocks[0]}\n\n${templates.blocks[1]}\n`;
  const stale = AGENTS.replace('## 필수', '## 옛 필수');
  const keep = blob('src/a.js', 'x');
  // 고칠 것: AGENTS.md, CLAUDE.md, 훅, PR 템플릿, CODEOWNERS, keeper
  const before = [keep, blob('AGENTS.md', stale)];
  const good = [keep, blob('AGENTS.md', AGENTS), blob('CLAUDE.md', templates.claude),
    blob('.githooks/commit-msg', templates.hook, '100755'), blob('.github/PULL_REQUEST_TEMPLATE.md', templates.prTemplate)];
  const made = (author = harness.BOT, committer = 'web-flow', verified = true) => ({ author: { login: author }, committer: { login: committer }, commit: { verification: { verified } } });
  const commits = [made(), made(harness.BOT, harness.BOT)];
  const judged = async ({ p = sync(), head = good, base = before, list = commits, total = list.length, behind = 0, cut, prs = [p] } = {}) => {
    const fakes = fake({ prs });
    const rest = fakes.args.github.rest;
    rest.repos.compareCommitsWithBasehead = async (a) => {
      fakes.calls.compare.push(a.basehead);
      return { data: { commits: list, total_commits: total, behind_by: behind, merge_base_commit: { sha: 'm1' } } };
    };
    rest.git.getTree = async (a) => ({ data: { truncated: cut === a.tree_sha, tree: a.tree_sha === 'm1' ? base : head } });
    rest.git.getBlob = async () => ({ data: { content: Buffer.from(stale).toString('base64') } });
    await check(fakes.args);
    return fakes;
  };
  const passes = async (o) => (await judged(o)).calls.outputs.sha === 'h1';
  assert.ok(await passes());
  assert.ok(await passes({ head: [keep, blob('AGENTS.md', AGENTS)] }));
  assert.deepStrictEqual((await judged()).calls.compare, ['dev...h1']);

  const swap = (entry) => [...good.filter((e) => e.path !== entry.path), entry];
  const refused = {
    '닫힘': { p: sync((x) => { x.state = 'closed'; }) },
    'draft': { p: sync((x) => { x.draft = true; }) },
    '포크': { p: sync((x) => { x.head.repo = { id: 2 }; }) },
    '저장소 삭제': { p: sync((x) => { x.head.repo = null; }) },
    '기본 브랜치 아님': { p: sync((x) => { x.base.ref = 'main'; }) },
    '다른 브랜치': { p: sync((x) => { x.head.ref = 'chore/x'; }) },
    '다른 봇': { p: sync((x) => { x.user.login = 'other[bot]'; }) },
    '사람 유형': { p: sync((x) => { x.user.type = 'User'; }) },
    '사람 커밋': { list: [...commits, made('someone')] },
    '서명 없는 커밋(작성자 위조)': { list: [made(harness.BOT, 'web-flow', false)] },
    '사람이 서명한 커밋(작성자 위조)': { list: [made(harness.BOT, 'someone')] },
    '뒤처진 브랜치': { behind: 1 },
    '작성자 없는 커밋': { list: [{ ...made(), author: null }] },
    '커밋 없음': { list: [] },
    '커밋 잘림': { total: 3 },
    'base 트리 잘림': { cut: 'm1' },
    'head 트리 잘림': { cut: 'h1' },
    '바뀐 파일 없음': { head: before },
    '내용 다름': { head: swap(blob('AGENTS.md', `${AGENTS}추가\n`)) },
    '블록 밖 추가': { head: swap(blob('CLAUDE.md', `${templates.claude}x`)) },
    '훅 모드 다름': { head: swap(blob('.githooks/commit-msg', templates.hook)) },
    'AGENTS 링크': { head: swap(blob('AGENTS.md', AGENTS, '120000')) },
    'CODEOWNERS': { head: swap(blob('.github/CODEOWNERS', templates.codeowners)) },
    '워크플로': { head: swap(blob('.github/workflows/repo-rule-keeper.yml', templates.keeper)) },
    '다른 파일': { head: swap(blob('src/b.js', 'y')) },
    '파일 삭제': { head: good.filter((e) => e !== keep) },
    'AGENTS 삭제': { head: good.filter((e) => e.path !== 'AGENTS.md') },
    '계획에 없는 수정': { base: [...before, blob('CLAUDE.md', 'mine')] },
  };
  for (const [name, o] of Object.entries(refused)) assert.ok(!(await passes(o)), name);

  // 승인 문구와 승인 뒤 재확인
  f = await judged();
  await approve(f.args);
  assert.ok(f.calls.approve[0].body.includes('견본') && f.calls.approve[0].body.includes('Assignee'));
  assert.strictEqual(f.calls.dismiss.length, 0);
  f = await judged({ prs: [sync(), sync((x) => { x.head.sha = 'h2'; })] });
  await approve(f.args);
  assert.strictEqual(f.calls.dismiss.length, 1);

  console.log('docs-approve 검사 통과');
})().catch((e) => { console.error(e); process.exit(1); });
