import { BMI_HI } from './tool-locales.data';

export const CALCULATOR_USAGE = {
  '/calculators/basic': 'Basic Calculator',
  '/calculators/bmi': 'BMI Calculator',
  [BMI_HI]: 'BMI Calculator (Hindi)',
  '/calculators/percentage': 'Percentage Calculator',
  '/calculators/emi': 'EMI Calculator',
  '/calculators/age': 'Age Calculator',
  '/calculators/gst': 'GST Calculator',
  '/calculators/discount': 'Discount Calculator',
  '/calculators/sip': 'SIP Calculator',
  '/calculators/cgpa': 'CGPA Calculator',
  '/calculators/loan': 'Loan Calculator',
  '/calculators/date': 'Date Calculator',
} as const;

export function isCalculatorPath(path: unknown): path is keyof typeof CALCULATOR_USAGE {
  return typeof path === 'string' && Object.hasOwn(CALCULATOR_USAGE, path);
}
