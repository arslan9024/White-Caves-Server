export type ReraFormCode = 'FORM_A' | 'FORM_B' | 'FORM_F' | 'FORM_I';

export function validateReraFormsCompleteness(
  dealType: 'SALE' | 'RENT' | 'COBROKE',
  presentForms: ReraFormCode[],
): { complete: boolean; missing: ReraFormCode[] } {
  const required: ReraFormCode[] =
    dealType === 'COBROKE'
      ? ['FORM_A', 'FORM_B', 'FORM_F', 'FORM_I']
      : dealType === 'SALE'
      ? ['FORM_A', 'FORM_B', 'FORM_F']
      : ['FORM_A'];

  const set = new Set(presentForms);
  const missing = required.filter((form: any) => !set.has(form));
  return { complete: missing.length === 0, missing };
}
