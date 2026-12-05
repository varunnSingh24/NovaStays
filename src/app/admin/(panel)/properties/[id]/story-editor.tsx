"use client";

import { EditorContent, useEditor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { cx } from "@/ui/primitives";

type Doc = { type: "doc"; [k: string]: unknown };

/**
 * Deliberately small editor: paragraphs, one sub-heading level, bold, italic,
 * lists. The site's typography does the rest.
 */
export function StoryEditor({ value, onChange, label }: { value: Doc | null; onChange: (doc: Doc | null) => void; label: string }) {
  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      StarterKit.configure({
        heading: { levels: [3] },
        code: false,
        codeBlock: false,
        blockquote: false,
        horizontalRule: false,
        strike: false,
        link: false,
        underline: false,
      }),
    ],
    content: value ?? "",
    editorProps: {
      attributes: {
        class: "min-h-48 py-4 outline-none [&_h3]:display [&_h3]:mt-6 [&_h3]:text-2xl [&_p]:my-3 [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5",
        "aria-label": label,
        role: "textbox",
        "aria-multiline": "true",
      },
    },
    onUpdate: ({ editor }) => onChange(editor.isEmpty ? null : (editor.getJSON() as Doc)),
  });

  const btn = (active: boolean) => cx("label px-2 py-1", active ? "text-accent" : "text-muted hover:text-text");

  return (
    <div className="flex flex-col gap-2">
      <span className="label text-muted">{label}</span>
      <div className="border-b border-text/25 focus-within:border-accent">
        <div role="toolbar" aria-label="Formatting" className="flex gap-1 border-b border-base-line pb-2">
          <button type="button" className={btn(!!editor?.isActive("bold"))} onClick={() => editor?.chain().focus().toggleBold().run()}>
            Bold
          </button>
          <button type="button" className={btn(!!editor?.isActive("italic"))} onClick={() => editor?.chain().focus().toggleItalic().run()}>
            Italic
          </button>
          <button type="button" className={btn(!!editor?.isActive("heading"))} onClick={() => editor?.chain().focus().toggleHeading({ level: 3 }).run()}>
            Heading
          </button>
          <button type="button" className={btn(!!editor?.isActive("bulletList"))} onClick={() => editor?.chain().focus().toggleBulletList().run()}>
            List
          </button>
        </div>
        <EditorContent editor={editor} className="text-body-lg text-text" />
      </div>
    </div>
  );
}
