/**
 * Normalizes user-authored Mermaid syntax so labels containing punctuation
 * such as parentheses, colons, percentages, slashes, ampersands, or commas
 * don't trigger Mermaid's "Syntax error in text" parser failure.
 */
export function quoteMermaidLabelText(raw: string): string {
  const cleaned = raw
    .replace(/\r?\n/g, ' ')
    .replace(/"/g, '#quot;')
    .trim();
  return `"${cleaned}"`;
}

export function normalizeMermaidSource(source: string): string {
  const trimmed = (source || '').trim();
  if (!trimmed) return '';

  const lines = trimmed.split(/\r?\n/);
  const firstLine = lines[0].trim().toLowerCase();
  const isFlowchart = firstLine.startsWith('flowchart') || firstLine.startsWith('graph');
  if (!isFlowchart) {
    return trimmed;
  }

  const normalizedLines = lines.map((line, idx) => {
    if (idx === 0) return line;
    const indentMatch = line.match(/^(\s*)/);
    const indent = indentMatch ? indentMatch[1] : '';
    let body = line.slice(indent.length);
    if (
      !body ||
      body.startsWith('%%') ||
      body.startsWith('classDef') ||
      body.startsWith('style ') ||
      body.startsWith('linkStyle') ||
      body.startsWith('subgraph ') ||
      body === 'end'
    ) {
      return line;
    }

    // Preserve any existing quoted segments verbatim
    const quotedSlots: string[] = [];
    body = body.replace(/"[^"]*"/g, (m) => {
      const token = `__MERMAID_Q_${quotedSlots.length}__`;
      quotedSlots.push(m);
      return token;
    });

    // Single-pass node label quoting so parentheses inside [...] or {...} are never re-parsed
    body = body.replace(
      /\b([A-Za-z0-9_]+)(?:\(\[([^\]\n]+?)\]\)|\(\(([^)\n]+?)\)\)|\{\{([^}\n]+?)\}\}|\[([^\]\n]+?)\]|\{([^}\n]+?)\}|\(([^()\n]+?)\))/g,
      (
        match,
        id: string,
        stadium?: string,
        circle?: string,
        hex?: string,
        rect?: string,
        diamond?: string,
        round?: string
      ) => {
        if (stadium !== undefined) {
          if (stadium.trim().startsWith('__MERMAID_Q_')) return match;
          return `${id}([${quoteMermaidLabelText(stadium)}])`;
        }
        if (circle !== undefined) {
          if (circle.trim().startsWith('__MERMAID_Q_')) return match;
          return `${id}((${quoteMermaidLabelText(circle)}))`;
        }
        if (hex !== undefined) {
          if (hex.trim().startsWith('__MERMAID_Q_')) return match;
          return `${id}{{${quoteMermaidLabelText(hex)}}}`;
        }
        if (rect !== undefined) {
          if (rect.trim().startsWith('(') || rect.trim().startsWith('[') || rect.trim().startsWith('__MERMAID_Q_')) {
            return match;
          }
          return `${id}[${quoteMermaidLabelText(rect)}]`;
        }
        if (diamond !== undefined) {
          if (diamond.trim().startsWith('{') || diamond.trim().startsWith('__MERMAID_Q_')) {
            return match;
          }
          return `${id}{${quoteMermaidLabelText(diamond)}}`;
        }
        if (round !== undefined) {
          if (round.trim().startsWith('__MERMAID_Q_')) return match;
          return `${id}(${quoteMermaidLabelText(round)})`;
        }
        return match;
      }
    );

    // Safely quote edge labels if they contain risky punctuation and aren't already quoted
    body = body.replace(/\|([^|\n]+?)\|/g, (_m, edgeText: string) => {
      const t = edgeText.trim();
      if (!t) return '';
      if (t.startsWith('__MERMAID_Q_')) return `|${t}|`;
      if (/[():,%&/]/.test(t)) {
        return `|${quoteMermaidLabelText(t)}|`;
      }
      return `|${t}|`;
    });

    // Restore original quoted segments
    body = body.replace(/__MERMAID_Q_(\d+)__/g, (_m, i) => quotedSlots[Number(i)] ?? '');

    return `${indent}${body}`;
  });

  return normalizedLines.join('\n');
}

export function buildSafeFlowNodeSyntax(id: string, label: string, shape: 'rect' | 'round' | 'diamond' | 'stadium' | 'circle' | 'hexagon'): string {
  const cleanId = id.replace(/[^A-Za-z0-9_]/g, '').trim() || 'N1';
  const quoted = quoteMermaidLabelText(label || cleanId);
  switch (shape) {
    case 'round':
      return `${cleanId}(${quoted})`;
    case 'diamond':
      return `${cleanId}{${quoted}}`;
    case 'stadium':
      return `${cleanId}([${quoted}])`;
    case 'circle':
      return `${cleanId}((${quoted}))`;
    case 'hexagon':
      return `${cleanId}{{${quoted}}}`;
    case 'rect':
    default:
      return `${cleanId}[${quoted}]`;
  }
}
