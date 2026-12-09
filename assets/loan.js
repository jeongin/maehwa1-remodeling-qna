import { state, $ } from './core.js';
import { getDoc, doc } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { db } from './core.js';

/** 취득일이 2025-10-15 이전이면 LTV 70%, 이후면 40%. 기준 금액은 둘 다 종전자산. */
const BEFORE_LTV = 70; // %
const AFTER_LTV = 40;
const MAX_LIMIT = 600000000; // 규제지역 이주비 대출 총한도

const won = n => Math.floor(n).toLocaleString('ko-KR') + '원';

function result(unit, early) {
  const base = unit.before;
  const ltv = early ? BEFORE_LTV : AFTER_LTV;
  const raw = Math.floor(base * ltv / 100); // 소수 연산 오차를 피해 정수로 계산
  return `
    <div class="loan-row"><span>종전자산</span><b>${won(base)}</b></div>
    <div class="loan-row"><span>LTV</span><b>${ltv}%</b></div>
    ${raw > MAX_LIMIT ? `<div class="loan-row"><span>비율 적용 금액</span><b>${won(raw)}</b></div>
    <div class="loan-row"><span>총한도 제한</span><b>${won(MAX_LIMIT)}</b></div>` : ''}
    <div class="loan-total"><span>기본 이주비 한도(예상)</span><b>${won(Math.min(raw, MAX_LIMIT))}</b></div>`;
}

const msg = t => `<div class="empty-state"><p>${t}</p></div>`;
let seq = 0;
let loaded = null; // { key, unit } — 라디오를 바꿀 때는 다시 읽지 않고 이 값으로 계산한다.

function paint() {
  if (!loaded) return;
  const early = document.querySelector('input[name="loanBuy"]:checked').value === 'early';
  $('loanResult').innerHTML = loaded.unit ? result(loaded.unit, early) : msg('해당 호수의 자료가 아직 없습니다.');
}

async function load() {
  const dong = $('loanDong').value.trim();
  const ho = $('loanHo').value.trim();
  if (!dong || !ho) { loaded = null; $('loanResult').innerHTML = msg('동·호수를 입력하세요.'); return; }
  const key = `${dong}-${ho}`;
  if (loaded?.key === key) { paint(); return; }
  const mine = ++seq;
  try {
    const snap = await getDoc(doc(db, 'loan_units', key));
    if (mine !== seq) return;
    loaded = { key, unit: snap.exists() ? snap.data() : null };
  } catch (e) {
    if (mine === seq) { loaded = null; $('loanResult').innerHTML = msg('자료를 불러오지 못했습니다.'); }
    return;
  }
  paint();
}

/** 로그인 상태가 바뀔 때 호출. 조합원은 본인 호수로 고정, 관리자만 동·호수를 입력한다. */
export function syncLoan() {
  const admin = state.isAdmin;
  $('loanInputs').hidden = !admin;
  $('loanWho').hidden = admin || !state.dong;
  $('loanWho').textContent = `${state.dong}동 ${state.ho}호`;
  $('loanDong').value = state.dong;
  $('loanHo').value = state.ho;
  loaded = null;
  load();
}

export function initLoan() {
  $('loanInputs').addEventListener('input', load);
  document.querySelectorAll('input[name="loanBuy"]').forEach(r => r.addEventListener('change', paint));
}
