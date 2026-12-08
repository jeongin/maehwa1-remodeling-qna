import { state, $ } from './core.js';
import { UNITS } from './loan-data.js';

/** 취득일이 10월 15일 이전이면 종전자산 70%, 이후면 종후자산 40%. */
const BEFORE_RATE = 0.7;
const AFTER_RATE = 0.4;

const won = n => Math.floor(n).toLocaleString('ko-KR') + '원';
const find = (dong, ho) => UNITS.find(u => u.dong === dong && u.ho === ho);

function result(unit, early) {
  const base = early ? unit.before : unit.after;
  const rate = early ? BEFORE_RATE : AFTER_RATE;
  return `
    <div class="loan-row"><span>${early ? '종전자산' : '종후자산'}</span><b>${won(base)}</b></div>
    <div class="loan-row"><span>적용 비율</span><b>${rate * 100}%</b></div>
    <div class="loan-total"><span>최대 이주비 한도(예상)</span><b>${won(base * rate)}</b></div>`;
}

function render() {
  const dong = $('loanDong').value.trim();
  const ho = $('loanHo').value.trim();
  const early = document.querySelector('input[name="loanBuy"]:checked').value === 'early';
  const unit = find(dong, ho);
  $('loanResult').innerHTML = unit
    ? result(unit, early)
    : `<div class="empty-state"><p>${dong && ho ? '해당 호수의 자료가 아직 없습니다.' : '동·호수를 입력하세요.'}</p></div>`;
}

/** 로그인 상태가 바뀔 때 호출. 조합원은 본인 호수로 고정, 관리자는 자유 입력. */
export function syncLoan() {
  const locked = !state.isAdmin && !!state.dong;
  $('loanDong').value = state.dong;
  $('loanHo').value = state.ho;
  $('loanDong').disabled = $('loanHo').disabled = locked;
  render();
}

export function initLoan() {
  $('panel-loan').addEventListener('input', render);
  $('panel-loan').addEventListener('change', render);
}
