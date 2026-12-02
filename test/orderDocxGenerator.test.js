import assert from 'node:assert/strict';
import test from 'node:test';
import mammoth from 'mammoth';
import fs from 'node:fs';
import { strFromU8, unzipSync } from 'fflate';
import { computeOrderSourceHash, formatDocumentOrderNumber, generateOrderDocx } from '../backend/services/orderDocxGenerator.js';
import { isDocxZip } from '../backend/services/orderDocumentStorage.js';

test('generates a reference-based DOCX with order and personnel content', async () => {
  const { buffer, manifest } = await generateOrderDocx({
    id: 'order-travel-1',
    orderNumber: 'ITMS-SO-TR-2026-0001',
    series: 'SO',
    purposeCode: 'TR',
    issuedDate: '2026-09-22',
    subject: 'Official Travel',
    signatory: 'PBGEN TEST CERTIFYING OFFICIAL',
    signatoryRank: 'Police Lieutenant General',
    signatoryTitle: 'Director, ITMS',
    certifyingOfficial: 'COLONEL TEST SIGNATORY',
    certifyingOfficialRank: 'Police Lieutenant Colonel',
    certifyingOfficialPosition: 'Acting Chief, Resource Management Division',
    purposeData: {
      destinations: ['Manila', 'Cebu'],
      travelStartDate: '2026-10-01',
      travelEndDate: '2026-10-03',
      activity: 'ITMS coordination conference'
    },
    personnelSnapshot: [
      { personnelId: 'p-1', role: 'traveler', sequence: 1, rank: 'PSSG', fullName: 'JUAN DELA CRUZ' },
      { personnelId: 'p-2', role: 'driver', sequence: 2, rank: 'PCPL', fullName: 'MARIA SANTOS' }
    ]
  });

  assert.equal(isDocxZip(buffer), true);
  assert.equal(manifest.templateKey, 'pnp-itms-letter-orders');
  assert.equal(manifest.templateVersion, '1.12.0');
  assert.equal(manifest.personnelSnapshot.length, 2);

  const converted = await mammoth.convertToHtml({ buffer });
  assert.match(converted.value, /NUMBER ITMS-SO-TR-2026-0001/);
  assert.doesNotMatch(converted.value, /NUMBER 2026-0001/);
  assert.match(converted.value, /OFFICIAL TRAVEL/i);
  assert.match(converted.value, /JUAN DELA CRUZ/);
  assert.match(converted.value, /MARIA SANTOS/);
  assert.match(converted.value, /PBGEN TEST CERTIFYING OFFICIAL/);
  assert.match(converted.value, /COLONEL TEST SIGNATORY/);
  assert.match(converted.value, /Police Lieutenant Colonel/);
  assert.match(converted.value, /Acting Chief, Resource Management Division/);
  assert.match(converted.value, /Police Lieutenant General/);

  const xml = strFromU8(unzipSync(buffer)['word/document.xml']);
  const letterheadImages = [...xml.matchAll(/<wp:extent cx="(\d+)" cy="(\d+)"\/>/g)]
    .map(([, width, height]) => [Number(width), Number(height)]);
  assert.deepEqual(letterheadImages, [
    [731520, 932688], // PNP: 0.8 x 1.02 inches
    [914400, 914400] // ITMS: 1 x 1 inch
  ]);
  const authorityStart = xml.lastIndexOf('<w:p', xml.indexOf('BY COMMAND'));
  const authorityEnd = xml.indexOf('</w:p>', xml.indexOf('BY COMMAND')) + '</w:p>'.length;
  assert.match(xml.slice(authorityStart, authorityEnd), /<w:jc w:val="center"\/>/, 'the command line is centered');
  const signatureTableStart = xml.indexOf('<w:tbl>', authorityEnd);
  const paragraphsAfterCommand = [...xml.slice(authorityEnd, signatureTableStart).matchAll(/<w:p(?:\s[^>]*)?>[\s\S]*?<\/w:p>/g)].map(match => match[0]);
  assert.equal(paragraphsAfterCommand.length, 4, 'four paragraphs separate the command line from the signature table');
  assert.ok(paragraphsAfterCommand.every(item => !item.includes('<w:r>')), 'all four paragraphs are empty');

  const firstOfficerTableEnd = xml.indexOf('</w:tbl>', signatureTableStart) + '</w:tbl>'.length;
  const firstOfficerTable = xml.slice(signatureTableStart, firstOfficerTableEnd);
  const firstOfficerCells = [...firstOfficerTable.matchAll(/<w:tc(?:\s[^>]*)?>[\s\S]*?<\/w:tc>/g)].map(match => match[0]);
  assert.match(firstOfficerCells[0], /OFFICIAL:/, 'OFFICIAL is in the left cell beside the first officer');
  assert.match(firstOfficerCells[2], /PBGEN TEST CERTIFYING OFFICIAL/, 'the certifying official stays in the upper-right block');
  assert.match(firstOfficerCells[2], /Police Lieutenant General/);
  assert.match(firstOfficerCells[2], /Director, ITMS/);
  assert.doesNotMatch(firstOfficerCells[2], /COLONEL TEST SIGNATORY/);
  const officialIndex = firstOfficerCells[0].indexOf('OFFICIAL:');
  const officialStart = firstOfficerCells[0].lastIndexOf('<w:p', officialIndex);
  const officialEnd = firstOfficerCells[0].indexOf('</w:p>', officialIndex) + '</w:p>'.length;
  assert.match(firstOfficerCells[0].slice(officialStart, officialEnd), /<w:jc w:val="left"\/>/, 'OFFICIAL is left aligned');

  const certifyingTableStart = xml.indexOf('<w:tbl>', firstOfficerTableEnd);
  const paragraphsAfterFirstOfficer = [...xml.slice(firstOfficerTableEnd, certifyingTableStart).matchAll(/<w:p(?:\s[^>]*)?>[\s\S]*?<\/w:p>/g)].map(match => match[0]);
  assert.equal(paragraphsAfterFirstOfficer.length, 2, 'two blank lines separate the officers');
  assert.ok(paragraphsAfterFirstOfficer.every(item => !item.includes('<w:r>')));
  const certifyingTable = xml.slice(certifyingTableStart, xml.indexOf('</w:tbl>', certifyingTableStart) + '</w:tbl>'.length);
  const certifyingCells = [...certifyingTable.matchAll(/<w:tc(?:\s[^>]*)?>[\s\S]*?<\/w:tc>/g)].map(match => match[0]);
  assert.match(certifyingCells[0], /COLONEL TEST SIGNATORY/, 'the signatory stays in the lower-left block');
  assert.doesNotMatch(certifyingCells[0], /PBGEN TEST CERTIFYING OFFICIAL/);
  assert.doesNotMatch(certifyingCells[2], /COLONEL TEST SIGNATORY/);
  const certifyingParagraphs = [...certifyingCells[0].matchAll(/<w:p(?:\s[^>]*)?>[\s\S]*?<\/w:p>/g)].map(match => match[0]);
  assert.equal(certifyingParagraphs.length, 3);
  assert.ok(certifyingParagraphs.every(item => item.includes('<w:ind w:left="720"/>')), 'all certifying officer lines are indented by 0.5 inch');

  const certifyingTableEnd = certifyingTableStart + certifyingTable.length;
  const distributionStart = xml.lastIndexOf('<w:p', xml.indexOf('DISTRIBUTION:', certifyingTableEnd));
  const paragraphsBeforeDistribution = [...xml.slice(certifyingTableEnd, distributionStart).matchAll(/<w:p(?:\s[^>]*)?>[\s\S]*?<\/w:p>/g)].map(match => match[0]);
  assert.equal(paragraphsBeforeDistribution.length, 2, 'two blank lines precede DISTRIBUTION');
  assert.ok(paragraphsBeforeDistribution.every(item => !item.includes('<w:r>')));
});

test('formats document order numbers using only year and sequence', () => {
  assert.equal(formatDocumentOrderNumber('ITMS-GO-RCA-2026-0003'), 'ITMS-GO-RCA-2026-0003');
  assert.equal(formatDocumentOrderNumber('legacy-number'), 'legacy-number');
});

test('renders non-Travel purpose details in the generated document', async () => {
  const { buffer } = await generateOrderDocx({
    id: 'order-designation-1',
    orderNumber: 'ITMS-GO-DES-2026-0002',
    series: 'GO',
    purposeCode: 'DES',
    issuedDate: '2026-09-22',
    subject: 'Designation',
    purposeData: { designation: 'Operations Officer', assignedUnit: 'ITMS Operations Division' },
    personnelSnapshot: [{ personnelId: 'p-1', role: 'affected', sequence: 1, rank: 'PSSG', fullName: 'JUAN DELA CRUZ' }]
  });
  const converted = await mammoth.convertToHtml({ buffer });
  assert.match(converted.value, /Operations Officer/);
  assert.match(converted.value, /ITMS Operations Division/);
});

test('generates an Award-purpose Administrative Order with citation and recipient', async () => {
  const { buffer } = await generateOrderDocx({
    id: 'order-award-1',
    orderNumber: 'ITMS-GO-AW-2026-0001',
    series: 'GO',
    purposeCode: 'AW',
    issuedDate: '2026-09-22',
    subject: 'Medalya Ng Pagkilala',
    purposeData: {
      awardTitle: 'Medalya Ng Pagkilala',
      citation: 'For meritorious service in support of ITMS operations.'
    },
    personnelSnapshot: [
      { personnelId: 'p-award-1', role: 'recipient', sequence: 1, rank: 'PSSG', fullName: 'ALEX REYES' }
    ]
  });

  assert.equal(isDocxZip(buffer), true);
  const converted = await mammoth.convertToHtml({ buffer });
  assert.match(converted.value, /NUMBER ITMS-GO-AW-2026-0001/);
  assert.match(converted.value, /Medalya Ng Pagkilala/);
  assert.match(converted.value, /For meritorious service in support of ITMS operations/);
  assert.match(converted.value, /ALEX REYES/);
  assert.match(converted.value, /Award recipient/i);
});

const terminationOrder = {
  orderNumber: 'ITMS-GO-TDS-2026-0045', series: 'GO', purposeCode: 'TDS',
  issuedDate: '2026-12-02', effectiveDate: '2026-12-03',
  purposeData: {
    designation: 'Assistant Chief', assignedUnit: 'Information Systems Security Division',
    originalDesignationOrder: 'ITMS-GO-DES-2026-108', originalDesignationOrderDate: '2026-03-19',
    reason: 'Legacy reason that is not part of the reference format'
  },
  personnelSnapshot: [{ personnelId: 'p-1', role: 'affected', sequence: 1, rank: 'PLTCOL', fullName: 'JUVENAL A RIMANDO', badgeNo: 'O-16846' }]
};

test('TDS selects the supplied Word template and preserves its non-body package parts', async () => {
  const { buffer, manifest } = await generateOrderDocx(terminationOrder);
  assert.equal(manifest.templateKey, 'pnp-itms-termination-of-designation');
  assert.equal(manifest.templateVersion, '1.0.0');
  const parts = unzipSync(buffer);
  const reference = unzipSync(fs.readFileSync(new URL('../docs/reference-materials/orders/Termination of Designation.docx', import.meta.url)));
  assert.deepEqual(Object.keys(parts).sort(), Object.keys(reference).sort());
  for (const name of Object.keys(reference).filter(name => name !== 'word/document.xml')) {
    assert.deepEqual(parts[name], reference[name], `${name} must stay unchanged`);
  }
  const sourceXml = strFromU8(reference['word/document.xml']);
  const xml = strFromU8(parts['word/document.xml']);
  assert.equal(xml.match(/<w:sectPr[\s\S]*?<\/w:sectPr>/)[0], sourceXml.match(/<w:sectPr[\s\S]*?<\/w:sectPr>/)[0]);
  assert.match(xml, /<w:u w:val="single"\/>/);
  const { value } = await mammoth.extractRawText({ buffer });
  assert.match(value, /NUMBER ITMS-GO-TDS-2026-0045/);
  assert.match(value, /Designation of PLTCOL JUVENAL A RIMANDO O-16846 as Assistant Chief, Information Systems Security Division, ITMS, Philippine National Police, as published in ITMS General Orders Number ITMS-GO-DES-2026-108 dated March 19, 2026, is terminated effective December 3, 2026\./);
  assert.doesNotMatch(value, /relieved from their designation|Legacy reason|\{\{/);
});

test('TDS fills current order fields and repeats the reference paragraph for multiple personnel', async () => {
  const { buffer } = await generateOrderDocx({
    ...terminationOrder, series: 'SO', orderNumber: 'ITMS-SO-TDS-2027-0001', issuedDate: '2027-01-05', effectiveDate: '2027-01-06',
    authorityText: 'BY COMMAND OF THE DIRECTOR:', signatory: 'TEST COMMAND SIGNER', signatoryRank: 'Police General', signatoryTitle: 'Director',
    certifyingOfficial: 'TEST CERTIFIER', certifyingOfficialRank: 'Police Major', certifyingOfficialPosition: 'Chief, Test Division', distribution: 'C',
    description: 'Additional directive <&> with literal {{SIGNATORY}}.',
    purposeData: { designation: 'Deputy <&> Chief', assignedUnit: 'Test Division', originalDesignationOrder: 'ITMS-SO-DES-2026-0021', originalDesignationOrderDate: '2026-11-01' },
    personnelSnapshot: [
      { sequence: 2, rank: 'PCOL', fullName: 'SECOND OFFICER', badgeNo: 'O-002' },
      { sequence: 1, rank: 'PLTCOL', fullName: 'FIRST OFFICER', badgeNo: 'O-001' }
    ]
  });
  const { value } = await mammoth.extractRawText({ buffer });
  assert.match(value, /SPECIAL ORDERS/);
  assert.match(value, /NUMBER ITMS-SO-TDS-2027-0001/);
  assert.match(value, /January 5, 2027/);
  assert.equal((value.match(/Designation of /g) || []).length, 2);
  assert.ok(value.indexOf('FIRST OFFICER') < value.indexOf('SECOND OFFICER'));
  assert.match(value, /FIRST OFFICER O-001 as Deputy <&> Chief, Test Division/);
  assert.match(value, /ITMS Special Orders Number ITMS-SO-DES-2026-0021 dated November 1, 2026, is terminated effective January 6, 2027/);
  for (const field of ['BY COMMAND OF THE DIRECTOR:', 'TEST COMMAND SIGNER', 'Police General', 'TEST CERTIFIER', 'Police Major', 'Chief, Test Division', '“C”']) assert.ok(value.includes(field), field);
  assert.match(value, /Additional directive <&> with literal \{\{SIGNATORY\}\}\./);
  assert.doesNotMatch(value, /RIMANDO|16846|RANDI|AQUINO|March 19|December 3|Resource Management Division/);
});

test('TDS includes badge and designation snapshot changes in the generation source hash', () => {
  const changed = { ...terminationOrder, personnelSnapshot: [{ ...terminationOrder.personnelSnapshot[0], badgeNo: 'O-999' }] };
  assert.notEqual(computeOrderSourceHash(changed), computeOrderSourceHash(terminationOrder));
});
