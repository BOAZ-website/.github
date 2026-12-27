# .github

BOAZ 서비스운영팀의 모든 Repo가 함께 쓰는 GitHub 설정 저장소.

- 규칙의 기준 문서는 [engineering-playbook](https://github.com/BOAZ-website/engineering-playbook)임. 이 저장소에는 규칙을 검사·자동화하는 코드와, 저장소에 복사하는 견본·템플릿을 둠. 규칙 내용은 이 README에 다시 적지 않고 playbook으로 연결함
- 공개 저장소임. 비공개 저장소의 워크플로가 이 저장소의 검사 코드를 받으려면 공개 상태여야 함
- 새 저장소에 적용하려면 [저장소에 적용하는 방법](#저장소에-적용하는-방법), 이 저장소의 워크플로·검사 코드를 고치려면 [고치는 방법](#고치는-방법)부터 봄

## 구성

| 경로 | 내용 |
|---|---|
| `.github/workflows/repo-rule-keeper.yml` | PR 규칙 검사 재사용 워크플로(공개 저장소용). 제목, 대상 브랜치, 이슈 연결, 담당자·리뷰어, 체크리스트, AI 표기를 검사함 |
| `.github/workflows/repo-rule-keeper-private.yml` | 같은 검사의 비공개 저장소용. 규칙별 상태 없이 한 줄로 표시함 |
| `.github/workflows/repo-rule-keeper-issue.yml` | 이슈 정리(담당자, 작업 종류 라벨), 필수 값 알림, 댓글로 PR 재검사 |
| `.github/workflows/repo-rule-keeper-run.yml`, `repo-rule-keeper-issue-run.yml` | 이 저장소 자신의 PR·이슈 검사 호출 파일(위 원본을 `@v1`이 아닌 로컬 경로로 부름) |
| `.github/workflows/dependabot-approve.yml` | 모든 Dependabot PR에 업데이트 종류 라벨(`🔴 MAJOR`, `🟡 MINOR`, `🟢 PATCH`)을 붙이고, minor·patch는 조직 GitHub App `dependa-approvebot`이 승인함. major PR에는 분류·확인 항목 안내 댓글을 한 번 남김(머지는 막지 않음). 승인 대상과 예외는 playbook `conventions/repos.md` "보안 설정" |
| `.github/workflows/docs-approve.yml` | `.md`만 바꾼 짧은 PR, 장애 hotfix PR, 하네스 동기화 PR을 조직 GitHub App `doguri-approvebot`이 승인함. 조건과 시험·중지 방법은 [문서 PR 봇 승인](#문서-pr-봇-승인) |
| `.github/workflows/docs-approve-run.yml` | 이 저장소 자신의 문서 PR 봇 승인 호출 파일. 앱 정책이 `v1`의 원본만 신뢰하므로 로컬 경로가 아닌 `@v1`로 부름 |
| `.github/workflows/gradle-dependency-submission.yml` | Gradle 저장소의 의존성(전이 의존성 포함)을 GitHub 의존성 그래프에 제출함. 이 제출이 없으면 Dependabot 취약점 알림이 Gradle 라이브러리를 검사하지 못함 |
| `.github/workflows/script-tests.yml` | `.github/scripts/`를 바꾼 PR마다 스크립트 테스트를 돌림 |
| `.github/actions/coverage-comment/` | PR 커버리지 댓글 공통 액션. 전체 커버리지(기준 브랜치 대비 변화)와 바꾼 줄의 커버리지를 댓글 하나로 남기고 커밋마다 갱신함. 쓰는 방법은 아래 적용 방법 |
| `.github/scripts/` | repo-rule-keeper 검사 코드, 커버리지 댓글 코드, 문서 PR 승인 코드, 하네스 동기화 코드(`harness-sync.js`)와 각 테스트 |
| `.github/ISSUE_TEMPLATE/`, `.github/PULL_REQUEST_TEMPLATE.md` | 자체 템플릿이 없는 저장소에 적용되는 조직 기본 템플릿 |
| `workflow-templates/` | 각 저장소에 복사하는 호출 파일 견본. 저장소의 Actions 탭 "New workflow"에도 보임 |
| `templates/` | 각 저장소에 복사하는 공통 견본(`CODEOWNERS`, 이슈·PR 템플릿, `AGENTS.md`, `CLAUDE.md`, `githooks/commit-msg`) |
| `profile/README.md` | 조직 첫 화면에 보이는 프로필 |

## 저장소에 적용하는 방법

앱·시크릿·라벨을 먼저 준비하고 호출 파일은 마지막에 복사함. 호출 파일을 먼저 넣으면 준비가 끝나기 전에 올라온 PR에서 검사가 실패함

1. 준비(쓰는 기능만)
   - Dependabot 봇 승인: 조직 Owner가 `dependa-approvebot` 앱 설치 대상에 저장소를 추가함. 저장소 Dependabot 시크릿 `APPROVE_BOT_PRIVATE_KEY`를 등록함. 라벨 `🔴 MAJOR`, `🟡 MINOR`, `🟢 PATCH`를 만듦(없으면 GitHub가 기본 색으로 만들므로 팀 색을 쓰려면 backend 라벨을 복사함). 저장소에 `.github/dependabot.yml`이 있어야 PR이 올라옴
   - 문서 PR 봇 승인: 조직 Owner가 `doguri-approvebot` 앱 설치 대상에 저장소를 추가하고, 앱에 저장소의 workload federation 정책을 등록함. 시크릿은 없음. 공개 저장소는 GitHub이 `pull_request_target`을 기본으로 막으므로, 저장소 관리자가 Settings > Actions > Policies에 `docs-approve.yml`만 이 이벤트로 실행되도록 정책을 추가함
   - 커버리지 댓글: 조직 Owner가 `choonsik-coverage-reportbot` 앱 설치 대상과 조직 시크릿 `COVERAGE_BOT_PRIVATE_KEY`의 공개 범위에 저장소를 추가함
2. `templates/`의 공통 견본을 복사함(모든 저장소)
   - `AGENTS.md`, `CLAUDE.md`는 저장소 루트에 복사하고 `AGENTS.md`의 `<...>` 빈칸을 채움
   - `githooks/commit-msg`는 `.githooks/commit-msg`로 복사함. lefthook을 쓰는 저장소는 playbook 체크리스트의 lefthook 방법을 따름
   - 이슈 폼은 `.github/ISSUE_TEMPLATE/`에, PR 템플릿과 `CODEOWNERS`는 `.github/`에 복사함
3. `workflow-templates/`의 호출 파일을 저장소 `.github/workflows/`에 같은 이름으로 복사함
   - 비공개 저장소는 `repo-rule-keeper.yml` 안내대로 `repo-rule-keeper-private.yml`을 부르도록 바꿈
   - `dependabot-approve.yml`은 봇 승인을 쓰는 저장소만 복사함
   - `docs-approve.yml`은 문서 PR 봇 승인을 쓰는 저장소만 복사함
   - `gradle-dependency-submission.yml`은 Gradle 저장소만 복사함. 복사한 뒤 Actions 탭에서 한 번 수동 실행하고, Insights의 Dependency graph에 Maven 패키지가 나타나는지 확인함
   - 커버리지 댓글은 호출 파일이 아니라 테스트 잡의 단계로 넣음: 커버리지 결과 파일을 만든 뒤 `uses: BOAZ-website/.github/.github/actions/coverage-comment@v1`(`with:`에 `file: <결과 파일>`, `app-private-key: ${{ secrets.COVERAGE_BOT_PRIVATE_KEY }}`)를 잡 마지막에 두고 잡 권한에 `pull-requests: write`를 더함
4. 저장소 룰셋(브랜치 보호 규칙)의 필수 검사에 검사 결과 이름을 넣음. 이름은 PR 대상 브랜치에 따라 다름
   - 기본 브랜치: `repo-rule-keeper`
   - 그 밖의 브랜치: `repo-rule-keeper (<대상 브랜치>)`. 예: 기본 브랜치가 `dev`인 저장소의 `main`은 `repo-rule-keeper (main)`. 이 이름은 그 브랜치에 호출 파일이 들어간 뒤부터 기록됨
5. 아래 "저장소별 적용 현황" 표를 같은 PR에서 고침. 자세한 순서는 playbook `conventions/repos.md`의 새 저장소 체크리스트를 따름

## 필요한 시크릿·앱

값과 계정 ID는 문서에 적지 않음. 앱 설정과 시크릿 공개 범위는 조직 Owner가 관리함

| 이름 | 종류 | 공개 범위 | 쓰는 곳 |
|---|---|---|---|
| `APPROVE_BOT_PRIVATE_KEY` | 저장소 Dependabot 시크릿 | 봇 승인을 쓰는 각 저장소 | `dependabot-approve`(앱 `dependa-approvebot`) |
| `COVERAGE_BOT_PRIVATE_KEY` | 조직 Actions 시크릿 | backend, design-system, frontend, frontend_admin | `coverage-comment`(앱 `choonsik-coverage-reportbot`) |

`doguri-approvebot` 앱은 개인 키 없이 workload federation 정책으로 토큰을 받으므로 시크릿이 없음

- `APPROVE_BOT_PRIVATE_KEY`는 Actions 시크릿에 두지 않음. Actions 시크릿은 쓰기 권한자가 올린 브랜치의 워크플로에도 전달되어 브랜치에서 워크플로를 고치면 승인 앱 키를 꺼낼 수 있기 때문임. 그래서 사람이 커밋을 올리거나 Update branch를 누른 Dependabot PR에는 봇 승인이 붙지 않음(처리 방법: playbook `conventions/repos.md` "보안 설정")
- `COVERAGE_BOT_PRIVATE_KEY`는 포크 PR에는 전달되지 않지만 같은 저장소 브랜치의 워크플로에는 전달됨. 그래서 이 앱의 권한은 Pull requests 쓰기만 두고 Contents 권한은 주지 않음(#37). GitHub은 Contents 쓰기가 없는 앱의 승인을 필수 승인으로 세지 않으므로, 키가 새도 머지 조건을 채울 수 없음. Issues 쓰기만으로는 PR에 새 댓글을 달 수 없어 Pull requests 쓰기가 필요함(2026-12-23 시험)

## 문서 PR 봇 승인

`.md`만 추가·수정하고 바뀐 줄(추가+삭제)이 20줄 이하인 PR을 `doguri-approvebot` 앱이 승인함. 사람 승인이 필요한 나머지 PR에는 아무것도 하지 않고 실행 요약에 이유를 남김

- 승인만 함. 필수 검사 확인과 머지는 작성자가 함
- 사람이 승인: AI 지침 파일과 `.claude/`, `.kiro/`, `.github/`, 최상위 `conventions/`, 삭제·이름 변경, 파일 20개 초과, draft·포크·봇 PR, 기본 브랜치가 아닌 대상, `dev`·`main`·`hotfix/*`에서 온 PR. 전체 조건은 `.github/scripts/docs-approve.js`
- 다른 PR의 머지 등으로 봇 승인이 사라졌는데 봇이 다시 실행되지 않으면 PR을 닫았다가 다시 엶

장애 hotfix PR

- backend, frontend, frontend_admin, design-system, product-infra에서 `hotfix/*` → `main`으로 올린 `[Hotfix]` PR이 열린 `[Hotfix]` 이슈 1개를 `Closes #번호`로 연결하면 승인함. 줄 수와 확장자는 보지 않음
- 사람이 승인: 본문에 "장애 아님"이 있는 PR, `.github/`나 `CODEOWNERS`를 고친 PR, product-infra에서 `.tf`·`.tfvars`·`.md`가 아닌 파일을 고친 PR, 파일 300개 이상, draft·포크·봇 PR
- 코드 내용은 확인하지 않으므로 사후 리뷰가 필요함. 규칙은 engineering-playbook `conventions/code-review.md` "장애 hotfix PR"
- 제목·본문을 고친 뒤에는 봇이 다시 실행되지 않으므로 PR을 닫았다가 다시 엶

하네스 동기화 PR

- `ganadi-harnessbot`이 `chore/harness-sync`에서 기본 브랜치로 올린 PR의 바뀐 파일이 `AGENTS.md`, `CLAUDE.md`, `.githooks/commit-msg`, `.github/PULL_REQUEST_TEMPLATE.md`뿐이고 견본대로 고친 결과와 정확히 같으면 승인함
- 기본 브랜치보다 뒤처졌거나 봇이 만들지 않은 커밋(작성자 위조 포함)이 있으면 승인하지 않음. 뒤처진 PR은 Update branch를 누르지 않고 동기화를 다시 실행함
- PR을 만드는 코드는 `.github/scripts/harness-sync.js`이고 승인도 같은 코드로 비교함. 견본은 `templates/`와 `workflow-templates/repo-rule-keeper.yml`
- `repo-rule-keeper`가 이 PR에 `🧩 HARNESS` 라벨을 붙임. 새 저장소에 적용할 때는 라벨을 먼저 만듦(없으면 GitHub가 기본 색으로 만듦)
- 규칙은 engineering-playbook `conventions/code-review.md` "하네스 동기화 PR"

시험 방법

- 코드: `node .github/scripts/docs-approve.test.js`, `node .github/scripts/harness-sync.test.js`
- 이 봇에는 [고치는 방법](#고치는-방법)의 "커밋 SHA로 먼저 시험"을 쓸 수 없음. 앱 정책이 `v1`의 워크플로만 신뢰해 토큰이 발급되지 않음. `main`에 머지하고 `v1`을 옮긴 뒤 시험 저장소의 PR로 확인함

멈추는 방법

1. 조직 Owner가 `doguri-approvebot` 앱 설치를 일시 중지(Suspend)함. 모든 저장소에서 새 승인이 멈추며, 대상 PR의 `docs-approve` 실행은 실패함. 사람이 승인하면 머지할 수 있음
2. 이미 남은 승인은 그대로이므로, 열린 PR에서 `doguri-approvebot`의 승인을 찾아 따로 취소(Dismiss review)함
3. `v1`은 다른 워크플로도 함께 되돌아가므로 먼저 옮기지 않음

## 저장소별 적용 현황

2026-12-25 기준. 저장소를 적용·해제하면 이 표를 같은 PR에서 고침

| 저장소 | repo-rule-keeper | dependabot-approve | coverage-comment | gradle-dependency-submission | docs-approve |
|---|---|---|---|---|---|
| backend | 공개용 | 적용 | 적용 | 적용 | 적용 |
| frontend | 공개용 | 적용 | 적용 | - | 적용 |
| frontend_admin | 공개용 | 적용 | 적용 | - | 적용 |
| design-system | 공개용 | 적용 | 적용 | - | 적용 |
| product-infra | 공개용 | 적용(lock 파일만 바뀐 PR) | - | - | 적용 |
| backend-docs | 비공개용 | - | - | - | - |
| engineering-playbook | 공개용 | - | - | - | 적용 |
| frontend_recruiting_admin | 공개용 | - | - | - | - |
| .github | 로컬 호출 | - | - | - | 적용(`docs-approve-run.yml`) |

## 이 저장소 밖에 있는 설정

다음은 각 저장소에 있고 기준과 현황은 playbook `conventions/repos.md` "보안 설정"에 있음

- `.github/dependabot.yml`: 조직에서 물려받을 수 없어 저장소마다 둠(대기 기간, 묶음, 라벨 설정)
- 저장소 설정: Dependabot 알림, secret scanning·push protection, CodeQL 기본 설정

## 버전

- 호출 파일은 이동 태그 `@v1`을 부름. 검증을 마친 커밋에는 주석 달린 고정 태그 `v1.N.M`을 붙임. 태그 목록과 바뀐 내용: [Tags](https://github.com/BOAZ-website/.github/tags)
- `v1`을 옮기면 이 저장소의 재사용 워크플로, 공통 액션, 검사 코드가 모든 저장소에 바로 반영됨
- 각 저장소에 복사한 호출 파일(실행 이벤트, 권한)은 `v1`을 옮겨도 바뀌지 않음. 견본을 고치거나 되돌릴 때는 저장소마다 호출 파일을 고치는 PR이 필요함
- `v*` 태그는 룰셋으로 삭제·갱신을 막아 두어 조직 Owner만 옮길 수 있음

## 고치는 방법

1. 이슈를 만들고 `main` 대상 PR을 올림. 스크립트를 고쳤으면 `node .github/scripts/repo-rule-keeper.test.js`, `node .github/scripts/coverage-summary.test.js`, `node .github/scripts/docs-approve.test.js`, `node .github/scripts/harness-sync.test.js`로 테스트함
2. 머지한 뒤 저장소 한 곳의 호출 파일을 `@v1` 대신 머지한 커밋 SHA로 잠시 바꿔 먼저 시험함
3. 조직 Owner가 `v1`을 옮기고, 실제 저장소 PR에서 다시 확인한 다음 고정 태그 `v1.N.M`을 붙임. 태그 명령은 playbook `process/repo-rule-keeper.md` "운영"
   - 이슈 댓글로 PR을 다시 검사하는 경로는 이 저장소 안에서 `@v1`을 부르므로, `v1`을 옮기기 전에는 PR 이벤트(본문 수정, 커밋 추가)로 시험함
- 되돌리기: 조직 Owner가 `v1`을 직전 고정 태그로 옮김. 옮길 수 없으면 저장소 호출 파일을 `@v1.x.y`(정상 고정 태그)로 바꾸는 PR을 올림. 이 저장소 자신의 검사는 로컬 경로로 부르므로 `v1`을 옮겨도 바뀌지 않음. 문제 커밋을 되돌리는 PR을 올림
- 워크플로, 공통 액션, 검사 코드, 견본, 템플릿, CODEOWNERS 변경은 `master` 팀 승인이 필요함(`.github/CODEOWNERS`). `master`는 서비스운영팀장과 같은 기수 서비스운영팀원 1명으로 구성된 고정 팀임
- 상세 절차: playbook `process/repo-rule-keeper.md`

## 라이선스

Copyright 2026 BOAZ contributors

이 저장소의 코드(워크플로, 공통 액션, 검사 코드, 견본)는 [Apache-2.0](./LICENSE)으로 배포합니다. BOAZ 이름과 로고, 조직 프로필의 이미지는 이 라이선스에 포함되지 않습니다.
