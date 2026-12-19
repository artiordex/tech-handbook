<!--
=============================================================================
파일명: README.md
경로: README.md
목적: 교육·강의·학습·면접 질문에 직접 쓴 설명과 답을 모으는 핸드북의 사용법과 목차를 안내함
작성자: AI전략팀
작성일: 2026-12-20
수정일: 2026-12-20
=============================================================================
-->

# tech-handbook

교육·강의·학습·기술 면접을 위해 핵심 질문에 내 말로 답을 쓰는 공개 핸드북임

링크와 요약을 모으지 않고, 질문마다 직접 설명을 쓰고 실습 코드로 확인함
목차는 [roadmap.sh](https://roadmap.sh/)를 따르고 내용은 복사하지 않음

## 쓰는 방법

1. 질문 하나를 파일 하나로 만듦 · [`_template.md`](_template.md)를 복사함
2. 자료를 보지 않고 30초 답부터 씀 · 막히는 부분이 공부할 곳임
3. 공식 문서로 확인한 뒤 깊은 답과 꼬리 질문을 채움
4. 직접 돌려 본 실습이 있으면 링크를 남김
5. 상태를 `초안` → `확인` → `설명 가능`으로 올림

파일 이름은 질문을 짧게 줄인 영문 kebab-case로 씀 · 예: `index-write-cost.md`

## 목차

| 폴더 | 범위 | 목차 기준 |
|---|---|---|
| [cs](cs/) | 자료구조 · 알고리즘 · 운영체제 · 네트워크 | [Computer Science](https://roadmap.sh/computer-science) |
| [dev](dev/) | 언어 · 백엔드 · API · 동시성 | [Backend](https://roadmap.sh/backend) |
| [database](database/) | SQL · 인덱스 · 트랜잭션 · 모델링 | [SQL](https://roadmap.sh/sql) |
| [devops](devops/) | 리눅스 · 컨테이너 · CI/CD · 관측 | [DevOps](https://roadmap.sh/devops) |
| [cloud](cloud/) | 클라우드 구성 · 비용 · 보안 | [AWS](https://roadmap.sh/aws) |
| [ai](ai/) | 머신러닝 · 딥러닝 · LLM · RAG | [AI Engineer](https://roadmap.sh/ai-engineer) |
| [frontend](frontend/) | 브라우저 · 렌더링 · 상태 관리 | [Frontend](https://roadmap.sh/frontend) |
| [qa](qa/) | 테스트 설계 · 자동화 · 성능 시험 | [QA](https://roadmap.sh/qa) |
| [case](case/) | 문제 구조화 · 추정 · 케이스 인터뷰 | 직접 구성 |
| [behavioral](behavioral/) | 경험 · 협업 · 갈등 · 실패 | 직접 구성 |

## 원칙

- 답은 내 말로 씀 · 문서나 AI 답을 그대로 붙이지 않음
- 사실은 공식 문서로 확인하고 출처를 남김
- 모르는 부분은 비워 두지 않고 `모름`으로 표시함
- 회사 기밀 · 고객 정보 · 개인 정보는 쓰지 않음
