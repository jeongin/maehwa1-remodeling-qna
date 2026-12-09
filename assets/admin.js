import { collection, getDocs }
  from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { getFunctions, httpsCallable }
  from "https://www.gstatic.com/firebasejs/10.12.2/firebase-functions.js";
import { app, db, state, $, esc, fmt } from './core.js';

let roster = [];

export async function loadRoster() {
  if (!state.isAdmin) return;
  try {
    const snap = await getDocs(collection(db, 'users'));
    roster = snap.docs.map(d => d.data())
      .sort((a, b) => (+a.dong - +b.dong) || (+a.ho - +b.ho));
  } catch (e) {
    roster = [];
    $('rosterStats').textContent = '명부를 불러오지 못했습니다: ' + e.message;
    return;
  }
  renderRoster();
}

function renderRoster() {
  const q = $('rosterSearch').value.trim();
  const list = q ? roster.filter(r => `${r.dong}-${r.ho}`.includes(q)) : roster;
  const pending = roster.filter(r => r.pwChanged !== true).length;
  $('rosterStats').textContent =
    `등록 ${roster.length}세대 · 비밀번호 미변경 ${pending}세대 · 표시 ${list.length}세대`;
  $('rosterList').innerHTML = list.length
    ? list.map(r => `<div class="roster-row">
        <span class="roster-unit">${esc(r.dong)}동 ${esc(r.ho)}호</span>
        <span class="status ${r.pwChanged ? 'answered' : 'pending'}">${r.pwChanged ? '변경완료' : '초기 비번'}</span>
        <span class="qa-date">${fmt(r.createdAt)}</span>
      </div>`).join('')
    : `<div class="empty-state"><p>표시할 세대가 없습니다.</p></div>`;
}

/** 비밀번호 변경은 서버에서만 가능하다. 지역은 Storage 와 맞춘다. */
const resetPassword = httpsCallable(getFunctions(app, 'asia-northeast3'), 'resetResidentPassword');

function initReset() {
  const box = $('resetBox');
  box.innerHTML = `
    <label>조합원 비밀번호 초기화</label>
    <div class="gate-row">
      <input type="text" id="rsDong" class="form-control" inputmode="numeric" placeholder="동">
      <input type="text" id="rsHo" class="form-control" inputmode="numeric" placeholder="호수">
    </div>
    <input type="text" id="rsPw" class="form-control" style="margin-top:10px"
      placeholder="새 비밀번호 (4자 이상, 보통 휴대폰 뒷 4자리)">
    <div class="attach-hint" style="margin-top:8px">초기화하면 그 세대는 다음 입장 때 비밀번호를 다시 정하게 됩니다.</div>
    <div class="admin-actions"><button class="btn-primary" id="rsBtn">초기화 실행</button></div>
    <div class="admin-log" id="rsLog"></div>`;

  ['rsDong', 'rsHo'].forEach(id => $(id).addEventListener('input', e => {
    const digits = e.target.value.replace(/\D/g, '');
    if (digits !== e.target.value) e.target.value = digits;
  }));

  $('rsBtn').addEventListener('click', async () => {
    const dong = $('rsDong').value.trim();
    const ho = $('rsHo').value.trim();
    const password = $('rsPw').value.trim();
    const btn = $('rsBtn');
    const say = (msg, bad) => {
      $('rsLog').textContent = msg;
      $('rsLog').className = 'admin-log' + (bad ? ' bad' : ' ok');
    };
    if (!dong || !ho || password.length < 4) {
      say('동·호수와 4자 이상의 새 비밀번호를 입력해주세요.', true); return;
    }
    if (!confirm(`${dong}동 ${ho}호의 비밀번호를 초기화합니다.\n그 세대의 현재 로그인도 끊깁니다. 진행할까요?`)) return;
    btn.disabled = true;
    say('처리 중...');
    try {
      const res = await resetPassword({ dong, ho, password });
      say(`${res.data.unit} 초기화 완료. 새 비밀번호를 본인에게 전달하세요.`);
      $('rsPw').value = '';
      loadRoster();
    } catch (e) {
      say(e.message || '초기화에 실패했습니다.', true);
    }
    btn.disabled = false;
  });
}

export function initAdmin() {
  initReset();
  $('rosterSearch').addEventListener('input', renderRoster);
}
