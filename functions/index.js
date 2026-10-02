/**
 * 관리자 전용 조합원 비밀번호 초기화.
 *
 * 클라이언트 SDK 는 남의 비밀번호를 바꿀 수 없어 서버가 필요하다.
 * 호출자가 config/admins 에 있는지 서버에서 다시 확인하므로,
 * 화면을 우회해 직접 호출해도 관리자가 아니면 통과하지 못한다.
 */
const { onCall, HttpsError } = require('firebase-functions/v2/https');
const { initializeApp } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');

initializeApp();

const RESIDENT_DOMAIN = 'resident.maehwa1.kr';
const PW_PREFIX = 'mh1!'; // assets/core.js 의 값과 반드시 같아야 한다

exports.resetResidentPassword = onCall({ region: 'asia-northeast3' }, async (req) => {
  const caller = req.auth && req.auth.token && req.auth.token.email;
  if (!caller) throw new HttpsError('unauthenticated', '로그인이 필요합니다.');

  const db = getFirestore();
  const snap = await db.doc('config/admins').get();
  const admins = (snap.exists && snap.data().emails) || [];
  if (!admins.includes(caller)) {
    throw new HttpsError('permission-denied', '관리자만 사용할 수 있습니다.');
  }

  const dong = String((req.data && req.data.dong) || '').trim();
  const ho = String((req.data && req.data.ho) || '').trim();
  const password = String((req.data && req.data.password) || '');
  if (!/^\d{1,5}$/.test(dong) || !/^\d{1,5}$/.test(ho)) {
    throw new HttpsError('invalid-argument', '동과 호수를 숫자로 입력해주세요.');
  }
  if (password.length < 4) {
    throw new HttpsError('invalid-argument', '새 비밀번호는 4자 이상이어야 합니다.');
  }

  const email = `${dong}-${ho}@${RESIDENT_DOMAIN}`;
  let user;
  try {
    user = await getAuth().getUserByEmail(email);
  } catch {
    throw new HttpsError('not-found', `${dong}동 ${ho}호는 등록되어 있지 않습니다.`);
  }

  await getAuth().updateUser(user.uid, { password: PW_PREFIX + password });
  // 쓰던 기기의 세션이 그대로 남지 않도록 끊는다.
  await getAuth().revokeRefreshTokens(user.uid);
  // pwChanged 를 되돌려 첫 입장에서 다시 바꾸게 한다.
  await db.doc(`users/${user.uid}`).set({
    dong, ho, pwChanged: false,
    resetAt: FieldValue.serverTimestamp(), resetBy: caller
  }, { merge: true });

  return { unit: `${dong}동 ${ho}호` };
});
