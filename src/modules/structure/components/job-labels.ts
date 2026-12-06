// Fixed labels for operational job types; stored identifiers remain unchanged.
export const JOB_TYPE_LABELS: Readonly<Record<string, string>> = {
  bill_generation: 'Bill Generation',
  bill_email: 'Bill Email',
  csv_import_units: 'Unit CSV Import',
  csv_import_residents: 'Resident CSV Import',
  export: 'Export',
};
