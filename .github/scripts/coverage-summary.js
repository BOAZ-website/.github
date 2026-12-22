// PR 커버리지 댓글: 커버리지 결과 파일(jacoco XML, lcov)에서 라인·분기 수치를 읽어 PR 댓글 하나로 남김
// 호출: .github/actions/coverage-comment/action.yml. 테스트: node .github/scripts/coverage-summary.test.js
'use strict';
const fs = require('fs');

const MARKER = '<!-- coverage-comment -->';

// jacoco XML: 맨 끝의 report 수준 counter가 전체 합계임
function fromJacoco(xml) {
  const pick = (type) => {
    const all = [...xml.matchAll(new RegExp(`<counter type="${type}" missed="(\\d+)" covered="(\\d+)"\\s*/>`, 'g'))];
    if (!all.length) return null;
    const [, missed, covered] = all[all.length - 1];
    return { covered: +covered, total: +missed + +covered };
  };
  return { lines: pick('LINE'), branches: pick('BRANCH') };
}

// lcov: 파일마다 있는 LF/LH(라인), BRF/BRH(분기)를 더함
function fromLcov(text) {
  const sum = (key) => [...text.matchAll(new RegExp(`^${key}:(\\d+)`, 'gm'))].reduce((a, m) => a + +m[1], 0);
  const make = (found, hit) => (found ? { covered: hit, total: found } : null);
  return { lines: make(sum('LF'), sum('LH')), branches: make(sum('BRF'), sum('BRH')) };
}

function summarize(path) {
  const text = fs.readFileSync(path, 'utf8');
  const result = path.endsWith('.xml') ? fromJacoco(text) : fromLcov(text);
  if (!result.lines) throw new Error(`커버리지 수치를 찾지 못함: ${path}`);
  return result;
}

const pct = (c) => (c.total ? ((c.covered / c.total) * 100).toFixed(2) : '0.00');

function render({ lines, branches }, { sha, codecovUrl }) {
  const row = (name, c) => (c ? `| ${name} | **${pct(c)}%** | ${c.covered} / ${c.total} |` : null);
  return [
    MARKER,
    '## 🧪 테스트 커버리지',
    '',
    '| 항목 | 커버리지 | 커버됨 / 전체 |',
    '|---|---|---|',
    row('라인', lines),
    row('분기', branches),
    '',
    `기준 커밋: \`${sha.slice(0, 7)}\`. 새 커밋을 올리면 이 댓글이 갱신됨. 머지를 막지 않는 정보 표시임${codecovUrl ? `. 파일별 상세: [Codecov](${codecovUrl})` : ''}`,
  ].filter((l) => l !== null).join('\n');
}

// github-script에서 부름. 같은 표시가 있는 이전 댓글을 찾아 고치고, 없으면 새로 남김
async function run({ github, context, core, file }) {
  const pr = context.payload.pull_request;
  if (!pr) return core.info('PR 이벤트가 아니라 건너뜀');
  const body = render(summarize(file), {
    sha: pr.head.sha,
    codecovUrl: `https://app.codecov.io/gh/${context.repo.owner}/${context.repo.repo}/pull/${pr.number}`,
  });
  const comments = await github.paginate(github.rest.issues.listComments, { ...context.repo, issue_number: pr.number, per_page: 100 });
  const mine = comments.find((c) => c.user?.type === 'Bot' && c.body?.startsWith(MARKER));
  try {
    if (mine) await github.rest.issues.updateComment({ ...context.repo, comment_id: mine.id, body });
    else await github.rest.issues.createComment({ ...context.repo, issue_number: pr.number, body });
  } catch (e) {
    // Dependabot·포크 PR은 토큰이 읽기 전용이라 댓글을 남길 수 없음
    if (e.status !== 403) throw e;
    core.warning('PR에 댓글을 쓸 권한이 없어 커버리지 댓글을 건너뜀(Dependabot·포크 PR 또는 pull-requests: write 누락)');
  }
}

module.exports = { fromJacoco, fromLcov, render, run, MARKER };
