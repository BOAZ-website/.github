// 짧은 문서 PR 봇 승인: .md만 추가·수정하고 바뀐 줄이 20줄 이하인 PR을 조직 GitHub App doguri-approvebot이 승인함
// 장애 hotfix PR 봇 승인: HOTFIX_REPOS에서 main으로 보내는 hotfix/* PR이 열린 [Hotfix] 이슈를 Closes로 연결하면 승인함. 코드 내용은 보지 않으므로 사람이 사후 리뷰함
// 하네스 동기화 PR 봇 승인: ganadi-harnessbot이 chore/harness-sync에서 올린 PR의 바뀐 파일이 harness-sync.js의 plan 결과와 같으면 승인함
// 판정은 이벤트 값이 아니라 API로 다시 읽은 현재 PR로 함. 파일명은 신뢰하지 않음(실행 로그에 남기지 않고 실행 요약에만 이스케이프해 적음)
// 호출: .github/workflows/docs-approve.yml. 테스트: node .github/scripts/docs-approve.test.js
'use strict';
const harness = require('./harness-sync.js');

// 파일 수와 바뀐 줄(추가+삭제) 합계의 상한
// compare API는 파일 목록을 첫 쪽에 300개까지 담으므로, 상한을 넘는 PR이 상한 이하로 잘려 보이지 않음
const MAX_FILES = 20;
const MAX_LINES = 20;
// 사람이 승인하는 경로. NFKC 정규화와 소문자 변환 뒤 비교함
const HUMAN_NAMES = ['agents.md', 'claude.md', 'skill.md', 'agents.override.md', 'claude.local.md', 'gemini.md'];
const HUMAN_DIRS = ['.claude', '.kiro', '.github']; // 모든 깊이
const HUMAN_TOP_DIR = 'conventions'; // 저장소 최상위만
// 장애 hotfix를 봇이 승인하는 저장소
const HOTFIX_REPOS = ['backend', 'frontend', 'frontend_admin', 'design-system', 'product-infra'];
// product-infra는 Terraform 코드와 문서만 봇이 승인함. scripts/, tests/, 검사 설정은 plan 게이트를 약하게 만들 수 있어 사람이 승인함
const INFRA_FILE = /\.(tf|tfvars|md)$/;
const COMPARE_LIMIT = 300; // compare API가 돌려주는 파일 수의 상한. 이만큼 오면 잘렸을 수 있음
// 하네스 동기화 PR에서 봇이 승인하는 파일. CODEOWNERS와 워크플로는 code owner가 승인함
const HARNESS_FILES = ['AGENTS.md', 'CLAUDE.md', '.githooks/commit-msg', '.github/PULL_REQUEST_TEMPLATE.md'];

const isHarness = (pr) => pr.user?.login === harness.BOT && pr.user.type === 'Bot' && pr.head.ref === harness.BRANCH;
const isHotfix = (pr) => pr.head.ref.startsWith('hotfix/') && pr.base.ref === 'main';
const pathParts = (path) => path.normalize('NFKC').toLowerCase().split('/');

// 본문의 Closes 이슈 번호. 템플릿의 HTML 주석은 뺌. 1개가 아니면 null
function closesNumber(body) {
  const found = [...(body || '').replace(/<!--[\s\S]*?(-->|$)/g, '').matchAll(/\b(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?):?\s+#(\d+)\b/gi)];
  const numbers = new Set(found.map((m) => Number(m[1])));
  return numbers.size === 1 ? [...numbers][0] : null;
}

// 두 종류에 공통인 조건
function judgeCommon(pr) {
  if (pr.state !== 'open') return '열린 PR이 아님';
  if (pr.draft) return 'draft PR임';
  if (pr.user?.type !== 'User') return '작성자가 사람 계정이 아님';
  if (!pr.head.repo || pr.head.repo.id !== pr.base.repo.id) return '같은 저장소의 브랜치가 아님';
  return null;
}

// 장애 hotfix: 승인 대상이면 null, 아니면 이유를 돌려줌
function judgeHotfix(pr, files, issue) {
  const common = judgeCommon(pr);
  if (common) return common;
  if (!HOTFIX_REPOS.includes(pr.base.repo.name)) return 'hotfix를 봇이 승인하는 저장소가 아님';
  if (!/^\[Hotfix\]\s+\S/i.test(pr.title)) return '제목이 [Hotfix]로 시작하지 않음';
  if (/장애\s*아님/.test(pr.body || '')) return '장애가 아닌 hotfix는 PM이 승인함';
  if (!issue) return '본문에 Closes로 연결한 이슈가 정확히 1개가 아니거나 없는 이슈임';
  if (issue.pull_request || issue.state !== 'open' || !/^\[Hotfix\]\s+\S/i.test(issue.title)) return '연결한 이슈가 열린 [Hotfix] 이슈가 아님';
  if (!files?.length || files.length >= COMPARE_LIMIT) return `바뀐 파일이 1~${COMPARE_LIMIT - 1}개가 아님`;
  for (const f of files) {
    for (const path of [f.filename, f.previous_filename].filter(Boolean)) {
      const parts = pathParts(path);
      if (pr.base.repo.name === 'product-infra' && !INFRA_FILE.test(path)) return `Terraform 코드·문서가 아닌 파일: ${JSON.stringify(path)}`;
      if (parts.includes('.github') || parts.at(-1) === 'codeowners') return `사람이 승인하는 경로: ${JSON.stringify(path)}`;
    }
  }
  return null;
}

// 짧은 문서: 승인 대상이면 null, 아니면 이유를 돌려줌
function judge(pr, files, tree) {
  const common = judgeCommon(pr);
  if (common) return common;
  if (pr.base.ref !== pr.base.repo.default_branch) return '대상이 기본 브랜치가 아님';
  if (/^(dev|main|hotfix\/.*)$/.test(pr.head.ref)) return 'dev, main, hotfix/* 브랜치에서 온 PR임';
  if (!files?.length || files.length > MAX_FILES) return `바뀐 파일이 1~${MAX_FILES}개가 아님`;
  if (tree.truncated) return '파일 트리가 잘려 와서 확인할 수 없음';

  const modes = new Map(tree.tree.map((e) => [e.path, e.mode]));
  let total = 0;
  for (const f of files) {
    const name = JSON.stringify(f.filename);
    if (f.status !== 'added' && f.status !== 'modified') return `추가·수정이 아닌 파일: ${name}`;
    if (!f.filename.endsWith('.md')) return `.md가 아닌 파일: ${name}`;
    const dirs = pathParts(f.filename);
    const base = dirs.pop();
    if (HUMAN_NAMES.includes(base) || dirs.some((d) => HUMAN_DIRS.includes(d)) || dirs[0] === HUMAN_TOP_DIR) return `사람이 승인하는 경로: ${name}`;
    // 줄 단위로 비교할 수 없는 파일은 0줄로 집계되고 patch가 없음
    const lines = f.additions + f.deletions;
    if (!(lines >= 1) || !f.patch) return `바뀐 줄을 확인할 수 없는 파일: ${name}`;
    if (modes.get(f.filename) !== '100644') return `일반 파일(100644)이 아닌 파일: ${name}`;
    total += lines;
  }
  if (total > MAX_LINES) return `바뀐 줄이 ${total}줄로 ${MAX_LINES}줄을 넘음`;
  return null;
}

// 작성자 login은 커밋 이메일로 정해져 위조할 수 있으므로, GitHub가 서명한 앱 커밋인지도 확인함
const isBotCommit = (c) => c.author?.login === harness.BOT && c.commit?.verification?.verified === true && [harness.BOT, 'web-flow'].includes(c.committer?.login);

// 하네스 동기화: 승인 대상이면 null, 아니면 이유를 돌려줌. 결과는 merge base에서 plan을 다시 돌려 비교함
async function judgeHarness(github, repo, pr) {
  if (pr.state !== 'open') return '열린 PR이 아님';
  if (pr.draft) return 'draft PR임';
  if (!pr.head.repo || pr.head.repo.id !== pr.base.repo.id) return '같은 저장소의 브랜치가 아님';
  if (pr.base.ref !== pr.base.repo.default_branch) return '대상이 기본 브랜치가 아님';
  // 커밋 목록도 판정한 head로 지정해 받음
  const { data: diff } = await github.rest.repos.compareCommitsWithBasehead({ ...repo, basehead: `${pr.base.ref}...${pr.head.sha}` });
  if (!diff.commits.length || diff.total_commits !== diff.commits.length) return '커밋을 모두 확인할 수 없음';
  // 뒤처진 브랜치는 비교한 트리와 실제 머지 결과가 다를 수 있음(merge base가 둘 이상이면 기본 브랜치의 수정이 되돌아감)
  if (diff.behind_by !== 0) return '기본 브랜치보다 뒤처짐. 동기화를 다시 실행해야 함';
  if (!diff.commits.every(isBotCommit)) return '동기화 봇이 만들었다고 확인할 수 없는 커밋이 있음';

  const before = await harness.getTree(github, repo, diff.merge_base_commit.sha);
  const after = await harness.getTree(github, repo, pr.head.sha);
  if (before.truncated || after.truncated) return '파일 트리가 잘려 와서 확인할 수 없음';
  const changed = harness.changedPaths(before, after);
  if (!changed.length) return '바뀐 파일이 없음';
  const { changes } = await harness.planAt(github, repo, before, harness.loadTemplates());
  const files = new Map(after.tree.map((e) => [e.path, e]));
  for (const path of changed) {
    const name = JSON.stringify(path);
    if (!HARNESS_FILES.includes(path)) return `봇이 승인하지 않는 파일: ${name}`;
    const want = changes.find((c) => c.path === path);
    const have = files.get(path);
    if (!want || have?.mode !== want.mode || have.sha !== harness.blobSha(want.content)) return `견본과 다른 파일: ${name}`;
  }
  return null;
}

// 없는 이슈(404)와 삭제된 이슈(410)는 null. 다른 API 오류는 그대로 던짐
async function getIssue(github, repo, number) {
  try {
    return (await github.rest.issues.get({ ...repo, issue_number: number })).data;
  } catch (e) {
    if (e.status === 404 || e.status === 410) return null;
    throw e;
  }
}

// 현재 PR을 읽어 판정함. 파일 목록은 두 커밋을 지정해 받으므로 조회 도중 새 커밋이 올라와도 섞이지 않음
async function readAndJudge(github, repo, number) {
  const { data: pr } = await github.rest.pulls.get({ ...repo, pull_number: number });
  if (isHarness(pr)) return { sha: pr.head.sha, reason: await judgeHarness(github, repo, pr) };
  const { data: diff } = await github.rest.repos.compareCommitsWithBasehead({ ...repo, basehead: `${pr.base.sha}...${pr.head.sha}` });
  if (isHotfix(pr)) {
    const number = closesNumber(pr.body);
    const issue = number && (await getIssue(github, repo, number));
    return { sha: pr.head.sha, reason: judgeHotfix(pr, diff.files, issue) };
  }
  const { data: tree } = await github.rest.git.getTree({ ...repo, tree_sha: pr.head.sha, recursive: '1' });
  return { sha: pr.head.sha, reason: judge(pr, diff.files, tree) };
}

async function report(core, reason) {
  const safe = reason.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  await core.summary.addRaw(`봇이 승인하지 않음. 사람이 리뷰하고 승인함\n\n<pre>${safe}</pre>\n`).write();
}

// 1단계(GITHUB_TOKEN): 승인 대상이면 판정한 커밋을 sha 출력으로 넘김
async function check({ github, context, core }) {
  const { sha, reason } = await readAndJudge(github, context.repo, context.payload.pull_request.number);
  if (reason) return report(core, reason);
  core.setOutput('sha', sha);
}

// 2단계(앱 토큰): 판정한 커밋을 승인한 뒤 다시 판정하고, 통과하지 못하면 승인을 거둠
async function approve({ github, context, core, sha, botLogin }) {
  const number = context.payload.pull_request.number;
  const pull = { ...context.repo, pull_number: number };
  const reviews = await github.paginate(github.rest.pulls.listReviews, { ...pull, per_page: 100 });
  // 이 앱의 마지막 승인·변경 요청이 같은 커밋의 승인이면 다시 승인하지 않고 재확인만 함
  const last = reviews.filter((r) => r.user?.login === botLogin && (r.state === 'APPROVED' || r.state === 'CHANGES_REQUESTED')).pop();
  const review = last?.state === 'APPROVED' && last.commit_id === sha ? last : (await github.rest.pulls.createReview({
    ...pull, commit_id: sha, event: 'APPROVE',
    body: isHarness(context.payload.pull_request)
      ? '하네스 동기화 PR의 바뀐 파일이 견본과 같음을 확인해 봇이 승인함. 처리할 사람이 자신을 Assignee로 지정하고, 필수 검사를 확인한 뒤 머지해 주세요.'
      : isHotfix(context.payload.pull_request)
      ? '장애 hotfix PR이라 봇이 승인함. 코드 내용은 검토하지 않음. 필수 검사를 확인하고 직접 머지해 주세요. 지정된 리뷰어는 복구 뒤 24시간 안에 사후 리뷰를 남겨 주세요.'
      : '문서만 바꾼 짧은 PR이라 봇이 승인함. 필수 검사를 확인하고 작성자가 직접 머지해 주세요.',
  })).data;

  let reason;
  let failure;
  try {
    const now = await readAndJudge(github, context.repo, number);
    reason = now.sha !== sha ? '승인하는 사이에 새 커밋이 올라옴' : now.reason;
  } catch (e) {
    failure = e;
    reason = '승인 뒤 재확인에 실패함';
  }
  if (!reason) return;

  try {
    await github.rest.pulls.dismissReview({ ...pull, review_id: review.id, message: '승인 뒤 재확인을 통과하지 못해 봇 승인을 취소함' });
  } catch (e) {
    await github.rest.pulls.createReview({
      ...pull, event: 'REQUEST_CHANGES',
      body: '승인 뒤 재확인을 통과하지 못했으나 봇 승인을 취소하지 못해 머지를 막음. 사람이 확인한 뒤 이 리뷰를 취소해 주세요.',
    });
    await report(core, reason);
    throw new Error(`봇 승인 취소가 거부되어 REQUEST_CHANGES를 남김: ${e.message}`);
  }
  await report(core, reason);
  if (failure) throw failure;
}

module.exports = { judge, judgeHotfix, closesNumber, check, approve };
