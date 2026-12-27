// 하네스 동기화(playbook 결정 0048): 저장소의 하네스 파일을 견본에 맞추는 PR을 ganadi-harnessbot이 만듦
// 승인 봇(docs-approve.js)도 같은 plan 함수로 결과를 비교하므로, 고치는 규칙은 여기에만 둠
// 파일 내용과 API 오류 본문은 출력하지 않음. 테스트: node .github/scripts/harness-sync.test.js
'use strict';
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const BOT = 'ganadi-harnessbot[bot]';
const BRANCH = 'chore/harness-sync';
const COMMIT = 'chore: 하네스 파일을 견본에 맞춤';
const TITLE = '[Chore] 하네스 파일을 견본에 맞춤';

const PREFIX = '- 이 저장소의 Project 기본값:';
// 공통 블록이 없는 저장소에 블록을 넣을 때 쓰는 기본값
const DEFAULTS = {
  '.github': '없음(판정 표로 판정. 워크플로·운영은 `SRE & 장애 대응`, 팀 공통 규칙·템플릿은 `Product Management`)',
  'backend': '없음(판정 표로 판정. 홈페이지·관리자 API, DB 운영, 배포가 섞여 있음)',
  'backend-docs': '없음(판정 표로 판정)',
  'backend-load-test': '없음(판정 표로 판정)',
  'design-system': 'Design System 구축',
  'frontend': '홈페이지 운영 & 유지보수',
  'frontend_admin': '관리자 페이지 개발',
  'product-infra': 'Terraform Migration(Phase 5 인수 판정 OPS-07 뒤에는 SRE & 장애 대응)',
};
const LEFTHOOK = ['lefthook.yml', 'lefthook.yaml', '.lefthook.yml', '.lefthook.yaml'];
// 저장소에서 채워야 하는 자리 표시
const PLACEHOLDER = /저장소별 항목으로 바꿈|<(?!!)[^<>\n]*[가-힣][^<>\n]*>/;

const count = (text, word) => text.split(word).length - 1;
// 표식이 2쌍이고 줄 전체가 맞으면 블록 2개, 아니면 null
function blocksOf(text) {
  const found = text.match(/^<!-- playbook-block:start [^\n]*-->$[\s\S]*?^<!-- playbook-block:end -->$/gm);
  return found?.length === 2 && count(text, 'playbook-block:start') === 2 && count(text, 'playbook-block:end') === 2 ? found : null;
}

// 견본은 이 파일과 같은 커밋의 것만 읽음
function loadTemplates(root = path.join(__dirname, '..', '..')) {
  const read = (file) => {
    const text = fs.readFileSync(path.join(root, file), 'utf8');
    if (!text.trim()) throw new Error(`견본이 비어 있음: ${file}`);
    return text;
  };
  const blocks = blocksOf(read('templates/AGENTS.md'));
  if (!blocks || blocks[1].split('\n').filter((l) => l.startsWith(PREFIX)).length !== 1) throw new Error('견본 AGENTS.md의 표식 블록이 올바르지 않음');
  return {
    blocks,
    claude: read('templates/CLAUDE.md'),
    hook: read('templates/githooks/commit-msg'),
    prTemplate: read('templates/PULL_REQUEST_TEMPLATE.md'),
    codeowners: read('templates/CODEOWNERS'),
    keeper: read('workflow-templates/repo-rule-keeper.yml'),
  };
}

// AGENTS.md의 공통 블록만 견본으로 맞춤. 고칠 수 없으면 problem
function syncAgents(repo, buffer, blocks) {
  const text = buffer.toString('utf8');
  if (!Buffer.from(text).equals(buffer) || text.includes('\r')) return { problem: 'AGENTS.md가 UTF-8·LF가 아님' };
  const withDefault = (line) => [blocks[0], blocks[1].replace(/^- 이 저장소의 Project 기본값:.*$/m, () => line)];

  if (!text.includes('playbook-block:')) {
    if (!Object.hasOwn(DEFAULTS, repo)) return { problem: 'AGENTS.md에 공통 블록이 없고 Project 기본값을 모르는 저장소임' };
    const title = /^# .*$/m.exec(text);
    if (!title) return { problem: 'AGENTS.md에 # 제목이 없음' };
    const end = title.index + title[0].length;
    return { content: `${text.slice(0, end)}\n\n${withDefault(`${PREFIX} ${DEFAULTS[repo]}`).join('\n\n')}${text.slice(end) || '\n'}` };
  }
  const current = blocksOf(text);
  if (!current) return { problem: 'AGENTS.md의 공통 블록 표식이 2쌍이 아님' };
  const lines = text.split('\n').filter((l) => l.startsWith(PREFIX));
  if (lines.length !== 1 || !current[1].split('\n').includes(lines[0])) return { problem: 'AGENTS.md의 Project 기본값 줄이 없거나 여러 개임' };
  const next = withDefault(lines[0]);
  const first = text.indexOf(current[0]);
  const second = text.indexOf(current[1], first + current[0].length);
  return { content: text.slice(0, first) + next[0] + text.slice(first + current[0].length, second) + next[1] + text.slice(second + current[1].length) };
}

// 저장소 트리와 AGENTS.md 내용(Buffer, 없으면 null)으로 고칠 파일을 정함
function plan(repo, tree, agents, templates) {
  if (tree.truncated) throw new Error('파일 트리가 잘려 옴');
  const entries = new Map(tree.tree.map((e) => [e.path, e]));
  const paths = [...entries.keys()];
  const changes = [];
  const problems = [];
  const notes = [];
  const add = (file, content, mode = '100644') => {
    const parts = file.split('/');
    // 상위 경로가 파일·링크면 새 파일이 그것을 덮어씀
    if (parts.slice(1).some((_, i) => ![undefined, '040000'].includes(entries.get(parts.slice(0, i + 1).join('/'))?.mode))) {
      problems.push(`상위 경로가 폴더가 아님: ${file}`);
      return;
    }
    changes.push({ path: file, mode, content });
    if (!entries.has(file) && PLACEHOLDER.test(content)) notes.push(`${file}의 저장소별 자리 표시를 채워 주세요.`);
  };

  if (!entries.has('AGENTS.md')) problems.push('AGENTS.md가 없음');
  else if (repo === 'engineering-playbook') notes.push('이 저장소의 AGENTS.md 공통 블록은 비교하지 않습니다.');
  else if (entries.get('AGENTS.md').mode !== '100644' || agents === null) problems.push('AGENTS.md가 일반 파일(100644)이 아님');
  else {
    const { content, problem } = syncAgents(repo, agents, templates.blocks);
    if (problem) problems.push(problem);
    else if (content !== agents.toString('utf8')) add('AGENTS.md', content);
  }
  if (!entries.has('CLAUDE.md')) add('CLAUDE.md', templates.claude);
  if (!entries.has('.githooks/commit-msg') && !LEFTHOOK.some((f) => entries.has(f))) add('.githooks/commit-msg', templates.hook, '100755');
  if (!paths.some((p) => /^(\.github\/|docs\/)?pull_request_template(\.[a-z]+$|\/.|$)/i.test(p))) add('.github/PULL_REQUEST_TEMPLATE.md', templates.prTemplate);
  if (!paths.some((p) => /^(\.github\/|docs\/)?CODEOWNERS$/.test(p))) add('.github/CODEOWNERS', templates.codeowners);
  const keeper = `.github/workflows/repo-rule-keeper${repo === '.github' ? '-run' : ''}.yml`;
  if (!entries.has(keeper)) {
    if (repo === '.github' || repo === 'backend-docs') problems.push(`${keeper}가 없음. 이 저장소는 견본과 호출 방식이 달라 직접 넣어야 함`);
    else add(keeper, templates.keeper);
  }
  return { changes, problems, notes };
}

const blobSha = (content) => crypto.createHash('sha1').update(`blob ${Buffer.byteLength(content)}\0`).update(content).digest('hex');
const filesOf = (tree) => new Map(tree.tree.filter((e) => e.type !== 'tree').map((e) => [e.path, `${e.mode} ${e.sha}`]));
// 두 트리에서 추가·삭제·변경된 경로
function changedPaths(before, after) {
  const a = filesOf(before);
  const b = filesOf(after);
  return [...new Set([...a.keys(), ...b.keys()])].filter((p) => a.get(p) !== b.get(p));
}

async function getTree(github, repo, sha) {
  const { data } = await github.rest.git.getTree({ ...repo, tree_sha: sha, recursive: '1' });
  return data;
}

// 생성과 승인이 함께 쓰는 입력 읽기와 plan 실행
async function planAt(github, repo, tree, templates) {
  const entry = tree.tree.find((e) => e.path === 'AGENTS.md' && e.mode === '100644');
  const agents = entry ? Buffer.from((await github.rest.git.getBlob({ ...repo, file_sha: entry.sha })).data.content, 'base64') : null;
  return plan(repo.repo, tree, agents, templates);
}

const hashOf = (templates) => crypto.createHash('sha256').update(JSON.stringify(templates)).digest('hex');
const marker = (hash) => `<!-- harness-sync:${hash} -->`;

function bodyOf(repo, { changes, notes }, hash) {
  const owned = changes.map((c) => c.path).filter((p) => p === '.github/CODEOWNERS' || p.startsWith('.github/workflows/') || (repo === '.github' && p === '.github/PULL_REQUEST_TEMPLATE.md'));
  const list = (items) => items.map((i) => `- ${i}`).join('\n');
  return [
    [
      '> **이 PR이 올라온 이유**',
      '> 이 저장소의 하네스 파일(AI 지침, 커밋 훅, PR 템플릿 등)이 조직 공통 견본과 다르거나 빠져 있어서, `ganadi-harnessbot`이 견본대로 고친 PR을 자동으로 올렸습니다.',
      '> 견본은 조직 [`.github` 저장소](https://github.com/BOAZ-website/.github/tree/main/templates)에 있습니다.',
    ].join('\n'),
    `## 바뀐 파일\n\n${list(changes.map((c) => `\`${c.path}\``))}`,
    `## 처리 방법\n\n${list([
      '처리하실 분이 자신을 Assignee로 지정하고, 내용과 필수 검사를 확인한 뒤 머지해 주세요.',
      '이 브랜치에는 커밋하지 말아 주세요. 고칠 내용이 있으면 견본을 고쳐 주세요.',
      '규칙: engineering-playbook [결정 0048](https://github.com/BOAZ-website/engineering-playbook/blob/main/decisions/0048-harness-sync-bot.md), `conventions/code-review.md` "하네스 동기화 PR"',
      ...(owned.length ? [`코드 소유자 승인이 필요한 파일: ${owned.map((p) => `\`${p}\``).join(', ')}`] : []),
    ])}`,
    ...(notes.length ? [`## 머지 전 확인\n\n${list(notes)}`] : []),
    marker(hash),
  ].join('\n\n');
}

// 읽기만 하고 할 일을 정함. action: none, create, update, body, close, blocked
async function inspect({ github, owner, repo }, info, templates) {
  const at = { owner, repo };
  const { data: branch } = await github.rest.repos.getBranch({ ...at, branch: info.default_branch });
  const base = { sha: branch.commit.sha, treeSha: branch.commit.commit.tree.sha };
  const baseTree = await getTree(github, at, base.sha);
  const planned = await planAt(github, at, baseTree, templates);
  const hash = hashOf(templates);
  const result = { ...planned, base, body: bodyOf(repo, planned, hash) };
  const blocked = (error) => ({ ...result, action: 'blocked', error });

  const { data: prs } = await github.rest.pulls.list({ ...at, head: `${owner}:${BRANCH}`, state: 'all', sort: 'created', direction: 'desc', per_page: 100 });
  const open = prs.filter((p) => p.state === 'open');
  if (open.some((p) => p.user?.login !== BOT)) return blocked(`${BRANCH} 브랜치의 열린 PR 작성자가 봇이 아님`);
  if (open.some((p) => p.base.ref !== info.default_branch)) return blocked('열린 봇 PR의 대상이 기본 브랜치가 아님');
  const pr = open[0];

  let head;
  try {
    head = (await github.rest.git.getRef({ ...at, ref: `heads/${BRANCH}` })).data.object.sha;
  } catch (e) {
    if (e.status !== 404) throw e;
  }
  let behind;
  if (head) {
    const { data: ahead } = await github.rest.repos.compareCommitsWithBasehead({ ...at, basehead: `${base.sha}...${head}` });
    if (ahead.total_commits !== ahead.commits.length || ahead.commits.some((c) => c.author?.login !== BOT)) return blocked(`${BRANCH} 브랜치에 사람 커밋이 있어 건드리지 않음`);
    behind = ahead.behind_by > 0;
  }
  Object.assign(result, { pr, head });

  if (!planned.changes.length) return { ...result, action: pr ? 'close' : 'none' };
  if (pr) {
    const headTree = await getTree(github, at, head);
    if (headTree.truncated) throw new Error('파일 트리가 잘려 옴');
    const want = new Map(planned.changes.map((c) => [c.path, `${c.mode} ${blobSha(c.content)}`]));
    const have = filesOf(headTree);
    const changed = changedPaths(baseTree, headTree);
    if (behind || changed.length !== want.size || changed.some((p) => want.get(p) !== have.get(p))) return { ...result, action: 'update' };
    return { ...result, action: (pr.body || '').replace(/\r\n/g, '\n') === result.body ? 'none' : 'body' };
  }
  const last = prs.find((p) => p.user?.login === BOT);
  if (last?.state === 'closed' && !last.merged_at && last.body?.includes(marker(hash))) {
    return { ...result, action: 'none', warning: '같은 견본의 봇 PR이 머지되지 않고 닫혀 다시 만들지 않음' };
  }
  return { ...result, action: 'create' };
}

async function write({ github, owner, repo }, info, r) {
  const at = { owner, repo };
  const ref = `heads/${BRANCH}`;
  if (r.action === 'body') return github.rest.pulls.update({ ...at, pull_number: r.pr.number, body: r.body });
  if (r.action === 'close') {
    // 해시를 남기면 사람이 닫은 PR로 보고 다시 만들지 않으므로 본문을 바꿈
    await github.rest.pulls.update({ ...at, pull_number: r.pr.number, state: 'closed', body: '바꿀 것이 없어 봇이 닫았습니다.' });
    return github.rest.git.deleteRef({ ...at, ref });
  }
  if (r.action === 'create' && r.head) await github.rest.git.deleteRef({ ...at, ref });
  const tree = [];
  for (const c of r.changes) {
    const { data } = await github.rest.git.createBlob({ ...at, content: Buffer.from(c.content).toString('base64'), encoding: 'base64' });
    tree.push({ path: c.path, mode: c.mode, type: 'blob', sha: data.sha });
  }
  const { data: newTree } = await github.rest.git.createTree({ ...at, base_tree: r.base.treeSha, tree });
  const parents = r.action === 'update' ? [r.head, r.base.sha] : [r.base.sha];
  const { data: commit } = await github.rest.git.createCommit({ ...at, message: COMMIT, tree: newTree.sha, parents });
  if (r.action === 'update') {
    await github.rest.git.updateRef({ ...at, ref, sha: commit.sha, force: false });
    return github.rest.pulls.update({ ...at, pull_number: r.pr.number, body: r.body });
  }
  await github.rest.git.createRef({ ...at, ref: `refs/${ref}`, sha: commit.sha });
  return github.rest.pulls.create({ ...at, title: TITLE, head: BRANCH, base: info.default_branch, body: r.body });
}

async function run(args, apply) {
  const { github, core, owner, repo } = args;
  // 공개 여부를 읽기 전에는 비공개로 다룸
  let isPrivate = true;
  const fail = (message) => core.setFailed(isPrivate ? `${repo}: 실패` : `${repo}: ${message}`);
  try {
    const { data: info } = await github.rest.repos.get({ owner, repo });
    isPrivate = info.private !== false;
    const r = await inspect(args, info, loadTemplates());
    const changed = !['none', 'blocked'].includes(r.action);
    if (!apply) {
      core.setOutput('changed', String(changed));
      core.setOutput('workflows', String(['create', 'update'].includes(r.action) && r.changes.some((c) => c.path.startsWith('.github/workflows/'))));
    } else if (changed && !args.dryRun) {
      await write(args, info, r);
    }
    const failed = r.action === 'blocked' || r.problems.length > 0;
    core.info(`${repo}: ${changed ? '변경 있음' : failed ? '실패' : '통과'}`);
    // 바꿀 것이 있으면 문제와 알림은 sync에서 보고함
    if (!apply && changed) return;
    if (!isPrivate) {
      if (changed) core.info(`${r.action}: ${r.changes.map((c) => c.path).join(', ')}`);
      if (r.warning) core.warning(`${repo}: ${r.warning}`);
      r.notes.forEach((n) => core.notice(`${repo}: ${n}`));
    }
    if (failed) fail([r.error, ...r.problems].filter(Boolean).join('; '));
  } catch (e) {
    if (!apply) core.setOutput('changed', 'false');
    fail(e.status ? `API 오류(HTTP ${e.status})` : e.message);
  }
}

// 읽기 토큰으로 바꿀 것이 있는지 확인함. 출력: changed, workflows
const check = (args) => run(args, false);
// 쓰기 토큰으로 브랜치와 PR을 만들거나 고침. dryRun이면 쓰지 않음
const sync = (args) => run(args, true);

module.exports = { BOT, BRANCH, DEFAULTS, loadTemplates, plan, planAt, getTree, blobSha, changedPaths, check, sync };
