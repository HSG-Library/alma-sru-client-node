import type { Relation } from '../query/relation.ts';
import { relationFromOperator } from '../query/relation.ts';
import type { SruIndexMeta } from '../query/sru-index.ts';
import { SruDiagnosticError } from '../sru/errors.ts';
import { parseSearchResponse } from '../sru/response.ts';
import { asArray, attribute, isXmlObject, parseXml, textOf, type XmlObject } from '../util/xml.ts';

function nonEmpty(text: string, fallback: string): string {
  const trimmed = text.trim();
  return trimmed === '' ? fallback : trimmed;
}

function toMeta(node: XmlObject): SruIndexMeta {
  // Same fallbacks as the Java `SruIndexMeta.Factory`.
  const nameNode = isXmlObject(node.map) ? asArray(node.map.name)[0] : undefined;
  const relations: Relation[] = [];
  let emptyTerm = false;
  const configInfo = node.configInfo;
  for (const supports of isXmlObject(configInfo) ? asArray(configInfo.supports) : []) {
    if (!isXmlObject(supports)) {
      continue;
    }
    const type = attribute(supports, 'type');
    if (type === 'emptyTerm') {
      emptyTerm = true;
    } else if (type === 'relation') {
      const relation = relationFromOperator(textOf(supports));
      if (relation !== undefined) {
        relations.push(relation);
      }
    }
  }
  return {
    title: nonEmpty(textOf(node.title), 'no-title'),
    name: nonEmpty(textOf(nameNode), 'no-name'),
    set: isXmlObject(nameNode) ? nonEmpty(attribute(nameNode, 'set') ?? '', 'no-set') : 'no-set',
    sortable: attribute(node, 'sort') !== undefined,
    emptyTerm,
    relations,
  };
}

function collectIndexes(node: unknown, out: XmlObject[]): void {
  if (Array.isArray(node)) {
    for (const item of node) {
      collectIndexes(item, out);
    }
    return;
  }
  if (!isXmlObject(node)) {
    return;
  }
  for (const [key, value] of Object.entries(node)) {
    if (key === 'index') {
      out.push(...asArray(value).filter(isXmlObject));
    } else if (!key.startsWith('@_') && !key.startsWith('#') && !key.startsWith('?')) {
      collectIndexes(value, out);
    }
  }
}

/**
 * Parses an SRU explain response into index metadata, in document order.
 * @throws SruDiagnosticError if the server answered with a diagnostic, Error if this is not an explain response.
 */
export function parseExplainResponse(xml: string): SruIndexMeta[] {
  const root = parseXml(xml);
  if (!isXmlObject(root.explainResponse)) {
    if (isXmlObject(root.searchRetrieveResponse)) {
      const { diagnostics } = parseSearchResponse(xml, { recordSchema: 'dc' });
      if (diagnostics.length > 0) {
        throw new SruDiagnosticError(diagnostics);
      }
    }
    throw new Error('Not an SRU explainResponse');
  }
  const nodes: XmlObject[] = [];
  collectIndexes(root.explainResponse, nodes);
  return nodes.map(toMeta);
}
