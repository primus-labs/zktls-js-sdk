import { parse } from 'parse5';
import type { DefaultTreeAdapterMap } from 'parse5';

type HtmlNode = DefaultTreeAdapterMap['node'];
type HtmlParentNode = DefaultTreeAdapterMap['parentNode'];
type HtmlElement = DefaultTreeAdapterMap['element'];

type OffsetLocation = { startOffset: number; endOffset: number };

type Predicate = { attr: string; value: string };
type Step = {
  axis: 'child' | 'descendant';
  tag: string | null;
  predicates: Predicate[];
  attribute: string | null;
};

export const normalizeLineEndings = (value: string, source: string): string => {
  if (source.includes('\r\n')) return value;
  return value.replace(/\n/g, '\r\n');
};

function tokenizePath(path: string): Array<{ axis: 'child' | 'descendant'; text: string }> {
  const tokens: Array<{ axis: 'child' | 'descendant'; text: string }> = [];
  let buffer = '';
  let quote = '';
  let bracketDepth = 0;
  let axis: 'child' | 'descendant' = 'child';

  const flush = () => {
    if (!buffer) return;
    tokens.push({ axis, text: buffer });
    buffer = '';
    axis = 'child';
  };

  for (let i = 0; i < path.length; i++) {
    const ch = path[i];
    if (quote) {
      buffer += ch;
      if (ch === quote) quote = '';
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      buffer += ch;
      continue;
    }
    if (ch === '[') {
      bracketDepth++;
      buffer += ch;
      continue;
    }
    if (ch === ']') {
      bracketDepth = Math.max(0, bracketDepth - 1);
      buffer += ch;
      continue;
    }
    if (ch === '/' && bracketDepth === 0) {
      flush();
      if (path[i + 1] === '/') {
        axis = 'descendant';
        i++;
      } else {
        axis = 'child';
      }
      continue;
    }
    buffer += ch;
  }
  flush();
  return tokens;
}

function parseStep(token: { axis: 'child' | 'descendant'; text: string }): Step | null {
  const text = token.text.trim();
  if (!text) return null;

  if (text.startsWith('@')) {
    const attribute = text.slice(1).trim();
    return attribute ? { axis: token.axis, tag: null, predicates: [], attribute } : null;
  }

  const predicates: Predicate[] = [];
  const predicatePattern = /\[@([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')\]/g;
  let match: RegExpExecArray | null;
  while ((match = predicatePattern.exec(text)) !== null) {
    predicates.push({ attr: match[1], value: match[2] ?? match[3] ?? '' });
  }

  const core = text.replace(predicatePattern, '').trim();
  if (!core && predicates.length === 0) return null;
  const tag = !core || core === '*' ? null : core.toLowerCase();
  return { axis: token.axis, tag, predicates, attribute: null };
}

function isElement(node: HtmlNode): node is HtmlElement {
  return 'tagName' in node;
}

function isParent(node: HtmlNode): node is HtmlParentNode {
  return 'childNodes' in node;
}

function childNodes(node: HtmlNode): HtmlNode[] {
  return isParent(node) ? node.childNodes : [];
}

function descendants(node: HtmlNode): HtmlNode[] {
  const result: HtmlNode[] = [];
  const visit = (current: HtmlNode) => {
    for (const child of childNodes(current)) {
      result.push(child);
      visit(child);
    }
  };
  visit(node);
  return result;
}

function matchesStep(element: HtmlElement, step: Step): boolean {
  if (step.tag && element.tagName.toLowerCase() !== step.tag) return false;
  for (const predicate of step.predicates) {
    const attr = element.attrs.find((item) => item.name === predicate.attr);
    if (!attr || attr.value !== predicate.value) return false;
  }
  return true;
}

function attributeSource(html: string, element: HtmlElement, name: string): string | null {
  const attrLocation = element.sourceCodeLocation?.attrs?.[name] as OffsetLocation | undefined;
  if (
    attrLocation &&
    Number.isInteger(attrLocation.startOffset) &&
    Number.isInteger(attrLocation.endOffset)
  ) {
    const raw = html.slice(attrLocation.startOffset, attrLocation.endOffset);
    const eqIndex = raw.indexOf('=');
    if (eqIndex !== -1) {
      let valueStart = eqIndex + 1;
      while (valueStart < raw.length && /\s/.test(raw[valueStart])) valueStart++;
      const rest = raw.slice(valueStart);
      const quote = rest[0];
      if (quote === '"' || quote === "'") {
        const quoteEnd = rest.lastIndexOf(quote);
        if (quoteEnd > 0) {
          return html.slice(
            attrLocation.startOffset + valueStart + 1,
            attrLocation.startOffset + valueStart + quoteEnd
          );
        }
      }
      return rest;
    }
  }
  return element.attrs.find((item) => item.name === name)?.value ?? null;
}

export function getRawHtmlByXPath(html: string, xpath: string): string | null {
  const normalizedXpath = xpath.endsWith('?') ? xpath.slice(0, -1) : xpath;
  const parsedSteps = tokenizePath(normalizedXpath).map(parseStep);
  if (!parsedSteps.length || parsedSteps.some((step) => step === null)) return null;
  const steps = parsedSteps as Step[];

  const document = parse(html, { sourceCodeLocationInfo: true });
  let current: HtmlNode[] = [document];

  for (const step of steps) {
    if (step.attribute) {
      for (const node of current) {
        if (!isElement(node)) continue;
        const value = attributeSource(html, node, step.attribute);
        if (value !== null) return value;
      }
      return null;
    }

    const candidates: HtmlNode[] = [];
    for (const node of current) {
      const pool = step.axis === 'descendant' ? descendants(node) : childNodes(node);
      candidates.push(...pool);
    }
    current = candidates.filter(
      (node): node is HtmlElement => isElement(node) && matchesStep(node, step)
    );
    if (!current.length) return null;
  }

  const element = current.find(isElement);
  if (!element) return null;
  const location = element.sourceCodeLocation;
  if (
    !location ||
    !Number.isInteger(location.startOffset) ||
    !Number.isInteger(location.endOffset)
  ) {
    return null;
  }
  return normalizeLineEndings(html.slice(location.startOffset, location.endOffset), html);
}
