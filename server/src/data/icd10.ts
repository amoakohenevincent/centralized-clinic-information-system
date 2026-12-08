export interface Icd10Entry {
  code: string;
  description: string;
  category: string;
}

/**
 * Validated academic demonstration subset of WHO ICD-10 clinical codes
 * relevant to a Ghanaian university campus primary healthcare clinic.
 */
export const ICD10_DATASET: Icd10Entry[] = [
  { code: 'B50.9', description: 'Plasmodium falciparum malaria, unspecified', category: 'Infectious' },
  { code: 'B54', description: 'Unspecified malaria', category: 'Infectious' },
  { code: 'A01.0', description: 'Typhoid fever', category: 'Infectious' },
  { code: 'A09', description: 'Infectious gastroenteritis and colitis, unspecified', category: 'Infectious' },
  { code: 'J00', description: 'Acute nasopharyngitis (common cold)', category: 'Respiratory' },
  { code: 'J02.9', description: 'Acute pharyngitis, unspecified', category: 'Respiratory' },
  { code: 'J03.9', description: 'Acute tonsillitis, unspecified', category: 'Respiratory' },
  { code: 'J06.9', description: 'Acute upper respiratory infection, unspecified', category: 'Respiratory' },
  { code: 'J20.9', description: 'Acute bronchitis, unspecified', category: 'Respiratory' },
  { code: 'J45.9', description: 'Asthma, unspecified', category: 'Respiratory' },
  { code: 'K29.7', description: 'Gastritis, unspecified', category: 'Digestive' },
  { code: 'K21.9', description: 'Gastro-esophageal reflux disease without esophagitis', category: 'Digestive' },
  { code: 'K59.0', description: 'Constipation', category: 'Digestive' },
  { code: 'I10', description: 'Essential (primary) hypertension', category: 'Cardiovascular' },
  { code: 'E11.9', description: 'Type 2 diabetes mellitus without complications', category: 'Endocrine' },
  { code: 'D50.9', description: 'Iron deficiency anemia, unspecified', category: 'Hematologic' },
  { code: 'G43.9', description: 'Migraine, unspecified', category: 'Neurologic' },
  { code: 'R51', description: 'Headache', category: 'Symptoms' },
  { code: 'R50.9', description: 'Fever, unspecified', category: 'Symptoms' },
  { code: 'R10.4', description: 'Other and unspecified abdominal pain', category: 'Symptoms' },
  { code: 'N39.0', description: 'Urinary tract infection, site not specified', category: 'Genitourinary' },
  { code: 'N94.6', description: 'Dysmenorrhea, unspecified', category: 'Genitourinary' },
  { code: 'L30.9', description: 'Dermatitis, unspecified', category: 'Dermatologic' },
  { code: 'H10.9', description: 'Unspecified conjunctivitis', category: 'Ophthalmic' },
  { code: 'M54.5', description: 'Low back pain', category: 'Musculoskeletal' },
  { code: 'S93.4', description: 'Sprain of ankle', category: 'Injury' },
  { code: 'F41.9', description: 'Anxiety disorder, unspecified', category: 'Mental Health' },
  { code: 'Z00.0', description: 'General adult medical examination', category: 'Preventive' },
];

export function findIcd10ByCode(code: string): Icd10Entry | undefined {
  const normalized = code.trim().toUpperCase();
  return ICD10_DATASET.find((item) => item.code.toUpperCase() === normalized);
}
