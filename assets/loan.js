import { state, $ } from './core.js';
import { getDoc, doc } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { db } from './core.js';

/** 취득일이 2025-10-15 이전이면 종전자산 70%, 이후면 종후자산 40%. */
const BEFORE_RATE = 0.7;
const AFTER_RATE = 0.4;

const won = n => Math.floor(n).toLocaleString('ko-KR') + '원';

function result(unit, early) {
  const base = early ? unit.before : unit.after;
  const rate = early ? BEFORE_RATE : AFTER_RATE;
  return `
    <div class="loan-row"><span>${early ? '종전자산' : '종후자산'}</span><b>${won(base)}</b></div>
    <div class="loan-row"><span>적용 비율</span><b>${rate * 100}%</b></div>
    <div class="loan-total"><span>최대 이주비 한도(예상)</span><b>${won(base * rate)}</b></div>`;
}

const msg = t => `<div class="empty-state"><p>${t}</p></div>`;
let seq = 0;

async function render() {
  const dong = $('loanDong').value.trim();
  const ho = $('loanHo').value.trim();
  const early = document.querySelector('input[name="loanBuy"]:checked').value === 'early';
  if (!dong || !ho) { $('loanResult').innerHTML = msg('동·호수를 입력하세요.'); return; }
  const mine = ++seq;
  let unit = null;
  try {
    const snap = await getDoc(doc(db, 'loan_units', `${dong}-${ho}`));
    unit = snap.exists() ? snap.data() : null;
  } catch (e) {
    if (mine === seq) $('loanResult').innerHTML = msg('자료를 불러오지 못했습니다.');
    return;
  }
  if (mine !== seq) return;
  $('loanResult').innerHTML = unit ? result(unit, early) : msg('해당 호수의 자료가 아직 없습니다.');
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
