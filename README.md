# BOAZ-website/.github

> 최종 검토일: 2026-12-22

BOAZ-website 조직의 공통 GitHub 설정 저장소. 모든 저장소가 함께 쓰는 재사용 워크플로, 검사 코드, 호출 파일 견본, 기본 이슈·PR 템플릿, 조직 프로필을 둠.

- 규칙의 기준 문서는 [engineering-playbook](https://github.com/BOAZ-website/engineering-playbook)임. 이 저장소는 그 규칙을 검사하고 자동화하는 코드만 둠
- 공개 저장소임. 비공개 저장소의 워크플로가 이 저장소의 검사 코드를 받으려면 공개 상태여야 함

## 구성

| 경로 | 내용 |
|---|---|
| `.github/workflows/repo-rule-keeper.yml` | PR 규칙 검사 재사용 워크플로(공개 저장소용). 제목, 대상 브랜치, 이슈 연결, 담당자·리뷰어, 체크리스트를 검사함 |
| `.github/workflows/repo-rule-keeper-private.yml` | 같은 검사의 비공개 저장소용. 규칙별 상태 없이 한 줄로 표시함 |
| `.github/workflows/repo-rule-keeper-issue.yml` | 이슈 정리(담당자, 작업 종류 라벨), 필수 값 알림, 댓글로 PR 재검사 |
| `.github/workflows/dependabot-approve.yml` | Dependabot minor·patch PR을 조직 GitHub App `dependa-approvebot`이 승인함. 머지는 처리 담당 팀원이 직접 함 |
| `.github/scripts/` | repo-rule-keeper 검사 코드와 테스트 |
| `.github/workflows/*-run.yml` | 이 저장소 자신의 PR·이슈를 검사하는 호출 파일 |
| `.github/ISSUE_TEMPLATE/`, `.github/PULL_REQUEST_TEMPLATE.md` | 자체 템플릿이 없는 저장소에 적용되는 조직 기본 템플릿 |
| `workflow-templates/` | 각 저장소에 복사하는 호출 파일 견본. 저장소의 Actions 탭 "New workflow"에도 보임 |
| `templates/` | 각 저장소에 복사하는 공통 견본(CODEOWNERS, 이슈·PR 템플릿) |
| `profile/README.md` | 조직 첫 화면에 보이는 프로필 |

## 저장소에 적용하는 방법

1. `workflow-templates/`의 호출 파일을 저장소 `.github/workflows/`에 같은 이름으로 복사함
   - 비공개 저장소는 `repo-rule-keeper.yml` 안내대로 `repo-rule-keeper-private.yml`을 부르도록 바꿈
   - `dependabot-approve.yml`은 앱 의존성이 있는 저장소만 복사함. 조직 Owner가 앱 설치 대상에 저장소를 추가하고, 저장소 Dependabot 시크릿 `APPROVE_BOT_PRIVATE_KEY`를 등록해야 동작함
2. 저장소 룰셋의 필수 검사에 `repo-rule-keeper`를 넣음
3. 자세한 순서는 playbook `conventions/repos.md`의 새 저장소 체크리스트를 따름

## 버전

- 호출 파일은 이동 태그 `@v1`을 부름. `v1`을 옮기면 모든 저장소에 바로 반영됨
- 검증을 마친 커밋에는 주석 달린 고정 태그 `v1.N.M`을 붙임. 문제가 생기면 `v1`을 직전 고정 태그로 되돌림
- 태그 목록과 바뀐 내용: [Tags](https://github.com/BOAZ-website/.github/tags)
- `v*` 태그는 룰셋으로 삭제·갱신을 막고, 조직 관리자만 옮길 수 있음

## 고치는 방법

- 순서: 이슈 → PR(`main` 대상) → 머지 → `v1` 이동 → 실제 저장소에서 검증 → 고정 태그 추가
- 검사 코드를 고치면 `node .github/scripts/repo-rule-keeper.test.js`로 테스트함
- 워크플로, 검사 코드, 견본, 템플릿, CODEOWNERS 변경은 master 팀 승인이 필요함(`.github/CODEOWNERS`)
- 운영 절차와 검사 규칙 상세: playbook `process/repo-rule-keeper.md`, `conventions/issue-pr.md`
