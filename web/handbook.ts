// 파일명: handbook.ts | 경로: web/handbook.ts
// 목적: 공개 문서 탐색, 개인 작성 창 연결, 플랫폼 선택과 북마크를 처리함
// 작성자: AI전략팀 | 작성일: 2026-12-27 | 수정일: 2026-12-29
interface Section {
  id: string;
  name: string;
  title: string;
  intro: string;
}
interface Entry {
  id: string;
  group: string;
  name: string;
  summary: string;
  path: string;
  html: string;
  raw: string;
}

const select = <T extends HTMLElement = HTMLElement>(selector: string) => document.querySelector<T>(selector)!;
const { sections, documents }: { sections: Section[]; documents: Entry[] } =
  JSON.parse(select("#data").textContent!);
const entries = (group: string) => documents.filter(doc => doc.group === group);
const sectionFor = (id: string) => sections.find(section => section.id === id)!;
const arrow = '<svg aria-hidden="true"><use href="#arrow"/></svg>';
const input = (id: string) => select<HTMLInputElement>(id);
const finder = select<HTMLDialogElement>("#finder");
const handbookTitle = document.title;
const article = select("#reading article");
const reader = select("#reading");
const filter = input("#filter");
const query = input("#query");
const normalizeText = (s: string) => s.toLowerCase().replace(/[\s·_-]/g, "");
// 분류표의 실제 링크를 따라 운영안에 서비스 이름과 한글 검색어를 연결함
const directory = document.createElement("template");
directory.innerHTML = documents.find(doc => doc.id === "platforms")!.html;
const serviceNames = new Map<string, string[]>();
const serviceAliases = new Map<string, string>();
for (const row of directory.content.querySelectorAll<HTMLTableRowElement>("table:first-of-type tbody tr")) {
  const cells = row.cells;
  const id = cells[2]?.querySelector("a")?.getAttribute("href")?.slice(1);
  const platform = cells[0]?.querySelector("a")?.textContent;
  if (!id || !platform) continue;
  serviceNames.set(id, [...(serviceNames.get(id) || []), platform]);
  serviceAliases.set(id, (serviceAliases.get(id) || "") + " " + cells[0].textContent);
}
for (const doc of documents) {
  const services = serviceNames.get(doc.id);
  if (services) doc.summary = doc.id.toUpperCase() + " · " + services.join(", ");
}
const listText = (doc: Entry) => doc.name + doc.summary + (serviceAliases.get(doc.id) ?? "");
const pageText = new Map(documents.map(doc => [doc.id,
  normalizeText(sectionFor(doc.group).name + listText(doc) + doc.raw.replace(/<!--[\s\S]*?-->/g, ""))]));
// 기존 미리보기에서 저장한 주소와 북마크도 새 운영안으로 연결함
const aliases = new Map([["udemy", "vod"], ["k-mooc", "mooc"], ["kmooc", "mooc"],
  ["coursera", "mooc"], ["kocw", "ocw"]]);
function findDoc(id: string) {
  const key = aliases.get(id.toLowerCase()) ?? id;
  return documents.find(doc => doc.id === key) || documents[0];
}

let current = documents[0];
let sourceMode = false;
let savedOnly = false;
let searchGroup = "all";
let fontSize = 16;
let headings: HTMLElement[] = [];
const saved = new Set<string>();
const storageKey = "tech-handbook.saved";
const pendingBookmarks = new Map<string, boolean>();
function readBookmarks() {
  const stored = new Set<string>();
  for (const id of (localStorage.getItem(storageKey) || "").split(",")) {
    if (id && documents.some(doc => doc.id === id)) stored.add(id);
  }
  return stored;
}
try {
  for (const id of readBookmarks()) saved.add(id);
} catch { /* 읽지 못한 기존 북마크를 빈 목록으로 덮어쓰지 않음 */ }

const writer = initWriter();

function menu(open: boolean) {
  select("#nav").classList.toggle("open", open);
  select("#menu").setAttribute("aria-expanded", String(open));
  if (open) select("#nav a").focus();
}

select("#nav").innerHTML = sections.map(group =>
  `<a href="#${entries(group.id)[0].id}">${group.name}</a>`).join("");
select("#menu").onclick = () => menu(!select("#nav").classList.contains("open"));
document.addEventListener("click", event => {
  if (!(event.target as Element).closest("#menu")) menu(false);
});
document.addEventListener("focusin", event => {
  if (!(event.target as Element).closest("#menu, #nav")) menu(false);
});

function renderList(container: HTMLElement, docs: Entry[], empty: string) {
  if (!docs.length) {
    container.innerHTML = `<p>${empty}</p>`;
    return;
  }
  container.innerHTML = docs.map((doc,i) => `
    <a href="#${doc.id}" ${current === doc ? 'aria-current="page"' : ''}>
      <span>${String(i + 1).padStart(2, "0")}</span>
      <strong>${doc.name}</strong><small></small>${arrow}
    </a>`).join("");
  container.querySelectorAll("small").forEach((item, i) => {
    item.textContent = container.id === "results" ? sectionFor(docs[i].group).name : docs[i].summary;
  });
}

function searchStatus(field: HTMLInputElement, results: HTMLElement, label: string) {
  const status = document.createElement("p");
  status.className = "visually-hidden";
  status.setAttribute("role", "status");
  field.setAttribute("aria-controls", results.id);
  results.before(status);
  return (count: number) => {
    const message = label + " 검색 결과 " + count + "건";
    if (status.textContent !== message) status.textContent = message;
  };
}

const announceCatalog = searchStatus(filter, select("#list"), "목록");

function listSection() {
  const q = normalizeText(filter.value);
  const matches = entries(current.group).filter(doc => normalizeText(listText(doc)).includes(q));
  renderList(select("#list"), matches, "조건에 맞는 문서가 없습니다");
  announceCatalog(matches.length);
}

function focusResult(target: HTMLElement) {
  const inFinder = finder.contains(target);
  const height = inFinder ? finder.clientHeight : window.innerHeight - select("header").offsetHeight;
  target.focus({ preventScroll: true });
  // 화면보다 긴 검색 결과는 제목의 시작부터 읽을 수 있게 한다.
  const block = target.offsetHeight >= height ? "start" : inFinder ? "nearest" : "center";
  target.scrollIntoView({ block, behavior: "instant" });
}

function listResults() {
  const q = normalizeText(query.value);
  const matches = documents.filter(d => (searchGroup === "all" || d.group === searchGroup)
    && (!savedOnly || saved.has(d.id)) && pageText.get(d.id)!.includes(q));
  for (const btn of document.querySelectorAll<HTMLButtonElement>("#scope button")) {
    btn.setAttribute("aria-pressed", String(btn.dataset.group === searchGroup));
  }
  matches.sort((a,b) => Number(normalizeText(b.name).includes(q)) - Number(normalizeText(a.name).includes(q)));
  select("#result-count").textContent = "검색 결과 " + matches.length + "건";
  renderList(select("#results"), matches, savedOnly && !saved.size
    ? "문서에서 북마크를 누르면 여기에 표시됩니다" : "검색 결과가 없습니다");
}
for (const btn of document.querySelectorAll<HTMLButtonElement>("#scope button")) {
  btn.onclick = () => { searchGroup = btn.dataset.group!; listResults(); };
}

function search(onlySaved: boolean) {
  // 검색창이 닫힐 때 화면에서 사라진 모바일 메뉴 항목으로 초점이 돌아가지 않게 함
  if (select("#nav").classList.contains("open")) select("#menu").focus();
  menu(false);
  savedOnly = onlySaved;
  searchGroup = "all";
  select("#finder-title").textContent = savedOnly ? "북마크" : "전체 검색";
  query.value = "";
  listResults();
  if (!finder.open) finder.showModal();
  finder.scrollTop = 0;
  query.focus({preventScroll:true});
}
select("#search").onclick = () => search(false);
select("#shelf").onclick = () => search(true);
select("#dismiss").onclick = () => finder.close();
finder.onclick = e => { if (e.target === finder) finder.close(); };
filter.oninput = () => {
  if (history.state?.catalog || history.state?.returnLink) {
    history.replaceState({ ...history.state, catalog: null, returnLink: null }, "");
  }
  listSection();
};
query.oninput = listResults;
query.onkeydown = e => {
  if (e.isComposing) return;
  if (e.key === "Enter") select("#results a")?.click();
  if (e.key === "ArrowDown" || e.key === "ArrowUp") {
    const links = select("#results").querySelectorAll<HTMLAnchorElement>("a");
    if (!links.length) return;
    e.preventDefault();
    focusResult(links[e.key === "ArrowDown" ? 0 : links.length - 1]);
  }
};
select("#results").onkeydown = e => {
  if (e.isComposing || e.altKey || e.ctrlKey || e.metaKey) return;
  const links = [...select("#results").querySelectorAll<HTMLAnchorElement>("a")];
  const index = links.indexOf(document.activeElement as HTMLAnchorElement);
  if (index < 0 || !["ArrowUp", "ArrowDown", "Home", "End"].includes(e.key)) return;
  e.preventDefault();
  const next = e.key === "Home" ? 0 : e.key === "End" ? links.length - 1 :
    index + (e.key === "ArrowDown" ? 1 : -1);
  focusResult(links[next] || query);
};
document.addEventListener("keydown", e => {
  if (writer.dialog.open) return;
  if (e.key === "Escape" && finder.open) {
    e.preventDefault();
    finder.close();
    return;
  }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
    e.preventDefault();
    search(false);
  }
  if (e.key === "Escape" && select("#nav").classList.contains("open")) {
    menu(false);
    select("#menu").focus();
  }
});

function refreshSaved() {
  const pinned = saved.has(current.id);
  select("#bookmark").setAttribute("aria-pressed", String(pinned));
  select("#bookmark").textContent = pinned ? "북마크 해제" : "북마크";
  select("#bookmark").setAttribute("aria-label", pinned ? "북마크 해제" : "북마크 저장");
  select("#shelf").classList.toggle("filled", saved.size > 0);
}
select("#bookmark").onclick = () => {
  if (saved.has(current.id)) saved.delete(current.id);
  else saved.add(current.id);
  pendingBookmarks.set(current.id, saved.has(current.id));
  const notice = select("#storage-notice");
  try {
    // 다른 탭의 변경과 저장 실패 중 보류한 조작을 문서 ID별로 합침
    const stored = readBookmarks();
    for (const [id, pinned] of pendingBookmarks) {
      if (pinned) stored.add(id);
      else stored.delete(id);
    }
    localStorage.setItem(storageKey, [...stored].join(","));
    pendingBookmarks.clear();
    saved.clear();
    for (const id of stored) saved.add(id);
    notice.hidden = true;
  } catch {
    notice.textContent = "저장소를 사용할 수 없어 북마크 변경은 이 탭에서만 유지됩니다";
    notice.hidden = false;
  }
  refreshSaved();
};
select("#print").onclick = () => window.print();
select("#download").onclick = () => downloadMarkdown(current.raw, current.path.split("/").pop()!);

function resizeText(delta: number) {
  fontSize = Math.max(14, Math.min(22, fontSize + delta));
  article.style.fontSize = fontSize + "px";
  select<HTMLButtonElement>("#smaller").disabled = fontSize <= 14;
  select<HTMLButtonElement>("#larger").disabled = fontSize >= 22;
}
select("#smaller").onclick = () => resizeText(-1);
select("#larger").onclick = () => resizeText(1);
select("#top").onclick = () => {
  select(".banner h1").focus({ preventScroll: true });
  window.scrollTo(0, 0);
};

function trackHeading() {
  const top = select("#top");
  if (top.hidden !== (scrollY < 420)) top.hidden = scrollY < 420;
  if (!headings.length) return;
  const links = document.querySelectorAll("#toc a");
  const bottom = scrollY > 0 && scrollY + innerHeight >= document.documentElement.scrollHeight - 1;
  let index = bottom ? headings.length - 1 : 0;
  let end = headings.length;
  while (index + 1 < end) {
    const middle = Math.floor((index + end) / 2);
    if (headings[middle].getBoundingClientRect().top < 136) index = middle;
    else end = middle;
  }
  const active = links[index];
  if (!active || active.classList.contains("current")) return;
  const previous = document.querySelector("#toc a.current");
  previous?.classList.remove("current");
  previous?.removeAttribute("aria-current");
  active.classList.add("current");
  active.setAttribute("aria-current", "location");
}
window.addEventListener("scroll", trackHeading, {passive: true});

function sideLinks(group: string) {
  return entries(group).map(doc => `<a href="#${doc.id}">${doc.name} ${arrow}</a>`).join("");
}

// 플랫폼 행과 필터를 같은 Markdown 표에서 읽어 서비스 추가 시 별도 등록을 없앰
function preparePlatforms() {
  const table = select<HTMLTableElement>("article table");
  const rows = Array.from(table.tBodies[0].rows);
  const options = new Set(rows.map(row => row.cells[2].textContent!.trim()));
  const formatList = select("#formats");
  const field = input("#find-platform");
  table.id = "platform-results";
  const announcePlatforms = searchStatus(field, table, "플랫폼");
  field.value = "";
  formatList.replaceChildren();
  let selected = "전체";
  function apply() {
    let count = 0;
    for (const row of rows) {
      row.hidden = (selected !== "전체" && row.cells[2].textContent!.trim() !== selected)
        || !normalizeText(row.cells[0].textContent!).includes(normalizeText(field.value));
      if (!row.hidden) count++;
    }
    for (const button of formatList.querySelectorAll("button")) {
      button.setAttribute("aria-pressed", String(selected === button.textContent));
    }
    select("#empty").hidden = count !== 0;
    announcePlatforms(count);
    trackHeading();
  }
  for (const group of ["전체", ...options]) {
    const btn = document.createElement("button");
    btn.textContent = group;
    btn.onclick = () => { selected = group; apply(); };
    formatList.append(btn);
  }
  table.after(select("#empty"));
  field.oninput = apply;
  apply();
}

function showArticle() {
  const platforms = !sourceMode && current.id === "platforms";
  select("#platform-tools").hidden = !platforms;
  if (!platforms) input("#find-platform").removeAttribute("aria-controls");
  select("#raw").setAttribute("aria-pressed", String(sourceMode));
  select("#raw").textContent = sourceMode ? "미리보기" : "원문";
  // 정렬 및 필터링을 마친 뒤 빈 상태 안내를 다시 사용할 수 있도록 보존함
  reader.insertBefore(select("#empty"), select("#next"));
  select("#empty").hidden = true;
  if (sourceMode) {
    const pre = document.createElement("pre");
    pre.className = "source";
    pre.textContent = current.raw;
    article.replaceChildren(pre);
  } else {
    article.innerHTML = current.html;
    if (platforms) {
      select("article h1").remove();
      select("article h2").classList.add("visually-hidden");
      preparePlatforms();
    }
  }
  headings = [...article.querySelectorAll<HTMLElement>("h2")];
  select("#toc").hidden = !headings.length;
  const toc = select("#toc div");
  toc.replaceChildren();
  for (const h of headings) {
    const link = document.createElement("a");
    link.textContent = h.textContent;
    link.href = "#" + current.id;
    link.onclick = e => {
      e.preventDefault();
      const target = h.classList.contains("visually-hidden") ? reader : h;
      target.tabIndex = -1;
      target.focus({ preventScroll: true });
      target.scrollIntoView();
    };
    toc.append(link);
  }
  trackHeading();
}

function render(scrollToDoc = false, catalog?: { filter: string; hash: string }) {
  current = findDoc(location.hash.slice(1));
  document.querySelector("main")!.classList.toggle("landing", !location.hash || location.hash === "#lesson");
  writer.navigate(current.group);
  const section = sectionFor(current.group);
  const groupDocs = entries(current.group);
  const next = groupDocs[(groupDocs.indexOf(current) + 1) % groupDocs.length];
  document.title = current.name + " | " + handbookTitle;
  select(".banner h1").textContent = section.title;
  select(".banner p").textContent = section.intro;
  const delivery = current.group === "delivery";
  const study = current.group === "study";
  const classroom = delivery || current.id === "platforms" || current.group === "teach";
  select(".banner picture:first-of-type").hidden = classroom;
  select(".banner picture:last-of-type").hidden = !classroom;
  select("#section-name").textContent = study ? "수강 기록 양식" :
    current.group === "teach" ? "교안과 강좌 구성" : section.name;
  select('label[for="filter"]').textContent = delivery ? "운영안 검색" : "제목 검색";
  filter.placeholder = delivery ? "제목 또는 플랫폼" : "제목으로 찾기";
  select("#catalog").hidden = groupDocs.length === 1;
  select("#path").textContent = current.path;
  select("#badge").textContent = current.id === "draft" ? "교안 초안" : study ? "수강 양식" :
    current.group === "teach" ? "강의 양식" : current.path.startsWith("templates/") ? "작성 양식" : "안내";
  select("#next").hidden = groupDocs.length < 2;
  select("#next").innerHTML = `<span>다음 문서</span>${next.name} ${arrow}`;
  select("#next").setAttribute("href", "#" + next.id);
  document.querySelectorAll("#nav a").forEach((a, i) => {
    if (current.group === sections[i].id) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  });
  const related = study ? "concepts" : delivery || current.group === "concepts" ? "teach" : "delivery";
  select("#related").textContent = sectionFor(related).name;
  select("#more").innerHTML = sideLinks(related);
  select("#resource-title").textContent = study ? "개인 보관" : "참고 자료";
  select("#resources").innerHTML = study
    ? '<p>수강 노트는 <code>study/</code>에 저장하세요. 개인 파일은 Git과 공개 핸드북에 포함되지 않습니다</p>'
    : (current.group === "concepts" ? sideLinks("study") : sideLinks("concepts")) + '<a href="#home">분야별 목차 ' + arrow + '</a>';
  filter.value = catalog?.filter ?? "";
  listSection();
  sourceMode = false;
  refreshSaved();
  showArticle();
  if (catalog) {
    const target = [...document.querySelectorAll<HTMLAnchorElement>("#list a")]
      .find(item => item.hash === catalog.hash) ?? filter;
    focusResult(target);
  } else if (scrollToDoc) reader.scrollIntoView();
  else window.scrollTo(0, 0);
}

select(".course-open").onclick = () => {
  select("#lesson-files").scrollIntoView();
  select("#lesson-files button:not([hidden])").focus({preventScroll:true});
};
select("#raw").onclick = () => {
  sourceMode = !sourceMode;
  showArticle();
  reader.scrollIntoView();
};

const readingLinks = () => [...reader.querySelectorAll<HTMLAnchorElement>('a[href^="#"]')];
document.addEventListener("click", e => {
  if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
  const link = (e.target as Element).closest<HTMLAnchorElement>('a[href^="#"]');
  if (!link) return;
  e.preventDefault();
  if (finder.open) finder.close();
  if (link.hash === "#reading") {
    reader.focus();
    reader.scrollIntoView();
    return;
  }
  // 상단 안내와 하단 탐색은 작성 버튼을 포함한 섹션 처음으로, 목록 항목은 본문으로 이동함
  const openDocument = !link.closest("header, footer, .banner, .write-start") && link.hash !== "#platforms";
  // 같은 문서라도 목록에서 본문으로 이동한 기록은 뒤로 가기로 구분한다.
  const catalog = link.closest("#list") ? { filter: filter.value, hash: link.hash } : null;
  const fromSearch = link.closest("#results");
  if (catalog || fromSearch || location.hash !== link.hash) {
    // 같은 강의로 가는 본문 링크와 '다음'을 구별하고, 원문은 기록에 남기지 않는다.
    const returnLink = fromSearch ? { trigger: savedOnly ? "shelf" : "search" }
      : reader.contains(link) ? { index: readingLinks().indexOf(link), hash: link.hash } : null;
    if (catalog || returnLink || history.state?.catalog || history.state?.returnLink) {
      history.replaceState({ ...history.state, catalog, returnLink }, "");
    }
    const nextState = catalog ? { fromCatalog: true } : openDocument ? { openDocument: true } : null;
    history.pushState(nextState, "", link.hash);
  }
  render(openDocument);
  (openDocument ? reader : select(".banner h1")).focus({ preventScroll: true });
});
function restorePage() {
  const { catalog, fromCatalog, returnLink, openDocument } = history.state ?? {};
  render(fromCatalog || openDocument, catalog);
  if (returnLink?.trigger) {
    select(returnLink.trigger === "shelf" ? "#shelf" : "#search").focus({ preventScroll: true });
  } else if (returnLink) {
    const link = readingLinks()[returnLink.index];
    focusResult(link?.hash === returnLink.hash ? link : reader);
  } else if ((fromCatalog || openDocument) && !catalog) reader.focus({ preventScroll: true });
}
window.addEventListener("popstate", restorePage);
restorePage();
