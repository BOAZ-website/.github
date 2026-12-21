// repo-rule-keeper 검사 코드의 Dependabot 예외 확인. 실행: node .github/scripts/repo-rule-keeper.test.js
'use strict';
const assert = require('assert');
const { CHECKS } = require('./repo-rule-keeper.js');

// 이슈 조회는 이 저장소에 #1(체크 안 한 항목 1개)만 있다고 가정함
const d = {
  context: { repo: { owner: 'BOAZ-website', repo: 'sample' } },
  github: { rest: { issues: { get: async ({ issue_number }) => {
    if (issue_number === 1) return { data: { body: '- [ ] 남은 일' } };
    const e = new Error('Not Found'); e.status = 404; throw e;
  } } } },
};
const pr = (user, body) => ({ user, body, baseRef: 'dev', defaultBranch: 'dev', headRef: 'dependabot/npm_and_yarn/x' });
const NOTES = '<details><summary>Release notes</summary>\n\nfixes #9999 and closes #1\n</details>';

(async () => {
  // Dependabot: 이슈 연결이 없어도 통과하고, 릴리스 노트의 #번호를 이 저장소 이슈로 읽지 않음
  assert.deepStrictEqual((await CHECKS.closes(d, pr('dependabot[bot]', NOTES))).fails, []);
  assert.deepStrictEqual((await CHECKS.checklist(d, pr('dependabot[bot]', NOTES))).fails, []);
  // 사람: 기존 규칙 그대로(이슈 연결 필수)
  assert.ok((await CHECKS.closes(d, pr('someone', '본문')).then(r => r.fails)).length > 0);
  // 다른 봇은 예외가 아님
  assert.ok((await CHECKS.closes(d, pr('github-actions[bot]', '본문')).then(r => r.fails)).length > 0);
  console.log('repo-rule-keeper 검사 통과');
})().catch(e => { console.error(e); process.exit(1); });
