# AGENTS.md

사람과 AI 도구(Claude Code, Codex, Kiro, Antigravity 등)가 이 저장소에서 작업할 때 따르는 규칙이다.

<!-- playbook-block:start 2026-12-27a -->
## 필수: engineering-playbook 먼저 받기

이 저장소에서 개발 작업(코드·문서 수정, 커밋, 이슈·PR 생성)을 시작하기 전에 공식 `engineering-playbook` 저장소의 최신 `main`을 확인한다.

```bash
[ -d ../engineering-playbook ] || git clone -q https://github.com/BOAZ-website/engineering-playbook.git ../engineering-playbook
../engineering-playbook/tools/verify-playbook.sh
```

- `확인 완료: <SHA>`가 출력되고 종료 코드 0일 때만 개발 작업을 시작한다. 실패하면 즉시 멈추고 사용자에게 알린다.
- 파일 수정·커밋·푸시·이슈·PR·댓글 게시를 하지 않는 읽기·질문 답변은 이 확인 없이 할 수 있다.
- 모든 개발 규칙은 `engineering-playbook`을 기준으로 삼으며 이 파일과 다르면 `engineering-playbook`이 우선한다.
<!-- playbook-block:end -->

<!-- playbook-block:start 2026-12-27b -->
## 작업별로 먼저 읽을 playbook 문서

공통 규칙은 아래 문서에만 두고 이 파일에 복사하지 않는다. 작업을 시작하기 전에 해당 문서와 아래 저장소 고유 규칙을 함께 읽는다.

| 작업 | 먼저 읽을 곳(`../engineering-playbook/` 기준) |
|---|---|
| 이슈 만들기 | `conventions/issue-pr.md`("이슈", "분류 방식", "분류 기준"). 이슈는 `tools/new-issue.sh`로 만든다 |
| 브랜치·커밋 | `conventions/git.md`, 저장소별 값은 `conventions/repos.md` |
| PR 올리기·머지 | `conventions/issue-pr.md`("PR 제목과 이슈 연결", "PR", "체크리스트 완료와 머지·종료") |
| 리뷰 | `conventions/code-review.md` |
| 문서 작성·문체 | `conventions/doc-writing.md`, `conventions/doc-style.md` |
| AI 도구 사용 | `conventions/ai-usage.md` |

- 이 저장소의 Project 기본값: 없음(판정 표로 판정. 워크플로·운영은 `SRE & 장애 대응`, 팀 공통 규칙·템플릿은 `Product Management`)
<!-- playbook-block:end -->

## 저장소 역할과 스택

BOAZ-website 조직의 모든 저장소가 공유하는 GitHub 재사용 워크플로(`repo-rule-keeper`, `docs-approve`, `dependabot-approve`, `gradle-dependency-submission`), 공통 액션(`coverage-comment`), 검사 스크립트(Node.js), 호출·템플릿 견본(`workflow-templates/`, `templates/`), 조직 프로필(`profile/`)을 관리하는 공개 저장소다.

## 검사 명령

스크립트(`.github/scripts/`)를 고쳤으면 PR을 올리기 전에 아래 테스트를 모두 실행해 통과를 확인한다.

```bash
node .github/scripts/repo-rule-keeper.test.js
node .github/scripts/coverage-summary.test.js
node .github/scripts/docs-approve.test.js
```

## 주의점

- 이 저장소의 변경은 재사용 워크플로와 공통 액션을 호출하는 BOAZ-website 조직 전체 저장소의 PR·이슈 검사와 봇 승인에 직접 영향을 준다.
- 배포는 태그 방식이다. 각 저장소 호출 파일은 이동 태그 `@v1`을 부르므로 `main` 머지만으로는 반영되지 않는다.
  - 머지 뒤 시험 저장소에서 검증하고 조직 Owner가 `v1` 이동 태그를 옮긴 뒤 고정 태그 `v1.N.M`을 붙인다(상세 절차: `README.md` "고치는 방법", `../engineering-playbook/process/repo-rule-keeper.md` "운영").
- `.github/workflows/`, `.github/scripts/`, `.github/actions/`, `workflow-templates/`, `templates/`, `.github/CODEOWNERS` 변경은 `master` 팀의 code owner 승인이 필요하다.
- 호출 견본(`workflow-templates/`)이나 공통 견본(`templates/`)을 고쳐도 이미 복사해 둔 저장소에는 자동 반영되지 않는다. PR 본문에 기존 저장소 반영 방법을 함께 적는다.

## 협업 규칙

- 기본 브랜치는 `main`이며 `dev`가 없다. 모든 PR은 `main` 대상으로 올린다.
- 커밋 메시지 형식은 `type: 설명 (#이슈번호)`(소문자 type 11종)을 따른다. AI 공동 작성자나 생성 도구 표기는 넣지 않는다.
- PR 저장소별 확인: 재사용 워크플로·검사 코드 변경 시 머지 뒤 옮길 `v1`·`v1.N.M` 태그 기재, 견본 변경 시 기존 저장소 반영 방법 기재.
