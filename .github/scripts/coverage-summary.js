// PR 커버리지 댓글: 저장소 전체 커버리지를 PR 댓글 하나로 남기고 커밋마다 갱신함
// 수치는 Codecov API에서 가져와 Codecov 화면과 같게 맞춤
// 바꾼 줄의 커버리지(patch)는 공개 API로 받을 수 없어 Codecov 댓글 본문을 옮겨 담고, 원래 Codecov 댓글은 접음
// Codecov 처리가 끝나지 않으면 커버리지 결과 파일(jacoco XML, lcov)로 계산한 수치를 대신 씀(계산 방식이 달라 몇 %p 차이 날 수 있음)
// 호출: .github/actions/coverage-comment/action.yml. 테스트: node .github/scripts/coverage-summary.test.js
'use strict';
const fs = require('fs');

const MARKER = '<!-- coverage-comment -->';
const CODECOV_API = 'https://api.codecov.io/api/v2/github';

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

// 결과 파일 기준 수치를 Codecov 수치와 같은 모양({ coverage, hits, lines })으로 바꿈
function fromFile(path) {
  const text = fs.readFileSync(path, 'utf8');
  const { lines } = path.endsWith('.xml') ? fromJacoco(text) : fromLcov(text);
  if (!lines) throw new Error(`커버리지 수치를 찾지 못함: ${path}`);
  return { coverage: +((lines.covered / lines.total) * 100).toFixed(2), hits: lines.covered, lines: lines.total };
}

// Codecov 커밋 리포트의 전체 수치. 처리 중이거나 없으면 null
async function codecovTotals(slug, sha, fetchImpl = fetch) {
  const res = await fetchImpl(`${CODECOV_API}/${slug.owner}/repos/${slug.repo}/commits/${sha}/`);
  if (!res.ok) return null;
  const d = await res.json();
  const t = d.totals;
  if (d.state !== 'complete' || !t || typeof t.coverage !== 'number') return null;
  return { coverage: t.coverage, hits: t.hits, lines: t.lines };
}

async function waitFor(fn, { tries, delayMs }) {
  for (let i = 0; i < tries; i++) {
    const v = await fn();
    if (v) return v;
    if (i < tries - 1) await new Promise((r) => setTimeout(r, delayMs));
  }
  return null;
}

const fmt = (n) => `${n.toFixed(2)}%`;

// Codecov 댓글에서 제목 줄과 의견 요청 줄을 빼고 본문만 남김
function codecovPatchSection(body) {
  const lines = body.split('\n').filter((l) => !/^## \[Codecov\]/.test(l) && !l.startsWith(':loudspeaker:'));
  return ['', '### 바꾼 줄의 커버리지', '', ...lines].join('\n').trimEnd();
}

function render({ head, base, source, sha, baseRef, codecovUrl, patch }) {
  const delta = base ? head.coverage - base.coverage : null;
  const deltaText = delta === null ? '-' : `${delta > 0 ? '+' : ''}${delta.toFixed(2)}%p`;
  const icon = delta === null ? '' : delta > 0 ? ' 🔼' : delta < 0 ? ' 🔽' : '';
  return [
    MARKER,
    `## 📊 전체 커버리지 [Codecov](${codecovUrl})`,
    '',
    `| | \`${baseRef}\` | 이 PR | 변화 |`,
    '|---|---|---|---|',
    `| 라인 커버리지 | ${base ? fmt(base.coverage) : '-'} | **${fmt(head.coverage)}** | ${deltaText}${icon} |`,
    `| 커버된 줄 / 전체 줄 | ${base ? `${base.hits} / ${base.lines}` : '-'} | ${head.hits} / ${head.lines} | |`,
    '',
    source === 'codecov'
      ? `수치는 Codecov 리포트와 같음. 기준 커밋 \`${sha.slice(0, 7)}\`, 새 커밋을 올리면 이 댓글이 갱신됨`
      : `⚠️ Codecov 처리가 끝나지 않아 커버리지 결과 파일로 계산한 수치임(Codecov와 몇 %p 다를 수 있음). 기준 커밋 \`${sha.slice(0, 7)}\``,
    patch ? codecovPatchSection(patch) : '',
  ].join('\n').trimEnd();
}

// github-script에서 부름. 같은 표시가 있는 이전 댓글을 찾아 고치고, 없으면 새로 남김
const isCodecov = (c) => c.user?.login === 'codecov[bot]';

async function run({ github, context, core, file, tries = 18, delayMs = 10000, codecovTries = 6 }) {
  const pr = context.payload.pull_request;
  if (!pr) return core.info('PR 이벤트가 아니라 건너뜀');
  const slug = context.repo;
  let head = await waitFor(() => codecovTotals(slug, pr.head.sha), { tries, delayMs });
  const source = head ? 'codecov' : 'file';
  if (!head) {
    core.warning('Codecov 리포트를 기다렸지만 처리되지 않아 결과 파일로 계산함');
    head = fromFile(file);
  }
  const base = await codecovTotals(slug, pr.base.sha).catch(() => null);
  const listComments = () => github.paginate(github.rest.issues.listComments, { ...slug, issue_number: pr.number, per_page: 100 });
  // Codecov 댓글은 리포트 처리 직후에 달리므로 잠깐 기다림. 늦게 달리면 다음 커밋 때 반영됨
  let comments = await listComments();
  if (source === 'codecov') {
    for (let i = 1; i < codecovTries && !comments.some(isCodecov); i++) {
      await new Promise((r) => setTimeout(r, delayMs));
      comments = await listComments();
    }
  }
  const codecov = comments.find(isCodecov);
  const body = render({
    head, base, source, sha: pr.head.sha, baseRef: pr.base.ref,
    codecovUrl: `https://app.codecov.io/gh/${slug.owner}/${slug.repo}/pull/${pr.number}`,
    patch: codecov?.body,
  });
  const mine = comments.find((c) => c.user?.type === 'Bot' && c.body?.startsWith(MARKER));
  try {
    if (mine) await github.rest.issues.updateComment({ ...slug, comment_id: mine.id, body });
    else await github.rest.issues.createComment({ ...slug, issue_number: pr.number, body });
  } catch (e) {
    // Dependabot·포크 PR은 토큰이 읽기 전용이라 댓글을 남길 수 없음
    if (e.status !== 403) throw e;
    core.warning('PR에 댓글을 쓸 권한이 없어 커버리지 댓글을 건너뜀(Dependabot·포크 PR 또는 pull-requests: write 누락)');
    return;
  }
  // 내용을 옮겨 담았으니 원래 Codecov 댓글은 접음(이미 접혀 있어도 다시 요청해도 됨)
  if (codecov?.node_id) {
    try {
      await github.graphql('mutation($id: ID!) { minimizeComment(input: { subjectId: $id, classifier: OUTDATED }) { clientMutationId } }', { id: codecov.node_id });
    } catch (e) {
      core.warning(`Codecov 댓글을 접지 못함: ${e.message}`);
    }
  }
}

module.exports = { fromJacoco, fromLcov, fromFile, codecovTotals, codecovPatchSection, render, run, MARKER };
