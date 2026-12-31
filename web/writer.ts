// 파일명: writer.ts | 경로: web/writer.ts
// 목적: 교안과 수강 노트를 탭 안에서 독립적으로 작성·미리보기·내려받기 함
// 작성자: AI전략팀 | 작성일: 2026-12-27 | 수정일: 2026-12-27

declare function markdownit(config: { html: false }): {
  disable(rules: string[]): void;
  render(source: string): string;
};

// 원본 파일 핸들은 보관하지 않으며 내려받기는 사용자가 직접 요청한 시점에만 실행함
function downloadMarkdown(text: string, filename: string) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([text], { type: "text/markdown;charset=utf-8" }));
  link.download = filename;
  try { link.click(); }
  finally { window.setTimeout(() => URL.revokeObjectURL(link.href), 2000); }
}

const forms = {
  lesson: {
    id: "lesson", name: "내 강의 교안", filename: "내-교안-lesson",
    fields: ["수강 대상", "학습 목표", "수업 제목"], keys: ["audience", "objective", "title"],
    location: "공개 범위를 검토한 뒤 docs/<분야>/<주제>-lesson.md에 직접 옮기세요"
  },
  study: {
    id: "note", name: "차시별 수강 노트", filename: "01-수강-노트",
    fields: ["강좌명", "차시", "노트 제목"], keys: ["course", "session", "title"],
    location: "개인 노트는 study/<강좌>/01-<주제>.md에 직접 옮기고 따로 백업하세요"
  }
};
type FormKind = keyof typeof forms;
type ViewMode = "edit" | "preview" | "both";
interface Draft {
  kind: FormKind;
  originalName: string;
  originalText: string;
  initialBody: string;
  initialName: string;
  body: string;
  name: string;
  fields: string[];
  cursor: [number, number];
  scroll: number;
  requested: boolean;
}

// 양식에서 제목까지의 구간은 새 문서에서만 입력란과 합침 · 기기에서 연 파일은 전체 원문을 편집함
const headingPattern = /^# [^\r\n]*\r?\n\r?\n/m;
const frontmatterPattern = /^---[ \t]*\n(?:[^\n]*\n)*?(?:---|\.\.\.)[ \t]*(?:\n|$)/;
const normalizeLines = (text: string) => text.replace(/\r\n?/g, "\n");
const extension = /\.(md|markdown)$/i;
const inputLimit = 2 * 1024 * 1024;
const previewLimit = 80_000;
const unsafeName = /[<>:"/\\|?*\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g;
// 알려진 양식의 최상위 type만 확인하며 다른 YAML 속성이나 본문은 해석하지 않음
function fileKind(text: string): FormKind | "ambiguous" | undefined {
  const metadata = normalizeLines(text.replace(/^\uFEFF/, "")).match(frontmatterPattern)?.[0];
  if (!metadata) return;
  const markers = metadata.match(/^(?:type|"type"|'type')[ \t]*:[^\n]*$/gm) ?? [];
  if (markers.length > 1) return "ambiguous";
  const type = markers[0]?.match(/:[ \t]*(["']?)(lesson|track|study-note|study-course)\1[ \t]*(?:#.*)?$/i)?.[2];
  if (type) return type.toLowerCase().startsWith("study-") ? "study" : "lesson";
}
function makeDraft(kind: FormKind, text: string, originalName = ""): Draft {
  const initialBody = normalizeLines(originalName
    ? text.replace(/^\uFEFF/, "")
    : text.slice(text.search(headingPattern)).replace(headingPattern, ""));
  const initialName = originalName
    ? Array.from(originalName.replace(extension, "").replace(unsafeName, "-")).slice(0, 64).join("") + "-사본"
    : forms[kind].filename;
  const info = originalName ? initialBody.match(frontmatterPattern)?.[0] ?? "" : "";
  const header = info ? initialBody.slice(info.length).match(/^\s*<!--[\s\S]*?-->\s*/)?.[0] ?? "" : "";
  const start = info.length + header.length;
  return {
    kind, originalName, originalText: text, initialBody, initialName,
    body: initialBody, name: initialName, fields: ["", "", ""],
    cursor: [start, start], scroll: 0, requested: false
  };
}
function changed(draft: Draft) {
  return draft.body !== draft.initialBody || draft.name !== draft.initialName || draft.fields.some(Boolean);
}
// textarea는 줄바꿈을 LF로 통일함 · 혼합 파일은 편집 구간 앞뒤의 기존 줄바꿈까지 복원함
function restoreLines(original: string, edited: string) {
  if (!original.includes("\r")) return edited;
  const endings = original.match(/\r\n?|\n/g)!;
  if (endings.every(e => e === endings[0])) return edited.replaceAll("\n", endings[0]);
  const before = normalizeLines(original).split("\n");
  const after = edited.split("\n");
  const shift = before.length - after.length;
  let suffix = after.length;
  while (suffix > 0 && after[suffix - 1] === before[suffix - 1 + shift]) suffix--;
  return after.map((line, index) => {
    if (index === after.length - 1) return line;
    const previous = index < suffix ? index : index + shift;
    return line + (endings[previous] ?? endings[0]);
  }).join("");
}
function markdownSource(draft: Draft) {
  const { originalText, body } = draft;
  if (body === draft.initialBody && !draft.fields.some(Boolean)) return originalText;
  if (draft.originalName) {
    const bom = originalText.startsWith("\uFEFF") ? "\uFEFF" : "";
    return bom + restoreLines(originalText.slice(bom.length), body);
  }
  const heading = originalText.match(headingPattern)!;
  let prefix = originalText.slice(0, heading.index);
  // 새 양식의 빈 문자열 칸만 변경함 · 따옴표와 콜론 등은 YAML 문자열로 보존함
  forms[draft.kind].keys.forEach((key, i) => {
    const line = key + ': ""';
    prefix = prefix.replace(line, () => key + ": " + JSON.stringify(draft.fields[i]));
  });
  const title = draft.fields[2] ? "# " + draft.fields[2] + "\n\n" : heading[0];
  return restoreLines(originalText, normalizeLines(prefix + title) + body);
}

function initWriter() {
  const dialog = select<HTMLDialogElement>("#note-viewer");
  let editor = select<HTMLTextAreaElement>("#note-editor");
  const preview = select("#note-body");
  let filename = input("#draft-filename");
  let fields = ["first", "second", "title"].map(key => input("#draft-" + key));
  const labels = select("#draft-fields").querySelectorAll("span");
  const error = select("#write-error");
  const modes = dialog.querySelectorAll<HTMLButtonElement>("[data-mode]");
  const wide = matchMedia("(min-width: 900px)");
  const md = markdownit({ html: false });
  md.disable(["link", "image", "autolink"]);
  const pending = new Map<FormKind, Draft>();
  let active: Draft | undefined;
  let loadId = 0;
  let previewTimer = 0;

  function warnLeaving(event: BeforeUnloadEvent) {
    event.preventDefault();
    event.returnValue = true;
  }
  function refreshStatus() {
    for (const kind of ["lesson", "study"] as const) {
      const id = forms[kind].id;
      select("#resume-" + id).hidden = !pending.has(kind);
      select("#new-" + id).classList.toggle("primary", !pending.has(kind));
    }
    if (pending.size) window.addEventListener("beforeunload", warnLeaving);
    else window.removeEventListener("beforeunload", warnLeaving);
    if (!active) return;
    const dirty = changed(active);
    const status = active.requested ? "다운로드 요청됨" :
      dirty ? "저장 안 됨" : active.originalName ? "내 파일" : "새 양식";
    const indicator = select("#draft-state");
    if (indicator.textContent !== status) indicator.textContent = status;
    select(".filename span").hidden = extension.test(active.name.trim());
    select("#discard-draft").hidden = !dirty;
    select("#download-result").hidden = !active.requested;
    // 작은 글은 매번 UTF-8로 변환하지 않고, 경계 부근에서만 실제 내려받을 크기를 잼
    const length = active.body.length + active.fields.reduce((sum, field) => sum + field.length, 0);
    select("#size-notice").hidden = length < inputLimit / 6 || new Blob([markdownSource(active)]).size <= inputLimit;
  }

  function renderPreview() {
    window.clearTimeout(previewTimer);
    if (!active || preview.hidden) return;
    const source = active.originalName ? active.body : normalizeLines(markdownSource(active));
    const complete = source.replace(/^\uFEFF/, "").replace(frontmatterPattern, "");
    // 긴 문서의 미리보기만 줄임. 편집값과 내려받기 원문에는 제한을 적용하지 않음
    const excerpt = complete.slice(0, previewLimit).replace(/[\ud800-\udbff]$/, "")
      .split("\n", 1500).join("\n");
    const body = excerpt.replace(/<!--[\s\S]*?(?:-->|$)/g, "");
    try {
      // 사용자 원문은 HTML로 직접 삽입하지 않음 · 이미지·링크·HTML 해석이 꺼진 결과만 사용함
      preview.innerHTML = md.render(body) || "<p>아직 작성한 내용이 없습니다</p>";
      if (excerpt.length < complete.length) {
        const notice = document.createElement("p");
        notice.textContent = "긴 문서의 앞부분만 표시합니다. 편집과 내려받기에는 원문 전체가 포함됩니다";
        preview.prepend(notice);
      }
      // 넓은 표를 볼 때 문단과 제목은 함께 밀리지 않도록 표만 스크롤함
      preview.querySelectorAll("table").forEach((table, index) => {
        const area = document.createElement("div");
        area.className = "table-scroll";
        area.tabIndex = 0;
        area.setAttribute("role", "region");
        area.setAttribute("aria-label", "표 " + (index + 1));
        table.before(area);
        area.append(table);
      });
    } catch {
      preview.textContent = "미리보기를 만들지 못했습니다. 원문은 편집하고 내려받을 수 있습니다";
    }
  }
  function showMode(mode: ViewMode) {
    editor.hidden = mode === "preview";
    preview.hidden = mode === "edit";
    for (const button of modes) button.setAttribute("aria-pressed", String(mode === button.dataset.mode));
    renderPreview();
  }
  const toolbar = select(".write-modes");
  let editScroll = 0;
  modes.forEach(button => button.onclick = () => {
    const mode = button.dataset.mode as ViewMode;
    if (button.getAttribute("aria-pressed") === "true") return;
    const wasPreview = editor.hidden;
    if (mode === "preview") editScroll = dialog.scrollTop;
    showMode(mode);
    (editor.hidden ? preview : editor).focus({ preventScroll: true });
    // 미리보기 첫 줄을 도구 막대 아래에 두고 편집으로 돌아가면 작성 위치를 복구함
    if (editor.hidden) {
      const offset = preview.getBoundingClientRect().top - toolbar.getBoundingClientRect().bottom;
      if (offset < 0) dialog.scrollTop += offset - 8;
    } else if (wasPreview) {
      dialog.scrollTop = editScroll;
    }
  });
  wide.onchange = () => {
    if (active && !wide.matches && !editor.hidden && !preview.hidden) showMode("edit");
  };

  dialog.oninput = () => {
    if (!active) return;
    active.body = editor.value;
    active.fields = fields.map(field => field.value);
    active.name = filename.value;
    active.requested = false;
    if (changed(active)) pending.set(active.kind, active);
    else pending.delete(active.kind);
    error.hidden = true;
    refreshStatus();
    window.clearTimeout(previewTimer);
    if (!preview.hidden) previewTimer = window.setTimeout(renderPreview, 180);
  };

  // 값만 비우면 실행 취소·다시 실행으로 다른 문서의 입력이 복원될 수 있어 편집 요소도 교체함
  function resetControl<T extends HTMLInputElement | HTMLTextAreaElement>(control: T): T {
    control.value = "";
    const clean = control.cloneNode(false) as T;
    control.replaceWith(clean);
    return clean;
  }
  function closeWriter(forget = false) {
    if (!active) return;
    const { kind, originalName } = active;
    if (forget) pending.delete(active.kind);
    active.cursor = [editor.selectionStart, editor.selectionEnd];
    active.scroll = editor.scrollTop;
    active = undefined;
    window.clearTimeout(previewTimer);
    dialog.close();
    editor = resetControl(editor);
    filename = resetControl(filename);
    fields = fields.map(resetControl);
    select("#opened-name").textContent = "";
    preview.replaceChildren();
    error.hidden = true;
    refreshStatus();
    const action = pending.has(kind) ? "resume" : originalName ? "open" : "new";
    select("#" + action + "-" + forms[kind].id).focus({ preventScroll: true });
  }
  select("#close-note").onclick = () => closeWriter();
  dialog.oncancel = event => { event.preventDefault(); closeWriter(); };
  select("#discard-draft").onclick = () => {
    if (confirm("이 탭에서 작성한 내용을 지울까요? 저장하지 않은 변경 사항은 되돌릴 수 없습니다")) closeWriter(true);
  };
  select("#finish-draft").onclick = () => { if (active?.requested) closeWriter(true); };

  function openWriter(draft: Draft) {
    const { kind, originalName } = draft;
    const resuming = pending.get(kind) === draft;
    if (pending.has(kind) && !resuming &&
        !confirm(forms[kind].name + "에 작성 중인 내용이 있습니다. 지우고 새로 열까요? 취소하면 기존 글을 이어 쓸 수 있습니다")) return;
    loadId++;
    if (!resuming) pending.delete(kind);
    active = draft;
    select("#" + kind + "-error").hidden = true;
    select("#note-name").textContent = forms[kind].name;
    select("#opened-name").hidden = !originalName;
    const untyped = originalName && !fileKind(draft.originalText);
    select("#opened-name").textContent = originalName + (untyped
      ? " · 문서 종류 표시가 없어 선택한 메뉴에서만 엽니다. 원문에 종류를 자동으로 추가하지 않습니다"
      : " · 편집에서 원문 위쪽의 문서 정보도 수정할 수 있습니다");
    select("#draft-fields").hidden = Boolean(originalName);
    fields.forEach((field, index) => {
      labels[index].textContent = forms[kind].fields[index];
      field.value = draft.fields[index];
    });
    select("#save-location").textContent = "저장 위치는 브라우저 설정을 따릅니다. " + forms[kind].location;
    filename.value = draft.name;
    editor.value = draft.body;
    editor.setAttribute("aria-label", originalName ? "Markdown 원문" : "Markdown 본문");
    editScroll = 0;
    showMode(wide.matches ? "both" : originalName && !resuming ? "preview" : "edit");
    refreshStatus();
    dialog.showModal();
    editor.setSelectionRange(...draft.cursor);
    editor.scrollTop = draft.scroll;
    preview.scrollTop = dialog.scrollTop = 0;
    const target = resuming ? editor : originalName ? preview : fields[0];
    target.focus({ preventScroll: true });
  }

  function failSave(message: string) {
    error.textContent = message;
    error.hidden = false;
    filename.focus({ preventScroll: true });
    dialog.scrollTop = dialog.scrollHeight;
  }
  function saveDraft() {
    if (!active) return;
    const stem = active.name.trim().replace(extension, "").trim();
    if (!stem || stem.endsWith(".") || stem.match(unsafeName) || /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(stem)) {
      return failSave("경로와 특수문자를 빼고 파일명을 입력하세요");
    }
    const name = stem + ".md";
    if (new Blob([name]).size > 255) return failSave("파일명을 더 짧게 입력하세요");
    if (name.normalize().toLowerCase() === active.originalName.normalize().toLowerCase()) {
      return failSave("원본을 보호하려면 다른 파일명을 입력하세요");
    }
    try {
      downloadMarkdown(markdownSource(active), name);
      error.hidden = true;
      active.requested = true;
      refreshStatus();
      dialog.scrollTop = dialog.scrollHeight;
    } catch {
      failSave("내려받기를 시작하지 못했습니다. 작성 내용은 이 탭에 남아 있습니다. 다시 시도하세요");
    }
  }
  select("#save-draft").onclick = saveDraft;
  dialog.onkeydown = event => {
    if (!(event.ctrlKey || event.metaKey) || event.isComposing) return;
    const key = event.key.toLowerCase();
    if (key === "k" || key === "s") event.preventDefault();
    if (key === "s" && !event.repeat) saveDraft();
  };

  // 파일 선택 취소·읽기 실패·다른 화면 전환 때 이전 초안을 그대로 둠
  for (const kind of ["lesson", "study"] as const) {
    const id = forms[kind].id;
    const fileInput = input("#" + kind + "-file");
    const readError = select("#" + kind + "-error");
    const showReadError = (message: string) => {
      readError.textContent = message;
      readError.hidden = false;
    };
    select("#new-" + id).onclick = () => openWriter(makeDraft(kind, documents.find(doc => doc.id === kind)!.raw));
    select("#resume-" + id).onclick = () => openWriter(pending.get(kind)!);
    select("#open-" + id).onclick = () => fileInput.click();
    fileInput.onchange = async () => {
      const ticket = ++loadId;
      const file = fileInput.files?.[0];
      fileInput.value = "";
      readError.hidden = true;
      if (!file) return;
      if (!extension.test(file.name)) return showReadError("Markdown 파일(.md 또는 .markdown)을 선택하세요");
      if (file.size > inputLimit) return showReadError("2 MiB 이하의 Markdown 파일을 선택하세요");
      let text: string;
      try {
        const bytes = await file.arrayBuffer();
        text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
        if (text.includes("\0")) throw Error();
      } catch {
        if (ticket === loadId) showReadError("파일을 읽지 못했습니다. UTF-8 Markdown 파일을 다시 선택하세요");
        return;
      }
      if (ticket !== loadId || document.querySelector("dialog[open]")) return;
      const expected = fileKind(text);
      if (expected === "ambiguous") {
        return showReadError("문서 종류가 여러 번 표시되어 열지 않았습니다. 원본의 type 항목을 하나로 정리한 뒤 다시 선택하세요");
      }
      if (expected && expected !== kind) {
        const link = document.createElement("a");
        link.href = "#" + expected;
        link.textContent = expected === "study" ? "수강 노트로 이동" : "내 강의 교안으로 이동";
        showReadError((expected === "study" ? "수강 노트" : "교안") + " 양식입니다. 해당 메뉴에서 파일을 다시 선택하세요. ");
        readError.append(link);
        return;
      }
      openWriter(makeDraft(kind, text, file.name));
    };
  }
  return {
    dialog,
    navigate(group: string) {
      loadId++;
      closeWriter();
      select("#lesson-files").hidden = group !== "teach";
      select("#study-files").hidden = group !== "study";
      select("#lesson-error").hidden = select("#study-error").hidden = true;
    }
  };
}
