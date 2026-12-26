// repo-rule-keeper PR 검사 코드. .github/workflows/repo-rule-keeper.yml이 job.workflow_sha의 이 파일을 받아 씀
// 잡 하나가 single()로 PR 정리 → 검사 6개 → 최종 판정을 차례로 실행함. 잡 시작·준비 시간을 한 번만 씀(#213, #224)
// 공개 저장소(RRK_RULE_STATUS=true)는 규칙별 결과를 커밋 상태 "<최종 상태 이름> / <검사 이름>"으로도 기록해 PR 체크 목록에 규칙마다 한 줄씩 보임. 필수 검사는 최종 상태 하나뿐임
'use strict';

// 커밋 상태 context는 대상 브랜치별로 나눔(같은 SHA의 PR이 main·dev로 둘 있어도 서로 덮어쓰지 않음)
const ctxOf = p => p.base.ref === p.base.repo.default_branch ? 'repo-rule-keeper' : `repo-rule-keeper (${p.base.ref})`;
const CLOSES = /\b(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?)\s*:?\s+(?:([\w.-]+)\/([\w.-]+))?#(\d+)/gi;
const stripComments = s => (s || '').replace(/<!--[\s\S]*?-->/g, '');
// Dependabot PR은 연결할 이슈가 없고, 본문의 패키지 릴리스 노트에 든 "fixes #123"이 이 저장소 이슈로 읽힐 수 있어 Closes를 읽지 않음
// 작성자 계정으로 판정함. [bot]으로 끝나는 계정 이름은 사람이 만들 수 없음(브랜치 이름은 누구나 만들 수 있어 쓰지 않음)
const DEPENDABOT = 'dependabot[bot]';
// user는 작성자 계정 이름. 검사 입력(pr.user)과 GitHub API 원본(x.user.login) 모두 이 함수로 판정함
const closesOf = (user, body) => user === DEPENDABOT ? [] : [...stripComments(body).matchAll(CLOSES)];
const NAMES = { title: '제목', base: '대상 브랜치', closes: '이슈 연결', people: '담당자·리뷰어', checklist: '체크리스트', mark: 'AI 표기' };

// AI 공동 작성자·생성 도구 표기(playbook conventions/ai-usage.md "AI 표기 검사"). 저장소 커밋 훅(templates/githooks/commit-msg)과 같은 기준이며 한쪽을 고치면 다른 쪽도 고침
// 줄 맨 앞의 표기만 봄. 도구를 언급한 문장, 이름이 같은 사람은 통과
const AI_FROM = Date.parse('2026-12-27T00:00:00+09:00');
const AI_TOOL = '((github|google|openai)[ \\t]+)?(claude|anthropic|openai|codex|chatgpt|copilot|cursor|gemini|antigravity|windsurf|kiro|aider|codeium|tabnine|devin)';
const AI_NAME = `${AI_TOOL}([ \\t-]+((code|ai|agent|assistant|cli|opus|sonnet|haiku|fable)([^a-z<\\n][^<\\n]*)?|[0-9(][^<\\n]*))?[ \\t\\r]*(<|$)`;
const AI_MARKS = [
  new RegExp(`^Co-Authored-By:([ \\t]*${AI_NAME}|.*(\\[bot\\]|<noreply@anthropic\\.com>|<cursoragent@cursor\\.com>))`, 'im'),
  new RegExp(`^(🤖[ \\t]*)?(generated|created|written|assisted)[ \\t]+(with|by)[ \\t]+\\[?${AI_TOOL}([^a-z]|$)`, 'im'),
  /^Claude-Session:/im,
];
const hasAiMark = s => AI_MARKS.some(re => re.test(s || ''));

// 판정에 쓰는 입력만 모은 지문. updated_at은 봇 댓글·라벨처럼 재검사를 부르지 않는 변경에도 바뀌어 pending이 남으므로 쓰지 않음
async function fpOf({ github, context }, x) {
  const { owner, repo } = context.repo;
  const ref = closesOf(x.user?.login, x.body);
  const iss = ref.length === 1 && (!(ref[0][1] || ref[0][2]) || `${ref[0][1]}/${ref[0][2]}`.toLowerCase() === `${owner}/${repo}`.toLowerCase()) ? Number(ref[0][3]) : 0;
  const reviews = await github.paginate(github.rest.pulls.listReviews, { owner, repo, pull_number: x.number });
  return JSON.stringify([x.head.sha, x.base.ref, x.title, x.body || '', x.assignees.map(a => a.login).sort(),
    x.requested_reviewers.map(u => u.login).sort(), x.requested_teams.map(t => t.slug).sort(), reviews.length,
    iss ? (await github.rest.issues.get({ owner, repo, issue_number: iss })
      .catch(e => { if (e.status === 404) return { data: {} }; throw e; })).data.body || '' : null]);
}

// PR 정리: 상태를 pending으로 기록하고 자동 수정한 뒤 검사 입력을 set(이름, 값)으로 넘김
async function prep(d, inputPr, set) {
  const { github, context, core } = d;
  const { owner, repo } = context.repo, p = context.payload;
  const n = Number(inputPr) || p.pull_request?.number || (p.issue?.pull_request ? p.issue.number : 0);
  if (!n) { core.setFailed('검사할 PR 번호를 찾지 못했습니다.'); return; }

  const { data: first } = await github.rest.pulls.get({ owner, repo, pull_number: n });
  // 이후 단계가 실패해도 최종 판정이 상태를 기록할 수 있도록 번호·SHA·context를 먼저 넘김(PR 정보는 아래 두 번째 조회 하나로만 만듦)
  set('number', String(n));
  set('sha', first.head.sha);
  set('ctx', ctxOf(first));

  // 닫힌 PR은 상태를 쓰지 않음. 같은 커밋을 쓰는 열린 PR의 결과를 덮지 않기 위함(닫힌 PR에 댓글이 달려 재검사가 와도 마찬가지)
  // 커밋 상태를 먼저 pending으로 기록(최종 판정이 덮어씀)
  if (first.state === 'open') await github.rest.repos.createCommitStatus({
    owner, repo, sha: first.head.sha, context: ctxOf(first), state: 'pending', description: '규칙을 검사하고 있습니다.',
    target_url: `${context.serverUrl}/${owner}/${repo}/actions/runs/${context.runId}`,
  });

  // 대상 브랜치를 바꾼 PR: 이전 대상 이름의 커밋 상태(실패·검사 중)가 같은 커밋에 남아 PR 화면에 실패로 보이므로 성공으로 덮어 정리함(#142)
  // 이벤트의 변경 전 값 대신 커밋 상태 목록을 봄(대기 중 실행이 취소돼도 다음 실행이 정리함). PR 이벤트 실행과 이슈·댓글 재검사 실행은 동시에 돌 수 있으나 같은 정리를 다시 써도 결과가 같음
  // 같은 커밋으로 그 대상에 열린 다른 PR이 있으면 그 PR의 결과이므로 건드리지 않음. 정리는 표시용이라 실패해도 검사를 멈추지 않음
  if (first.state === 'open') {
    try {
      // 규칙별 상태("<대상 상태 이름> / <검사 이름>")도 앞부분의 대상 상태 이름으로 판단함(#224)
      const cur = ctxOf(first), PRE = 'repo-rule-keeper', baseCtx = c => c.split(' / ')[0];
      const all = await github.paginate(github.rest.repos.listCommitStatusesForRef, { owner, repo, ref: first.head.sha, per_page: 100 });
      const latest = new Map();
      for (const s of all) if (!latest.has(s.context)) latest.set(s.context, s); // 목록은 최신순
      const stale = [...latest.values()].filter(s => baseCtx(s.context) !== cur && s.state !== 'success'
        && (baseCtx(s.context) === PRE || (baseCtx(s.context).startsWith(`${PRE} (`) && baseCtx(s.context).endsWith(')'))));
      if (stale.length) {
        const open = await github.paginate(github.rest.pulls.list, { owner, repo, state: 'open', per_page: 100 });
        for (const s of stale) {
          const base = baseCtx(s.context) === PRE ? first.base.repo.default_branch : baseCtx(s.context).slice(PRE.length + 2, -1);
          if (open.some(x => x.number !== n && x.head.sha === first.head.sha && x.base.ref === base)) continue;
          await github.rest.repos.createCommitStatus({
            owner, repo, sha: first.head.sha, context: s.context, state: 'success',
            description: `대상 브랜치가 ${first.base.ref}(으)로 바뀌어 더 이상 쓰지 않는 결과입니다. ${cur} 결과를 보세요.`.slice(0, 140),
            target_url: `${context.serverUrl}/${owner}/${repo}/actions/runs/${context.runId}`,
          });
          core.notice(`이전 대상 브랜치의 상태 ${s.context}(${s.state})를 정리했습니다.`);
        }
      }
    } catch (e) { core.warning(`이전 대상 브랜치의 상태를 정리하지 못했습니다. 검사는 계속합니다: ${e.message}`); }
  }

  // 작업 종류 라벨: 제목 [Type]에 맞는 라벨 1개만 남김
  const LABELS = { feat: '⭐️ FEAT', fix: '🐛 FIX', hotfix: '🚑 HOTFIX', docs: '✏️ DOCS', refactor: '🛠️ REFACTOR',
                   style: '🧁 STYLE', test: '🔎 TEST', release: '🚀 RELEASE', chore: '🧹 CHORE',
                   deps: '📦 DEPENDENCIES' };
  const tm = first.title.match(/^\[([A-Za-z]+)\]/);
  const want = tm && LABELS[tm[1].toLowerCase()];
  const have = first.labels.map(l => l.name);
  for (const l of have.filter(x => Object.values(LABELS).includes(x) && x !== want)) {
    await github.rest.issues.removeLabel({ owner, repo, issue_number: n, name: l }).catch(() => {});
  }
  if (want && !have.includes(want)) await github.rest.issues.addLabels({ owner, repo, issue_number: n, labels: [want] });

  // Assignee: 비어 있으면 PR 작성자를 지정
  if (first.assignees.length < 1 && first.user.type !== 'Bot') {
    await github.rest.issues.addAssignees({ owner, repo, issue_number: n, assignees: [first.user.login] });
  }

  // 정리가 끝난 뒤 다시 조회한 결과 하나로 검사 입력 전체를 만듦(두 조회 값을 섞으면 옛 본문으로 통과할 수 있음). fp는 판정 전 변경 확인 기준
  const { data: pr } = await github.rest.pulls.get({ owner, repo, pull_number: n });
  if (pr.head.sha !== first.head.sha) { core.setFailed('검사하는 동안 새 커밋이 올라왔습니다. 새 커밋은 다음 실행에서 검사합니다.'); return; }
  set('ctx', ctxOf(pr));
  set('pr', JSON.stringify({
    number: n, sha: pr.head.sha, fp: await fpOf(d, pr), title: pr.title, body: pr.body || '', baseRef: pr.base.ref, headRef: pr.head.ref,
    defaultBranch: pr.base.repo.default_branch, user: pr.user.login, assignees: pr.assignees.map(a => a.login), context: ctxOf(pr),
  }));
}

// 검사 6개. 각각 { msg: 커밋 상태에 쓰는 실패 문구(통과면 ''), fails: 요약 목록, extra: 요약 추가 목록 }을 돌려줌
const CHECKS = {
  async title(d, pr) {
    const fails = [];
    // 제목 규칙: [Type] 내용, Type 9종 + 의존성 업데이트 PR용 [Deps](conventions/issue-pr.md "제목")
    if (!/^\[(Feat|Fix|Hotfix|Docs|Refactor|Style|Test|Release|Chore|Deps)\]\s+\S/i.test(pr.title)) {
      fails.push('제목을 [Feat]·[Fix]·[Hotfix]·[Docs]·[Refactor]·[Style]·[Test]·[Release]·[Chore]·[Deps] 중 하나로 시작해 주세요.');
    }
    return { msg: fails.join(' '), fails };
  },

  async base({ github, context, core }, pr) {
    const fails = [];
    // 대상 브랜치: 기본 브랜치가 아닌 곳으로 보내는 PR은 dev(릴리스), hotfix/*에서만(release/* 브랜치는 쓰지 않음, conventions/git.md)
    if (pr.baseRef !== pr.defaultBranch && !(pr.headRef === 'dev' || /^hotfix\//i.test(pr.headRef))) {
      const { owner, repo } = context.repo;
      // 보호 브랜치(main·dev)를 대상으로 한 기능 PR은 쌓아 올린 PR이 아니라 대상 지정 오류로 봄
      const isProtectedBase = pr.baseRef === 'main' || pr.baseRef === 'dev';
      let parents = [];
      if (!isProtectedBase) {
        try {
          parents = (await github.paginate(github.rest.pulls.list, {
            owner, repo, state: 'open', head: `${owner}:${pr.baseRef}`, per_page: 100,
          })).filter(p => p.number !== pr.number && p.head.repo?.full_name?.toLowerCase() === `${owner}/${repo}`.toLowerCase())
            .sort((a, b) => a.number - b.number);
        } catch (e) {
          // 조회 실패는 판정을 바꾸지 않음(어차피 실패). 경고만 남기고 대상 지정 오류 문구로 안내함
          core.warning(`앞 PR을 조회하지 못해 대상 브랜치 오류로 안내합니다: ${e.message}`);
        }
      }
      if (parents.length) {
        const refs = parents.map(p => `#${p.number}`).join('·');
        const nextTarget = parents.every(p => p.base?.ref === pr.defaultBranch) ? `대상이 ${pr.defaultBranch}(으)로` : '대상 브랜치가';
        // 커밋 상태 설명은 140자에서 잘리므로 재승인 안내를 앞에 둠
        fails.push(`재승인이 필요합니다. 앞 PR ${refs} 위에 쌓은 PR이라, 앞 PR이 머지되어 ${nextTarget} 바뀌면 다시 검사합니다(process/repo-rule-keeper.md 3절).`);
      } else {
        fails.push(`기능 PR은 ${pr.defaultBranch} 브랜치로 보내 주세요. ${pr.baseRef} 브랜치로는 dev(릴리스)와 hotfix/* 브랜치만 보낼 수 있습니다.`);
      }
    }
    return { msg: fails.join(' '), fails };
  },

  async closes({ github, context }, pr) {
    const closes = closesOf(pr.user, pr.body);
    // 면제는 제목이 아니라 브랜치로 판정: 기본 브랜치가 아닌 대상, 또는 소스가 dev(릴리스)·hotfix/*(대상 브랜치 검사와 같은 기준). Dependabot PR도 면제
    const exempt = pr.baseRef !== pr.defaultBranch || pr.headRef === 'dev' || /^hotfix\//i.test(pr.headRef) || pr.user === DEPENDABOT;
    const fails = [];
    if (exempt ? closes.length > 1 : closes.length !== 1) {
      fails.push(exempt ? `Closes 이슈는 1개까지만 적어 주세요(지금 ${closes.length}개).` : closes.length ? `Closes 이슈를 1개만 적어 주세요(지금 ${closes.length}개).` : '본문에 Closes #이슈번호를 1개 적어 주세요.');
    }
    // 같은 저장소 이슈만 허용(owner/repo#n 형식이 현재 저장소가 아니면 실패)
    const { owner, repo } = context.repo;
    const same = ([, o, r]) => !(o || r) || `${o}/${r}`.toLowerCase() === `${owner}/${repo}`.toLowerCase();
    if (!closes.every(same)) fails.push('Closes에는 이 저장소의 이슈만 적을 수 있습니다.');
    // Closes 번호가 실제 이슈인지 확인(PR 번호나 없는 번호면 실패)
    for (const num of new Set(closes.filter(same).map(m => Number(m[3])))) {
      const issue = await github.rest.issues.get({ owner, repo, issue_number: num }).then(r => r.data, e => { if (e.status === 404) return null; throw e; });
      if (!issue) fails.push(`Closes에 적은 #${num} 이슈가 없습니다.`);
      else if (issue.pull_request) fails.push(`Closes에 적은 #${num}은 이슈가 아니라 PR입니다.`);
    }
    return { msg: fails.join(' '), fails };
  },

  async people({ github, context }, info) {
    const { owner, repo } = context.repo;
    const n = info.number;
    const { data: pr } = await github.rest.pulls.get({ owner, repo, pull_number: n });
    const reviews = await github.paginate(github.rest.pulls.listReviews, { owner, repo, pull_number: n });
    // 팀 리뷰 요청은 저장소 토큰에 requested_teams로 보이지 않을 수 있어 타임라인의 요청·취소 기록으로도 셈
    const timeline = await github.paginate(github.rest.issues.listEventsForTimeline, { owner, repo, issue_number: n });
    const req = new Map();
    for (const e of timeline) {
      if (e.event !== 'review_requested' && e.event !== 'review_request_removed') continue;
      const key = e.requested_team ? 'team:' + e.requested_team.slug : 'user:' + (e.requested_reviewer?.login || '');
      req.set(key, e.event === 'review_requested');
    }
    const hasReviewer = pr.requested_reviewers.length > 0 || pr.requested_teams.length > 0
      || [...req.values()].some(Boolean)
      || reviews.some(r => r.user && r.user.login !== pr.user.login);
    const fails = [];
    // Dependabot PR은 리뷰어 검사도 면제함. minor·patch는 dependabot-approve 봇이 승인하는데, 봇의 승인은 이 검사를 다시 실행하지 않음. 승인 1명은 룰셋이 요구함
    if (!hasReviewer && info.user !== DEPENDABOT) fails.push('리뷰어(Reviewer)를 지정해 주세요.');
    // 담당자는 Dependabot PR도 요구함. 처리하는 팀원이 자기를 지정해야 누가 처리했는지 남음(2026-12-22 PM 결정). 봇 작성 PR은 정리 단계에서 자동 지정하지 않음
    if (info.assignees.length < 1) fails.push('담당자(Assignee)를 지정해 주세요.');
    return { msg: fails.join(' '), fails };
  },

  async checklist({ github, context }, pr) {
    const { owner, repo } = context.repo;
    const norm = s => s.replace(/[`*_]/g, '').replace(/\s+/g, ' ').trim();
    // 미체크 항목만 뽑음. 사유 댓글은 보지 않음(결정 0019). 못 한 일은 하위 이슈로 나누고 항목 뒤에 사유·후속 이슈를 적어 체크함(#222)
    const items = b => stripComments(b).replace(/```[\s\S]*?```/g, '').split('\n').map(l => l.match(/^\s*[-*] \[ \]\s+(\S.*)$/)).filter(Boolean).map(m => norm(m[1]));
    const closes = closesOf(pr.user, pr.body);
    const fails = [];

    const prMiss = items(pr.body);
    let issueMiss = [];
    if (closes.length === 1) {
      // 다른 저장소 Closes와 없는 번호는 이슈 연결 검사가 실패 처리하므로 여기서는 같은 저장소만 조회하고 없으면 빈 본문으로 봄
      const [, o, r, num] = closes[0];
      const same = !(o || r) || `${o}/${r}`.toLowerCase() === `${owner}/${repo}`.toLowerCase();
      const { data: issue } = same ? await github.rest.issues.get({ owner, repo, issue_number: Number(num) })
        .catch(e => { if (e.status === 404) return { data: { body: '' } }; throw e; }) : { data: { body: '' } };
      issueMiss = items(issue.body);
    }
    if (prMiss.length) fails.push(`PR 본문에 체크하지 않은 항목이 ${prMiss.length}개 있습니다.`);
    if (issueMiss.length) fails.push(`연결 이슈에 체크하지 않은 항목이 ${issueMiss.length}개 있습니다.`);

    const msg = fails.length ? fails.join(' ') + ' 모두 체크하고, 못 한 항목은 뒤에 "→ 후속 #번호(사유: …)"를 적어 주세요.' : '';
    return { msg, fails, extra: [...prMiss.map(i => `체크하지 않은 PR 항목: ${i}`), ...issueMiss.map(i => `체크하지 않은 이슈 항목: ${i}`)] };
  },

  async mark({ github, context, now = Date.now() }, pr) {
    const fails = [];
    // 시행일 전에는 검사하지 않음. Dependabot PR은 본문에 다른 프로젝트의 릴리스 노트가 들어가므로 제외함
    if (now < AI_FROM || pr.user === DEPENDABOT) return { msg: '', fails };
    // 주석과 코드 블록은 규칙을 설명하려고 인용한 것으로 보고 제외함
    if (hasAiMark(stripComments(pr.body).replace(/```[\s\S]*?```/g, ''))) fails.push('PR 본문에서 AI 표기를 지워 주세요.');
    // 릴리스 PR(dev → 기본 브랜치가 아닌 대상)은 본문만 봄. 커밋은 dev에 들어갈 때 검사했고, dev의 커밋은 고칠 수 없어 한 번 섞이면 릴리스가 계속 막힘
    const isRelease = pr.baseRef !== pr.defaultBranch && pr.headRef === 'dev';
    const commits = isRelease ? [] : await github.paginate(github.rest.pulls.listCommits, { ...context.repo, pull_number: pr.number, per_page: 100 });
    const bad = commits.filter(c => Date.parse(c.commit.committer.date) >= AI_FROM && c.author?.login !== DEPENDABOT && hasAiMark(c.commit.message));
    if (bad.length) fails.push(`커밋 ${bad.length}개에 AI 표기가 있습니다(${bad.slice(0, 3).map(c => c.sha.slice(0, 7)).join(', ')}${bad.length > 3 ? ' 등' : ''}). 새 브랜치로 옮겨 다시 올려 주세요(playbook ai-usage.md "AI 표기 검사").`);
    return { msg: fails.join(' '), fails, extra: bad.map(c => `AI 표기가 있는 커밋: ${c.sha.slice(0, 7)}`) };
  },
};

// 검사 하나를 돌리고 요약을 쓴 뒤 실패 문구를 돌려줌
async function runCheck(d, key, pr) {
  const { msg, fails, extra } = await CHECKS[key](d, pr);
  const s = d.core.summary.addHeading(`PR #${pr.number} ${NAMES[key]}: ${msg ? '실패' : '통과'}`, 3).addList(msg ? fails : ['모든 규칙을 지켰습니다.']);
  if (extra) s.addList(extra);
  await s.write();
  return msg;
}

// 최종 판정: 검사 결과(results[검사] = { result, fail })를 모아 커밋 상태를 기록하고 실패 문구 목록을 돌려줌
async function verdict(d, { pr, sha: prepSha, number, ctx, results }) {
  const { github, context, core } = d;
  const { owner, repo } = context.repo;
  const sha = pr?.sha || prepSha;
  if (!sha) { core.setFailed('PR을 조회하지 못해 커밋 상태를 기록할 수 없습니다.'); return ['PR을 조회하지 못했습니다.']; }
  const runUrl = `${context.serverUrl}/${owner}/${repo}/actions/runs/${context.runId}`;
  if (!pr) {
    // PR 정리가 SHA만 남기고 실패한 경우: pending이 남지 않도록 failure로 기록. 단 그 사이 새 커밋이 올라왔으면 쓰지 않음(새 실행이 기록)
    const { data: cur } = await github.rest.pulls.get({ owner, repo, pull_number: Number(number) });
    if (cur.state === 'open' && cur.head.sha === sha) {
      await github.rest.repos.createCommitStatus({ owner, repo, sha, context: ctx || 'repo-rule-keeper', state: 'failure',
        description: 'PR 정리 중 오류가 났습니다. 검사를 다시 실행해 주세요.', target_url: runUrl });
    } else core.notice('검사하는 동안 새 커밋이 올라와 상태를 기록하지 않습니다. 새 실행이 기록합니다.');
    core.setFailed('PR 정리 중 오류가 났습니다.'); return ['PR 정리 중 오류가 났습니다. 검사를 다시 실행해 주세요.'];
  }
  const fails = [];
  for (const [k, name] of Object.entries(NAMES)) {
    const r = results[k]?.result;
    if (r === 'success') continue;
    // 위반이면 그 실패 문구를 쓰고, 문구 없이 실패하면 실행 오류(API 오류 등), 그 밖(취소·건너뜀)은 결과 이름으로 표시
    fails.push(results[k]?.fail || (r === 'failure' ? `${name} 검사 중 오류가 났습니다. 검사를 다시 실행해 주세요.` : `${name} 검사가 끝나지 않았습니다(${r || '결과 없음'}).`));
  }
  // 커밋 상태는 SHA·context(대상 브랜치) 단위로 공유됨. 같은 커밋으로 같은 대상에 열린 다른 PR이 있으면 한 PR의 성공이 다른 PR의 실패를 덮으므로 실패로 둠
  // 조회에 실패해도 pending으로 남기지 않고 실패로 기록함(재실행 안내)
  const dupNow = async () => (await github.paginate(github.rest.pulls.list, { owner, repo, state: 'open', per_page: 100 }))
    .filter(x => x.number !== pr.number && x.head.sha === pr.sha && x.base.ref === pr.baseRef).map(x => `#${x.number}`);
  const dupMsg = l => l === null ? '같은 커밋으로 열린 PR을 확인하지 못했습니다. 검사를 다시 실행해 주세요.' : `같은 커밋으로 같은 브랜치에 PR이 여러 개 열려 있습니다(#${pr.number}, ${l.join(', ')}). 하나만 남겨 주세요.`;
  const dup = await dupNow().catch(() => null);
  if (dup === null || dup.length) fails.unshift(dupMsg(dup));
  // 검사 중에 판정 입력(커밋, 대상, 제목·본문, 담당자·리뷰어, 연결 이슈 본문)이 바뀌었으면 오래된 결과로 최신 결과를 덮지 않음. 바뀐 이벤트의 새 실행이 기록함
  const { data: now } = await github.rest.pulls.get({ owner, repo, pull_number: pr.number });
  if (now.state !== 'open') {
    core.notice(`PR #${pr.number}이 닫혀 상태를 기록하지 않습니다. 같은 커밋의 열린 PR 결과를 덮지 않기 위해서입니다.`);
  } else if (await fpOf(d, now) !== pr.fp) {
    core.notice(`PR #${pr.number}이 검사하는 동안 바뀌어 상태를 기록하지 않습니다. 새 실행이 기록합니다.`);
  } else {
    // 같은 커밋·대상 PR 중복은 기록 직전에 다시 확인함. 조회에 실패하면 성공으로 기록하지 않음
    if (fails.length === 0) {
      const d1 = await dupNow().catch(() => null);
      if (d1 === null || d1.length) fails.push(dupMsg(d1));
    }
    // 공개 저장소: 규칙별 결과를 표시용 커밋 상태로 기록함(필수 검사 아님). 실패해도 최종 판정은 계속 기록함
    if (process.env.RRK_RULE_STATUS === 'true') {
      for (const [k, name] of Object.entries(NAMES)) {
        const ok = results[k]?.result === 'success';
        await github.rest.repos.createCommitStatus({ owner, repo, sha: pr.sha, context: `${pr.context} / ${name}`,
          state: ok ? 'success' : 'failure', description: (ok ? '통과했습니다.' : results[k]?.fail || `${name} 검사 중 오류가 났습니다. 검사를 다시 실행해 주세요.`).slice(0, 140), target_url: runUrl,
        }).catch(e => core.warning(`${name} 규칙별 상태를 기록하지 못했습니다: ${e.message}`));
      }
    }
    const okNow = fails.length === 0;
    await github.rest.repos.createCommitStatus({
      owner, repo, sha: pr.sha, context: pr.context,
      state: okNow ? 'success' : 'failure',
      description: (okNow ? '모든 규칙을 지켰습니다.' : fails.join(' ')).slice(0, 140),
      target_url: runUrl,
    });
    // 기록 직후에도 한 번 더 확인함. 그 사이 같은 커밋 PR이 열렸거나 조회에 실패하면 실패로 다시 씀(남은 짧은 틈은 GitHub App 도입 #91에서 해소)
    if (okNow) {
      const d2 = await dupNow().catch(() => null);
      if (d2 === null || d2.length) {
        const why = dupMsg(d2);
        await github.rest.repos.createCommitStatus({ owner, repo, sha: pr.sha, context: pr.context, state: 'failure', description: why.slice(0, 140), target_url: runUrl });
        fails.push(why);
      }
    }
  }
  const okFinal = fails.length === 0;
  await core.summary
    .addHeading(`PR #${pr.number} repo-rule-keeper: ${okFinal ? '통과' : '실패'}`, 3)
    .addList(okFinal ? ['모든 규칙을 지켰습니다.'] : fails)
    .write();
  return fails;
}

// 잡 하나에서 PR 정리 → 검사 6개 → 최종 판정을 차례로 실행함
async function single(d) {
  const out = {};
  try { await prep(d, process.env.RRK_PR, (k, v) => { out[k] = v; }); }
  catch (e) { d.core.error(`PR 정리 중 오류가 났습니다: ${e.status ?? ''} ${e.stack || e.message}`); }
  const pr = out.pr ? JSON.parse(out.pr) : null;
  const results = {};
  for (const key of Object.keys(NAMES)) {
    if (!pr) { results[key] = { result: 'skipped' }; continue; }
    try {
      const fail = await runCheck(d, key, pr);
      results[key] = { result: fail ? 'failure' : 'success', fail };
    } catch (e) {
      d.core.error(`${NAMES[key]} 검사 중 오류가 났습니다: ${e.status ?? ''} ${e.stack || e.message}`);
      results[key] = { result: 'failure' };
    }
  }
  const fails = await verdict(d, { pr, sha: out.sha, number: out.number, ctx: out.ctx, results });
  d.core.setOutput('done', 'true');
  // 위반이 있으면 잡도 실패로 표시함
  if (pr && fails.length) d.core.setFailed(fails.join(' '));
}

module.exports = { single, CHECKS, fpOf }; // CHECKS·fpOf는 repo-rule-keeper.test.js용
