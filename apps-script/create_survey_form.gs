/**
 * 제주 여행자 불편 조사 설문지를 구글폼으로 한 번에 만드는 Apps Script.
 * 문항 내용은 docs/설문지.md 와 같습니다.
 *
 * 사용법
 *  1. https://script.google.com 에서 [새 프로젝트]를 만든다.
 *  2. 이 파일의 내용을 Code.gs 에 붙여 넣는다.
 *  3. 위쪽 함수 선택 칸에서 createJejuSurveyForm 을 고르고 [실행]을 누른다.
 *  4. 처음 실행할 때 나오는 권한 요청(Google Forms 사용)을 허용한다.
 *  5. 아래쪽 [실행 로그]에 나오는 편집 주소와 응답 주소를 확인한다.
 */

var FORM_TITLE = '제주 여행자 불편 조사 설문지';
var FORM_DESCRIPTION =
  '제주를 여행하면서 겪은 불편을 알아보기 위한 설문입니다. ' +
  '응답에는 약 3분이 걸리며, 답변은 앱 기획에만 사용됩니다.';

// type: single(객관식) / multi(체크박스) / text(장문형)
// max: 체크박스에서 고를 수 있는 최대 개수 (없으면 제한 없음)
// required: 기본값 true
var QUESTIONS = [
  { type: 'single', title: 'Q1. 연령대를 선택해 주세요.',
    options: ['10대 이하', '20대', '30대', '40대', '50대', '60대 이상'] },
  { type: 'single', title: 'Q2. 이번(또는 가장 최근) 제주 여행은 누구와 함께했나요?',
    options: ['혼자', '연인·부부', '가족(아이 동반)', '가족(성인만)', '친구·동료', '기타'] },
  { type: 'single', title: 'Q3. 제주에서 가장 많이 이용한 이동 수단은 무엇인가요?',
    options: ['렌터카', '시내·시외버스', '택시', '투어 버스·패키지 차량', '자전거·전동 킥보드·도보', '기타'] },
  { type: 'multi', title: 'Q4. 이동하면서 겪은 불편을 모두 골라 주세요. (복수 선택)',
    options: [
      '버스 배차 간격이 길거나 노선을 파악하기 어려웠다',
      '택시를 잡기 어렵거나 오래 기다렸다',
      '관광지 주차 공간이 부족했다',
      '지도 앱의 길 안내나 소요 시간이 실제와 달랐다',
      '렌터카 예약·인수·반납 과정이 번거로웠다',
      '특별히 불편하지 않았다'] },
  { type: 'single', title: 'Q5. 여행 정보(장소, 맛집, 일정)는 주로 어디에서 얻었나요?',
    options: ['포털 검색·지도 앱', '블로그·후기 사이트', 'SNS(인스타그램, 유튜브 등)', '지인 추천', '여행 앱·예약 플랫폼', '기타'] },
  { type: 'multi', title: 'Q6. 정보를 찾을 때 겪은 불편을 모두 골라 주세요. (복수 선택)',
    options: [
      '정보가 여러 곳에 흩어져 있어 모으기 힘들었다',
      '후기가 광고 같아 믿기 어려웠다',
      '영업시간·휴무일이 실제와 달랐다',
      '가격이나 대기 시간을 미리 알 수 없었다',
      '외국어 안내가 부족했다',
      '특별히 불편하지 않았다'] },
  { type: 'single', title: 'Q7. 날씨가 갑자기 바뀌어 일정을 바꿔야 했던 적이 있다면, 대안을 찾기가 얼마나 어려웠나요?',
    options: ['매우 쉬웠다', '쉬웠다', '보통이었다', '어려웠다', '매우 어려웠다', '일정을 바꾼 적이 없다'] },
  { type: 'multi', title: 'Q8. 예약·결제 과정에서 겪은 불편을 모두 골라 주세요. (복수 선택)',
    options: [
      '식당·카페 대기 줄이 길어 시간을 많이 썼다',
      '예약이 필요한 곳을 미리 알지 못했다',
      '숙소·체험·입장권을 여러 앱에서 따로 예약해야 했다',
      '취소·환불 규정을 이해하기 어려웠다',
      '특별히 불편하지 않았다'] },
  { type: 'multi', max: 2, title: 'Q9. 여행 앱에 있다면 가장 도움이 될 것 같은 기능을 두 가지 골라 주세요. (2개 선택)',
    options: [
      '실시간 버스·택시 정보와 이동 경로 안내',
      '관광지 주차 가능 여부와 혼잡도 알림',
      '날씨에 맞춘 일정 추천(비 오는 날 대체 코스 등)',
      '영업시간·대기 상황 실시간 확인',
      '예약·결제 통합 관리',
      '외국어 안내·통역'] },
  { type: 'text', required: false,
    title: 'Q10. 제주 여행 중 가장 불편했던 순간과, 그때 어떤 도움이 있었으면 좋았을지 자유롭게 적어 주세요.' }
];

function createJejuSurveyForm() {
  var form = FormApp.create(FORM_TITLE);
  form.setDescription(FORM_DESCRIPTION);
  form.setConfirmationMessage('소중한 의견 감사합니다! 제주 여행자를 위한 앱을 만드는 데 큰 힘이 됩니다.');

  QUESTIONS.forEach(function (q) {
    var item;
    if (q.type === 'single') {
      item = form.addMultipleChoiceItem();
      item.setChoices(q.options.map(function (text) { return item.createChoice(text); }));
    } else if (q.type === 'multi') {
      item = form.addCheckboxItem();
      item.setChoices(q.options.map(function (text) { return item.createChoice(text); }));
      if (q.max) {
        var rule = FormApp.createCheckboxValidation()
          .requireSelectAtMost(q.max)
          .setHelpText(q.max + '개까지만 선택할 수 있어요.')
          .build();
        item.setValidation(rule);
      }
    } else {
      item = form.addParagraphTextItem();
    }
    item.setTitle(q.title);
    item.setRequired(q.required !== false);
  });

  Logger.log('설문 편집 주소: ' + form.getEditUrl());
  Logger.log('응답 주소: ' + form.getPublishedUrl());
  return form.getEditUrl();
}
