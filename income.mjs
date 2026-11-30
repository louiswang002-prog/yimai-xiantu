import {adventureTerms} from './adventure-rules.mjs';

export function creditIncome(state,earned,now) {
  const buffer = adventureTerms(Math.floor(state.realm / 3) + 1).fee;
  const owed = state.owed ?? 0;
  const debt = state.debt ?? 0;
  const balance = state.spiritStones + earned;
  if (![earned,state.spiritStones,owed,debt,balance].every(n=>Number.isSafeInteger(n) && n>=0)) {
    throw new Error('余额或欠款异常');
  }
  const arrearsPayment = Math.min(owed,Math.max(0,balance-buffer));
  const available = balance - arrearsPayment;
  const day = Math.floor(now / 86400000);
  const canPayDebt = debt > 0 && earned > 0 && day > (state.debtPaymentDay ?? -1);
  const debtPayment = canPayDebt ? Math.min(debt,Math.floor(Math.max(0,available-buffer)/5)) : 0;
  state.spiritStones = available-debtPayment;
  state.owed = owed-arrearsPayment;
  state.debt = debt-debtPayment;
  if (debtPayment > 0) state.debtPaymentDay = day;
}
