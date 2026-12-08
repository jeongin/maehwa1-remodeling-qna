import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth, createUserWithEmailAndPassword, signOut, deleteUser }
  from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { collection, getDocs, doc, setDoc, serverTimestamp, writeBatch }
  from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { getFunctions, httpsCallable }
  from "https://www.gstatic.com/firebasejs/10.12.2/firebase-functions.js";
import { app, db, state, firebaseConfig, RESIDENT_DOMAIN, PW_PREFIX, $, esc, fmt } from './core.js';

// 계정을 만들면 그 계정으로 로그인되어 버린다. 보조 앱에서 만들어
// 관리자의 현재 세션이 끊기지 않게 한다.
let worker = null;
function workerAuth() {
  if (!worker) worker = getAuth(initializeApp(firebaseConfig, 'resident-writer'));
  return worker;
}

function parseCsv(text) {
  const lines = text.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  if (!lines.length) throw new Error('내용이 비어 있습니다.');
  if (/dong|동/i.test(lines[0]) && !/^\d/.test(lines[0])) lines.shift();
  return lines.map((line, i) => {
    const [dong, ho, password] = line.split(/[,\t]/).map(v => (v || '').trim());
    if (!/^\d{1,5}$/.test(dong || '') || !/^\d{1,5}$/.test(ho || '') || !password || password.length < 4) {
      throw new Error(`${i + 1}번째 줄 형식 오류: "${line}"\n동,호수,비밀번호(4자 이상) 순서로 입력해주세요.`);
    }
    return { dong, ho, password };
  });
}

function readInput() {
  const text = $('csvText').value.trim();
  if (text) return Promise.resolve(text);
  const file = $('csvFile').files[0];
  if (!file) return Promise.reject(new Error('CSV 파일을 선택하거나 내용을 붙여넣어주세요.'));
  return file.text();
}

const log = html => { $('csvLog').innerHTML = html; };

async function check() {
  try {
    const rows = parseCsv(await readInput());
    log(`<span class="ok">✓ ${rows.length}세대 확인. 형식 이상 없습니다.</span>`);
  } catch (e) {
    log(`<span class="bad">✕ ${esc(e.message)}</span>`);
  }
}

async function run() {
  let rows;
  try {
    rows = parseCsv(await readInput());
  } catch (e) {
    log(`<span class="bad">✕ ${esc(e.message)}</span>`);
    return;
  }
  if (!confirm(`${rows.length}세대의 계정을 등록합니다. 진행할까요?`)) return;

  const btn = $('csvRunBtn');
  btn.disabled = true;
  const wa = workerAuth();
  const gap = Math.max(0, Number($('csvDelay').value) || 0);
  let created = 0, exists = 0, i = 0;
  let throttled = false;
  const failures = [];

  for (; i < rows.length; i++) {
    const { dong, ho, password } = rows[i];
    log(`등록 중... ${i + 1} / ${rows.length}<br>신규 ${created} · 기존 ${exists} · 실패 ${failures.length}`);
    if (i > 0 && gap) await new Promise(r => setTimeout(r, gap));
    try {
      const cred = await createUserWithEmailAndPassword(
        wa, `${dong}-${ho}@${RESIDENT_DOMAIN}`, PW_PREFIX + password);
      try {
        await setDoc(doc(db, 'users', cred.user.uid), {
          dong, ho, pwChanged: false, createdAt: serverTimestamp()
        });
      } catch (e2) {
        // 명부 없는 계정은 아무것도 못 하므로 계정째 되돌린다.
        await deleteUser(cred.user).catch(() => {});
        throw e2;
      }
      created++;
    } catch (e) {
      if (e.code === 'auth/email-already-in-use') { exists++; continue; }
      // 쿼터에 걸리면 남은 건 어차피 전부 실패한다. 헛되이 두드리지 않고 멈춘다.
      if (e.code === 'auth/too-many-requests') { throttled = true; break; }
      failures.push(`${dong}동 ${ho}호 — ${e.code || e.message}`);
    }
  }
  await signOut(wa).catch(() => {});

  const rest = rows.length - i;
  log(`<span class="${throttled ? 'bad' : 'ok'}">${throttled ? '중단됨' : '완료'} — `
    + `신규 ${created}세대, 이미 등록됨 ${exists}세대, 실패 ${failures.length}세대</span>`
    + (throttled ? `<div class="note">Firebase 계정 생성 한도에 걸렸습니다. <strong>남은 ${rest}세대</strong>는 등록되지 않았습니다.<br>
        시간을 두고 같은 CSV 를 다시 올리면 등록된 세대는 건너뛰고 이어서 진행합니다.<br>
        전체 명부처럼 건수가 많으면 tools/import-residents.js 스크립트를 쓰세요. 이 한도가 없습니다.</div>` : '')
    + (exists ? `<div class="note">이미 있는 세대는 건너뛰었습니다. 비밀번호를 초기화하려면 콘솔에서 계정을 삭제한 뒤 다시 올려주세요.</div>` : '')
    + (failures.length ? `<div class="bad">${failures.map(esc).join('<br>')}</div>` : ''));
  btn.disabled = false;
  loadRoster();
}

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

/** 이주비 계산 자료 저장. 같은 호수는 덮어쓴다. */
function initLoanUpload() {
  $('loanUpBtn').addEventListener('click', async () => {
    const say = (m, bad) => { $('loanUpLog').textContent = m; $('loanUpLog').className = 'admin-log ' + (bad ? 'bad' : 'ok'); };
    const lines = $('loanCsv').value.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
    if (lines.length && !/^\d/.test(lines[0])) lines.shift();
    const rows = [];
    for (const [i, line] of lines.entries()) {
      const [dong, ho, before, after] = line.split(/[,\t]/).map(v => (v || '').trim().replace(/,/g, ''));
      if (!/^\d{1,5}$/.test(dong) || !/^\d{1,5}$/.test(ho) || !(+before > 0) || !(+after > 0)) {
        say(`${i + 1}번째 줄 형식 오류: "${line}"`, true); return;
      }
      rows.push({ dong, ho, before: +before, after: +after });
    }
    if (!rows.length) { say('내용이 비어 있습니다.', true); return; }
    if (!confirm(`${rows.length}세대의 자료를 저장합니다. 이미 있는 호수는 덮어씁니다.`)) return;
    try {
      for (let i = 0; i < rows.length; i += 400) {
        const batch = writeBatch(db);
        rows.slice(i, i + 400).forEach(r => batch.set(doc(db, 'loan_units', `${r.dong}-${r.ho}`), r));
        await batch.commit();
      }
      say(`${rows.length}세대 저장 완료.`);
    } catch (e) { say(e.message, true); }
  });
}

export function initAdmin() {
  initReset();
  initLoanUpload();
  $('csvCheckBtn').addEventListener('click', check);
  $('csvRunBtn').addEventListener('click', run);
  $('rosterSearch').addEventListener('input', renderRoster);
}
