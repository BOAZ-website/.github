# BOAZ-website/.github

> 최종 검토일: 2026-12-22

BOAZ-website 조직의 모든 저장소가 함께 쓰는 GitHub 설정 저장소.

- 규칙의 기준 문서는 [engineering-playbook](https://github.com/BOAZ-website/engineering-playbook)임. 이 저장소에는 규칙을 검사·자동화하는 코드와, 저장소에 복사하는 견본·템플릿을 둠
- 공개 저장소임. 비공개 저장소의 워크플로가 이 저장소의 검사 코드를 받으려면 공개 상태여야 함

## 구성

| 경로 | 내용 |
|---|---|
| `.github/workflows/repo-rule-keeper.yml` | PR 규칙 검사 재사용 워크플로(공개 저장소용). 제목, 대상 브랜치, 이슈 연결, 담당자·리뷰어, 체크리스트를 검사함 |
| `.github/workflows/repo-rule-keeper-private.yml` | 같은 검사의 비공개 저장소용. 규칙별 상태 없이 한 줄로 표시함 |
| `.github/workflows/repo-rule-keeper-issue.yml` | 이슈 정리(담당자, 작업 종류 라벨), 필수 값 알림, 댓글로 PR 재검사 |
| `.github/workflows/dependabot-approve.yml` | Dependabot PR 중 minor·patch 업데이트를 조직 GitHub App `dependa-approvebot`이 승인함. GitHub Actions 업데이트도 승인하지만, 워크플로 파일 변경이라 `master` 팀 승인이 따로 있어야 머지됨 |
| `.github/workflows/gradle-dependency-submission.yml` | Gradle 저장소의 의존성(전이 의존성 포함)을 GitHub 의존성 그래프에 제출함. 이 제출이 없으면 Dependabot 취약점 알림이 Gradle 라이브러리를 검사하지 못함 |
| `.github/actions/coverage-comment/` | 전체 커버리지(기준 브랜치 대비 변화)와 바꾼 줄의 커버리지를 PR 댓글 하나로 남기고 커밋마다 갱신하는 공통 액션. 전체 수치는 Codecov API에서, 바꾼 줄의 커버리지는 Codecov 댓글에서 옮겨 오고 원래 Codecov 댓글은 접음. 댓글 작성자는 전용 앱 `coverage-reportbot`(키: 조직 시크릿 `COVERAGE_BOT_PRIVATE_KEY`). 테스트를 돌린 잡의 커버리지 업로드 뒤에 부름 |
| `.github/scripts/` | repo-rule-keeper 검사 코드, 커버리지 댓글 코드와 각 테스트. 테스트는 `script-tests.yml`이 PR마다 돌림 |
| `.github/ISSUE_TEMPLATE/`, `.github/PULL_REQUEST_TEMPLATE.md` | 자체 템플릿이 없는 저장소에 적용되는 조직 기본 템플릿 |
| `workflow-templates/` | 각 저장소에 복사하는 호출 파일 견본. 저장소의 Actions 탭 "New workflow"에도 보임 |
| `templates/` | 각 저장소에 복사하는 공통 견본(CODEOWNERS, 이슈·PR 템플릿) |
| `profile/README.md` | 조직 첫 화면에 보이는 프로필 |

- Dependabot PR은 이슈 연결·리뷰어 검사가 면제되지만, 담당자는 처리하는 팀원이 직접 지정해야 머지할 수 있음. 승인 뒤 머지도 처리하는 팀원이 함. 상세: playbook `conventions/repos.md` "보안 설정"

## 저장소에 적용하는 방법

1. `workflow-templates/`의 호출 파일을 저장소 `.github/workflows/`에 같은 이름으로 복사함
   - 비공개 저장소는 `repo-rule-keeper.yml` 안내대로 `repo-rule-keeper-private.yml`을 부르도록 바꿈
   - `dependabot-approve.yml`은 앱 의존성이 있는 저장소만 복사함. 조직 Owner가 앱 설치 대상에 저장소를 추가하고, 저장소 Dependabot 시크릿 `APPROVE_BOT_PRIVATE_KEY`를 등록해야 동작함
   - 커버리지 댓글은 호출 파일이 아니라 테스트 잡의 단계로 넣음: 커버리지 결과 파일을 만든 뒤 `uses: BOAZ-website/.github/.github/actions/coverage-comment@v1`(`with:`에 `file: <결과 파일>`, `app-private-key: ${{ secrets.COVERAGE_BOT_PRIVATE_KEY }}`)를 잡 마지막에 두고, 잡 권한에 `pull-requests: write`를 더함. 새 저장소는 앱 설치 대상과 시크릿 접근 범위에도 추가함
   - `gradle-dependency-submission.yml`은 Gradle 저장소만 복사함. 복사한 뒤 Actions 탭에서 한 번 수동 실행하고, Insights의 Dependency graph에 Maven 패키지가 나타나는지 확인함
2. 저장소 룰셋(브랜치 보호 규칙)의 필수 검사에 검사 결과 이름을 넣음. 이름은 PR 대상 브랜치에 따라 다름
   - 기본 브랜치: `repo-rule-keeper`
   - 그 밖의 브랜치: `repo-rule-keeper (<대상 브랜치>)`. 예: 기본 브랜치가 `dev`인 저장소의 `main`은 `repo-rule-keeper (main)`. 이 이름은 그 브랜치에 호출 파일이 들어간 뒤부터 기록됨
3. 자세한 순서는 playbook `conventions/repos.md`의 새 저장소 체크리스트를 따름

## 버전

- 호출 파일은 이동 태그 `@v1`을 부름. 검증을 마친 커밋에는 주석 달린 고정 태그 `v1.N.M`을 붙임. 태그 목록과 바뀐 내용: [Tags](https://github.com/BOAZ-website/.github/tags)
- `v1`을 옮기면 이 저장소의 재사용 워크플로와 검사 코드가 모든 저장소에 바로 반영됨
- 각 저장소에 복사한 호출 파일(실행 이벤트, 권한)은 `v1`을 옮겨도 바뀌지 않음. 견본을 고치거나 되돌릴 때는 저장소마다 호출 파일을 고치는 PR이 필요함
- `v*` 태그는 룰셋으로 삭제·갱신을 막아 두어 조직 Owner만 옮길 수 있음

## 고치는 방법

1. 이슈를 만들고 `main` 대상 PR을 올림. 검사 코드를 고쳤으면 `node .github/scripts/repo-rule-keeper.test.js`로 테스트함
2. 머지한 뒤 저장소 한 곳의 호출 파일을 `@v1` 대신 머지한 커밋 SHA로 잠시 바꿔 먼저 시험함
3. 조직 Owner가 `v1`을 옮기고, 실제 저장소 PR에서 다시 확인한 다음 고정 태그 `v1.N.M`을 붙임
   - 이슈 댓글로 PR을 다시 검사하는 경로는 이 저장소 안에서 `@v1`을 부르므로, `v1`을 옮기기 전에는 PR 이벤트(본문 수정, 커밋 추가)로 시험함
- 되돌리기: 조직 Owner가 `v1`을 직전 고정 태그로 옮김. 옮길 수 없으면 저장소 호출 파일을 `@v1.x.y`(정상 고정 태그)로 바꾸는 PR을 올림
- 워크플로, 검사 코드, 견본, 템플릿, CODEOWNERS 변경은 `master` 팀 승인이 필요함(`.github/CODEOWNERS`). `master`는 서비스운영팀장과 같은 기수 서비스운영팀원 1명으로 구성된 고정 팀임
- 상세 절차: playbook `process/repo-rule-keeper.md`
