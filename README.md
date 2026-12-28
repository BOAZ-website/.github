# .github

> 최종 검토일: 2026-12-28

BOAZ 서비스운영팀의 모든 저장소가 함께 쓰는 GitHub 설정을 모아 둔 저장소입니다. PR과 이슈를 검사하는 코드, 승인 봇, 각 저장소에 복사하는 견본 파일이 있습니다.

- 팀 규칙은 [engineering-playbook](https://github.com/BOAZ-website/engineering-playbook)에 있습니다. 이 README와 playbook이 다르면 playbook을 따릅니다.
- 이 저장소는 공개 저장소입니다. 비공개 저장소도 검사 코드를 받아 써야 하기 때문입니다. 시크릿 값이나 계정 ID는 적지 않습니다.

## 필요한 내용 찾기

| 하려는 일 | 볼 곳 |
|---|---|
| PR에 붙은 검사나 봇이 무엇인지 알고 싶을 때 | [자동으로 하는 일](#자동으로-하는-일) |
| 봇이 내 PR을 승인하지 않는 이유를 찾을 때 | [봇 승인 조건](#봇-승인-조건) |
| 새 저장소를 만들거나 기존 저장소에 기능을 추가할 때 | [저장소에 적용하는 방법](#저장소에-적용하는-방법) |
| 어느 저장소가 무엇을 쓰는지 볼 때 | [저장소별 적용 현황](#저장소별-적용-현황) |
| 이 저장소의 워크플로, 검사 코드, 견본을 고칠 때 | [고치는 방법](#고치는-방법) |
| 봇이나 검사에 문제가 생겨 급히 멈출 때 | [봇 멈추기](#봇-멈추기), [되돌리기](#되돌리기) |

## 자동으로 하는 일

### 검사와 자동화

| 이름 | 하는 일 |
|---|---|
| `repo-rule-keeper` | PR의 제목, 대상 브랜치, 이슈 연결, 담당자·리뷰어, 체크리스트, AI 표기를 검사합니다. 이슈에는 담당자와 작업 종류 라벨을 붙이고 빠진 값을 알려 줍니다 |
| `dependabot-approve` | Dependabot PR에 업데이트 종류 라벨을 붙이고 minor·patch PR을 승인합니다. major PR에는 확인할 항목을 댓글로 남깁니다 |
| `docs-approve` | 짧은 문서 PR, 장애 hotfix PR, 하네스 동기화 PR을 조건에 맞으면 승인합니다 |
| `coverage-comment` | 테스트 커버리지를 PR 댓글 하나로 보여 주고 커밋마다 갱신합니다 |
| `gradle-dependency-submission` | Gradle 의존성을 GitHub에 등록합니다. 등록하지 않으면 Dependabot 취약점 알림이 Gradle 라이브러리를 검사하지 못합니다 |
| 하네스 동기화 | 하네스 파일을 매일 견본과 비교하고, 고칠 것이 있으면 PR을 올립니다. playbook 저장소의 워크플로가 실행합니다 |

하네스 파일은 AI 도구와 팀원이 같은 규칙으로 작업하도록 저장소마다 두는 파일입니다. AI 지침(`AGENTS.md`, `CLAUDE.md`), 커밋 훅, PR 템플릿, `CODEOWNERS`, 규칙 검사 호출 파일이 있습니다. `AGENTS.md`에서 모든 저장소가 똑같이 쓰는 부분을 공통 블록이라고 합니다.

### 봇

| 봇(GitHub App) | 하는 일 | 인증 |
|---|---|---|
| `dependa-approvebot` | Dependabot minor·patch PR 승인 | 저장소 Dependabot 시크릿 `APPROVE_BOT_PRIVATE_KEY` |
| `doguri-approvebot` | 문서, 장애 hotfix, 하네스 동기화 PR 승인 | 신뢰 정책(시크릿 없음) |
| `ganadi-harnessbot` | `AGENTS.md` 공통 블록이 견본과 다르거나 하네스 파일이 빠졌으면 고치는 PR 생성 | 신뢰 정책(시크릿 없음) |
| `choonsik-coverage-reportbot` | 커버리지 댓글 작성 | 조직 Actions 시크릿 `COVERAGE_BOT_PRIVATE_KEY` |

신뢰 정책은 앱 설정의 Workload federation에 등록합니다. 정해진 저장소와 워크플로에만 토큰을 발급하므로 개인 키를 만들지 않습니다.

봇은 PR을 머지하지 않습니다. 필수 검사를 확인하고 머지하는 일은 사람이 합니다.

## 봇 승인 조건

조건에 맞지 않으면 봇은 승인하지 않고, 평소처럼 팀원이 승인합니다. `docs-approve`가 승인하지 않은 이유는 PR의 `docs-approve` 실행 요약에 나옵니다.

### Dependabot PR

minor·patch만 승인합니다. 사람이 커밋을 올리거나 Update branch를 누른 PR에는 승인이 붙지 않습니다. 저장소별 예외와 처리 방법은 playbook [`conventions/repos.md`](https://github.com/BOAZ-website/engineering-playbook/blob/main/conventions/repos.md) "보안 설정"에 있습니다.

### 문서 PR 봇 승인

| 구분 | 조건 |
|---|---|
| 승인하는 PR | `.md` 파일만 추가·수정하고, 바뀐 줄(추가와 삭제의 합)이 20줄 이하이며, 파일이 20개 이하인 PR |
| 사람이 승인할 파일 | AI 지침 파일, `.claude/`, `.kiro/`, `.github/`, 최상위 `conventions/`, 삭제하거나 이름을 바꾼 파일 |
| 사람이 승인할 PR | draft, 포크, 봇이 만든 PR, 기본 브랜치가 아닌 곳으로 보내는 PR, `dev`·`main`·`hotfix/*`에서 온 PR |

### 장애 hotfix PR

| 구분 | 조건 |
|---|---|
| 대상 저장소 | backend, frontend, frontend_admin, design-system, product-infra |
| 승인하는 PR | `hotfix/*`에서 `main`으로 올린 `[Hotfix]` PR 가운데, 열린 `[Hotfix]` 이슈 1개를 `Closes #번호`로 연결한 PR. 줄 수는 보지 않습니다 |
| 사람이 승인할 PR | 본문에 "장애 아님"이 있는 PR, `.github/`나 `CODEOWNERS`를 고친 PR, 파일이 300개 이상인 PR, draft, 포크, 봇이 만든 PR |
| product-infra 추가 조건 | `.tf`, `.tfvars`, `.md`가 아닌 파일을 고친 PR은 사람이 승인합니다 |

봇은 코드 내용을 확인하지 않습니다. 머지한 뒤 사람이 리뷰해야 합니다.

### 하네스 동기화 PR

`ganadi-harnessbot`이 `chore/harness-sync` 브랜치에서 기본 브랜치로 올린 PR이 대상입니다. 아래를 모두 만족해야 승인합니다.

- `AGENTS.md`, `CLAUDE.md`, `.githooks/commit-msg`, `.github/PULL_REQUEST_TEMPLATE.md`만 바뀌었습니다.
- 바뀐 내용이 견본대로 고친 결과와 정확히 같습니다.
- 기본 브랜치보다 뒤처지지 않았고 봇이 만들지 않은 커밋이 없습니다.

뒤처진 PR은 Update branch를 누르지 말고 하네스 동기화를 다시 실행합니다. 실행 시각과 방법은 playbook [`conventions/repos.md`](https://github.com/BOAZ-website/engineering-playbook/blob/main/conventions/repos.md) "하네스 동기화 실행"에 있습니다.

### 승인이 붙지 않을 때

- 조건을 맞추려고 제목이나 본문을 고치거나 이슈를 나중에 연결해도 봇은 다시 실행되지 않습니다. 다른 PR이 머지되어 봇 승인이 사라진 뒤에도 그럴 수 있습니다. 이때는 PR을 닫았다가 다시 엽니다. 하네스 동기화 PR은 닫지 말고 동기화를 다시 실행합니다.
- 승인 규칙의 기준은 playbook [`conventions/code-review.md`](https://github.com/BOAZ-website/engineering-playbook/blob/main/conventions/code-review.md) "봇 승인 대상 PR"이고, 전체 조건은 [`docs-approve.js`](.github/scripts/docs-approve.js)에 있습니다.

## 저장소에 적용하는 방법

### 새 저장소

파일을 손으로 복사하지 않습니다. `engineering-playbook`과 같은 위치에 새 저장소를 clone하고, 새 저장소 폴더에서 playbook의 설정 스크립트를 실행합니다.

```bash
../engineering-playbook/tools/setup-repo.sh
```

라벨, 보안 설정, 룰셋을 적용하고 이 저장소의 견본 파일을 담은 PR을 만듭니다. 처음부터 끝까지의 순서는 playbook [`process/new-repo.md`](https://github.com/BOAZ-website/engineering-playbook/blob/main/process/new-repo.md)에 있습니다.

Dependabot 봇 승인, 커버리지 댓글, Gradle 의존성 등록은 스크립트가 설정하지 않습니다. 필요하면 아래 [기능별로 추가하기](#기능별로-추가하기)를 따릅니다. 규칙 검사와 하네스 파일이 없는 기존 저장소에도 이 스크립트를 쓸 수 있습니다.

### 기능별로 추가하기

호출 파일은 이 저장소의 원본 워크플로를 불러 쓰는 짧은 워크플로입니다. 준비를 먼저 끝내고 호출 파일을 넣습니다. 먼저 넣으면 준비가 끝나기 전에 올라온 PR에서 실행이 실패합니다. 앱 설정은 조직 Owner가 합니다.

견본은 [`workflow-templates/`](workflow-templates)에 있고, 저장소의 `.github/workflows/`에 같은 이름으로 복사합니다. 추가한 뒤에는 [저장소별 적용 현황](#저장소별-적용-현황)도 고칩니다.

#### Dependabot 봇 승인(`dependabot-approve.yml`)

1. `dependa-approvebot`의 설치 대상에 저장소를 추가합니다.
2. 저장소의 Dependabot 시크릿에 `APPROVE_BOT_PRIVATE_KEY`를 등록합니다. Actions 시크릿에는 넣지 않습니다.
3. 라벨 `🔴 MAJOR`, `🟡 MINOR`, `🟢 PATCH`를 만듭니다. 색과 설명은 playbook [`conventions/issue-pr.md`](https://github.com/BOAZ-website/engineering-playbook/blob/main/conventions/issue-pr.md) "라벨"을 따릅니다.
4. `.github/dependabot.yml`이 있는지 확인하고 호출 파일을 복사합니다.

#### 문서·hotfix·하네스 동기화 PR 봇 승인(`docs-approve.yml`)

공개 저장소에만 씁니다. 새 저장소는 설정 스크립트가 2번과 3번을 처리합니다.

1. `doguri-approvebot`의 설치 대상에 저장소를 추가하고 신뢰 정책을 등록합니다. 넣을 값은 playbook [`process/new-repo.md`](https://github.com/BOAZ-website/engineering-playbook/blob/main/process/new-repo.md) "앱 설치와 신뢰 정책"에 있습니다.
2. 저장소의 Settings > Actions > Policies에서 `docs-approve.yml`만 `pull_request_target`으로 실행되도록 정책을 추가합니다. GitHub이 공개 저장소에서 이 이벤트를 기본으로 막기 때문입니다.
3. 호출 파일을 복사합니다.

#### 커버리지 댓글

Codecov 업로드가 먼저 있어야 합니다. 설정 방법은 playbook [`conventions/repos.md`](https://github.com/BOAZ-website/engineering-playbook/blob/main/conventions/repos.md) "테스트 커버리지(Codecov)"에 있습니다.

1. `choonsik-coverage-reportbot`의 설치 대상과 조직 시크릿 `COVERAGE_BOT_PRIVATE_KEY`의 공개 범위에 저장소를 추가합니다.
2. 테스트 잡의 권한에 `pull-requests: write`를 더합니다.
3. 커버리지 업로드 단계 뒤, 잡의 마지막에 아래 단계를 넣습니다. 별도 호출 파일은 없습니다.

```yaml
- uses: BOAZ-website/.github/.github/actions/coverage-comment@v1
  with:
    file: <커버리지 결과 파일> # jacoco XML 또는 lcov
    app-private-key: ${{ secrets.COVERAGE_BOT_PRIVATE_KEY }}
```

#### Gradle 의존성 등록(`gradle-dependency-submission.yml`)

1. 호출 파일을 복사하고 `$default-branch`를 저장소의 기본 브랜치 이름(`dev` 또는 `main`)으로 바꿔 머지합니다. 바꾸지 않으면 push할 때 실행되지 않습니다.
2. Actions 탭에서 한 번 직접 실행합니다.
3. Insights > Dependency graph에 Maven 패키지가 나타나는지 확인합니다.

### 룰셋에 넣는 검사 이름

룰셋의 필수 검사 이름은 PR의 대상 브랜치에 따라 다릅니다.

| 대상 브랜치 | 검사 이름 |
|---|---|
| 기본 브랜치 | `repo-rule-keeper` |
| 그 밖의 브랜치 | `repo-rule-keeper (<대상 브랜치>)`. 예: `repo-rule-keeper (main)` |

## 저장소별 적용 현황

2026-12-28에 각 저장소의 기본 브랜치를 확인한 결과입니다. 기능을 적용하거나 해제하면 이 표도 고칩니다.

| 저장소 | 규칙 검사 | Dependabot 승인 | 문서 PR 승인 | 커버리지 댓글 | Gradle 등록 | 하네스 동기화 |
|---|---|---|---|---|---|---|
| backend | 공개용 | 적용 | 적용 | 적용 | 적용 | 적용 |
| frontend | 공개용 | 적용 | 적용 | 적용 | - | 적용 |
| frontend_admin | 공개용 | 적용 | 적용 | 적용 | - | 적용 |
| design-system | 공개용 | 적용 | 적용 | 적용 | - | 적용 |
| product-infra | 공개용 | 적용 (아래 참고) | 적용 | - | - | 적용 |
| backend-load-test | 공개용 | - | 적용 | - | - | 적용 |
| engineering-playbook | 공개용 | 적용 | 적용 | - | - | 적용 |
| .github | 로컬 호출 | - | 적용 | - | - | 적용 |
| backend-docs | 비공개용 | - | - | - | - | 적용 |
| frontend_recruiting_admin | 공개용 | - | - | - | - | - |

product-infra의 minor·patch PR에도 봇 승인은 붙습니다. 다만 `.terraform.lock.hcl`만 바뀐 PR이 아니면 코드 소유자(`CODEOWNERS`에 지정된 팀)의 승인이 더 필요합니다.

Dependabot 설정, secret scanning, CodeQL처럼 저장소마다 켜는 보안 설정은 playbook [`conventions/repos.md`](https://github.com/BOAZ-website/engineering-playbook/blob/main/conventions/repos.md) "보안 설정"에 있습니다.

## 폴더 구성

| 경로 | 내용 |
|---|---|
| [`.github/workflows/`](.github/workflows) | 다른 저장소가 불러 쓰는 원본 워크플로. 이름이 `-run.yml`로 끝나는 파일은 이 저장소 자신의 PR과 이슈에 쓰고, `script-tests.yml`은 검사 코드를 테스트합니다 |
| [`.github/actions/coverage-comment/`](.github/actions/coverage-comment) | 커버리지 댓글 액션 |
| [`.github/scripts/`](.github/scripts) | 규칙 검사, 봇 승인, 하네스 동기화, 커버리지 계산 코드와 테스트 |
| [`workflow-templates/`](workflow-templates) | 각 저장소에 복사하는 호출 파일 견본. 저장소 Actions 탭의 New workflow에도 나옵니다 |
| [`templates/`](templates) | 각 저장소에 복사하는 `AGENTS.md`, `CLAUDE.md`, 커밋 훅, PR 템플릿, `CODEOWNERS` 견본 |
| `.github/ISSUE_TEMPLATE/`, `.github/PULL_REQUEST_TEMPLATE.md` | 자체 템플릿이 없는 저장소에 자동으로 적용되는 기본 템플릿 |
| [`CONTRIBUTING.md`](CONTRIBUTING.md) | 자체 기여 가이드가 없는 저장소에 보이는 기본 기여 가이드 |
| [`profile/README.md`](profile/README.md) | 조직 첫 화면에 보이는 소개 |

`repo-rule-keeper-private.yml`은 비공개 저장소용입니다. 규칙별 결과를 따로 표시하지 않고 한 줄로 보여 줍니다.

## 고치는 방법

### 변경이 반영되는 시점

| 고친 것 | 다른 저장소에 반영되는 시점 |
|---|---|
| 원본 워크플로, 액션, 검사 코드 | 조직 Owner가 `v1` 태그를 옮기면 모든 저장소에 바로 반영됩니다 |
| `templates/AGENTS.md`의 공통 블록 | `v1`을 옮긴 뒤 하네스 동기화가 적용 저장소마다 PR을 올립니다. engineering-playbook의 `AGENTS.md`는 비교하지 않으므로 필요하면 직접 고칩니다 |
| 그 밖의 `templates/`, `workflow-templates/` 견본 | 이미 복사한 파일은 바뀌지 않습니다. 저장소마다 직접 PR을 올립니다 |
| 조직 기본 이슈·PR 템플릿 | `main`에 머지하면 자체 템플릿이 없는 저장소에 바로 적용됩니다 |

### 순서

1. 이슈를 만들고 `main`으로 PR을 올립니다. 검사 코드를 고쳤으면 아래 테스트를 모두 실행합니다.
   ```bash
   node .github/scripts/repo-rule-keeper.test.js
   node .github/scripts/coverage-summary.test.js
   node .github/scripts/docs-approve.test.js
   node .github/scripts/harness-sync.test.js
   ```
2. 승인을 받아 머지합니다. [`CODEOWNERS`](.github/CODEOWNERS)에 있는 경로를 고쳤으면 `master` 팀의 승인이 필요합니다.
3. 저장소 한 곳의 호출 파일에서 `@v1`을 머지한 커밋 SHA로 잠시 바꿔 시험합니다.
   - `docs-approve`는 이 방법으로 시험할 수 없습니다. 신뢰 정책이 `v1`만 허용하므로 `v1`을 옮긴 뒤 시험 저장소의 PR로 확인합니다.
   - 하네스 동기화도 `v1`의 코드와 견본을 읽습니다. `v1`을 옮긴 뒤 playbook Actions의 "하네스 동기화"를 "바뀔 파일만 보고 PR은 만들지 않음"을 켠 채 실행해 확인합니다.
   - 이슈 댓글로 PR을 다시 검사하는 기능은 항상 `@v1`을 부릅니다. `v1`을 옮기기 전에는 PR 본문을 고치거나 커밋을 올려 시험합니다.
4. 조직 Owner가 `v1`을 옮기고 실제 저장소의 PR에서 다시 확인합니다.
5. 문제가 없으면 같은 커밋에 고정 태그 `v1.N.M`을 붙입니다. 버전별 변경 내용은 [Tags](https://github.com/BOAZ-website/.github/tags)에서 볼 수 있습니다.

`v*` 태그는 룰셋으로 보호되어 조직 Owner만 옮길 수 있습니다. 태그를 옮기는 순서와 확인 방법은 playbook [`process/repo-rule-keeper.md`](https://github.com/BOAZ-website/engineering-playbook/blob/main/process/repo-rule-keeper.md) "운영"에 있습니다.

### 되돌리기

- **다른 저장소:** 조직 Owner가 `v1`을 직전 고정 태그로 옮깁니다. 옮길 수 없으면 해당 저장소의 호출 파일을 정상 고정 태그(`@v1.N.M`)로 바꾸는 PR을 올립니다.
- **이 저장소:** 규칙 검사를 로컬 파일로 실행하므로 `v1`을 옮겨도 바뀌지 않습니다. 문제가 된 커밋을 되돌리는 PR을 올립니다.
- **검사 오류로 머지가 막혀 급할 때:** 해당 저장소 룰셋에서 필수 검사만 잠시 빼고 승인 규칙은 유지합니다. 자세한 절차는 playbook [`process/repo-rule-keeper.md`](https://github.com/BOAZ-website/engineering-playbook/blob/main/process/repo-rule-keeper.md) "운영"에 있습니다.

### 봇 멈추기

1. 조직 Owner가 해당 앱의 설치를 일시 중지(Suspend)합니다. 모든 저장소에서 그 봇이 멈춥니다.
2. 이미 붙은 봇 승인은 그대로 남습니다. 열린 PR에서 봇 승인을 찾아 취소(Dismiss review)합니다.

`doguri-approvebot`을 멈추면 대상 PR의 `docs-approve` 실행이 실패합니다. 필수 검사가 아니므로 사람이 승인하면 머지할 수 있습니다. `v1`을 옮기면 다른 워크플로도 함께 되돌아가므로 봇을 멈추려고 `v1`을 먼저 옮기지는 않습니다.

## 시크릿을 이렇게 두는 이유

- **`APPROVE_BOT_PRIVATE_KEY`는 Dependabot 시크릿에만 둡니다.** Actions 시크릿은 브랜치에서 고친 워크플로에도 전달되므로, 쓰기 권한이 있는 사람이 승인 앱의 키를 꺼낼 수 있습니다.
- **`choonsik-coverage-reportbot`에는 Contents 쓰기 권한을 주지 않습니다.** 이 앱의 키는 같은 저장소 브랜치의 워크플로에 전달됩니다. Contents 쓰기 권한이 없는 앱의 승인은 필수 승인으로 인정되지 않으므로, 키가 유출되어도 머지 조건을 채울 수 없습니다. 댓글을 달려면 Pull requests 쓰기 권한은 필요합니다.
- `COVERAGE_BOT_PRIVATE_KEY`의 공개 범위는 backend, frontend, frontend_admin, design-system입니다.

## 라이선스

Copyright 2026 BOAZ contributors

이 저장소의 코드(워크플로, 공통 액션, 검사 코드, 견본)는 [Apache-2.0](./LICENSE)으로 배포합니다. BOAZ 이름과 로고, 조직 프로필의 이미지는 이 라이선스에 포함되지 않습니다.
