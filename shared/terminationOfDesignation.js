const text = value => String(value ?? '').trim();
export const TDS_TEMPLATE_KEY = 'pnp-itms-termination-of-designation';
export const TDS_TEMPLATE_VERSION = '1.0.0';

// Shared by the browser draft and the retained Word template.
export const getTerminationDesignationSlots = (order, person, formatDate) => {
  const data = order.purposeData || {};
  const personnel = [person.rank, person.fullName, person.badgeNo].map(text).filter(Boolean).join(' ');
  const designation = text(data.designation || person.designation);
  const unit = text(data.assignedUnit || person.unit);
  const originalOrder = text(data.originalDesignationOrder);
  const originalDate = formatDate(data.originalDesignationOrderDate);
  const series = originalOrder.match(/^ITMS-(GO|SO|LO)-/i)?.[1]?.toUpperCase();
  const seriesLabel = { GO: 'General Orders', SO: 'Special Orders', LO: 'Letter Orders' }[series] || 'General Orders';
  const reference = originalOrder
    ? `ITMS ${seriesLabel} Number ${originalOrder}${originalDate ? ` dated ${originalDate}` : ''}`
    : '';

  return {
    PERSONNEL: `${personnel} `,
    DESIGNATION: [designation ? `as ${designation}` : '', unit].filter(Boolean).join(', '),
    REFERENCE_PREFIX: reference ? ', as published in ' : '',
    REFERENCE: reference,
    EFFECTIVE_DATE: formatDate(order.effectiveDate || order.issuedDate)
  };
};
