import Markdown from "react-markdown";

// A journal entry as it is read: the markdown its writer typed, formatted. Used wherever a journal
// is shown (workbench, review, public page, the form's preview), so the rules are in one place:
// raw HTML is never interpreted, images are never loaded, and links leave without the page's address.
// See openspec/changes/lite-journal-and-guided-tour/design.md decision 6.

const ALLOWED = ["p", "br", "strong", "em", "del", "ul", "ol", "li", "h1", "h2", "h3", "h4", "h5", "h6", "blockquote", "code", "pre", "a", "hr"];

export function Journal({ text, className }: { text: string; className?: string }) {
  return (
    <div className={className ? `journal ${className}` : "journal"} data-testid="journal">
      <Markdown
        allowedElements={ALLOWED}
        // Anything not allowed (an image, say) is dropped; what was inside it stays as text.
        unwrapDisallowed
        components={{
          // A journal sits under the page's own headings, so its headings never outrank them.
          h1: "h4",
          h2: "h4",
          h3: "h5",
          h4: "h5",
          h5: "h6",
          a: ({ href, children }) => (
            <a href={href} target="_blank" rel="noopener noreferrer nofollow" className="text-link">
              {children}
            </a>
          ),
        }}
      >
        {text}
      </Markdown>
    </div>
  );
}
