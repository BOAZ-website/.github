# 기여 가이드

BOAZ-website 조직의 저장소에 기여해 주셔서 감사합니다. 이 문서는 자체 `CONTRIBUTING.md`가 없는 모든 조직 저장소에 기본 기여 가이드로 보입니다. 저장소마다 개발 환경과 확인 방법이 다르므로, 해당 저장소의 README나 `CONTRIBUTING.md`가 있으면 그 내용을 함께 봅니다.

## 규칙

브랜치, 커밋, 이슈, PR, 리뷰 규칙은 [engineering-playbook](https://github.com/BOAZ-website/engineering-playbook)을 따릅니다. 이 문서와 playbook이 다르면 playbook이 우선합니다.

- 이슈는 playbook의 `tools/new-issue.sh`로 만듭니다.
- 저장소마다 기본 브랜치가 다릅니다. 기본 브랜치가 `dev`인 저장소는 기능 PR을 `dev`로 올리고, `main` 대상 PR은 릴리스(`dev` → `main`)와 `hotfix/*`만 허용합니다. 기본 브랜치가 `main`인 저장소는 일반 PR도 `main`으로 올립니다.
- 커밋 메시지는 `type: 설명 (#이슈번호)` 형식입니다(type 11종: feat fix docs style refactor test chore ci build perf revert).
- PR 제목은 `[Type] 내용`, 본문은 PR 템플릿을 쓰고 `Closes #번호` 1개로 이슈를 연결합니다.
- 저장소별 기본 브랜치와 커밋 형식의 차이는 playbook의 `conventions/repos.md`에 있습니다.

## 라이선스

기여물은 그 저장소의 라이선스(저장소 루트의 `LICENSE`)로 제공됩니다. BOAZ 이름과 로고는 라이선스에 포함되지 않습니다.

## 이 저장소를 고칠 때

이 저장소는 모든 저장소가 함께 쓰는 PR 검사(repo-rule-keeper) 워크플로, 공통 액션, 호출 견본, 이슈·PR 템플릿, 조직 프로필을 담습니다. 구성은 [README](README.md)를 봅니다.

- 재사용 워크플로, 공통 액션, 검사 코드를 고치면 이 저장소를 부르는 모든 저장소의 검사에 영향을 줍니다. 호출하는 쪽은 `v1` 같은 태그를 씁니다.
- 머지한 뒤에는 `v1`을 옮기고 고정 버전 태그(`v1.N.M`)를 붙입니다. 이 작업은 조직 Owner가 하며, PR에 옮길 태그와 새 버전을 적습니다. 절차는 README의 "고치는 방법"을 봅니다.
- 클론한 뒤 `git config core.hooksPath .githooks`를 한 번 실행합니다. `.githooks/commit-msg`는 다른 저장소에 복사하는 견본 훅(`templates/githooks/commit-msg`)을 실행합니다.
- 검사 코드(`.github/scripts/`)를 고쳤다면 README의 "고치는 방법"에 적힌 테스트를 실행합니다.
- 워크플로, 공통 액션, 검사 코드, 견본, 템플릿, CODEOWNERS는 `master` 팀의 승인이 필요합니다.
- 호출 견본(`workflow-templates/`)이나 공통 견본(`templates/`)을 고치면 이미 복사해 둔 저장소에 반영할 방법을 PR에 적습니다.
- 이 저장소는 공개 저장소입니다. 시크릿, 계정 ID, 개인 정보를 적지 않습니다.
