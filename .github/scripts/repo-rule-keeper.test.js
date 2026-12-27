// repo-rule-keeper 검사 코드의 Dependabot·하네스 동기화 PR 예외와 AI 표기 검사 확인. 실행: node .github/scripts/repo-rule-keeper.test.js
'use strict';
const assert = require('assert');
const { CHECKS, fpOf, single } = require('./repo-rule-keeper.js');

// 이 저장소에는 #1(체크 안 한 항목 1개)만 있음. issues.get 호출 횟수를 셈
function mock() {
  const calls = [];
  return {
    calls,
    d: {
      context: { repo: { owner: 'BOAZ-website', repo: 'sample' } },
      github: {
        paginate: async () => [],
        rest: { pulls: { listReviews: () => {}, get: async () => ({ data: { user: { login: 'x' }, requested_reviewers: [{ login: 'r' }], requested_teams: [] } }) },
          issues: { listEventsForTimeline: () => {}, get: async ({ issue_number }) => {
          calls.push(issue_number);
          if (issue_number === 1) return { data: { body: '- [ ] 남은 일' } };
          const e = new Error('Not Found'); e.status = 404; throw e;
        } } },
      },
    },
  };
}
// 검사 입력(정리된 PR)과 GitHub API 원본 PR 모양
const pr = (user, body) => ({ user, body, baseRef: 'dev', defaultBranch: 'dev', headRef: 'dependabot/npm_and_yarn/x' });
const raw = (login, body) => ({ number: 7, user: { login }, body, head: { sha: 'abc' }, base: { ref: 'dev' }, title: 't',
  assignees: [], requested_reviewers: [], requested_teams: [] });
const ONE = '릴리스 노트\n\nFixes #1';           // 참조 1개: 기존 코드가 이슈를 조회하는 경우
const TWO = 'fixes #9999 and closes #1';        // 참조 2개

(async () => {
  const DB = 'dependabot[bot]';
  // 이슈 연결: Dependabot은 본문 참조와 관계없이 통과, 사람과 다른 봇은 기존 규칙
  for (const body of [ONE, TWO]) assert.deepStrictEqual((await CHECKS.closes(mock().d, pr(DB, body))).fails, []);
  assert.ok((await CHECKS.closes(mock().d, pr('someone', '본문'))).fails.length > 0);
  assert.ok((await CHECKS.closes(mock().d, pr('github-actions[bot]', '본문'))).fails.length > 0);

  // 하네스 동기화 PR: 봇 계정과 브랜치가 모두 맞을 때만 이슈 연결을 면제함. 담당자와 리뷰어는 그대로 필요함
  const HB = 'ganadi-harnessbot[bot]', sync = { headRef: 'chore/harness-sync' };
  assert.deepStrictEqual((await CHECKS.closes(mock().d, { ...pr(HB, '본문'), ...sync })).fails, []);
  assert.ok((await CHECKS.closes(mock().d, pr(HB, '본문'))).fails.length > 0);
  assert.ok((await CHECKS.closes(mock().d, { ...pr('someone', '본문'), ...sync })).fails.length > 0);
  const noReviewer = mock();
  noReviewer.d.github.rest.pulls.get = async () => ({ data: { user: { login: HB }, requested_reviewers: [], requested_teams: [] } });
  assert.strictEqual((await CHECKS.people(noReviewer.d, { number: 7, user: HB, assignees: [], ...sync })).fails.length, 2);

  // 체크리스트: 같은 본문(참조 1개)으로 Dependabot은 이슈를 조회하지 않고 통과, 사람은 #1의 미완료 항목으로 실패
  let m = mock();
  assert.deepStrictEqual((await CHECKS.checklist(m.d, pr(DB, ONE))).fails, []);
  assert.deepStrictEqual(m.calls, []);
  m = mock();
  assert.ok((await CHECKS.checklist(m.d, pr('someone', ONE))).fails.length > 0);
  assert.deepStrictEqual(m.calls, [1]);

  // 판정 지문: Dependabot PR은 본문의 참조로 이슈를 조회하지 않음(조회 실패·본문 변경이 필수 검사를 막지 않게)
  m = mock(); await fpOf(m.d, raw(DB, ONE)); assert.deepStrictEqual(m.calls, []);
  m = mock(); await fpOf(m.d, raw('someone', ONE)); assert.deepStrictEqual(m.calls, [1]);

  // 담당자: Dependabot PR도 사람 PR과 같이 담당자 필요(리뷰어는 지정된 상태)
  const people = (user, assignees) => ({ number: 7, user, assignees });
  assert.deepStrictEqual((await CHECKS.people(mock().d, people(DB, []))).fails, ['담당자(Assignee)를 지정해 주세요.']);
  assert.deepStrictEqual((await CHECKS.people(mock().d, people(DB, ['someone']))).fails, []);
  assert.deepStrictEqual((await CHECKS.people(mock().d, people('someone', []))).fails, ['담당자(Assignee)를 지정해 주세요.']);
  assert.deepStrictEqual((await CHECKS.people(mock().d, people('github-actions[bot]', []))).fails, ['담당자(Assignee)를 지정해 주세요.']);

  // 리뷰어: Dependabot PR은 리뷰어·리뷰 없이 통과, 사람 PR은 기존대로 리뷰어 필요
  const none = mock();
  none.d.github.rest.pulls.get = async () => ({ data: { user: { login: 'x' }, requested_reviewers: [], requested_teams: [] } });
  assert.deepStrictEqual((await CHECKS.people(none.d, { number: 7, user: DB, assignees: ['someone'] })).fails, []);
  assert.deepStrictEqual((await CHECKS.people(none.d, { number: 7, user: 'someone', assignees: ['someone'] })).fails, ['리뷰어(Reviewer)를 지정해 주세요.']);

  // 제목: [Deps](의존성 업데이트 PR) 통과, 목록에 없는 접두어는 실패
  const t = title => CHECKS.title(mock().d, { title });
  assert.deepStrictEqual((await t('[Deps] Bump vite from 8.3.5 to 8.4.5')).fails, []);
  assert.deepStrictEqual((await t('[Chore] 설정 정리')).fails, []);
  assert.ok((await t('[Dep] Bump vite')).fails.length > 0);
  assert.ok((await t('[Deps]')).fails.length > 0);

  // AI 표기: PR 본문만 검사
  const AI = 'Co-Authored-By: Claude <noreply@anthropic.com>';
  const mark = async (body, user = 'someone') => (await CHECKS.mark({}, { user, body })).fails.length;
  for (const m of [AI, 'Co-authored-by: Cursor <cursoragent@cursor.com>', 'Co-authored-by: x[bot] <x@example.com>', 'Generated with Codex', 'Claude-Session: x', '🤖 Generated with [Claude Code](https://claude.com/claude-code)']) {
    assert.strictEqual(await mark(`설명\n\n${m}`), 1, m);
  }
  // 통과: 사람 공동 작성자, 문장 안 언급, 인용(문장·코드 블록·주석), 빈 본문, Dependabot PR
  for (const m of ['Co-Authored-By: 홍길동 <a@example.com>', 'Co-Authored-By: Devin Smith <d@example.com>', 'Co-Authored-By: Ivan Kirov <alice@openai.com>', '🤖 아이콘을 추가함', 'Claude로 만든 문서를 정리함', `\`${AI}\`는 넣지 않음`]) {
    assert.strictEqual(await mark(m), 0, m);
  }
  assert.strictEqual(await mark(`예시\n\`\`\`\n${AI}\n\`\`\`\n<!--\n${AI}\n-->`), 0);
  assert.strictEqual(await mark(null), 0);
  assert.strictEqual(await mark(AI, DB), 0);

  // 전체 실행: 본문에 AI 표기가 있으면 최종 상태가 실패, 커밋에만 있으면 성공
  const added = [];
  const run = async (message, body = '', over = {}) => {
    const states = {}, f = Object.fromEntries(['listReviews', 'listCommits', 'list', 'listCommitStatusesForRef', 'listEventsForTimeline'].map(k => [k, () => {}]));
    const summary = { addHeading: () => summary, addList: () => summary, write: async () => {} };
    const data = { ...raw('someone', `Closes #2\n\n${body}`), state: 'open', title: '[Feat] x', labels: [{ name: '⭐️ FEAT' }], assignees: [{ login: 'someone' }], requested_reviewers: [{ login: 'r' }],
      head: { sha: 'abc', ref: 'feat/2-x' }, base: { ref: 'dev', repo: { default_branch: 'dev' } }, ...over };
    await single({ context: { repo: { owner: 'BOAZ-website', repo: 'sample' }, payload: { pull_request: { number: 7 } }, serverUrl: 'https://github.com', runId: 1 },
      core: { summary, notice() {}, warning() {}, error() {}, setOutput() {}, setFailed() {} },
      github: { paginate: async fn => fn === f.listCommits ? [{ sha: 'abcdef1234', author: { login: 'someone' }, commit: { message, committer: { date: '2026-12-27T00:00:00Z' } } }] : [], rest: {
        pulls: { ...f, get: async () => ({ data }) }, issues: { ...f, get: async () => ({ data: { body: '- [x] 끝냄' } }), addLabels: async a => { added.push(...a.labels); } },
        repos: { ...f, createCommitStatus: async s => { states[s.context] = s.state; } } } } });
    return states['repo-rule-keeper'];
  };
  assert.strictEqual(await run('feat: x (#2)'), 'success');
  assert.strictEqual(await run(`feat: x (#2)\n\n${AI}`), 'success');
  assert.strictEqual(await run('feat: x (#2)', AI), 'failure');
  assert.deepStrictEqual(added, []);

  // 하네스 동기화 PR에만 라벨을 하나 더 붙임. 이미 있으면 다시 붙이지 않음
  const labelsOf = async (login, ref, labels = []) => {
    added.length = 0;
    await run('chore: x', '', { user: { login }, title: '[Chore] x', head: { sha: 'abc', ref }, labels: labels.map(name => ({ name })) });
    return [...added];
  };
  assert.deepStrictEqual(await labelsOf(HB, sync.headRef), ['🧹 CHORE', '🧩 HARNESS']);
  assert.deepStrictEqual(await labelsOf(HB, sync.headRef, ['🧹 CHORE', '🧩 HARNESS']), []);
  assert.deepStrictEqual(await labelsOf('someone', sync.headRef), ['🧹 CHORE']);
  assert.deepStrictEqual(await labelsOf(HB, 'chore/other'), ['🧹 CHORE']);

  console.log('repo-rule-keeper 검사 통과');
})().catch(e => { console.error(e); process.exit(1); });
