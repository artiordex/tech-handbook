<!--
=============================================================================
파일명: README.md
경로: README.md
목적: 교육·강의·학습·면접 설명을 한곳에 모으는 tech-handbook 구조와 작성 기준을 안내함
작성자: AI전략팀
작성일: 2026-12-20
수정일: 2026-12-20
=============================================================================
-->

# <img src="assets/brand/tech-handbook.svg" alt="" width="36" height="36"> tech-handbook

교육·강의·학습·기술 면접을 위해 핵심 개념과 질문에 내 말로 답을 쓰는 공개 핸드북임

## 설계 기준

| 참고 기준 | 채택한 부분 | 제외한 부분 |
|---|---|---|
| `tech-interview-handbook` | 주제별 Markdown 본문 · 면접 답변 구조 · 행동/케이스 분리 | 초기에 무거운 웹앱·모노레포 |
| `system-design-primer` | `system-design/` 분리 · 다이어그램 원본 관리 | 복사된 거대 이론 덤프 |
| `Diátaxis` | 템플릿으로 4가지 문서 성격(교안·개념Q&A·치트시트·트랙) 구분 | 문서 종류별 과도한 중첩 폴더 |
| `VitePress` / `Astro Starlight` | `docs/` 루트 · YAML frontmatter로 추후 정적 사이트 즉시 연결 | 내용 쌓이기 전 빌드 도구 설치 |
| `roadmap.sh` | 목차 기준 링크 · `docs/tracks/` 묶음 표 | 타인 자료 무단 복제 |

## 폴더 구조

```text
tech-handbook/
├── README.md                  # 저장소 안내 · 작성 기준
├── templates/                 # 문서 유형별 작성 틀
│   ├── concept-qa.md          # 개념 설명 · 30초 답 · 꼬리 질문
│   ├── lesson.md              # 강의 1회차 교안 · 실습 · 퀴즈
│   ├── cheatsheet.md          # 명령어 · 비교표 · 빠른 참고
│   └── track.md               # 주제별 묶음(레슨·Q&A·실습 링크)
├── docs/                      # 추후 VitePress·Starlight 본문 루트
│   ├── index.md               # 핸드북 홈
│   ├── tracks/                # 학습·강의 트랙 목차
│   ├── ai/                    # ML · DL · LLM · RAG · 에이전트
│   ├── cloud/                 # AWS · GCP · Azure · NCP · Cloudflare · LocalStack
│   ├── cs/                    # 자료구조 · 알고리즘 · OS · 네트워크
│   ├── data/                  # Python · R · 분석 · 통계 · 품질
│   ├── database/              # SQL · 인덱스 · 트랜잭션 · 모델링 · NoSQL
│   ├── dev/                   # 언어 · 백엔드 · API · 동시성
│   ├── devops/                # Linux · Docker · CI/CD · K8s · 관측
│   ├── frontend/              # 브라우저 · 렌더링 · React/TS · 접근성
│   ├── qa/                    # 테스트 설계 · E2E · 부하 · 보안 점검
│   ├── rpa/                   # UiPath · Power Automate · 업무 자동화
│   ├── system-design/         # 아키텍처 · 확장성 · 트레이드오프
│   ├── case/                  # 문제 구조화 · 추정 · 컨설팅 케이스
│   └── behavioral/            # 경험 · 협업 · 갈등 · 의사결정
└── assets/
    └── diagrams/              # Mermaid · Excalidraw · SVG 다이어그램 원본
```

`docs/`의 10개 기술 축은 `practice/`와 동일하게 맞춤 · 실습 코드는 `practice/`에 두고 본문에서 링크로 연결함

## 작성 흐름

1. 문서 목적에 맞는 틀을 `templates/`에서 해당 `docs/<분야>/`로 복사함
2. 파일 이름은 짧은 영문 kebab-case로 작성함 (예: `index-write-cost.md`)
3. 자료를 보지 않고 핵심 설명·30초 답을 먼저 쓴 뒤 공식 문서로 교차 확인함
4. 실습이 있으면 `practice/` 경로를 링크로 연결하고, 상태(`draft` → `verified` → `teachable`)를 올림
5. 같은 주제의 교안·Q&A·실습이 3개 이상 모이면 `docs/tracks/`에 묶음 목록 1장을 추가함

## 원칙

- 답과 설명은 내 말로 씀 · 문서나 AI 출력의 단순 복사 금지
- 사실·수치·명령어는 공식 문서와 직접 실행으로 확인하고 출처를 남김
- 모르는 부분은 숨기지 않고 `미확인` 또는 `모름`으로 표시함
- 회사 기밀 · 고객 정보 · 개인정보(PII) 포함 금지

[규칙](AGENTS.md) · [목표](GOAL.md) · [스킬](SKILLS.md) · [로고 원본](assets/brand/tech-handbook.svg)
