import React from 'react';

function renderInline(text: string): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  const regex = /(\*\*[^*]+\*\*|`[^`]+`)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let key = 0;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    if (token.startsWith('**') && token.endsWith('**')) {
      nodes.push(
        <strong key={key++} className="font-semibold text-[#F1F7F3]">
          {token.slice(2, -2)}
        </strong>
      );
    } else if (token.startsWith('`') && token.endsWith('`')) {
      nodes.push(
        <code
          key={key++}
          className="rounded bg-[#223029] px-1.5 py-0.5 font-mono text-[12px] text-[#7EEBA9]"
        >
          {token.slice(1, -1)}
        </code>
      );
    }
    lastIndex = regex.lastIndex;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }
  return nodes;
}

export const MarkdownText: React.FC<{ content: string; className?: string }> = ({
  content,
  className = '',
}) => {
  const segments = content.split(/(```[\s\S]*?```)/g);

  return (
    <div className={`space-y-2.5 text-[14px] leading-relaxed text-[#D8E5DD] ${className}`}>
      {segments.map((seg, segIdx) => {
        if (seg.startsWith('```') && seg.endsWith('```')) {
          const inner = seg.slice(3, -3).replace(/^[a-zA-Z0-9_-]*\n/, '');
          return (
            <pre
              key={segIdx}
              className="overflow-x-auto rounded-xl border border-[#25312B] bg-[#0D1310] p-3.5 font-mono text-[12px] leading-relaxed text-[#D7F2DE]"
            >
              <code>{inner}</code>
            </pre>
          );
        }

        const blocks = seg.split(/\n{2,}/).filter((b) => b.trim().length > 0);
        return (
          <React.Fragment key={segIdx}>
            {blocks.map((block, bIdx) => {
              const lines = block.split('\n');
              const isBullet = lines.every((l) => /^\s*[-*]\s+/.test(l));
              const isNumbered = lines.every((l) => /^\s*\d+\.\s+/.test(l));

              if (lines.length === 1 && /^#{1,3}\s+/.test(lines[0])) {
                const heading = lines[0].replace(/^#{1,3}\s+/, '');
                return (
                  <h4 key={bIdx} className="pt-1 font-display text-[15px] font-semibold text-[#F1F7F3]">
                    {renderInline(heading)}
                  </h4>
                );
              }

              if (isBullet) {
                return (
                  <ul key={bIdx} className="list-disc space-y-1 pl-5 marker:text-[#5BE49B]/75">
                    {lines.map((line, lIdx) => (
                      <li key={lIdx}>{renderInline(line.replace(/^\s*[-*]\s+/, ''))}</li>
                    ))}
                  </ul>
                );
              }

              if (isNumbered) {
                return (
                  <ol key={bIdx} className="list-decimal space-y-1 pl-5 marker:font-mono marker:text-xs marker:text-[#5BE49B]/80">
                    {lines.map((line, lIdx) => (
                      <li key={lIdx}>{renderInline(line.replace(/^\s*\d+\.\s+/, ''))}</li>
                    ))}
                  </ol>
                );
              }

              return (
                <p key={bIdx} className="whitespace-pre-wrap">
                  {renderInline(block)}
                </p>
              );
            })}
          </React.Fragment>
        );
      })}
    </div>
  );
};
