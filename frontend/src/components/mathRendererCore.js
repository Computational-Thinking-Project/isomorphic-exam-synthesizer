import React from 'react';
import ReactMarkdown from 'react-markdown';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';

const BARE_LATEX_COMMAND_NAMES = [
  'frac', 'dfrac', 'tfrac', 'cfrac', 'binom', 'sqrt', 'nthroot',
  'le', 'leq', 'ge', 'geq', 'neq', 'ne', 'approx', 'equiv', 'pm', 'mp', 'cdot', 'times', 'div',
  'infty', 'sum', 'prod', 'int', 'iint', 'oint', 'lim', 'sup', 'inf', 'max', 'min',
  'log', 'ln', 'lg', 'exp', 'sin', 'cos', 'tan', 'cot', 'sec', 'csc', 'arcsin', 'arccos', 'arctan',
  'alpha', 'beta', 'gamma', 'delta', 'epsilon', 'varepsilon', 'zeta', 'eta', 'theta', 'vartheta',
  'lambda', 'mu', 'nu', 'xi', 'pi', 'rho', 'sigma', 'tau', 'phi', 'varphi', 'chi', 'psi', 'omega',
  'Gamma', 'Delta', 'Theta', 'Lambda', 'Xi', 'Pi', 'Sigma', 'Phi', 'Psi', 'Omega',
  'in', 'notin', 'subset', 'subseteq', 'supset', 'supseteq', 'cup', 'cap', 'setminus', 'emptyset', 'varnothing',
  'Rightarrow', 'Leftarrow', 'Leftrightarrow', 'implies', 'iff', 'to', 'rightarrow', 'leftarrow', 'leftrightarrow', 'mapsto',
  'forall', 'exists', 'neg', 'land', 'lor',
  'overline', 'underline', 'widehat', 'widetilde', 'vec', 'dot', 'bar', 'hat', 'tilde',
  'text', 'mathrm', 'mathbf', 'mathit', 'left', 'right', 'big', 'Big', 'bigg', 'Bigg',
  'begin', 'end', 'degree', 'angle', 'perp', 'parallel', 'triangle', 'cong', 'sim',
];

const BARE_LATEX_COMMAND_PATTERN = new RegExp(
  `\\\\(?:${BARE_LATEX_COMMAND_NAMES.join('|')})(?![a-zA-Z])`,
);

const PROTECTED_SEGMENT_PATTERN = /(```[\s\S]*?```|`[^`\n]*`|(?<!\\)\$\$[\s\S]*?(?<!\\)\$\$|(?<!\\)\$(?!\$)(?:\\.|[^$\\\n])+(?<!\\)\$)/g;
const LATEX_PAREN_BRACKET_DELIM_PATTERN = /(\\\[[\s\S]*?\\\]|\\\([^\n]*?\\\))/g;

function readBalancedGroup(text, startIndex, openChar, closeChar) {
  let depth = 0;
  for (let i = startIndex; i < text.length; i += 1) {
    const ch = text[i];
    if (ch === '\\') {
      i += 1;
      continue;
    }
    if (ch === '\n') return -1;
    if (ch === openChar) depth += 1;
    else if (ch === closeChar) {
      depth -= 1;
      if (depth === 0) return i + 1;
    }
  }
  return -1;
}

function consumeCommandEnd(text, cmdStart) {
  let pos = cmdStart + 1;
  while (pos < text.length && /[a-zA-Z]/.test(text[pos])) {
    pos += 1;
  }
  if (pos < text.length && text[pos] === '*') pos += 1;

  while (pos < text.length) {
    let probe = pos;
    while (probe < text.length && text[probe] === ' ') probe += 1;
    const nextChar = text[probe];
    if (nextChar === '{') {
      const end = readBalancedGroup(text, probe, '{', '}');
      if (end === -1) break;
      pos = end;
    } else if (nextChar === '[') {
      const end = readBalancedGroup(text, probe, '[', ']');
      if (end === -1) break;
      pos = end;
    } else if (nextChar === '^' || nextChar === '_') {
      pos = probe + 1;
      while (pos < text.length && text[pos] === ' ') pos += 1;
      if (text[pos] === '{') {
        const end = readBalancedGroup(text, pos, '{', '}');
        if (end !== -1) pos = end;
      } else if (pos < text.length && /[a-zA-Z0-9+-]/.test(text[pos])) {
        pos += 1;
      }
    } else {
      break;
    }
  }
  return pos;
}

function readNextMathToken(text, index) {
  const slice = text.slice(index);

  if (slice.startsWith('\\')) {
    const end = consumeCommandEnd(text, index);
    return end > index ? end : -1;
  }

  const funcMatch = /^(?:sin|cos|tan|cot|sec|csc|ln|log|lim|max|min|exp)\s*(?=\(|[a-zA-Z0-9\\])/.exec(slice);
  if (funcMatch) {
    return index + funcMatch[0].length;
  }

  // Operators & superscript/subscript scripts
  const opMatch = /^[+\-*/=<>^_|']/.exec(slice);
  if (opMatch) {
    const nextIdx = index + 1;
    if ((slice[0] === '^' || slice[0] === '_') && text[nextIdx] === '{') {
      const end = readBalancedGroup(text, nextIdx, '{', '}');
      return end !== -1 ? end : nextIdx;
    }
    return nextIdx;
  }

  // Parentheses/brackets are math tokens only when not followed by newline
  if (slice[0] === '(' || slice[0] === ')' || slice[0] === '[' || slice[0] === ']') {
    return index + 1;
  }

  // Numeric literals
  const numMatch = /^[0-9]+(?:[.,][0-9]+)?%?/.exec(slice);
  if (numMatch) {
    return index + numMatch[0].length;
  }

  // Single ASCII letter variable (must not be the start of a multi-letter word)
  const varMatch = /^[a-zA-Z](?![a-zA-ZÀ-ỹ])(?:'+)?/.exec(slice);
  if (varMatch) {
    let end = index + varMatch[0].length;
    if ((text[end] === '_' || text[end] === '^') && end + 1 < text.length) {
      if (text[end + 1] === '{') {
        const braceEnd = readBalancedGroup(text, end + 1, '{', '}');
        if (braceEnd !== -1) end = braceEnd;
      } else if (/[a-zA-Z0-9]/.test(text[end + 1])) {
        end += 2;
      }
    }
    return end;
  }

  return -1;
}

function expandMathRight(text, initialEnd) {
  let end = initialEnd;
  while (end < text.length) {
    let probe = end;
    while (probe < text.length && (text[probe] === ' ' || text[probe] === '\t')) {
      probe += 1;
    }
    if (probe >= text.length || text[probe] === '\n') break;

    // Allow internal comma/semicolon only if immediately followed by another valid math token after spaces
    if (text[probe] === ',' || text[probe] === ';') {
      let afterPunct = probe + 1;
      while (afterPunct < text.length && (text[afterPunct] === ' ' || text[afterPunct] === '\t')) {
        afterPunct += 1;
      }
      const nextTokenEnd = readNextMathToken(text, afterPunct);
      if (nextTokenEnd === -1) break;
      // Only attach comma/semicolon when there is an operator or command right after
      const hasCommandOrOp = /[=<>+\-*/^_\\]/.test(text.slice(afterPunct, Math.min(text.length, afterPunct + 8)));
      if (!hasCommandOrOp) break;
      end = nextTokenEnd;
      continue;
    }

    const tokenEnd = readNextMathToken(text, probe);
    if (tokenEnd === -1) break;
    end = tokenEnd;
  }

  // Trim trailing spaces and stray punctuation outside the formula
  while (end > initialEnd && /[ \t.,;:?!]/.test(text[end - 1])) {
    end -= 1;
  }
  return end;
}

function expandMathLeft(text, cmdStart) {
  let start = cmdStart;
  while (start > 0) {
    let probe = start;
    while (probe > 0 && (text[probe - 1] === ' ' || text[probe - 1] === '\t')) {
      probe -= 1;
    }
    if (probe === 0 || text[probe - 1] === '\n') break;

    const prevCh = text[probe - 1];
    // Never swallow sentence-ending punctuation or colon/comma before the formula
    if ('.:;,?!'.includes(prevCh)) break;

    if ('=<>+-*/^_|('.includes(prevCh)) {
      start = probe - 1;
      continue;
    }

    if (prevCh === '}') {
      // Walk back to matching '{' and possible \command before it
      let depth = 0;
      let cursor = probe - 1;
      while (cursor >= 0) {
        if (text[cursor] === '}' && text[cursor - 1] !== '\\') depth += 1;
        else if (text[cursor] === '{' && text[cursor - 1] !== '\\') {
          depth -= 1;
          if (depth === 0) break;
        }
        cursor -= 1;
      }
      if (depth !== 0) break;
      while (cursor > 0 && /[a-zA-Z]/.test(text[cursor - 1])) cursor -= 1;
      if (cursor > 0 && text[cursor - 1] === '\\') cursor -= 1;
      start = cursor;
      continue;
    }

    if (prevCh === ')') {
      let cursor = probe - 1;
      let depth = 1;
      cursor -= 1;
      while (cursor >= 0 && depth > 0) {
        if (text[cursor] === ')') depth += 1;
        else if (text[cursor] === '(') depth -= 1;
        cursor -= 1;
      }
      if (depth !== 0) break;
      start = cursor + 1;
      continue;
    }

    // Number or single ASCII letter variable (with word boundary on the left)
    let wordStart = probe - 1;
    while (wordStart > 0 && /[a-zA-Z0-9_À-ỹ]/.test(text[wordStart - 1])) {
      wordStart -= 1;
    }
    const token = text.slice(wordStart, probe);
    if (/^[0-9]+(?:_[a-zA-Z0-9]+)?$/.test(token)) {
      start = wordStart;
      continue;
    }
    if (/^[a-zA-Z](?:_[a-zA-Z0-9]+)?$/.test(token) && (wordStart === 0 || !/[a-zA-ZÀ-ỹ]/.test(text[wordStart - 1]))) {
      start = wordStart;
      continue;
    }

    break;
  }

  while (start < cmdStart && (text[start] === ' ' || text[start] === '\t')) {
    start += 1;
  }
  return start;
}

function wrapBareCommandsInPlainText(plainText) {
  if (!plainText || !BARE_LATEX_COMMAND_PATTERN.test(plainText)) {
    return plainText;
  }

  let out = '';
  let cursor = 0;

  while (cursor < plainText.length) {
    const rest = plainText.slice(cursor);
    const match = BARE_LATEX_COMMAND_PATTERN.exec(rest);
    if (!match) {
      out += rest;
      break;
    }

    const cmdStart = cursor + match.index;
    const cmdEnd = consumeCommandEnd(plainText, cmdStart);
    const leftStart = Math.max(cursor, expandMathLeft(plainText, cmdStart));
    const rightEnd = expandMathRight(plainText, cmdEnd);

    out += plainText.slice(cursor, leftStart);
    const expr = plainText.slice(leftStart, rightEnd).trim();
    out += expr ? `$${expr}$` : plainText.slice(leftStart, rightEnd);
    cursor = rightEnd;
  }

  return out;
}

function convertDelimitedBlocks(chunk) {
  if (!chunk.includes('\\(') && !chunk.includes('\\[')) {
    return wrapBareCommandsInPlainText(chunk);
  }

  return chunk
    .split(LATEX_PAREN_BRACKET_DELIM_PATTERN)
    .map((part) => {
      if (part.startsWith('\\[') && part.endsWith('\\]')) {
        return `$$${part.slice(2, -2).trim()}$$`;
      }
      if (part.startsWith('\\(') && part.endsWith('\\)')) {
        return `$${part.slice(2, -2).trim()}$`;
      }
      return wrapBareCommandsInPlainText(part);
    })
    .join('');
}

/**
 * Chuẩn hóa chuỗi đầu vào chứa các lệnh LaTeX trần (thiếu dấu `$`) hoặc dùng
 * delimiter `\( ... \)` / `\[ ... \]` thành cú pháp Markdown math chuẩn mà KaTeX render được.
 * Các khối code và công thức đã có `$...$` / `$$...$$` được giữ nguyên.
 *
 * @param {string} content
 * @returns {string}
 */
export function normalizeBareLatex(content = '') {
  const raw = typeof content === 'string' ? content : String(content ?? '');
  if (!raw || !raw.includes('\\')) return raw;

  return raw
    .split(PROTECTED_SEGMENT_PATTERN)
    .map((part, index) => (index % 2 === 1 ? part : convertDelimitedBlocks(part)))
    .join('');
}

/**
 * Cấu hình plugin KaTeX an toàn cho toàn bộ ứng dụng:
 * - throwOnError: false để không quăng lỗi làm sập giao diện
 * - errorColor: '#ef4444' để bôi đỏ phần công thức lỗi
 * - strict: false để chấp nhận các ký hiệu thông dụng
 */
export const katexPlugins = [
  remarkMath,
  [
    rehypeKatex,
    {
      throwOnError: false,
      errorColor: '#ef4444',
      strict: false,
    },
  ],
];

/**
 * Components định dạng danh sách (ol, ul, li) cho ReactMarkdown
 * Khắc phục hiện tượng Tailwind Preflight xóa số thứ tự và bullet.
 */
export const markdownListComponents = {
  ol: ({ children, className = '', ...props }) =>
    React.createElement(
      'ol',
      { className: `list-decimal pl-6 space-y-1 my-2 text-inherit ${className}`, ...props },
      children,
    ),
  ul: ({ children, className = '', ...props }) =>
    React.createElement(
      'ul',
      { className: `list-disc pl-6 space-y-1 my-2 text-inherit ${className}`, ...props },
      children,
    ),
  li: ({ children, className = '', ...props }) =>
    React.createElement(
      'li',
      { className: `pl-1 leading-relaxed ${className}`, ...props },
      children,
    ),
};

/**
 * Tạo element ReactMarkdown với cấu hình toán học chuẩn
 * @param {Object} options
 * @param {string} options.content - Nội dung Markdown/LaTeX
 * @param {boolean} [options.inline=false] - Chế độ hiển thị inline
 * @returns {React.ReactElement}
 */
export function createMathElement({ content = '', inline = false }) {
  const safeContent = normalizeBareLatex(content);

  return React.createElement(
    ReactMarkdown,
    {
      remarkPlugins: [katexPlugins[0]],
      rehypePlugins: [katexPlugins[1]],
      components: {
        ...markdownListComponents,
        ...(inline
          ? {
              p: ({ children }) => React.createElement('span', null, children),
            }
          : {}),
      },
    },
    safeContent,
  );
}
