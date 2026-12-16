/** Splits an annual CTC into monthly pay, the way most Indian salary structures do. */
export function monthlySplit(annualCtc) {
  const monthly = annualCtc / 12;
  const basic = Math.round(monthly * 0.4);
  const hra = Math.round(basic * 0.4);
  const employerPf = Math.round(Math.min(basic, 15000) * 0.12);
  const special = Math.round(monthly - basic - hra - employerPf);
  return { annualCtc, basic, hra, special, employerPf, gross: basic + hra + special };
}

