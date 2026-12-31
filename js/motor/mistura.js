// Mistura de medo e tristeza para desenhar: a parte de cada uma é elevada a REALCE e volta a somar o mesmo.
// Com 5: 60/40 passa a 88/12 e 55/45 a 73/27. É contínuo (sem saltos quando a análise ao vivo muda) e 50/50 fica igual.
export const REALCE = 5;

export function destacar(m) {
  if (!(m.medo > 0 && m.tristeza > 0)) return m;
  const soma = m.medo + m.tristeza, a = m.medo ** REALCE, b = m.tristeza ** REALCE;
  return { ...m, medo: soma * a / (a + b), tristeza: soma * b / (a + b) };
}
