---
title: 공공데이터 검색 화면에서 조건과 상태 다루기
type: lesson
domain: frontend
duration_min: 25
status: draft
updated: 2026-12-20
tags: [JavaScript, UI, public-data]
---
<!--
=============================================================================
파일명: public-data-search.md
경로: docs/frontend/public-data-search.md
목적: 공공데이터 목록의 검색·분류·비동기 상태를 연결하는 입문 실습임
작성자: AI전략팀
작성일: 2026-12-20
수정일: 2026-12-20
=============================================================================
-->

# 공공데이터 검색 화면에서 조건과 상태 다루기

- 대상: 프론트엔드 입문
- 선수 지식: JavaScript 배열·객체·함수 기초
- 소요 시간: 25분

## 학습 목표

- 입력을 정규화하고 여러 검색 조건을 함께 적용함
- 로딩·검색 결과 없음·요청 오류를 구분해 화면에 설명함
- 현재 검색 결과 안에서 한 항목을 고르고, 화면 폭에 맞춰 목록을 배치함

## 왜 필요한가

공공데이터 카탈로그에서 제목만 찾으면 분류나 파일 형식으로 좁히기 어려움
검색어와 분류를 따로 계산하거나 추천 기능이 원본 목록을 참조하면 화면에 보이는 조건과 다른 결과가 나올 수 있음

## 핵심 개념

원본 데이터는 보존하고, 입력값과 분류 선택으로 화면에 보여 줄 목록을 매번 계산함
텍스트 조건과 분류 조건은 모두 맞아야 하며, 빈 검색어와 `전체` 분류는 각각 해당 조건을 적용하지 않음

```mermaid
flowchart TD
    A[JSON 요청] --> B{응답 성공?}
    B -->|아니오| E[오류 안내와 다시 시도]
    B -->|예| C[원본 목록]
    C --> D[검색어와 분류 조건 결합]
    D --> F{결과가 있음?}
    F -->|아니오| G[검색 결과 없음]
    F -->|예| H[반응형 결과 카드]
    H --> I[필드 보기 또는 결과 중 하나 추천]
```

### 검색 조건

`trim()`으로 입력 앞뒤 공백을 걷고, `toLowerCase()`로 영문 대소문자를 맞춤
각 레코드의 제목·분류·형식 중 한 곳이라도 정규화한 검색어를 포함하면 텍스트 조건을 통과함
선택 분류가 `전체`이거나 레코드 분류와 같아야 하며, 텍스트 조건과 분류 조건을 `&&`로 결합함

`includes()`는 대소문자를 구분하고 빈 문자열도 포함된 것으로 판정함
두 값을 소문자로 맞춘 뒤 비교하고, 빈 검색어는 별도 조건으로 드러내면 읽는 사람이 동작을 확인하기 쉬움

### 화면 상태와 상호작용

- 요청 중에는 로딩 안내를 보여 줌
- 요청이 성공했지만 조건에 맞는 레코드가 없으면 검색 결과 없음으로 안내함
- 요청이 실패하면 오류 안내와 다시 시도 동작을 제공함
- 검색 입력은 입력할 때마다 갱신하고, 분류는 `전체`·`교통`·`문화`·`환경` 중 하나를 선택함
- 결과 카드를 누르면 해당 레코드의 필드 목록을 열거나 닫음
- 하나 추천은 현재 필터 결과만 대상으로 함 · 결과가 없으면 추천 동작을 막음
- 카드 목록은 좁은 화면에서 한 열, 넓은 화면에서 여러 열로 흐르게 함

요청 실패와 정상 응답의 빈 배열은 다른 상태임
`fetch()`는 네트워크 오류 등에는 거부되지만 HTTP 오류 응답만으로는 거부되지 않으므로 `response.ok`도 확인함
오류 재현 동작으로 실패 화면을 확인하고 다시 시도 동작이 새 요청을 시작하는지 확인함

## 따라 하기 실습

- 구현 예제: [공공데이터 검색 실습](../../../practice/frontend/public-data-search/)
- 예제 목록은 검색 동작을 위한 합성 데이터임 · 실제 기관 자료로 오해하지 않음
- 검색 입력에 `CSV`를 넣고 분류를 `환경`으로 선택해 대기질 항목만 남는지 확인함
- 검색어를 지우면 텍스트 조건만 풀리고 선택 분류는 유지되는지 확인함
- 분류를 `전체`로 바꾸면 모든 분류가 다시 포함되는지 확인함
- 카드의 필드 보기, 하나 추천, 결과 없음, 오류 재현 후 다시 시도를 차례로 확인함
- 좁은 화면과 넓은 화면에서 카드 열 수가 자연스럽게 바뀌는지 확인함

### 독립 실행 미니 실습

아래 코드를 브라우저 개발자 도구의 Console에 붙여 넣음
먼저 결과를 예상한 다음 실행하고, 검색어와 분류를 바꿔 결과가 AND 조건인지 확인함

```js
const sampleDatasets = [
  { title: "버스 정류장 위치", category: "교통", format: "CSV" },
  { title: "공공도서관 운영시간", category: "문화", format: "JSON" },
  { title: "대기질 측정소 위치", category: "환경", format: "CSV" },
];

function filterDatasets(records, rawQuery, selectedCategory) {
  const query = rawQuery.trim().toLowerCase();

  return records.filter((record) => {
    const textMatches =
      query === "" ||
      [record.title, record.category, record.format].some((value) =>
        value.toLowerCase().includes(query),
      );
    const categoryMatches =
      selectedCategory === "전체" || record.category === selectedCategory;

    return textMatches && categoryMatches;
  });
}

console.log(
  filterDatasets(sampleDatasets, " CSV ", "환경").map((record) => record.title),
);
console.log(filterDatasets(sampleDatasets, "", "전체").length);
console.log(filterDatasets(sampleDatasets, "도서관", "교통").length);
```

기대 결과

```text
["대기질 측정소 위치"]
3
0
```

첫 번째 결과는 `CSV` 형식과 `환경` 분류를 모두 만족하는 항목임
세 번째 결과는 제목과 분류 각각에는 조건을 만족하는 레코드가 있지만 같은 레코드가 두 조건을 모두 만족하지 않아 빈 목록임

하나 추천은 빈 목록을 먼저 확인한 다음 결과 배열에서 인덱스를 고름

```js
function pickOne(records) {
  if (records.length === 0) return undefined;
  const index = Math.floor(Math.random() * records.length);
  return records[index];
}
```

## 확인 퀴즈

1. 검색어가 비어 있을 때 텍스트 조건을 통과시키는 이유는 무엇임
2. `fetch()`가 HTTP 404 응답을 받았을 때 네트워크 오류와 구분하려면 무엇을 확인해야 함
3. 추천 결과가 검색 화면과 달라지지 않게 하려면 어떤 배열에서 항목을 골라야 함

## 연결 자료

- [Array.prototype.filter()](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Array/filter) · 조건을 통과한 항목으로 새 배열을 만듦
- [String.prototype.includes()](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/String/includes) · 부분 문자열을 대소문자 구분해 검사함
- [String](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/String) · `trim()`과 `toLowerCase()` 설명
- [Element: input event](https://developer.mozilla.org/en-US/docs/Web/API/Element/input_event) · 사용자가 입력을 바꿀 때 이벤트가 발생함
- [Using the Fetch API](https://developer.mozilla.org/en-US/docs/Web/API/Fetch_API/Using_Fetch) · 응답 상태 확인과 요청 오류 처리
- [Math.random()](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Math/random) · 0 이상 1 미만의 난수에서 인덱스 계산
- [CSS Grid layout](https://developer.mozilla.org/en-US/docs/Learn_web_development/Core/CSS_layout/Grids) · `auto-fit`과 `minmax()`로 카드 열을 반응형으로 배치
