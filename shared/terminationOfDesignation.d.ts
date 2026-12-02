export declare const TDS_TEMPLATE_KEY: 'pnp-itms-termination-of-designation';
export declare const TDS_TEMPLATE_VERSION: '1.0.0';
export declare const getTerminationDesignationSlots: (
  order: {
    purposeData?: Record<string, unknown>;
    effectiveDate?: string;
    issuedDate?: string;
  },
  person: { rank?: string; fullName?: string; badgeNo?: string; designation?: string; unit?: string },
  formatDate: (value?: string) => string
) => {
  PERSONNEL: string;
  DESIGNATION: string;
  REFERENCE_PREFIX: string;
  REFERENCE: string;
  EFFECTIVE_DATE: string;
};
