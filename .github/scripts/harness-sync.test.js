// 하네스 동기화 계획과 생성 흐름 확인. 실행: node .github/scripts/harness-sync.test.js
'use strict';
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { BOT, BRANCH, DEFAULTS, loadTemplates, plan, blobSha, check, sync } = require('./harness-sync.js');

const T = loadTemplates();
const PREFIX = '- 이 저장소의 Project 기본값:';
const agentsOf = (line = `${PREFIX} 내 값`, tail = '\n## 협업 규칙\n\n- 고유 $& 규칙\n') =>
  `# AGENTS.md\n\n소개\n\n${T.blocks[0]}\n\n사이\n\n${T.blocks[1].replace(/^- 이 저장소의 Project 기본값:.*$/m, () => line)}\n${tail}`;
const blob = (p, content = 'x', mode = '100644') => ({ path: p, mode, type: 'blob', sha: blobSha(content), content });
const dir = (p) => ({ path: p, mode: '040000', type: 'tree', sha: p });
const complete = (agents = agentsOf()) => [blob('AGENTS.md', agents), blob('CLAUDE.md'), dir('.githooks'), blob('.githooks/commit-msg'), dir('.github'),
  blob('.github/PULL_REQUEST_TEMPLATE.md'), blob('.github/CODEOWNERS'), dir('.github/workflows'), blob('.github/workflows/repo-rule-keeper.yml')];
const run = (entries, repo = 'sample') => {
  const agents = entries.find((e) => e.path === 'AGENTS.md' && e.mode === '100644');
  return plan(repo, { truncated: false, tree: entries }, agents ? Buffer.from(agents.content) : null, T);
};
const paths = (r) => r.changes.map((c) => c.path);
const without = (...names) => complete().filter((e) => !names.includes(e.path));

function testPlan() {
  assert.deepStrictEqual(run(complete()), { changes: [], problems: [], notes: [] });
  // 블록만 바꾸고 기본값 줄과 블록 밖은 그대로
  const stale = agentsOf().replace('## 필수', '## 옛 필수').replace('## 작업별', '## 옛 작업별');
  let r = run(complete(stale));
  assert.deepStrictEqual(r.changes, [{ path: 'AGENTS.md', mode: '100644', content: agentsOf() }]);
  // 블록이 없으면 첫 제목 아래에 넣고 저장소별 기본값을 씀
  r = run(complete('# AGENTS.md\n\n본문 $1\n'), 'frontend');
  assert.strictEqual(r.changes[0].content, `# AGENTS.md\n\n${T.blocks[0]}\n\n${T.blocks[1].replace(/^- 이 저장소의 Project 기본값:.*$/m, `${PREFIX} ${DEFAULTS.frontend}`)}\n\n본문 $1\n`);
  assert.ok(run(complete('# AGENTS.md'), '.github').changes[0].content.endsWith('<!-- playbook-block:end -->\n'));
  // 고칠 수 없는 AGENTS.md
  const bad = (agents, repo) => {
    const got = run(complete(agents), repo);
    assert.strictEqual(got.problems.length, 1, agents);
    assert.deepStrictEqual(got.changes, [], agents);
  };
  bad('# AGENTS.md\n', 'unknown');
  bad('# AGENTS.md\n', 'toString');
  bad('본문\n', 'frontend');
  bad(`# A\n\n${T.blocks[0]}\n`);
  bad(`${agentsOf()}\n${T.blocks[0]}\n`);
  bad(agentsOf().replace('<!-- playbook-block:end -->', ''));
  bad(agentsOf().replace(/<!-- playbook-block:end -->/, '<!-- playbook-block:start x -->'));
  bad(agentsOf('- 기본값 없음'));
  bad(agentsOf(`${PREFIX} a\n${PREFIX} b`));
  bad(agentsOf(undefined, `\n${PREFIX} 밖\n`));
  bad(agentsOf('', `\n${PREFIX} 밖\n`));
  bad(agentsOf().replace(/\n/g, '\r\n'));
  bad(agentsOf().replace('<!-- playbook-block:start', ' <!-- playbook-block:start'));
  assert.strictEqual(plan('frontend', { tree: complete() }, Buffer.from([0x23, 0x20, 0xff]), T).problems.length, 1);
  for (const mode of ['120000', '100755']) {
    r = run([blob('AGENTS.md', 'x', mode), ...without('AGENTS.md')]);
    assert.ok(r.problems.length === 1 && !r.changes.length, mode);
  }
  assert.deepStrictEqual(run(without('AGENTS.md')).problems, ['AGENTS.md가 없음']);
  r = run(complete(stale), 'engineering-playbook');
  assert.ok(!r.changes.length && !r.problems.length && r.notes.length === 1);

  // 없는 파일만 만듦
  r = run([blob('AGENTS.md', agentsOf())]);
  assert.deepStrictEqual(r.changes.map((c) => [c.path, c.mode, c.content]), [
    ['CLAUDE.md', '100644', T.claude], ['.githooks/commit-msg', '100755', T.hook], ['.github/PULL_REQUEST_TEMPLATE.md', '100644', T.prTemplate],
    ['.github/CODEOWNERS', '100644', T.codeowners], ['.github/workflows/repo-rule-keeper.yml', '100644', T.keeper]]);
  assert.ok(r.notes.length === 1 && r.notes[0].includes('PULL_REQUEST_TEMPLATE'));
  for (const file of ['lefthook.yml', 'lefthook.yaml', '.lefthook.yml', '.lefthook.yaml']) {
    assert.deepStrictEqual(paths(run([...without('.githooks', '.githooks/commit-msg'), blob(file)])), [], file);
  }
  const noTemplate = without('.github/PULL_REQUEST_TEMPLATE.md');
  for (const file of ['pull_request_template.md', 'docs/Pull_Request_Template.md', '.github/PULL_REQUEST_TEMPLATE/a.md', 'PULL_REQUEST_TEMPLATE']) {
    assert.deepStrictEqual(paths(run([...noTemplate, blob(file)])), [], file);
  }
  assert.deepStrictEqual(paths(run([...noTemplate, blob('templates/PULL_REQUEST_TEMPLATE.md')])), ['.github/PULL_REQUEST_TEMPLATE.md']);
  for (const file of ['CODEOWNERS', 'docs/CODEOWNERS']) assert.deepStrictEqual(paths(run([...without('.github/CODEOWNERS'), blob(file)])), [], file);
  const noKeeper = without('.github/workflows/repo-rule-keeper.yml');
  for (const repo of ['.github', 'backend-docs']) {
    r = run(noKeeper, repo);
    assert.ok(!r.changes.length && r.problems.length === 1, repo);
  }
  assert.deepStrictEqual(run([...noKeeper, blob('.github/workflows/repo-rule-keeper-run.yml')], '.github').problems, []);
  // 상위 경로가 링크면 만들지 않음
  r = run([blob('AGENTS.md', agentsOf()), blob('CLAUDE.md'), blob('.githooks', 'y', '120000'), ...complete().filter((e) => e.path.startsWith('.github/') || e.path === '.github')]);
  assert.ok(!r.changes.length && r.problems.length === 1);
  assert.throws(() => plan('sample', { truncated: true, tree: [] }, null, T), /잘려/);

  // 견본이 없거나 비었거나 표식이 2쌍이 아니면 예외
  const source = path.join(__dirname, '..', '..');
  const files = ['templates/AGENTS.md', 'templates/CLAUDE.md', 'templates/githooks/commit-msg', 'templates/PULL_REQUEST_TEMPLATE.md', 'templates/CODEOWNERS', 'workflow-templates/repo-rule-keeper.yml'];
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'harness-'));
  try {
    const reset = () => files.forEach((f) => { fs.mkdirSync(path.dirname(path.join(root, f)), { recursive: true }); fs.copyFileSync(path.join(source, f), path.join(root, f)); });
    reset();
    assert.deepStrictEqual(loadTemplates(root), T);
    for (const f of files) {
      reset(); fs.rmSync(path.join(root, f));
      assert.throws(() => loadTemplates(root), /ENOENT/, f);
      reset(); fs.writeFileSync(path.join(root, f), ' \n');
      assert.throws(() => loadTemplates(root), /비어/, f);
    }
    reset(); fs.appendFileSync(path.join(root, files[0]), `\n${T.blocks[0]}\n`);
    assert.throws(() => loadTemplates(root), /표식/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
}

// 가짜 저장소. base와 head는 트리 항목, ahead는 브랜치에만 있는 커밋의 작성자
function fake({ base = complete(), head, ahead = [BOT], total = ahead.length, behind = 0, prs = [], isPrivate = false, dryRun, fail, cut } = {}) {
  const calls = { writes: [], log: [], failed: [], warnings: [], notices: [], outputs: {} };
  const write = (name, data) => async (a) => { calls.writes.push([name, a]); return { data: data || { sha: `${name}-sha` } }; };
  const all = [...base, ...(head || [])];
  const rest = {
    repos: {
      get: async () => ({ data: { default_branch: 'dev', private: isPrivate } }),
      getBranch: async () => ({ data: { commit: { sha: 'b1', commit: { tree: { sha: 't1' } } } } }),
      compareCommitsWithBasehead: async (a) => {
        assert.strictEqual(a.basehead, 'b1...h1');
        return { data: { commits: ahead.map((login) => ({ author: { login } })), total_commits: total, behind_by: behind } };
      },
    },
    pulls: { list: async () => ({ data: prs }), update: write('update'), create: write('create') },
    git: {
      getTree: async (a) => {
        if (fail) throw Object.assign(new Error('SECRET BODY'), { status: fail });
        return { data: { truncated: cut === (a.tree_sha === 'h1' ? 'h1' : 't'), tree: a.tree_sha === 'h1' ? head : base } };
      },
      getBlob: async (a) => ({ data: { content: Buffer.from(all.find((e) => e.sha === a.file_sha).content).toString('base64') } }),
      getRef: async () => {
        if (!head) throw Object.assign(new Error('Not Found'), { status: 404 });
        return { data: { object: { sha: 'h1' } } };
      },
      createBlob: write('createBlob'), createTree: write('createTree'), createCommit: write('createCommit'),
      createRef: write('createRef'), updateRef: write('updateRef'), deleteRef: write('deleteRef'),
    },
  };
  const core = {
    setOutput: (k, v) => { calls.outputs[k] = v; },
    info: (m) => calls.log.push(m),
    warning: (m) => calls.warnings.push(m),
    notice: (m) => calls.notices.push(m),
    setFailed: (m) => calls.failed.push(m),
  };
  return { calls, args: { github: { rest }, core, owner: 'BOAZ-website', repo: 'sample', dryRun } };
}
const names = (f) => f.calls.writes.map(([n]) => n);
const arg = (f, name) => f.calls.writes.find(([n]) => n === name)[1];
const botPr = (over) => ({ number: 3, state: 'open', user: { login: BOT }, base: { ref: 'dev' }, body: '', merged_at: null, ...over });
async function both(options) {
  const c = fake(options);
  await check(c.args);
  assert.deepStrictEqual(names(c), [], 'check는 읽기만 함');
  const s = fake(options);
  await sync(s.args);
  return { c: c.calls, s };
}

async function testFlow() {
  const stale = agentsOf().replace('## 필수', '## 옛 필수');
  const drift = complete(stale).filter((e) => e.path !== 'CLAUDE.md');
  const fixed = [...without('CLAUDE.md'), blob('CLAUDE.md', T.claude)];
  const CREATE = ['createBlob', 'createBlob', 'createTree', 'createCommit'];

  let { c, s } = await both({});
  assert.deepStrictEqual([c.outputs, c.log, c.failed, names(s)], [{ changed: 'false', workflows: 'false' }, ['sample: 통과'], [], []]);

  // 새로 만듦
  ({ c, s } = await both({ base: drift }));
  assert.deepStrictEqual(c.outputs, { changed: 'true', workflows: 'false' });
  assert.deepStrictEqual(names(s), [...CREATE, 'createRef', 'create']);
  assert.deepStrictEqual(arg(s, 'createTree').base_tree, 't1');
  assert.deepStrictEqual(arg(s, 'createCommit'), { owner: 'BOAZ-website', repo: 'sample', message: 'chore: 하네스 파일을 견본에 맞춤', tree: 'createTree-sha', parents: ['b1'] });
  const { title, head, base, body } = arg(s, 'create');
  assert.deepStrictEqual([title, head, base], ['[Chore] 하네스 파일이 견본과 맞지 않아 수정 필요', BRANCH, 'dev']);
  assert.ok(body.startsWith('> **이 PR이 올라온 이유**\n> ') && body.includes('자동으로 올렸습니다'));
  assert.ok(/<!-- harness-sync:[0-9a-f]{64} -->$/.test(body));
  assert.ok(body.includes('- `AGENTS.md`\n- `CLAUDE.md`') && body.includes('decisions/0048') && body.includes('Assignee'));
  assert.ok(!/- \[[ x]\]|closes|코드 소유자/i.test(body));
  // 워크플로를 만들면 권한을 알리고 본문에 code owner 파일을 적음
  ({ c, s } = await both({ base: without('.github/workflows/repo-rule-keeper.yml', '.github/CODEOWNERS') }));
  assert.strictEqual(c.outputs.workflows, 'true');
  assert.ok(arg(s, 'create').body.includes('코드 소유자 승인이 필요한 파일: `.github/CODEOWNERS`, `.github/workflows/repo-rule-keeper.yml`'));

  // PR 없이 남은 봇 브랜치는 지우고 새로 만듦
  ({ s } = await both({ base: drift, head: fixed }));
  assert.deepStrictEqual(names(s), ['deleteRef', ...CREATE, 'createRef', 'create']);
  // 열린 봇 PR: 최신이면 그대로, 본문만 다르면 본문만
  const open = { base: drift, head: fixed, prs: [botPr({ body })] };
  ({ c, s } = await both(open));
  assert.deepStrictEqual([c.outputs.changed, names(s)], ['false', []]);
  assert.strictEqual((await both({ ...open, prs: [botPr({ body: body.replace(/\n/g, '\r\n') })] })).c.outputs.changed, 'false');
  ({ c, s } = await both({ ...open, prs: [botPr()] }));
  assert.deepStrictEqual([c.outputs.changed, names(s), arg(s, 'update').body], ['true', ['update'], body]);
  // 뒤처졌거나 내용이 다르면 두 부모 커밋을 올리고 강제하지 않음
  for (const over of [{ behind: 1 }, { head: drift }, { head: [...fixed, blob('src/b.js')] }, { head: [...without('CLAUDE.md'), blob('CLAUDE.md', 'y')] }]) {
    ({ c, s } = await both({ ...open, ...over }));
    assert.deepStrictEqual(names(s), [...CREATE, 'updateRef', 'update'], JSON.stringify(Object.keys(over)));
    assert.deepStrictEqual(arg(s, 'createCommit').parents, ['h1', 'b1']);
    assert.strictEqual(arg(s, 'updateRef').force, false);
  }
  // 바꿀 것이 없으면 PR을 닫고 브랜치를 지움. 닫을 때 해시를 남기지 않음
  ({ c, s } = await both({ head: fixed, prs: [botPr({ body })] }));
  assert.deepStrictEqual([c.outputs.changed, names(s)], ['true', ['update', 'deleteRef']]);
  assert.strictEqual(arg(s, 'update').state, 'closed');
  assert.ok(!arg(s, 'update').body.includes('harness-sync'));

  // 건드리지 않음: 사람 커밋, 잘린 커밋 목록, 사람 PR, 다른 대상
  for (const options of [
    { ...open, ahead: [BOT, 'someone'] },
    { ...open, total: 2 },
    { base: drift, head: fixed, ahead: ['someone'] },
    { head: fixed, ahead: ['someone'] },
    { head: fixed, ahead: ['someone'], prs: [botPr()] },
    { ...open, prs: [botPr({ user: { login: 'someone' } })] },
    { ...open, prs: [botPr({ base: { ref: 'main' } })] },
  ]) {
    ({ c, s } = await both(options));
    assert.deepStrictEqual([c.outputs.changed, c.failed.length, s.calls.failed.length, names(s)], ['false', 1, 1, []], JSON.stringify(options.prs || options.ahead));
  }

  // 머지하지 않고 닫은 같은 견본의 PR이 있으면 경고만 함
  ({ c, s } = await both({ base: drift, prs: [botPr({ state: 'closed', body })] }));
  assert.deepStrictEqual([c.outputs.changed, c.failed, c.warnings.length, names(s)], ['false', [], 1, []]);
  for (const over of [{ merged_at: 'now' }, { body: body.replace(/sync:./, 'sync:z') }]) {
    ({ c } = await both({ base: drift, prs: [botPr({ state: 'closed', body, ...over })] }));
    assert.strictEqual(c.outputs.changed, 'true', JSON.stringify(over));
  }
  // 가장 최근 봇 PR만 봄
  ({ c } = await both({ base: drift, prs: [botPr({ state: 'closed', merged_at: 'now' }), botPr({ state: 'closed', body })] }));
  assert.strictEqual(c.outputs.changed, 'true');

  // 문제가 있어도 만들 수 있는 PR은 만들고 실패로 끝냄
  const noAgents = without('AGENTS.md', 'CLAUDE.md');
  ({ c, s } = await both({ base: noAgents }));
  assert.deepStrictEqual([c.outputs.changed, c.failed, s.calls.failed.length], ['true', [], 1]);
  assert.ok(names(s).includes('create') && s.calls.failed[0].includes('AGENTS.md가 없음'));
  // 바꿀 것이 없는데 문제가 있으면 check에서 실패
  ({ c } = await both({ base: without('AGENTS.md') }));
  assert.deepStrictEqual([c.outputs.changed, c.failed.length], ['false', 1]);

  // dryRun은 쓰지 않음
  for (const options of [{ base: drift }, { ...open, behind: 1 }, { head: fixed, prs: [botPr()] }, { base: drift, head: fixed }]) {
    const f = fake({ ...options, dryRun: true });
    await sync(f.args);
    assert.deepStrictEqual(names(f), []);
  }
  // 비공개 저장소는 저장소 이름과 결과만 남김
  ({ c, s } = await both({ base: noAgents, isPrivate: true }));
  assert.deepStrictEqual([s.calls.log, s.calls.failed, s.calls.notices, s.calls.warnings], [['sample: 변경 있음'], ['sample: 실패'], [], []]);
  ({ c } = await both({ base: without('AGENTS.md'), isPrivate: true }));
  assert.deepStrictEqual([c.log, c.failed], [['sample: 실패'], ['sample: 실패']]);
  // 잘린 트리는 실패
  for (const cut of ['t', 'h1']) {
    const f = fake({ ...open, cut });
    await sync(f.args);
    assert.ok(f.calls.failed[0].includes('잘려') && !names(f).length, cut);
  }
  // API 오류 본문은 출력하지 않음
  ({ c } = await both({ fail: 500 }));
  assert.deepStrictEqual([c.outputs.changed, c.failed], ['false', ['sample: API 오류(HTTP 500)']]);
}

(async () => {
  testPlan();
  await testFlow();
  console.log('harness-sync 검사 통과');
})().catch((e) => { console.error(e); process.exit(1); });
