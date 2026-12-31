// 파일명: public-page.mjs | 경로: scripts/public-page.mjs
// 목적: 단일 HTML에 원문을 넣기 전에 등록 경로와 개인 문서 표식을 확인함
// 작성자: AI전략팀 | 작성일: 2026-12-27 | 수정일: 2026-12-27
import { lstatSync, readFileSync, realpathSync } from "node:fs";
import { relative, resolve, sep } from "node:path";

const templateTypes = new Map([
  ["templates/study.md", "study-note"],
  ["templates/study-course.md", "study-course"],
]);

function reject() {
  throw Error("공개용 Markdown의 경로와 문서 종류, 비공개 표시를 확인하세요");
}

// 등록 목록의 경로가 맞아도 개인 파일의 별칭이거나 비공개 문서 사본이면 원문을 넣지 않음
export function publicPage(path, root = ".") {
  if (!/^(docs|templates)\/.+\.md$/.test(path) ||
      path.includes("\\") || path.split("/").some(part => !part || part.startsWith("."))) reject();
  const base = realpathSync(root);
  const file = resolve(base, path);
  const info = lstatSync(file);
  if (!info.isFile() || info.nlink !== 1 ||
      relative(base, realpathSync(file)).split(sep).join("/") !== path) reject();
  const source = readFileSync(file, "utf8");
  const text = source.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n").trimStart();
  if (!/^---[ \t]*\n/.test(text)) return source;
  const metadata = text.match(/^---[ \t]*\n([\s\S]*?)^(?:---|\.\.\.)[ \t]*(?:\n|$)/m)?.[1];
  if (metadata === undefined) reject();
  const tags = new Map();
  for (const line of metadata.split("\n")) {
    const match = line.match(/^["']?(type|visibility|schema_version|publish|security_level|web_view)["']?\s*:\s*([^#]*)/i);
    if (!match) continue;
    const key = match[1].toLowerCase();
    if (tags.has(key)) reject();
    tags.set(key, match[2].trim().replace(/^["']|["']$/g, "").toLowerCase());
  }
  const kind = tags.get("type");
  if ((kind === "study-note" || kind === "study-course") && templateTypes.get(path) !== kind) reject();
  if (tags.get("schema_version") === "project-memory-v1" ||
      ["private", "local"].includes(tags.get("visibility")) ||
      ["l3", "l3_restricted"].includes(tags.get("security_level")) ||
      tags.get("publish") === "false" || tags.get("web_view") === "false") reject();
  return source;
}
