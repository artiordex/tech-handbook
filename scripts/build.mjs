// 파일명: build.mjs | 경로: scripts/build.mjs
// 목적: 공개용 문서와 로컬 자산을 오프라인에서도 읽는 미리보기 한 파일로 묶음
// 작성자: AI전략팀 | 작성일: 2026-12-27 | 수정일: 2026-12-27
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join, normalize } from "node:path/posix";
import MarkdownIt from "markdown-it";
import { publicPage } from "./public-page.mjs";

// 개인 필기나 임시 파일이 미리보기에 섞이지 않도록 문서별로 등록함
const sections = [
  {
    id: "teach", name: "내 강의 교안", title: "내 강의 교안",
    intro: "내가 가르칠 주제를 정하고 수강생에게 맞는 예시와 실습을 설계합니다",
    items: [
      ["lesson", "한 차시 교안", "학습 목표, 시연과 실습"],
      ["track", "강좌 구성", "수업 순서와 평가 기준"],
      ["draft", "공공데이터 검색 화면에서 조건과 상태 다루기", "프론트엔드 · 교안 초안", "docs/frontend/public-data-search.md"]
    ]
  },
  {
    id: "study", name: "수강 노트", title: "수강 노트",
    intro: "강의를 들으며 이해한 내용을 차시별로 적고 다시 볼 구간과 질문을 남깁니다",
    items: [
      ["study", "차시별 수강 노트", "강의 출처, 내 요약과 복습 질문"],
      ["study-course", "수강 강좌 목차", "강좌 정보, 차시별 기록과 진도"]
    ]
  },
  {
    id: "concepts", name: "개념 정리", title: "개념 정리",
    intro: "자료를 덮고 내 말로 설명한 뒤 사례와 근거를 확인합니다",
    items: [
      ["concept", "개념 노트", "내 설명과 사례, 출처 확인"],
      ["concept-qa", "개념 Q&A", "30초 답과 꼬리 질문"],
      ["cheatsheet", "치트시트", "비교표와 빠른 참고"]
    ]
  },
  {
    id: "delivery", name: "수업 운영안", title: "수업 운영안",
    intro: "한 교안을 수업 방식에 맞춰 촬영 계획이나 강의계획서로 발전시킵니다",
    items: [
      ["vod", "영상 강의", "VOD · 섹션과 촬영 대본"],
      ["mooc", "온라인 강좌", "MOOC · 평가와 이수"],
      ["ocw", "공개 강의자료", "OCW · 영상과 자료 공개"],
      ["offline", "오프라인 강의", "현장 진행과 실습 준비"],
      ["university", "대학 강의", "학기 계획과 평가"]
    ]
  },
  {
    id: "platforms", name: "강의 플랫폼", title: "강의 플랫폼",
    intro: "플랫폼별로 준비할 자료를 비교하고 수업에 맞는 운영안을 고릅니다",
    items: [["platforms", "플랫폼별 운영안 찾기", "플랫폼 분류와 활용 방법", "docs/platforms.md"]]
  },
  {
    id: "index", name: "분야별 목차", title: "분야별 목차",
    intro: "분야별로 개념과 실습을 살펴보고 작성 중인 교안으로 이동합니다",
    items: [["home", "핸드북 목차", "학습 분야와 참고 자료", "docs/index.md"]]
  }
];

const read = path => readFileSync(path, "utf8");
const dataUri = (path, mime) => "data:" + mime + ";base64," + readFileSync(path).toString("base64");
const pages = sections.flatMap(section => section.items.map(
  ([id, name, summary, path = `templates/${id}.md`]) => ({ id, name, path, summary, group: section.id })
));
const byPath = new Map(pages.map(p => [p.path, p.id]));
const md = new MarkdownIt({ html: false });
md.core.ruler.after("inline", "local-links", state => {
  for (const block of state.tokens) {
    if (block.type !== "inline") continue;
    const inlines = block.children;
    for (const [i, token] of inlines.entries()) {
      if (token.type !== "link_open") continue;
      const href = token.attrGet("href");
      if (/^https?:\/\//.test(href)) {
        token.attrSet("target", "_blank");
        token.attrSet("rel", "noopener noreferrer");
        continue;
      }
      const path = normalize(join(dirname(state.env.path), href));
      const id = byPath.get(path) ?? (href.endsWith("/") && byPath.get(path + "index.md"));
      if (id) {
        token.attrSet("href", "#" + id);
      } else if (href.endsWith("/")) {
        // 목차용 빈 폴더나 별도 실습 저장소는 열 수 있는 문서인 것처럼 링크하지 않음
        const doc = pages.find(p => p.path.startsWith(path));
        if (doc) token.attrSet("href", "#" + doc.id);
        else {
          const closing = inlines.slice(i + 1).find(t => t.type === "link_close");
          token.tag = closing.tag = "span";
          token.attrs = null;
        }
      } else {
        throw Error(`등록되지 않은 링크 ${state.env.path} → ${href}`);
      }
    }
  }
});
const documents = pages.map(page => {
  const raw = publicPage(page.path);
  const text = raw.replace(/^---\r?\n[\s\S]*?\n---\r?\n/, "").replace(/<!--[\s\S]*?-->/g, "");
  const html = md.render(text, page)
    .replaceAll("<table>", '<div class="table-scroll"><table>')
    .replaceAll("</table>", "</table></div>")
    .replaceAll("<li>[ ] ", '<li class="check">');
  return { ...page, raw, html };
});
const assets = {
  FONT: dataUri("assets/fonts/nanum-myeongjo-bold.woff2", "font/woff2"),
  MARK: dataUri("assets/brand/tech-handbook.svg", "image/svg+xml"),
  ORBIT: dataUri("assets/preview/orbit.webp", "image/webp"),
  STILL: dataUri("assets/preview/computing.webp", "image/webp"),
  MOTION: dataUri("assets/preview/computing-motion.webp", "image/webp"),
  CLASSROOM: dataUri("assets/preview/classroom.webp", "image/webp"),
  CLASSROOM_MOTION: dataUri("assets/preview/classroom-motion.webp", "image/webp"),
  LICENCE: read("assets/fonts/OFL-NanumMyeongjo.txt"),
  MARKDOWN: read("node_modules/markdown-it/dist/browser/markdown-it.umd.min.js").replace(/\/\/# sourceMappingURL=.*$/, ""),
  MARKDOWN_LICENSE: read("node_modules/markdown-it/LICENSE"),
  SCRIPT: read("dist/handbook.js"),
  STYLES: read("web/styles.css"),
  DATA: JSON.stringify({
    sections: sections.map(({ id, name, title, intro }) => ({ id, name, title, intro })),
    documents
  }).replaceAll("<", "\\u003c")
};
const page = read("web/index.html").replace("{{STYLES}}", () => assets.STYLES)
  .replace(/\{\{([A-Z_]+)\}\}/g, (_, key) => {
    if (!assets[key]) throw Error("자산 확인 필요 " + key);
    return assets[key];
  });
const out = "dist/handbook-preview";
mkdirSync(out, { recursive: true });
writeFileSync(out + "/index.tmp", page);
renameSync(out + "/index.tmp", out + "/index.html");
console.log(`${documents.length}개 문서 → ${out}/index.html`);
