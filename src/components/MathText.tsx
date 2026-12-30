import React, { useMemo } from 'react';
import katex from 'katex';

interface MathSegment {
  kind: 'text' | 'inline' | 'display';
  value: string;
}

/**
 * Splits a string containing LaTeX delimiters ($$...$$, \[...\], $...$, \(...\))
 * into safe typed segments without using dangerouslySetInnerHTML on raw user HTML.
 */
function parseMathSegments(input: string): MathSegment[] {
  const segments: MathSegment[] = [];
  const regex = /(\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\\\([\s\S]+?\\\)|\$(?:\\.|[^$\\])+\$)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(input)) !== null) {
    if (match.index > lastIndex) {
      segments.push({ kind: 'text', value: input.slice(lastIndex, match.index) });
    }
    const token = match[0];
    if (token.startsWith('$$') && token.endsWith('$$')) {
      segments.push({ kind: 'display', value: token.slice(2, -2) });
    } else if (token.startsWith('\\[') && token.endsWith('\\]')) {
      segments.push({ kind: 'display', value: token.slice(2, -2) });
    } else if (token.startsWith('\\(') && token.endsWith('\\)')) {
      segments.push({ kind: 'inline', value: token.slice(2, -2) });
    } else if (token.startsWith('$') && token.endsWith('$')) {
      segments.push({ kind: 'inline', value: token.slice(1, -1) });
    }
    lastIndex = regex.lastIndex;
  }

  if (lastIndex < input.length) {
    segments.push({ kind: 'text', value: input.slice(lastIndex) });
  }
  return segments;
}

interface MathTextProps {
  text: string;
  className?: string;
}

/**
 * Renders Thai prose with inline ($...$, \(...\)) and display ($$...$$, \[...\])
 * math equations using KaTeX. Raw non-math text is rendered as React text nodes (XSS-safe).
 */
export const MathText: React.FC<MathTextProps> = ({ text, className = '' }) => {
  const segments = useMemo(() => parseMathSegments(text ?? ''), [text]);

  return (
    <span className={className}>
      {segments.map((seg, idx) => {
        if (seg.kind === 'text') {
          return <React.Fragment key={idx}>{seg.value}</React.Fragment>;
        }
        const displayMode = seg.kind === 'display';
        let html = '';
        try {
          html = katex.renderToString(seg.value.trim(), {
            displayMode,
            throwOnError: false,
            strict: false,
            trust: false,
            output: 'htmlAndMathml',
          });
        } catch {
          return <React.Fragment key={idx}>{seg.value}</React.Fragment>;
        }
        if (displayMode) {
          return (
            <span
              key={idx}
              className="block my-2 overflow-x-auto py-1 text-center"
              dangerouslySetInnerHTML={{ __html: html }}
            />
          );
        }
        return (
          <span
            key={idx}
            className="inline-block align-middle mx-0.5"
            dangerouslySetInnerHTML={{ __html: html }}
          />
        );
      })}
    </span>
  );
};
