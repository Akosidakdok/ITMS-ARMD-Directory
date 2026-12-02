import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { getTerminationDesignationSlots } from '../../shared/terminationOfDesignation.js';
export { TDS_TEMPLATE_KEY, TDS_TEMPLATE_VERSION } from '../../shared/terminationOfDesignation.js';
const templatePath = fileURLToPath(new URL('../../docs/reference-materials/orders/Termination of Designation.docx', import.meta.url));

// Only leaf paragraphs are editable: the reference also contains text boxes and
// alternate DrawingML/VML representations, whose outer paragraphs stay intact.
const leafParagraphs = /<w:p(?:\s[^>]*)?>(?:(?!<w:p(?:\s|>))[\s\S])*?<\/w:p>/g;
const textNodes = /<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>/g;
const escapeXml = value => String(value).replace(/[&<>"']/g, character => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;'
}[character]));
const unescapeXml = value => value.replace(/&(amp|lt|gt|quot|apos);/g, (_, entity) => ({
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'"
}[entity]));
const paragraphText = xml => [...xml.matchAll(textNodes)].map(match => unescapeXml(match[1])).join('');

// Word splits editable values over multiple runs. Replace their text range while
// preserving run properties, line breaks, tabs, paragraph properties and shapes.
const replaceText = (xml, source, replacement) => {
  const start = paragraphText(xml).indexOf(source);
  if (start < 0) throw new Error(`TDS template slot was not found: ${source}`);
  const end = start + source.length;
  let offset = 0;
  return xml.replace(textNodes, (node, encoded) => {
    const value = unescapeXml(encoded);
    const nodeStart = offset;
    offset += value.length;
    if (offset <= start || nodeStart >= end) return node;
    const before = value.slice(0, Math.max(0, start - nodeStart));
    const after = value.slice(Math.max(0, end - nodeStart));
    const inserted = nodeStart <= start && offset > start ? replacement : '';
    return `<w:t xml:space="preserve">${escapeXml(before + inserted + after)}</w:t>`;
  });
};

const compileTemplate = xml => xml.replace(leafParagraphs, paragraph => {
  const value = paragraphText(paragraph);
  let slots = [];
  if (value === 'ITMS December 2, 2026') slots = [['December 2, 2026', '{{ISSUED_DATE}}']];
  else if (value === 'GENERAL ORDERS') slots = [[value, '{{SERIES_HEADING}}']];
  else if (value === 'NUMBER 2026-45') slots = [[value, 'NUMBER {{ORDER_NUMBER}}']];
  else if (value.startsWith('Designation of PLTCOL JUVENAL')) slots = [
    ['PLTCOL JUVENAL A RIMANDO O-16846 ', '{{PERSONNEL}}'],
    ['as Assistant Chief, Information Systems Security Division', '{{DESIGNATION}}'],
    [', as published in ', '{{REFERENCE_PREFIX}}'],
    ['ITMS General Orders Number ITMS-GO-DES-2026-108 dated March 19, 2026', '{{REFERENCE}}'],
    ['December 3, 2026', '{{EFFECTIVE_DATE}}']
  ];
  else if (value.startsWith('BY COMMAND OF ')) slots = [[value, '{{AUTHORITY}}']];
  else if (value === 'RANDI M PATIÑOPolice ColonelChief of Staff') slots = [
    ['RANDI M PATIÑO', '{{SIGNATORY}}'], ['Police Colonel', '{{SIGNATORY_RANK}}'], ['Chief of Staff', '{{SIGNATORY_TITLE}}']
  ];
  else if (value.startsWith('JOHANNES GOLD L AQUINO')) slots = [
    ['JOHANNES GOLD L AQUINO', '{{CERTIFYING_OFFICIAL}}'],
    ['Police Lieutenant Colonel', '{{CERTIFYING_RANK}}'],
    ['OIC, Administrative and ', '{{CERTIFYING_POSITION_FIRST_LINE}}']
  ];
  else if (value === 'Resource Management Division') slots = [[value, '{{CERTIFYING_POSITION_SECOND_LINE}}']];
  else if (value.trim() === '“A”') slots = [['A', '{{DISTRIBUTION}}']];
  return slots.reduce((result, [source, replacement]) => replaceText(result, source, replacement), paragraph);
});

const fillSlots = (xml, slots) => xml.replace(/\{\{([A-Z_]+)\}\}/g, (_, key) => {
  if (!(key in slots)) throw new Error(`Unfilled TDS template slot: ${key}`);
  return escapeXml(slots[key]);
});

export const generateTerminationDesignationDocx = (order, personnel, formatDate, seriesHeading) => {
  const parts = unzipSync(fs.readFileSync(templatePath));
  let compiled = compileTemplate(strFromU8(parts['word/document.xml']));
  const certifyingPosition = order.certifyingOfficialPosition?.trim() || 'OIC, Administrative and Resource Management Division';
  const positionBreak = certifyingPosition.indexOf('Resource Management Division');
  const positionFirstLine = positionBreak > 0 ? certifyingPosition.slice(0, positionBreak).trimEnd() : certifyingPosition;
  const positionSecondLine = positionBreak > 0 ? certifyingPosition.slice(positionBreak) : '';
  if (!positionSecondLine) compiled = compiled.replace(leafParagraphs, paragraph => paragraph.includes('{{CERTIFYING_POSITION_SECOND_LINE}}') ? '' : paragraph);
  const body = [...compiled.matchAll(leafParagraphs)].find(match => match[0].includes('{{PERSONNEL}}'))?.[0];
  if (!body) throw new Error('The TDS template is missing its designation paragraph.');
  if (!personnel.length) throw new Error('A termination of designation order requires personnel.');
  const bodies = personnel.map((person, index) => {
    const paragraph = index ? body.replace(/ w14:(?:paraId|textId)="[^"]*"/g, '') : body;
    return fillSlots(paragraph, getTerminationDesignationSlots(order, person, formatDate));
  }).join('');
  let description = '';
  // Optional additional directives follow the termination paragraph.
  if (order.description?.trim()) {
    const paragraphProperties = body.match(/<w:pPr>[\s\S]*?<\/w:pPr>/)?.[0] || '';
    description = order.description.trim().split(/\r?\n/).map(line =>
      `<w:p>${paragraphProperties}<w:r><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial"/></w:rPr><w:t xml:space="preserve">${escapeXml(line)}</w:t></w:r></w:p>`
    ).join('');
  }
  const xml = fillSlots(compiled.replace(body, '<!--TDS_BODY-->'), {
    ISSUED_DATE: formatDate(order.issuedDate),
    SERIES_HEADING: seriesHeading,
    ORDER_NUMBER: order.orderNumber || order.orderNo,
    AUTHORITY: order.authorityText?.trim() || 'BY COMMAND OF POLICE BRIGADIER GENERAL PALGUE:',
    SIGNATORY: order.signatory?.trim() || 'RANDI M PATIÑO',
    SIGNATORY_RANK: order.signatoryRank?.trim() || 'Police Colonel',
    SIGNATORY_TITLE: order.signatoryTitle?.trim() || 'Chief of Staff',
    CERTIFYING_OFFICIAL: order.certifyingOfficial?.trim() || 'JOHANNES GOLD L AQUINO',
    CERTIFYING_RANK: order.certifyingOfficialRank?.trim() || 'Police Lieutenant Colonel',
    CERTIFYING_POSITION_FIRST_LINE: positionFirstLine,
    CERTIFYING_POSITION_SECOND_LINE: positionSecondLine,
    DISTRIBUTION: order.distribution?.trim() || 'A'
  }).replace('<!--TDS_BODY-->', () => bodies + description);
  parts['word/document.xml'] = strToU8(xml);
  return Buffer.from(zipSync(parts));
};
