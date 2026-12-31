# 파일명: handbook.py | 경로: tests/handbook.py
# 목적: 합성 입력으로 단일 HTML과 로컬 서버의 작성·복구·비공개 경계 및 공개 문서 동작을 검증함
# 작성자: AI전략팀 | 작성일: 2026-12-27 | 수정일: 2026-12-29
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from uuid import uuid4

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
HTML = ROOT / "dist/handbook-preview/index.html"
SERVER = "http://127.0.0.1:4176/"
BASE = HTML.as_uri()
if "--server" in sys.argv:
    sys.argv.remove("--server")
    BASE = SERVER


def uploaded(name, data):
    return {"name": name, "mimeType": "text/markdown", "buffer": data}


class PreviewScope(unittest.TestCase):
    def test_only_public_markdown_and_empty_study_templates(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            for name in ("docs", "study", "templates"):
                (root / name).mkdir()
            private = root / "study/note.md"
            private.write_text("UT-DONT-EXPORT")
            (root / "docs/link.md").symlink_to(private)
            (root / "docs/alias.md").hardlink_to(private)
            (root / "docs/notes").symlink_to(root / "study", target_is_directory=True)
            (root / "docs/public.md").write_text("---\ntype: lesson\n---\n# UT-PUBLIC")
            (root / "templates/study.md").write_text("---\ntype: study-note\n---\n# Empty")
            blocked = [
                "study/note.md", "docs/link.md", "docs/alias.md", "docs/notes/note.md",
                "docs/../study/note.md",
            ]
            for index, metadata in enumerate([
                "type: study-note", "'type': 'study-course'", "visibility: local",
                "publish: false", "web_view: false", "security_level: L3_restricted",
                "schema_version: project-memory-v1", 'type: lesson\n"type": study-note',
            ]):
                path = f"docs/synthetic-{index}.md"
                (root / path).write_bytes(("\ufeff---\r\n" + metadata + "\r\n...\r\nUT-DONT-EXPORT").encode())
                blocked.append(path)
            script = """
              import {publicPage} from './scripts/public-page.mjs';
              import assert from 'node:assert/strict';
              const [root, ...blocked] = process.argv.slice(1);
              for (const path of blocked) assert.throws(() => publicPage(path, root), /공개용 Markdown/);
              assert.ok(publicPage("docs/public.md", root).endsWith("# UT-PUBLIC"));
              assert.ok(publicPage("templates/study.md", root).endsWith("# Empty"));
            """
            subprocess.run(
                ["node", "--input-type=module", "-e", script, folder, *blocked],
                cwd=ROOT, check=True, timeout=15,
            )


class Handbook(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.playwright = sync_playwright().start()
        cls.browser = cls.playwright.chromium.launch()
        expect.set_options(timeout=3500)

    @classmethod
    def tearDownClass(cls):
        cls.browser.close()
        cls.playwright.stop()

    def setUp(self):
        self.page = p = self.browser.new_page(
            viewport={"width": 1366, "height": 900}, locale="ko-KR", reduced_motion="reduce"
        )
        p.set_default_timeout(3500)
        self.errors = []
        self.downloads = []
        p.on("pageerror", lambda _: self.errors.append("스크립트 오류"))
        p.on("download", lambda item: self.downloads.append(item))

        def only_handbook(route):
            request = route.request
            if request.url.split("#")[0] == BASE and request.method == "GET" and request.is_navigation_request():
                route.continue_()
            else:
                self.errors.append("허용되지 않은 요청")
                route.abort()

        p.route("**/*", only_handbook)
        if BASE != SERVER:
            p.context.set_offline(True)
        response = p.goto(BASE)
        if BASE == SERVER:
            self.assertTrue(response.ok and response.body() == HTML.read_bytes(), "4176 빌드 불일치")
        expect(p.locator("#path")).to_have_text("templates/lesson.md")

    def tearDown(self):
        self.page.close()
        self.assertEqual(self.errors, [])

    def download(self, keyboard=False):
        p = self.page
        with p.expect_download() as result:
            if keyboard:
                p.keyboard.press("Control+s")
            else:
                p.click("#save-draft")
        file = result.value
        return file.suggested_filename, file.path().read_bytes()

    def warns_on_leave(self):
        return self.page.evaluate("!dispatchEvent(new Event('beforeunload', {cancelable: true}))")

    def test_blank_forms_are_original_templates(self):
        p = self.page
        for kind, button in [("lesson", "lesson"), ("study", "note")]:
            p.click(f'#nav a[href="#{kind}"]')
            p.click("#new-" + button)
            expect(p.locator("#draft-first")).to_be_focused()
            self.assertFalse(self.warns_on_leave())
            name, data = self.download()
            self.assertTrue(name.endswith(".md"))
            self.assertEqual(data, (ROOT / "templates" / f"{kind}.md").read_bytes())
            p.click("#finish-draft")

    def test_separate_drafts_resume_and_roundtrip(self):
        p = self.page
        teach, study = str(uuid4()), str(uuid4())
        p.click("#new-lesson")
        expect(p.locator("#save-location")).to_contain_text("docs/<분야>/")
        p.fill("#draft-first", teach)
        p.fill("#draft-second", 'UT: "A" #1')
        p.fill("#draft-title", "TEST-$&")
        p.fill("#note-editor", "**" + teach + "**")
        p.fill("#draft-filename", "테스트-교안")
        expect(p.locator("#note-body strong")).to_have_text(teach)
        self.assertTrue(self.warns_on_leave())
        p.keyboard.press("Escape")
        expect(p.locator("#resume-lesson")).to_be_focused()
        self.assertNotIn(teach, p.content())
        p.click('nav a[href="#study"]')
        p.click("#new-note")
        expect(p.locator("#save-location")).to_contain_text("study/<강좌>/")
        expect(p.locator("#draft-first")).to_be_empty()
        p.fill("#draft-first", study)
        p.fill("#draft-second", "03")
        p.fill("#draft-title", "TEST-B")
        p.fill("#note-editor", "## " + study)
        p.fill("#draft-filename", "03-TEST.md")
        expect(p.locator(".filename span")).to_be_hidden()
        p.evaluate("location.hash = 'lesson'")
        expect(p.locator("#note-viewer")).to_be_hidden()
        self.assertEqual(self.downloads, [])
        p.click("#resume-lesson")
        expect(p.locator("#draft-first")).to_have_value(teach)
        name, lesson = self.download(keyboard=True)
        self.assertEqual(name, "테스트-교안.md")
        self.assertIn(f'audience: "{teach}"', lesson.decode())
        self.assertIn('objective: "UT: \\"A\\" #1"', lesson.decode())
        self.assertIn("title: \"TEST-$&\"", lesson.decode())
        self.assertNotIn(study, lesson.decode())
        p.click("#finish-draft")
        self.assertTrue(self.warns_on_leave())
        p.click('nav a[href="#study"]')
        p.click("#resume-note")
        name, note = self.download()
        self.assertEqual(name, "03-TEST.md")
        self.assertIn(f'course: "{study}"', note.decode())
        self.assertIn('session: "03"', note.decode())
        self.assertIn("## " + study, note.decode())
        self.assertNotIn(teach, note.decode())
        p.click("#finish-draft")
        self.assertFalse(self.warns_on_leave())
        p.set_input_files("#study-file", uploaded(name, note))
        expect(p.locator("#note-body h2")).to_have_text(study)
        expect(p.locator("#note-editor")).to_have_value(note.decode())
        p.click("#close-note")

    def test_private_preview_and_cleanup(self):
        p = self.page
        key = str(uuid4())
        name = key + ".markdown"
        data = (f"# {key}\n\n**TEST**\n\n![test](https://example.invalid/1)\n\n"
                "[x](https://example.invalid/2) <https://example.invalid/3>\n\n"
                '<img src="https://example.invalid/4"><script>throw Error()</script>')
        p.click('nav a[href="#study"]')
        with p.expect_file_chooser() as chooser:
            p.click("#open-note")
        chooser.value.set_files(uploaded(name, data.encode()))
        expect(p.locator("#note-body h1")).to_have_text(key)
        expect(p.locator("#note-body strong")).to_have_text("TEST")
        expect(p.locator("#note-body :is(a,img,script,iframe,object,svg)")).to_have_count(0)
        p.keyboard.press("Control+k")
        expect(p.locator("#finder")).to_be_hidden()
        p.click("#close-note")
        expect(p.locator("#note-body")).to_be_empty()
        expect(p.locator("#note-editor")).to_have_value("")
        expect(p.locator("#resume-note")).to_be_hidden()
        self.assertNotIn(key, p.content() + p.url + p.title())
        p.keyboard.press("Control+k")
        p.fill("#query", key)
        expect(p.locator("#results a")).to_have_count(0)
        p.keyboard.press("Escape")
        p.click("#shelf")
        expect(p.locator("#results a")).to_have_count(0)
        p.keyboard.press("Escape")
        p.click('nav a[href="#lesson"]')
        p.click("#new-lesson")
        self.assertNotIn(key, self.download()[1].decode())
        p.click("#close-note")
        self.assertEqual(p.evaluate("[localStorage.length, sessionStorage.length]"), [0, 0])
        p.reload()
        self.assertNotIn(key, p.content() + p.url)

    def test_undo_and_redo_do_not_cross_drafts(self):
        p = self.page
        for source, target in [("lesson", "note"), ("note", "lesson")]:
            src = "lesson" if source == "lesson" else "study"
            dst = "lesson" if target == "lesson" else "study"
            p.click(f'nav a[href="#{src}"]')
            p.click("#new-" + source)
            key = str(uuid4())
            for field in ["#draft-first", "#note-editor", "#draft-filename"]:
                p.fill(field, key)
            p.keyboard.press("Escape")
            p.click(f'nav a[href="#{dst}"]')
            p.click("#new-" + target)
            initial = p.input_value("#note-editor")
            for keypress in ["Control+z"] * 4 + ["Control+Shift+z"] * 4:
                p.keyboard.press(keypress)
                self.assertEqual(p.input_value("#note-editor"), initial)
                self.assertEqual(p.input_value("#draft-first"), "")
                self.assertNotIn(key, p.input_value("#draft-filename"))
            expect(p.locator("#draft-state")).to_have_text("새 양식")
            p.keyboard.press("Escape")
            p.click(f'nav a[href="#{src}"]')
            p.click("#resume-" + source)
            expect(p.locator("#note-editor")).to_have_value(key)
            expect(p.locator("#draft-first")).to_have_value(key)
            p.once("dialog", lambda d: d.accept())
            p.click("#discard-draft")

    def test_metadata_encoding_and_filename(self):
        p = self.page
        source = '\ufeff---\r\ntype: lesson\r\nextra:\r\n  keys: [x, y]\r\n---\r\n<!--UT-->\r\n# TEST\r\n'
        p.set_input_files("#lesson-file", uploaded("TEST.md", source.encode()))
        expect(p.locator("#note-body h1")).to_have_text("TEST")
        self.assertEqual(self.download(), ("TEST-사본.md", source.encode()))
        p.fill("#note-editor", p.input_value("#note-editor") + "**UT**\n")
        for invalid in ["", "../test", "CON", "test.md", "가" * 100]:
            p.fill("#draft-filename", invalid)
            p.click("#save-draft")
            expect(p.locator("#write-error")).to_be_visible()
        self.assertEqual(len(self.downloads), 1)
        p.fill("#draft-filename", "UT-2")
        self.assertEqual(self.download(), ("UT-2.md", (source + "**UT**\r\n").encode()))

    def test_wrong_menu_cannot_replace_existing_draft(self):
        p = self.page
        p.click("#new-lesson")
        p.fill("#note-editor", "UT-A")
        p.keyboard.press("Escape")
        note = '\ufeff---\r\ntype: "study-note" # UT\r\n---\r\n<!--UT-->\r\n\r\n# UT-B'
        p.set_input_files("#lesson-file", uploaded("UT-B.md", note.encode()))
        expect(p.locator('#lesson-error a[href="#study"]')).to_be_visible()
        self.assertNotIn("UT-B", p.content())
        expect(p.locator("#resume-lesson")).to_be_visible()
        p.click("#lesson-error a")
        expect(p.locator("#study-files")).to_be_in_viewport()
        p.set_input_files("#study-file", uploaded("UT-C.md", b"---\ntype: lesson\n---\n# UT-C"))
        expect(p.locator('#study-error a[href="#lesson"]')).to_be_visible()
        p.set_input_files("#study-file", uploaded("UT-B.md", note.encode()))
        expect(p.locator("#note-body h1")).to_have_text("UT-B")
        p.click("#close-note")
        p.click('nav a[href="#lesson"]')
        p.click("#resume-lesson")
        expect(p.locator("#note-editor")).to_have_value("UT-A")
        p.once("dialog", lambda d: d.accept())
        p.click("#discard-draft")
        untyped = b"---\nother:\n  type: study-note\n---\n\n# UT\ntype: study-note"
        p.set_input_files("#lesson-file", uploaded("UT.md", untyped))
        expect(p.locator("#note-body h1")).to_have_text("UT")

    def test_mixed_line_endings_preserve_untouched_sections(self):
        p = self.page
        sources = [
            b"\xef\xbb\xbf---\r\ntype: lesson\nextra: [x, y]\r\n---\r\n<!--UT-->\n\n# UT\n\nUT-A\n",
            b"---\ntype: lesson\n---\n# UT\n\nUT-A\r\n",
            b"UT-A\rUT-B\r",
        ]
        for source in sources:
            p.set_input_files("#lesson-file", uploaded("UT.md", source))
            expect(p.locator("#note-editor")).to_be_visible()
            p.fill("#note-editor", p.input_value("#note-editor").replace("UT-A", "UT-C"))
            self.assertEqual(self.download()[1], source.replace(b"UT-A", b"UT-C"))
            p.click("#finish-draft")

    def test_quoted_types_conflicts_and_untyped_files_preserve_the_other_draft(self):
        p = self.page
        p.click("#new-lesson")
        p.fill("#note-editor", "UT-KEEP-LESSON")
        p.keyboard.press("Escape")
        private = b'\xef\xbb\xbf---\r\n"type": "study-note" # example\r\n...\r\n# UT-STUDY'
        p.set_input_files("#lesson-file", uploaded("quoted.md", private))
        expect(p.locator("#lesson-error a")).to_have_attribute("href", "#study")
        conflict = b"---\ntype: lesson\n'type': study-course\n---\n# UT-MIXED"
        p.set_input_files("#lesson-file", uploaded("conflict.md", conflict))
        expect(p.locator("#lesson-error")).to_contain_text("type")
        expect(p.locator("#note-viewer")).to_be_hidden()
        p.click("#resume-lesson")
        expect(p.locator("#note-editor")).to_have_value("UT-KEEP-LESSON")
        p.keyboard.press("Escape")
        p.click('nav a[href="#study"]')
        p.set_input_files("#study-file", uploaded("quoted.md", private))
        expect(p.locator("#note-body h1")).to_have_text("UT-STUDY")
        self.assertEqual(self.download()[1], private)
        p.click("#finish-draft")
        plain = b"# UT-NO-MARKER\n"
        p.set_input_files("#study-file", uploaded("plain.md", plain))
        expect(p.locator("#opened-name")).to_contain_text("선택한 메뉴")
        self.assertEqual(self.download()[1], plain)

    def test_long_preview_keeps_original_and_late_edits_after_download(self):
        p = self.page
        text = "# UT-LONG\n" + ("short line\n" * 1900) + "UT-FINAL-LINE"
        p.set_input_files("#lesson-file", uploaded("many.md", text.encode()))
        expect(p.locator("#note-body")).to_contain_text("앞부분만")
        expect(p.locator("#note-body")).not_to_contain_text("UT-FINAL-LINE")
        self.assertEqual(self.download()[1], text.encode())
        p.locator("#note-editor").focus()
        p.keyboard.press("Control+End")
        p.keyboard.insert_text("\nUT-EDIT")
        expect(p.locator("#finish-draft")).to_be_hidden()
        p.evaluate("document.querySelector('#finish-draft').click()")
        expect(p.locator("#note-viewer")).to_be_visible()
        p.keyboard.press("Escape")
        p.click("#resume-lesson")
        self.assertEqual(self.download()[1], (text + "\nUT-EDIT").encode())

    def test_search_result_count_arrow_keys_and_keyboard_return(self):
        p = self.page
        p.click("#search")
        expect(p.locator("#result-count")).to_contain_text("15건")
        p.keyboard.press("ArrowDown")
        expect(p.locator("#results a").first).to_be_focused()
        p.keyboard.press("End")
        expect(p.locator("#results a").last).to_be_focused()
        p.keyboard.press("ArrowDown")
        expect(p.locator("#query")).to_be_focused()
        p.fill("#query", "UT-NO-MATCH")
        expect(p.locator("#result-count")).to_contain_text("0건")
        p.keyboard.press("ArrowUp")
        expect(p.locator("#query")).to_be_focused()
        p.keyboard.press("Escape")
        expect(p.locator("#search")).to_be_focused()

    def test_unreadable_bookmarks_preserved_and_recovery_merges_pending(self):
        p = self.page
        p.evaluate("""() => {
            localStorage.setItem("tech-handbook.saved", "track");
            window.originalRead = Storage.prototype.getItem;
            Storage.prototype.getItem = () => { throw Error("blocked"); };
        }""")
        p.click("#bookmark")
        expect(p.locator("#storage-notice")).to_contain_text("이 탭")
        expect(p.locator("#bookmark")).to_have_attribute("aria-pressed", "true")
        p.evaluate("() => { Storage.prototype.getItem = window.originalRead; }")
        self.assertEqual(p.evaluate("localStorage.getItem('tech-handbook.saved')"), "track")
        p.click('nav a[href="#study"]')
        p.click("#bookmark")
        expect(p.locator("#storage-notice")).to_be_hidden()
        stored = p.evaluate("localStorage.getItem('tech-handbook.saved').split(',')")
        self.assertEqual(set(stored), {"track", "lesson", "study"})
        p.click("#shelf")
        expect(p.locator("#results a")).to_have_count(3)

    def test_errors_leave_previous_work_intact(self):
        p = self.page
        p.click("#new-lesson")
        p.fill("#note-editor", "UT-SAFE")
        p.click("#close-note")
        for invalid in [uploaded("file.txt", b""), uploaded("binary.md", b"\xff"),
                        uploaded("nul.md", b"\0"), uploaded("big.md", b"x" * (2 * 1024 * 1024 + 1))]:
            p.set_input_files("#lesson-file", invalid)
            expect(p.locator("#lesson-error")).to_be_visible()
            expect(p.locator("#resume-lesson")).to_be_visible()
        p.once("dialog", lambda d: d.dismiss())
        p.click("#new-lesson")
        p.click("#resume-lesson")
        expect(p.locator("#note-editor")).to_have_value("UT-SAFE")
        p.evaluate("() => { window.makeURL = URL.createObjectURL; URL.createObjectURL = () => { throw Error() } }")
        p.click("#save-draft")
        expect(p.locator("#write-error")).to_be_visible()
        expect(p.locator("#note-editor")).to_have_value("UT-SAFE")
        self.assertEqual(self.downloads, [])
        p.evaluate("() => { URL.createObjectURL = window.makeURL }")
        self.assertIn(b"UT-SAFE", self.download()[1])
        p.keyboard.press("Escape")
        self.assertTrue(self.warns_on_leave())
        p.click("#resume-lesson")
        p.once("dialog", lambda d: d.accept())
        p.click("#discard-draft")
        self.assertFalse(self.warns_on_leave())
        p.set_input_files("#lesson-file", uploaded("empty.md", b""))
        expect(p.locator("#note-body")).to_contain_text("아직 작성한 내용이 없습니다")
        p.fill("#note-editor", "**UT**")
        expect(p.locator("#note-body strong")).to_have_text("UT")

    def test_small_keyboard_and_layout(self):
        p = self.page
        p.set_viewport_size({"width": 360, "height": 780})
        p.focus("#menu")
        p.keyboard.press("Enter")
        expect(p.locator("#nav a").first).to_be_focused()
        p.keyboard.press("Tab")
        expect(p.locator('#nav a[href="#study"]')).to_be_focused()
        p.keyboard.press("Escape")
        expect(p.locator("#menu")).to_be_focused()
        for key in ["Enter", "Tab", "Enter"]:
            p.keyboard.press(key)
        expect(p.locator(".banner h1")).to_be_focused()
        p.keyboard.press("Tab")
        expect(p.locator("#new-note")).to_be_focused()
        p.keyboard.press("Enter")
        p.fill("#note-editor", "**UT**")
        p.click('[data-mode="preview"]')
        expect(p.locator("#note-body")).to_be_focused()
        expect(p.locator("#note-body strong")).to_have_text("UT")
        p.click('[data-mode="edit"]')
        expect(p.locator("#note-editor")).to_be_focused()
        expect(p.locator("#note-editor")).to_have_value("**UT**")
        p.fill("#draft-filename", "../UT")
        p.click("#save-draft")
        expect(p.locator("#write-error")).to_be_in_viewport(ratio=0.99)
        p.fill("#draft-filename", "UT")
        self.download()
        expect(p.locator("#finish-draft")).to_be_in_viewport(ratio=0.99)
        for width in [320, 360, 390, 768, 850, 851, 960, 961, 1024, 1200, 1680]:
            p.set_viewport_size({"width": width, "height": 800})
            self.assertTrue(p.evaluate("document.documentElement.scrollWidth <= innerWidth"), width)
            self.assertTrue(p.locator("#note-viewer").evaluate("d => d.scrollWidth <= d.clientWidth"), width)
        p.keyboard.press("Escape")
        expect(p.locator("#resume-note")).to_be_focused()
        p.set_viewport_size({"width": 360, "height": 780})
        p.once("dialog", lambda d: d.accept())
        data = b"---\ntype: study-note\n---\n<!--\n" + b"UT\n" * 30 + b"-->\n\n# UT-B"
        p.set_input_files("#study-file", uploaded("UT-B.md", data))
        expect(p.locator("#note-body h1")).to_have_text("UT-B")
        p.click('[data-mode="edit"]')
        expect(p.locator("#note-editor")).to_be_focused()
        self.assertTrue(p.locator("#note-editor").evaluate(
            "e => e.value.slice(e.selectionStart).startsWith('# UT-B') && e.scrollTop > 0"
        ))

    def test_reload_cancel_and_late_file_read(self):
        p = self.page
        p.click("#new-lesson")
        p.fill("#note-editor", "UT-A")
        p.once("dialog", lambda d: d.dismiss())
        with p.expect_event("dialog") as warning:
            p.evaluate("setTimeout(() => location.reload(), 0)")
        self.assertEqual(warning.value.type, "beforeunload")
        expect(p.locator("#note-editor")).to_have_value("UT-A")
        p.keyboard.press("Escape")
        p.click('nav a[href="#study"]')
        p.evaluate("""() => {
            const read = File.prototype.arrayBuffer;
            File.prototype.arrayBuffer = function () {
                return new Promise(resolve => {
                    window.finishRead = async () => resolve(await read.call(this));
                });
            };
        }""")
        p.set_input_files("#study-file", uploaded("UT-B.md", b"# UT-B"))
        self.assertTrue(p.evaluate("typeof window.finishRead === 'function'"))
        p.click('nav a[href="#lesson"]')
        p.click("#resume-lesson")
        p.evaluate("finishRead()")
        expect(p.locator("#note-editor")).to_have_value("UT-A")
        expect(p.locator("#opened-name")).to_be_hidden()
        self.assertNotIn("UT-B", p.content())

    def test_short_screen_menu_search_and_wide_table(self):
        p = self.page
        p.set_viewport_size({"width": 568, "height": 320})
        p.focus("#menu")
        p.keyboard.press("Enter")
        for _ in range(p.locator("#nav a").count() - 1):
            p.keyboard.press("Tab")
        expect(p.locator("#nav a").last).to_be_focused()
        expect(p.locator("#nav a").last).to_be_in_viewport(ratio=0.99)
        p.keyboard.press("Control+k")
        p.fill("#query", "UT-EMPTY-RESULT")
        expect(p.locator("#results a")).to_have_count(0)
        p.keyboard.press("Escape")
        expect(p.locator("#menu")).to_be_focused()
        p.set_viewport_size({"width": 320, "height": 640})
        p.click("#new-lesson")
        p.fill("#note-editor", "| A | B | C | D | E |\n|---|---|---|---|---|\n| 1 | 2 | 3 | 4 | 5 |")
        p.click('[data-mode="preview"]')
        expect(p.locator("#note-body .table-scroll")).to_be_visible()
        self.assertTrue(p.locator("#note-body").evaluate("el => el.scrollWidth <= el.clientWidth"))
        p.keyboard.press("Tab")
        expect(p.locator("#note-body .table-scroll")).to_be_focused()
        p.keyboard.press("ArrowRight")
        self.assertGreater(p.locator("#note-body .table-scroll").evaluate("""
            area => new Promise(resolve => {
                const done = () => resolve(area.scrollLeft);
                if (area.scrollLeft > 0) return done();
                area.addEventListener('scroll', done, {once: true});
                setTimeout(done, 2500);
            })
        """), 0)

    def test_catalog_history_keyboard(self):
        p = self.page
        for width in (375, 768, 1440):
            with self.subTest(width=width):
                p.set_viewport_size({"width": width, "height": 820})
                p.goto(BASE)
                field = p.locator("#filter")
                field.fill("공공데이터")
                p.keyboard.press("Tab")
                row = p.locator('#list a[href="#draft"]')
                expect(row).to_be_focused()
                p.keyboard.press("Enter")
                expect(p.locator("#reading")).to_be_focused()
                p.go_back()
                expect(field).to_have_value("공공데이터")
                expect(p.locator("#list a")).to_have_count(1)
                expect(row).to_be_focused()
                self.assertTrue(row.evaluate("""el => {
                    const r = el.getBoundingClientRect();
                    return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
                }"""))
                p.keyboard.press("Shift+Tab")
                expect(field).to_be_focused()
                p.go_forward()
                expect(p.locator("#reading")).to_be_focused()
                expect(field).to_have_value("")
                p.reload()
                expect(p.locator("#reading")).to_be_focused()
                p.go_back()
                expect(row).to_be_focused()
                p.reload()
                expect(field).to_have_value("공공데이터")
                expect(row).to_be_focused()
                p.go_forward()
                expect(p.locator("#reading")).to_be_focused()
                # 이미 열린 문서도 목록에서 다시 선택하면 같은 주소로 복귀해야 한다.
                field.fill("공공데이터")
                field.press("Tab")
                p.keyboard.press("Enter")
                p.go_back()
                expect(row).to_be_focused()
                self.assertTrue(p.url.endswith("#draft"))
                field.press("Escape")
                p.reload()
                expect(field).to_have_value("")

    def test_reader_keyboard_return(self):
        p = self.page
        p.set_viewport_size({"width": 1440, "height": 820})
        p.locator('#list a[href="#draft"]').press("Enter")
        expect(p.locator("#reading")).to_be_focused()
        expect(p.locator("#reading")).to_have_css("outline-style", "solid")
        p.locator("#toc a").first.press("Enter")
        expect(p.locator("#reading article h2").first).to_be_focused()
        expect(p.locator('#toc a[aria-current="location"]')).to_have_count(1)
        p.locator("#next").press("Enter")
        p.go_back()
        expect(p.locator("#next")).to_be_focused()
        expect(p.locator("#next")).to_be_in_viewport()
        p.locator("#top").press("Enter")
        expect(p.locator(".banner h1")).to_be_focused()

    def test_catalog_and_platforms(self):
        p = self.page
        expect(p.locator("#list a")).to_have_count(3)
        expect(p.locator("#filter")).to_have_attribute("aria-controls", "list")
        p.fill("#filter", "UT-NO-MATCH")
        expect(p.locator('#catalog [role="status"]')).to_have_text("목록 검색 결과 0건")
        p.keyboard.press("Escape")
        expect(p.locator('#catalog [role="status"]')).to_have_text("목록 검색 결과 3건")
        p.click("#search")
        expect(p.locator("#results a")).to_have_count(15)
        for group, count in [("study", 2), ("teach", 3)]:
            p.click(f'[data-group="{group}"]')
            expect(p.locator("#results a")).to_have_count(count)
        p.keyboard.press("Escape")
        p.click("nav a[href='#platforms']")
        expect(p.locator("#find-platform")).to_have_attribute("aria-controls", "platform-results")
        for group, count in [("VOD", 2), ("MOOC", 3), ("OCW", 2), ("전체", 7)]:
            p.locator("#formats button").filter(has_text=group).click()
            expect(p.locator("tbody tr:visible")).to_have_count(count)
            expect(p.locator('article [role="status"]')).to_have_text(f"플랫폼 검색 결과 {count}건")
        p.fill("#find-platform", "NO_MATCH_UT")
        expect(p.locator("#empty")).to_be_visible()
        p.fill("#find-platform", "kocw")
        p.locator('tr:visible a[href="#ocw"]').first.click()
        expect(p.locator("#path")).to_have_text("templates/ocw.md")
        p.click("#bookmark")
        p.reload()
        expect(p.locator("#bookmark")).to_have_attribute("aria-pressed", "true")
        p.click("#raw")
        expected = ROOT / "templates/ocw.md"
        self.assertEqual(p.locator("#reading pre").text_content(), expected.read_text())
        with p.expect_download() as result:
            p.click("#download")
        self.assertEqual(result.value.path().read_bytes(), expected.read_bytes())


if __name__ == "__main__":
    unittest.main(verbosity=2)
