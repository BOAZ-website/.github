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

- 이 저장소의 Project 기본값: `<저장소 Project 기본값 또는 없음(판정 표로 판정)>`
<!-- playbook-block:end -->

## 저장소 역할과 스택

`<이 저장소의 역할과 주요 기술 스택 한 줄>`

## 설치·실행·PR 전 검사 명령

설치와 실행 상세는 `README.md`를 참고한다. PR을 올리기 전에 아래 명령이 모두 통과하는지 확인한다.

```bash
# <PR 전 필수 검증 명령 1줄>
```

## 주의점

- `<코드만 봐서는 알기 어려운 주의점과 하지 말아야 할 일>`

## 협업 규칙

이 저장소에만 있는 규칙이다. 공통 규칙은 위 "작업별로 먼저 읽을 playbook 문서"를 따른다.

- 기본 브랜치: `<dev 또는 main>`
- 커밋: `type: 설명 (#이슈번호)`(소문자 type 11종), 훅 활성화(`git config core.hooksPath .githooks` 또는 패키지 설치 시 lefthook)
- PR 저장소별 확인: `<이 저장소 PR 템플릿의 저장소별 확인 항목>`
