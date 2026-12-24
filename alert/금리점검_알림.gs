/**
 * 금리 수집 점검·이메일 알림 (구글 Apps Script)
 *
 * 평일 12:30·18:30(한국시간)에 전용 시트의 은행별 탭을 열어 오늘 줄을 확인하고,
 *   - 오늘 줄이 아예 없거나(예약 실행 누락·지연, 스크립트 오류)
 *   - 금리 칸이 하나라도 비어 있으면
 * 시트 주인(이 스크립트를 승인한 구글 계정)에게 메일을 보낸다.
 *
 * GitHub 쪽 실행이 통째로 빠지는 날(2026-12-15)도 잡으려고 GitHub가 아니라 구글에서 돈다.
 * 받는 주소는 코드에 적지 않고 승인한 계정 주소를 쓰므로 저장소에 개인정보가 남지 않는다.
 *
 * 설치: 시트 메뉴 [확장 프로그램] → [Apps Script] → 이 파일 내용 붙여넣기 → 저장
 *       → 위쪽 함수 목록에서 setup 선택 후 [실행] → 권한 승인 (자세한 순서는 README_알림설정.md)
 */

const SPREADSHEET_ID = '1f8-oqT8fk2g--OwOvlfK-srKzkX-Zz11sWY1Fv6C_yc';
const TABS = ['카카오뱅크', '케이뱅크', '토스뱅크'];
const TZ = 'Asia/Seoul';
const ACTIONS_URL = 'https://github.com/alraasgga-design/auto_rate-scrapping-bot/actions';

/** 처음 한 번만 실행: 기존 알림 예약을 지우고 평일 점검 예약 두 개를 만든다. */
function setup() {
  ScriptApp.getProjectTriggers()
    .filter(t => ['middayCheck', 'finalCheck'].includes(t.getHandlerFunction()))
    .forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('middayCheck').timeBased().everyDays(1).atHour(12).nearMinute(30).inTimezone(TZ).create();
  ScriptApp.newTrigger('finalCheck').timeBased().everyDays(1).atHour(18).nearMinute(30).inTimezone(TZ).create();
  Logger.log('예약 완료: 평일 12:30 중간 점검, 18:30 최종 점검. 알림 받는 주소: ' + recipient_());
}

/** 12:30 점검: 오전 예약 4회(08:17~11:47)가 지난 뒤 */
function middayCheck() { run_('중간 점검(12:30)'); }

/** 18:30 점검: 마지막 예약(17:37)까지 지난 뒤. 이때도 비어 있으면 손으로 채워야 함 */
function finalCheck() { run_('최종 점검(18:30)'); }

/** 메일이 실제로 오는지 확인용. 문제 유무와 상관없이 지금 상태를 한 통 보낸다. */
function testEmail() {
  const problems = findProblems_(today_());
  send_('[금리봇 시험] 알림 메일 시험 발송', body_('시험 발송', today_(), problems.length ? problems : ['(현재 문제 없음)']));
}

function run_(label) {
  const now = new Date();
  const dow = Number(Utilities.formatDate(now, TZ, 'u')); // 1=월 … 7=일
  if (dow >= 6) return; // 주말은 수집하지 않으므로 점검도 쉼
  const today = today_();
  const problems = findProblems_(today);
  if (!problems.length) return;
  send_(`[금리봇] ${today} 금리 수집 안 됨 · ${label}`, body_(label, today, problems));
}

/** 오늘 줄이 없는 탭, 비어 있는 칸(머리글 이름)을 문장 목록으로 돌려준다. */
function findProblems_(today) {
  const ss = SpreadsheetApp.openById(SPREADSHEET_ID);
  const out = [];
  TABS.forEach(tab => {
    const ws = ss.getSheetByName(tab);
    if (!ws) { out.push(`${tab}: 탭이 없음`); return; }
    const values = ws.getDataRange().getDisplayValues();
    const header = values[0].filter(h => h !== '');
    const row = values.find(r => normDate_(r[0]) === today);
    if (!row) { out.push(`${tab}: 오늘 줄이 없음 (수집 자체가 안 됨)`); return; }
    const blanks = header.slice(1).filter((name, i) => String(row[i + 1] || '').trim() === '');
    if (blanks.length) out.push(`${tab}: 빈칸 ${blanks.length}개 → ${blanks.join(', ')}`);
  });
  return out;
}

function body_(label, today, problems) {
  return [
    `${today} ${label} 결과, 아래 금리가 시트에 기록되지 않았습니다.`,
    '',
    ...problems.map(p => '· ' + p),
    '',
    '확인할 곳',
    '· 시트: https://docs.google.com/spreadsheets/d/' + SPREADSHEET_ID,
    '· 실행 기록(GitHub Actions): ' + ACTIONS_URL,
    '',
    '중간 점검 뒤에도 오후 예약 실행이 빈칸을 채울 수 있습니다. 바로 채우려면 Actions에서 [Run workflow]로 수동 실행하세요.',
    '18:30 최종 점검 메일은 그날 자동 수집이 더는 없다는 뜻입니다.',
  ].join('\n');
}

function send_(subject, body) {
  MailApp.sendEmail(recipient_(), subject, body);
}

function recipient_() {
  return Session.getEffectiveUser().getEmail();
}

function today_() {
  return Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd');
}

/** 날짜 칸이 '2026-12-24', '2026. 12. 24' 등 어떤 형식으로 보여도 yyyy-MM-dd로 맞춘다. */
function normDate_(s) {
  const m = String(s).match(/(\d{4})\D+(\d{1,2})\D+(\d{1,2})/);
  return m ? `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}` : '';
}
